#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const CONFIG_DIR = path.join(REPO_ROOT, 'config');
const OVERLAY_DIR = path.join(REPO_ROOT, 'src-overlay');
const OUTPUT_DIR = path.join(REPO_ROOT, 'pstack');

const MAX_MD_BYTES = 64 * 1024;
const UPSTREAM_REPO = 'cursor/plugins';
const UPSTREAM_BRANCH = 'main';
const UPSTREAM_PATH = 'pstack';
const RAW_BASE = `https://raw.githubusercontent.com/${UPSTREAM_REPO}`;

function parseArgs(argv) {
  const opts = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--upstream-dir') opts.upstreamDir = argv[++i];
    else if (arg === '--release-notes') opts.releaseNotes = argv[++i];
  }
  return opts;
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

function copyDirRecursive(src, dst) {
  ensureDir(dst);
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const dstPath = path.join(dst, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, dstPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, dstPath);
    }
  }
}

function splitFrontmatter(markdown) {
  const normalized = String(markdown || '').replace(/\r\n/g, '\n');
  if (!normalized.startsWith('---\n')) {
    return { frontmatter: {}, body: normalized };
  }
  const endIdx = normalized.indexOf('\n---\n', 4);
  if (endIdx === -1) {
    return { frontmatter: {}, body: normalized };
  }
  const rawFm = normalized.slice(4, endIdx);
  const body = normalized.slice(endIdx + 5).replace(/^\n+/, '');
  const frontmatter = {};
  for (const line of rawFm.split('\n')) {
    const m = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (!m) continue;
    let val = m[2].trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    frontmatter[m[1]] = val;
  }
  return { frontmatter, body };
}

function yamlEscape(str) {
  const clean = String(str).replace(/\s+/g, ' ').trim();
  if (/[:#[\]{}&*!|>'"%@`,?]/.test(clean) || clean.startsWith('-') || clean.startsWith(' ')) {
    return JSON.stringify(clean);
  }
  return clean;
}

function extractSummary(markdown, fallback) {
  const lines = String(markdown || '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  for (const line of lines) {
    if (!line.startsWith('#') && !line.startsWith('>') && !line.startsWith('|') && !line.startsWith('```')) {
      return line.slice(0, 140);
    }
  }
  return fallback;
}

function adaptMarkdownForCindy(rawMarkdown, docKey, excludedSkills) {
  const { frontmatter, body } = splitFrontmatter(rawMarkdown);
  let out = body;

  const replacements = [
    [
      '`~/.cursor/rules/pstack-models.mdc`',
      'pstack role-model settings (`ghost_call({ ghost_id: "pstack", tool: "get_role_models", args: {} })`)',
    ],
    ['~/.cursor/rules/pstack-models.mdc', 'Cindy pstack role-model settings (`get_role_models`)'],
    ['`/setup-pstack`', 'Cindy Plugins → pstack → Settings (or `get_role_models`)'],
    ['`/poteto-help`', '`/pstack-help`'],
    ['`~/.cursor/plugins/`', 'Cindy `pstack` docs (`ghost_call({ ghost_id: "pstack", tool: "read_doc", args: { path: "..." } })`)'],
    ['~/.cursor/plugins/', 'Cindy pstack docs (`read_doc`)'],
  ];
  for (const [pattern, replacement] of replacements) {
    out = out.split(pattern).join(replacement);
  }

  out = out.replace(/\]\(\.\.\/([a-z0-9-]+)\/SKILL\.md\)/g, (_m, name) => {
    if (name === 'poteto-mode') return '](https://github.com/cursor/plugins/blob/main/pstack/skills/poteto-mode/SKILL.md) (read via `read_doc({ path: "poteto-mode" })`)';
    if (name === 'poteto-help') return '](https://github.com/cursor/plugins/blob/main/pstack/skills/poteto-help/SKILL.md) (read via `read_doc({ path: "pstack-help" })`)';
    if (name.startsWith('principle-')) {
      return `](https://github.com/cursor/plugins/blob/main/pstack/skills/${name}/SKILL.md) (read via \`read_doc({ path: "principles/${name}" })\`)`;
    }
    if (excludedSkills.has(name)) {
      return `](https://github.com/cursor/plugins/blob/main/pstack/skills/${name}/SKILL.md)`;
    }
    return `](https://github.com/cursor/plugins/blob/main/pstack/skills/${name}/SKILL.md) (read via \`read_doc({ path: "skills/${name}" })\`)`;
  });

  out = out.replace(/`playbooks\/([a-z0-9-]+)\.md`/g, '`read_doc({ path: "playbooks/$1" })`');

  out = out.replace(/\]\(\.\.\/\.\.\/docs\/guide\/([a-z0-9-]+)\.md\)/g, (_m, file) => {
    const docPath = file === 'README' ? 'guide/README' : `guide/${file}`;
    return `](https://github.com/cursor/plugins/blob/main/pstack/docs/guide/${file}.md) (\`read_doc({ path: "${docPath}" })\`)`;
  });

  out = out.replace(/!\[([^\]]*)\]\(\.\/images\/([^)]+)\)/g, (_m, alt, img) => {
    return `![${alt}](${RAW_BASE}/${UPSTREAM_BRANCH}/${UPSTREAM_PATH}/docs/guide/images/${img})`;
  });

  if (docKey === 'poteto-mode') {
    out = out.replace(
      /^Bundled skills live at `\.\.\/<name>\/SKILL\.md`[^\n]*\n/m,
      'Playbooks, workflow skills, and principles are read via `ghost_call({ ghost_id: "pstack", tool: "read_doc", args: { path: "..." } })`. Pass the absolute path of the bundled `poteto-mode` skill folder (for `worker.md`) in every delegate kickoff.\n',
    );
  }

  if (docKey === 'skills/setup-pstack') {
    out = [
      '# Setup pstack (Cindy)',
      '',
      'In Cindy, configure reasoning budget and per-role models directly in **Cindy → Plugins → pstack → Settings** using the native model picker, and read them via `ghost_call({ ghost_id: "pstack", tool: "get_role_models", args: {} })`.',
      '',
      '---',
      '',
      out,
    ].join('\n');
  }

  return {
    description: (frontmatter.description || extractSummary(out, docKey)).replace(/\s+/g, ' ').trim(),
    content: out,
  };
}

