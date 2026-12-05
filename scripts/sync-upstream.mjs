#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const UPSTREAM_CONFIG_PATH = path.join(REPO_ROOT, 'config', 'upstream.json');
const PKG_JSON_PATH = path.join(REPO_ROOT, 'package.json');

function compareSemver(a, b) {
  const pa = String(a).split('.').map((n) => Number.parseInt(n, 10) || 0);
  const pb = String(b).split('.').map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) - (pb[i] ?? 0);
  }
  return 0;
}

function bumpPatch(version) {
  const [maj, min, pat] = String(version).split('.').map((n) => Number.parseInt(n, 10) || 0);
  return `${maj}.${min}.${pat + 1}`;
}

async function fetchJson(url) {
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'cindy-pstack-sync',
  };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }
  const res = await fetch(url, { headers });
  if (!res.ok) {
    throw new Error(`GitHub API ${res.status} for ${url}: ${await res.text()}`);
  }
  return await res.json();
}

function writeGithubOutput(entries) {
  const outFile = process.env.GITHUB_OUTPUT;
  if (!outFile) return;
  const lines = Object.entries(entries).map(([k, v]) => `${k}=${String(v).replace(/\r?\n/g, ' ')}`);
  fs.appendFileSync(outFile, `${lines.join('\n')}\n`, 'utf8');
}

async function main() {
  const force = process.argv.includes('--force');
  const config = JSON.parse(fs.readFileSync(UPSTREAM_CONFIG_PATH, 'utf8'));

  const commits = await fetchJson(
    `https://api.github.com/repos/${config.repo}/commits?sha=${encodeURIComponent(config.branch)}&path=${encodeURIComponent(config.upstreamPath)}&per_page=10`,
  );
  if (!Array.isArray(commits) || commits.length === 0) {
    throw new Error(`No commits returned for ${config.repo}/${config.upstreamPath}`);
  }

  const latest = commits[0];
  const latestSha = latest.sha;
  const latestMsg = (latest.commit?.message || '').split('\n')[0];

  if (!force && latestSha === config.sha) {
    console.log(`Already up to date at upstream SHA ${latestSha.slice(0, 7)} (${latestMsg}).`);
    writeGithubOutput({ changed: 'false', sha: latestSha, version: config.pluginVersion });
    return;
  }

  // Collect commit messages since previous pinned SHA
  const newCommitLines = [];
  for (const c of commits) {
    if (c.sha === config.sha) break;
    newCommitLines.push(`- ${c.sha.slice(0, 7)} ${(c.commit?.message || '').split('\n')[0]}`);
  }

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'cindy-pstack-sync-'));
  try {
    const repoUrl = `https://github.com/${config.repo}.git`;
    execFileSync('git', ['clone', '--depth=1', '--filter=blob:none', '--sparse', repoUrl, tmpRoot], {
      stdio: 'inherit',
    });
    execFileSync('git', ['-C', tmpRoot, 'sparse-checkout', 'set', config.upstreamPath], {
      stdio: 'inherit',
    });
    const clonedHead = execFileSync('git', ['-C', tmpRoot, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
    if (clonedHead !== latestSha) {
      execFileSync('git', ['-C', tmpRoot, 'fetch', '--depth=1', 'origin', latestSha], { stdio: 'inherit' });
      execFileSync('git', ['-C', tmpRoot, 'checkout', latestSha], { stdio: 'inherit' });
    }

    const upstreamDir = path.join(tmpRoot, config.upstreamPath);
    const upstreamPlugin = JSON.parse(fs.readFileSync(path.join(upstreamDir, 'plugin.json'), 'utf8'));
    const upstreamVersion = upstreamPlugin.version || config.upstreamVersion;

    const nextPluginVersion =
      compareSemver(upstreamVersion, config.pluginVersion) > 0
        ? upstreamVersion
        : bumpPatch(config.pluginVersion);

    const updatedConfig = {
      ...config,
      sha: latestSha,
      upstreamVersion,
      pluginVersion: nextPluginVersion,
      lastSyncedAt: new Date().toISOString(),
    };
    fs.writeFileSync(UPSTREAM_CONFIG_PATH, `${JSON.stringify(updatedConfig, null, 2)}\n`, 'utf8');

    const pkg = JSON.parse(fs.readFileSync(PKG_JSON_PATH, 'utf8'));
    pkg.version = nextPluginVersion;
    fs.writeFileSync(PKG_JSON_PATH, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');

    const releaseNotes = [
      `Synced with upstream cursor/plugins/pstack v${upstreamVersion} (${latestSha.slice(0, 7)}).`,
      ...(newCommitLines.length > 0 ? ['', ...newCommitLines.slice(0, 8)] : []),
    ].join('\n');

    execFileSync(
      process.execPath,
      [
        path.join(__dirname, 'distill.mjs'),
        '--upstream-dir',
        upstreamDir,
        '--release-notes',
        releaseNotes,
      ],
      { stdio: 'inherit' },
    );

    writeGithubOutput({
      changed: 'true',
      sha: latestSha,
      short_sha: latestSha.slice(0, 7),
      version: nextPluginVersion,
      upstream_version: upstreamVersion,
      commit_subject: latestMsg,
    });
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