function mapUpstreamRelPathToDocKey(rel, excludedSkills) {
  if (!rel.endsWith('.md')) return null;
  if (rel === 'skills/poteto-mode/SKILL.md') return 'poteto-mode';
  if (rel === 'skills/poteto-mode/worker.md') return 'poteto-mode/worker';
  if (rel === 'skills/poteto-help/SKILL.md') return 'pstack-help';

  let m;
  if ((m = rel.match(/^skills\/poteto-mode\/playbooks\/(.+)\.md$/))) return `playbooks/${m[1]}`;
  if ((m = rel.match(/^skills\/poteto-mode\/references\/(.+)\.md$/))) return `playbooks/references/${m[1]}`;
  if ((m = rel.match(/^skills\/poteto-help\/references\/(.+)\.md$/))) return `pstack-help/references/${m[1]}`;
  if ((m = rel.match(/^skills\/(principle-[a-z0-9-]+)\/SKILL\.md$/))) return `principles/${m[1]}`;
  if ((m = rel.match(/^skills\/([a-z0-9-]+)\/SKILL\.md$/))) {
    if (excludedSkills.has(m[1])) return null;
    return `skills/${m[1]}`;
  }
  if ((m = rel.match(/^skills\/([a-z0-9-]+)\/references\/(.+)\.md$/))) {
    if (excludedSkills.has(m[1])) return null;
    return `skills/${m[1]}/references/${m[2]}`;
  }
  if ((m = rel.match(/^agents\/(.+)\.md$/))) return `agents/${m[1]}`;
  if ((m = rel.match(/^docs\/guide\/(.+)\.md$/))) return `guide/${m[1]}`;
  return null;
}

function walkMarkdownRelPaths(rootDir, prefix = '') {
  const out = [];
  if (!fs.existsSync(rootDir)) return out;
  for (const entry of fs.readdirSync(rootDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const full = path.join(rootDir, entry.name);
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      out.push(...walkMarkdownRelPaths(full, rel));
    } else if (entry.isFile() && entry.name.endsWith('.md')) {
      out.push({ full, rel });
    }
  }
  return out;
}

function rebuildCatalog(docsMap) {
  const playbooks = [];
  const skills = [];
  const principles = [];
  const agents = [];
  const guide = [];

  for (const [key, entry] of Object.entries(docsMap).sort(([a], [b]) => a.localeCompare(b))) {
    if (key.startsWith('playbooks/') && !key.startsWith('playbooks/references/')) {
      playbooks.push({ name: key.slice('playbooks/'.length), path: key, summary: entry.description });
    } else if (key.startsWith('skills/') && !key.includes('/references/')) {
      skills.push({ name: key.slice('skills/'.length), path: key, description: entry.description });
    } else if (key.startsWith('principles/')) {
      principles.push({ name: key.slice('principles/'.length), path: key, description: entry.description });
    } else if (key.startsWith('agents/')) {
      agents.push({ name: key.slice('agents/'.length), path: key, description: entry.description });
    } else if (key.startsWith('guide/') && key !== 'guide/README') {
      guide.push({ name: key.slice('guide/'.length), path: key, summary: entry.description });
    }
  }
  return { playbooks, skills, principles, agents, guide };
}

function cloneUpstreamAtSha(upstreamConfig) {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'cindy-pstack-upstream-'));
  const repoUrl = `https://github.com/${upstreamConfig.repo}.git`;
  execFileSync('git', ['clone', '--depth=1', '--filter=blob:none', '--sparse', repoUrl, tmpRoot], {
    stdio: 'inherit',
  });
  execFileSync('git', ['-C', tmpRoot, 'sparse-checkout', 'set', upstreamConfig.upstreamPath], {
    stdio: 'inherit',
  });
  const head = execFileSync('git', ['-C', tmpRoot, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  if (upstreamConfig.sha && head !== upstreamConfig.sha) {
    try {
      execFileSync('git', ['-C', tmpRoot, 'fetch', '--depth=1', 'origin', upstreamConfig.sha], {
        stdio: 'inherit',
      });
      execFileSync('git', ['-C', tmpRoot, 'checkout', upstreamConfig.sha], { stdio: 'inherit' });
    } catch {
      console.warn(`[build] Could not checkout exact SHA ${upstreamConfig.sha}; using fetched HEAD ${head}`);
    }
  }
  return { tmpRoot, upstreamDir: path.join(tmpRoot, upstreamConfig.upstreamPath) };
}

function writeCheckedMd(filePath, content) {
  const buf = Buffer.from(content, 'utf8');
  if (buf.length > MAX_MD_BYTES) {
    throw new Error(`Generated markdown exceeds 64KB Cindy limit (${buf.length} bytes): ${filePath}`);
  }
  ensureDir(path.dirname(filePath));
  fs.writeFileSync(filePath, content, 'utf8');
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const upstreamConfig = readJson(path.join(CONFIG_DIR, 'upstream.json'));
  const substitutions = readJson(path.join(CONFIG_DIR, 'substitutions.json'));
  const excludedSkills = new Set(upstreamConfig.excludeSkills ?? []);

  let tmpToClean = null;
  let upstreamDir = opts.upstreamDir;
  if (!upstreamDir) {
    const cloned = cloneUpstreamAtSha(upstreamConfig);
    tmpToClean = cloned.tmpRoot;
    upstreamDir = cloned.upstreamDir;
  }

  try {
    const upstreamPluginJson = readJson(path.join(upstreamDir, 'plugin.json'));

    fs.rmSync(OUTPUT_DIR, { recursive: true, force: true });
    ensureDir(OUTPUT_DIR);

    // 1. Copy hand-maintained Cindy overlay
    copyDirRecursive(OVERLAY_DIR, OUTPUT_DIR);

    // 2. Copy upstream MIT license attribution
    const upstreamLicense = fs.readFileSync(path.join(upstreamDir, 'LICENSE'), 'utf8');
    fs.writeFileSync(
      path.join(OUTPUT_DIR, 'THIRD-PARTY-LICENSES.txt'),
      `Upstream source: https://github.com/${upstreamConfig.repo}/tree/${upstreamConfig.sha}/${upstreamConfig.upstreamPath}\n\n${upstreamLicense}`,
      'utf8',
    );

    // 3. Build offline bundle.json snapshot from all eligible upstream Markdown docs
    const docsMap = {};
    for (const { full, rel } of walkMarkdownRelPaths(upstreamDir)) {
      const docKey = mapUpstreamRelPathToDocKey(rel, excludedSkills);
      if (!docKey) continue;
      const raw = fs.readFileSync(full, 'utf8');
      docsMap[docKey] = adaptMarkdownForCindy(raw, docKey, excludedSkills);
    }

    const catalog = rebuildCatalog(docsMap);
    const bundle = {
      schema: 1,
      upstream: {
        repo: upstreamConfig.repo,
        branch: upstreamConfig.branch,
        upstreamPath: upstreamConfig.upstreamPath,
        sha: upstreamConfig.sha,
        upstreamVersion: upstreamPluginJson.version || upstreamConfig.upstreamVersion,
        syncedAt: upstreamConfig.lastSyncedAt,
      },
      catalog,
      docs: docsMap,
    };
    fs.writeFileSync(path.join(OUTPUT_DIR, 'bundle.json'), `${JSON.stringify(bundle)}\n`, 'utf8');

    // 4. Write 2 evergreen bundled Agent Skills (thin routing shells that always read latest synced docs via read_doc)
    const bundledSkillItems = [];

    // 4a. poteto-mode
    {
      const description =
        "Poteto's rigorous engineering agent style for Cindy: concise verified work, deliberate subagents, unslopped prose, and 22+ playbooks synced automatically from cursor/plugins/pstack. Use for /poteto-mode or rigorous coding tasks.";
      const body = [
        '# Poteto Mode (Cindy)',
        '',
        'You are entering **pstack `/poteto-mode`** on Cindy. Follow these steps immediately:',
        '',
        '1. **Load the latest synced instructions** (auto-synced from `cursor/plugins/pstack`, with offline fallback):',
        '   - Call `ghost_call({ ghost_id: "pstack", tool: "read_doc", args: { path: "poteto-mode" } })`.',
        '   - Read the Cindy runtime mapping once per session: `ghost_manual({ ghost_id: "pstack", path: "cindy-runtime/MANUAL.md" })`.',
        '   - If `pstack` is installed under a non-root namespace (e.g. `local`), pass the exact `namespace` reported by `ghost_list`.',
        '2. **Load the user\'s role models & reasoning budget:**',
        '   - Call `ghost_call({ ghost_id: "pstack", tool: "get_role_models", args: {} })`.',
        '3. **Match a playbook & load on demand:**',
        '   - Read the matched playbook via `ghost_call({ ghost_id: "pstack", tool: "read_doc", args: { path: "playbooks/<kebab-name>" } })` and copy its steps into your task checklist first.',
        '   - Read any referenced workflow skill (`skills/<name>`), engineering principle (`principles/principle-<name>`), or subagent persona (`agents/<name>`) in full via `read_doc` before applying or citing it.',
        '4. **Delegate kickoffs & local helper scripts:**',
        '   - Start every delegate kickoff with `Read <this-skill-dir>/worker.md before anything else.` using the absolute path of this `poteto-mode` skill folder.',
        '   - Static helper scripts live beside this file at `scripts/worktree-audit.sh` and `scripts/log.sh`.',
        '',
        'If the `pstack` plugin tools are unavailable, report that clearly instead of guessing.',
        '',
      ].join('\n');

      const skillMd = `---\nname: poteto-mode\ndescription: ${yamlEscape(description)}\n---\n\n${body}`;
      const dstDir = path.join(OUTPUT_DIR, 'skills', 'poteto-mode');
      writeCheckedMd(path.join(dstDir, 'SKILL.md'), skillMd);

      // Copy worker.md and static helper scripts
      const workerDoc = docsMap['poteto-mode/worker'];
      if (workerDoc) {
        writeCheckedMd(path.join(dstDir, 'worker.md'), `${workerDoc.content.trimEnd()}\n`);
      }
      const scriptsDst = path.join(dstDir, 'scripts');
      ensureDir(scriptsDst);
      const worktreeAudit = path.join(upstreamDir, 'skills', 'poteto-mode', 'scripts', 'worktree-audit.sh');
      if (fs.existsSync(worktreeAudit)) {
        fs.copyFileSync(worktreeAudit, path.join(scriptsDst, 'worktree-audit.sh'));
        fs.chmodSync(path.join(scriptsDst, 'worktree-audit.sh'), 0o755);
      }
      const logSh = path.join(upstreamDir, 'skills', 'show-me-your-work', 'scripts', 'log.sh');
      if (fs.existsSync(logSh)) {
        fs.copyFileSync(logSh, path.join(scriptsDst, 'log.sh'));
        fs.chmodSync(path.join(scriptsDst, 'log.sh'), 0o755);
      }

      bundledSkillItems.push({ dir: 'skills/poteto-mode', name: 'poteto-mode', description });
    }

    // 4b. pstack-help
    {
      const description =
        'Guides users through pstack setup in Cindy, /poteto-mode, and picking the right skill, playbook, or principle for a task. Type /pstack-help with a question.';
      const body = [
        '# pstack Help (Cindy)',
        '',
        'Answer the user\'s question about pstack without starting unrequested implementation work:',
        '',
        '1. Read the latest synced help guide via `ghost_call({ ghost_id: "pstack", tool: "read_doc", args: { path: "pstack-help" } })`.',
        '2. Inspect live available playbooks, workflow skills, principles, guide chapters, and sync status via `ghost_call({ ghost_id: "pstack", tool: "list_catalog", args: {} })`.',
        '3. Check whether the user configured role models via `ghost_call({ ghost_id: "pstack", tool: "get_role_models", args: {} })`. Direct model configuration to **Cindy → Plugins → pstack → Settings**.',
        '4. Read any referenced skill, playbook, or guide chapter via `read_doc` before quoting it.',
        '',
      ].join('\n');

      const skillMd = `---\nname: pstack-help\ndescription: ${yamlEscape(description)}\n---\n\n${body}`;
      const dstDir = path.join(OUTPUT_DIR, 'skills', 'pstack-help');
      writeCheckedMd(path.join(dstDir, 'SKILL.md'), skillMd);

      bundledSkillItems.push({ dir: 'skills/pstack-help', name: 'pstack-help', description });
    }

    // 5. Write ghost.json (schemaVersion 3, zero-token public read-only sync + isolated root:data cache)
    const releaseNotes =
      opts.releaseNotes ||
      `Initial Cindy-native release of pstack (offline baseline synced with cursor/plugins/pstack v${bundle.upstream.upstreamVersion} @ ${upstreamConfig.sha.slice(0, 7)}): /poteto-mode & /pstack-help slash skills, Cindy native model-picker settings, and zero-token automatic upstream Markdown sync.`;

    const ghostManifest = {
      schemaVersion: 3,
      id: 'pstack',
      name: 'pstack',
      description:
        "Lauren Tan (@poteto)'s open-source rigorous engineering skill stack for Cindy: start any coding task with /poteto-mode or /pstack-help for 22+ playbooks, 33+ workflow skills, 24 principles, native role-model settings, and automatic zero-token upstream sync.",
      whenToUse:
        'Use when the user asks for pstack, /poteto-mode, /pstack-help, rigorous engineering playbooks (bug-fix, feature, refactoring, perf, shipping, babysit, arena, swarm, interrogate, unslop, statechart, tdd, how, why), or engineering principles.',
      version: upstreamConfig.pluginVersion,
      releaseNotes,
      minCindyVersion: upstreamConfig.minCindyVersion,
      author: 'Lauren Tan (@poteto) · Cindy Edition',
      icon: 'assets/icon.png',
      entry: 'main.js',
      command: 'pstack',
      settingsHtml: 'settings.html',
      network: {
        hosts: ['raw.githubusercontent.com', 'api.github.com'],
      },
      fs: true,
      locales: {
        en: 'locales/en.json',
        'zh-CN': 'locales/zh-CN.json',
      },
      readme: {
        en: 'README.md',
        'zh-CN': 'README.zh-CN.md',
      },
      skill: {
        items: bundledSkillItems,
      },
      manual: {
        items: [
          {
            dir: 'manual/cindy-runtime',
            name: 'cindy-runtime',
            description:
              'Cursor-to-Cindy primitive translation table (subagents, role models via get_role_models, cindy-github PR cards, cindy_scheduler, browser/simulator verification) and read_doc usage.',
          },
        ],
      },
      tools: [
        {
          name: 'read_doc',
          description:
            'Read the latest synced pstack document by path (e.g. poteto-mode, pstack-help, playbooks/bug-fix, skills/arena, principles/principle-laziness-protocol, agents/comment-sicko, guide/02-poteto-mode). Uses live-synced cache when available and falls back to the bundled offline snapshot.',
          parameters: {
            type: 'object',
            properties: {
              path: {
                type: 'string',
                description:
                  'Logical document path, such as poteto-mode, playbooks/bug-fix, skills/arena, or principles/principle-laziness-protocol.',
              },
              refresh: {
                type: 'boolean',
                description: 'Set true to check cursor/plugins/pstack before returning the document.',
              },
            },
            required: ['path'],
            additionalProperties: false,
          },
        },
        {
          name: 'list_catalog',
          description:
            'List all available pstack playbooks, workflow skills, engineering principles, subagent personas, guide chapters, and current upstream sync status.',
          parameters: {
            type: 'object',
            properties: {
              category: {
                type: 'string',
                enum: ['all', 'playbooks', 'skills', 'principles', 'agents', 'guide'],
                description: 'Filter catalog section (default: all).',
              },
            },
            additionalProperties: false,
          },
        },
        {
          name: 'get_role_models',
          description:
            "Read the user's pstack reasoning budget and per-role Cindy model routes configured in plugin Settings.",
          parameters: {
            type: 'object',
            properties: {},
            additionalProperties: false,
          },
        },
        {
          name: 'sync_upstream',
          description:
            'Check official cursor/plugins/pstack for newer Markdown docs (zero token, read-only) and incrementally cache updates locally.',
          parameters: {
            type: 'object',
            properties: {
              force: {
                type: 'boolean',
                description: 'Set true to bypass the 6-hour check cooldown and query upstream immediately.',
              },
            },
            additionalProperties: false,
          },
        },
      ],
    };

    fs.writeFileSync(path.join(OUTPUT_DIR, 'ghost.json'), `${JSON.stringify(ghostManifest, null, 2)}\n`, 'utf8');

    // 6. Denylist check across all bundled docs
    const denylistRegexes = substitutions.denylist.map((d) => ({
      re: new RegExp(d.regex, 'g'),
      reason: d.reason,
    }));
    const violations = [];
    for (const [docKey, entry] of Object.entries(docsMap)) {
      if (docKey === 'skills/setup-pstack') continue;
      for (const rule of denylistRegexes) {
        if (rule.re.test(entry.content)) {
          violations.push(`${docKey}: ${rule.reason}`);
        }
        rule.re.lastIndex = 0;
      }
    }
    if (violations.length > 0) {
      throw new Error(`Denylist violations detected:\n- ${violations.join('\n- ')}`);
    }

    console.log(
      `Built pstack v${ghostManifest.version} (offline snapshot: cursor/plugins/pstack v${bundle.upstream.upstreamVersion} @ ${upstreamConfig.sha.slice(0, 7)}): ` +
        `${Object.keys(docsMap).length} docs (${catalog.playbooks.length} playbooks, ${catalog.skills.length} skills, ${catalog.principles.length} principles, ${catalog.agents.length} agents, ${catalog.guide.length} guide chapters).`,
    );
  } finally {
    if (tmpToClean) {
      fs.rmSync(tmpToClean, { recursive: true, force: true });
    }
  }
}

main();
