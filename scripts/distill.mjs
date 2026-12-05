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
  const normalized = markdown.replace(/\r\n/g, '\n');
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
    const match = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (!match) continue;
    let value = match[2].trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    frontmatter[match[1]] = value;
  }
  return { frontmatter, body };
}

function stripLeadingFrontmatter(markdown) {
  let { body } = splitFrontmatter(markdown);
  // Ensure manual markdown never accidentally starts with --- (which parsers treat as frontmatter)
  if (body.startsWith('---\n') || body === '---') {
    body = `\n${body}`;
  }
  return body;
}

function yamlEscape(str) {
  const clean = String(str).replace(/\s+/g, ' ').trim();
  if (/[:#[\]{}&*!|>'"%@`,?]/.test(clean) || clean.startsWith('-') || clean.startsWith(' ')) {
    return JSON.stringify(clean);
  }
  return clean;
}

function rewriteMarkdown(text, substitutions, context) {
  let out = text.replace(/\r\n/g, '\n');

  for (const rule of substitutions.globalReplacements) {
    out = out.split(rule.pattern).join(rule.replacement);
  }

  // Rewrite markdown links to sibling skills: (../<name>/SKILL.md) -> manual path
  out = out.replace(/\]\(\.\.\/([a-z0-9-]+)\/SKILL\.md\)/g, (_m, name) => {
    if (name === 'poteto-mode') return '](https://github.com/cursor/plugins/blob/main/pstack/skills/poteto-mode/SKILL.md)';
    if (name === 'poteto-help') return '](https://github.com/cursor/plugins/blob/main/pstack/skills/poteto-help/SKILL.md)';
    if (name.startsWith('principle-')) {
      return `](https://github.com/cursor/plugins/blob/main/pstack/skills/${name}/SKILL.md) (read via \`ghost_manual({ ghost_id: "pstack", path: "principles/${name}.md" })\`)`;
    }
    if (context.excludedSkills.has(name)) {
      return `](https://github.com/cursor/plugins/blob/main/pstack/skills/${name}/SKILL.md)`;
    }
    return `](https://github.com/cursor/plugins/blob/main/pstack/skills/${name}/SKILL.md) (read via \`ghost_manual({ ghost_id: "pstack", path: "skills/${name}.md" })\`)`;
  });

  // Rewrite relative playbook references inside poteto-mode: `playbooks/<name>.md`
  out = out.replace(/`playbooks\/([a-z0-9-]+)\.md`/g, '`ghost_manual({ ghost_id: "pstack", path: "playbooks/$1.md" })`');

  // Rewrite guide relative links (../../docs/guide/XX.md)
  out = out.replace(/\]\(\.\.\/\.\.\/docs\/guide\/([a-z0-9-]+)\.md\)/g, (_m, file) => {
    const manualPath = file === 'README' ? 'guide/MANUAL.md' : `guide/${file}.md`;
    return `](https://github.com/cursor/plugins/blob/main/pstack/docs/guide/${file}.md) (\`ghost_manual({ ghost_id: "pstack", path: "${manualPath}" })\`)`;
  });

  // Rewrite guide image links to upstream raw URLs so manual stays pure markdown
  out = out.replace(/!\[([^\]]*)\]\(\.\/images\/([^)]+)\)/g, (_m, alt, img) => {
    return `![${alt}](https://raw.githubusercontent.com/cursor/plugins/main/pstack/docs/guide/images/${img})`;
  });

  return out;
}

function collectMarkdownFiles(dir, relPrefix = '') {
  if (!fs.existsSync(dir)) return [];
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const full = path.join(dir, entry.name);
    const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      results.push(...collectMarkdownFiles(full, rel));
    } else if (entry.isFile() && entry.name.endsWith('.md')) {
      results.push({ full, rel });
    }
  }
  return results;
}

function extractFirstHeadingOrSummary(markdown, fallback) {
  const lines = markdown.split('\n').map((l) => l.trim()).filter(Boolean);
  for (const line of lines) {
    if (!line.startsWith('#') && !line.startsWith('>') && !line.startsWith('|') && !line.startsWith('```')) {
      return line.slice(0, 140);
    }
  }
  return fallback;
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
  // Fetch the pinned SHA specifically if HEAD differs
  const head = execFileSync('git', ['-C', tmpRoot, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  if (upstreamConfig.sha && head !== upstreamConfig.sha) {
    try {
      execFileSync('git', ['-C', tmpRoot, 'fetch', '--depth=1', 'origin', upstreamConfig.sha], {
        stdio: 'inherit',
      });
      execFileSync('git', ['-C', tmpRoot, 'checkout', upstreamConfig.sha], { stdio: 'inherit' });
    } catch {
      console.warn(`[distill] Could not checkout exact SHA ${upstreamConfig.sha}; using fetched HEAD ${head}`);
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

  let tmpToClean = null;
  let upstreamDir = opts.upstreamDir;
  if (!upstreamDir) {
    const cloned = cloneUpstreamAtSha(upstreamConfig);
    tmpToClean = cloned.tmpRoot;
    upstreamDir = cloned.upstreamDir;
  }

  try {
    const upstreamPluginJson = readJson(path.join(upstreamDir, 'plugin.json'));
    const excludedSkills = new Set(upstreamConfig.excludeSkills ?? []);
    const context = { excludedSkills };

    // Clean & recreate pstack/
    fs.rmSync(OUTPUT_DIR, { recursive: true, force: true });
    ensureDir(OUTPUT_DIR);

    // 1. Copy hand-maintained Cindy overlay (icon, main.js, settings.*, locales/*, README*, manual/cindy-runtime)
    copyDirRecursive(OVERLAY_DIR, OUTPUT_DIR);

    // 2. Copy upstream MIT license into THIRD-PARTY-LICENSES.txt
    const upstreamLicense = fs.readFileSync(path.join(upstreamDir, 'LICENSE'), 'utf8');
    fs.writeFileSync(
      path.join(OUTPUT_DIR, 'THIRD-PARTY-LICENSES.txt'),
      `Upstream source: https://github.com/${upstreamConfig.repo}/tree/${upstreamConfig.sha}/${upstreamConfig.upstreamPath}\n\n${upstreamLicense}`,
      'utf8',
    );

    const upstreamSkillsDir = path.join(upstreamDir, 'skills');
    const skillDirs = fs
      .readdirSync(upstreamSkillsDir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort();

    // 3. Build bundled Agent Skills (poteto-mode, pstack-help)
    const bundledSkillItems = [];

    // 3a. poteto-mode
    {
      const raw = fs.readFileSync(path.join(upstreamSkillsDir, 'poteto-mode', 'SKILL.md'), 'utf8');
      const { frontmatter, body } = splitFrontmatter(raw);
      const description =
        (frontmatter.description ||
          "Poteto's rigorous engineering agent style: concise verified work, deliberate subagents, unslopped prose, and 22+ playbooks. Use for /poteto-mode or rigorous coding tasks.")
          .replace(/\s+/g, ' ')
          .trim();

      const cindyHeader = [
        '> **Cindy Runtime Note:** Before running playbooks or delegating subagents, read `ghost_manual({ ghost_id: "pstack", path: "cindy-runtime/MANUAL.md" })` once per session. Load playbooks via `ghost_manual({ ghost_id: "pstack", path: "playbooks/<kebab-name>.md" })`, workflow skills via `ghost_manual({ ghost_id: "pstack", path: "skills/<name>.md" })`, and principles via `ghost_manual({ ghost_id: "pstack", path: "principles/principle-<name>.md" })`. Read user-configured role models via `ghost_call({ ghost_id: "pstack", tool: "get_role_models", args: {} })` (configured in Cindy → Plugins → pstack → Settings).',
        '',
      ].join('\n');

      let rewrittenBody = rewriteMarkdown(body, substitutions, context);
      rewrittenBody = rewrittenBody.replace(
        /^Bundled skills live at `\.\.\/<name>\/SKILL\.md`[^\n]*\n/m,
        'Playbooks, workflow skills, and principles live in Cindy manuals (`ghost_manual({ ghost_id: "pstack", path: "..." })`). Pass the absolute path of this `poteto-mode` skill folder (for `worker.md`) in every delegate kickoff.\n',
      );

      const finalMd = `---\nname: poteto-mode\ndescription: ${yamlEscape(description)}\n---\n\n${cindyHeader}${rewrittenBody}`;
      const dstDir = path.join(OUTPUT_DIR, 'skills', 'poteto-mode');
      writeCheckedMd(path.join(dstDir, 'SKILL.md'), finalMd);

      // Copy worker.md
      const workerSrc = path.join(upstreamSkillsDir, 'poteto-mode', 'worker.md');
      if (fs.existsSync(workerSrc)) {
        writeCheckedMd(
          path.join(dstDir, 'worker.md'),
          rewriteMarkdown(fs.readFileSync(workerSrc, 'utf8'), substitutions, context),
        );
      }

      // Copy runnable shell scripts (worktree-audit.sh, show-me-your-work/scripts/log.sh)
      const scriptsDst = path.join(dstDir, 'scripts');
      ensureDir(scriptsDst);
      const worktreeAudit = path.join(upstreamSkillsDir, 'poteto-mode', 'scripts', 'worktree-audit.sh');
      if (fs.existsSync(worktreeAudit)) {
        fs.copyFileSync(worktreeAudit, path.join(scriptsDst, 'worktree-audit.sh'));
        fs.chmodSync(path.join(scriptsDst, 'worktree-audit.sh'), 0o755);
      }
      const logSh = path.join(upstreamSkillsDir, 'show-me-your-work', 'scripts', 'log.sh');
      if (fs.existsSync(logSh)) {
        fs.copyFileSync(logSh, path.join(scriptsDst, 'log.sh'));
        fs.chmodSync(path.join(scriptsDst, 'log.sh'), 0o755);
      }

      bundledSkillItems.push({
        dir: 'skills/poteto-mode',
        name: 'poteto-mode',
        description,
      });
    }

    // 3b. pstack-help (distilled from poteto-help)
    {
      const raw = fs.readFileSync(path.join(upstreamSkillsDir, 'poteto-help', 'SKILL.md'), 'utf8');
      const { frontmatter, body } = splitFrontmatter(raw);
      const description = (
        frontmatter.description ||
        'Guides users through pstack setup in Cindy, /poteto-mode, and picking the right skill, playbook, or principle for a task. Type /pstack-help with a question.'
      )
        .replace(/\/poteto-help/g, '/pstack-help')
        .replace(/\s+/g, ' ')
        .trim();

      const cindyHeader = [
        '> **Cindy Runtime Note:** In Cindy, pstack models and reasoning budgets are configured in **Cindy → Plugins → pstack → Settings** and read via `ghost_call({ ghost_id: "pstack", tool: "get_role_models", args: {} })`. All playbooks, skills, principles, and guide pages can be read via `ghost_manual({ ghost_id: "pstack", path: "..." })` or listed via `ghost_call({ ghost_id: "pstack", tool: "list_catalog", args: {} })`.',
        '',
      ].join('\n');

      const rewrittenBody = rewriteMarkdown(body, substitutions, context);
      const finalMd = `---\nname: pstack-help\ndescription: ${yamlEscape(description)}\n---\n\n${cindyHeader}${rewrittenBody}`;
      const dstDir = path.join(OUTPUT_DIR, 'skills', 'pstack-help');
      writeCheckedMd(path.join(dstDir, 'SKILL.md'), finalMd);

      // Copy poteto-help/references/*.md alongside SKILL.md
      const refsSrc = path.join(upstreamSkillsDir, 'poteto-help', 'references');
      for (const file of collectMarkdownFiles(refsSrc)) {
        const content = rewriteMarkdown(fs.readFileSync(file.full, 'utf8'), substitutions, context);
        writeCheckedMd(path.join(dstDir, 'references', file.rel), content);
      }

      bundledSkillItems.push({
        dir: 'skills/pstack-help',
        name: 'pstack-help',
        description,
      });
    }

    // 4. Build manual/playbooks/ (poteto-mode/playbooks/*.md + poteto-mode/references/*.md)
    const playbooksCatalog = [];
    {
      const playbooksSrc = path.join(upstreamSkillsDir, 'poteto-mode', 'playbooks');
      const playbooksDst = path.join(OUTPUT_DIR, 'manual', 'playbooks');
      ensureDir(playbooksDst);

      for (const file of collectMarkdownFiles(playbooksSrc)) {
        const raw = fs.readFileSync(file.full, 'utf8');
        const body = rewriteMarkdown(stripLeadingFrontmatter(raw), substitutions, context);
        const name = file.rel.replace(/\.md$/, '');
        writeCheckedMd(path.join(playbooksDst, file.rel), body);
        playbooksCatalog.push({
          name,
          manualPath: `playbooks/${file.rel}`,
          summary: extractFirstHeadingOrSummary(body, name),
        });
      }

      const refsSrc = path.join(upstreamSkillsDir, 'poteto-mode', 'references');
      const refEntries = [];
      for (const file of collectMarkdownFiles(refsSrc)) {
        const raw = fs.readFileSync(file.full, 'utf8');
        const body = rewriteMarkdown(stripLeadingFrontmatter(raw), substitutions, context);
        const relOut = `references/${file.rel}`;
        writeCheckedMd(path.join(playbooksDst, relOut), body);
        refEntries.push({ name: file.rel.replace(/\.md$/, ''), manualPath: `playbooks/${relOut}` });
      }

      const indexLines = [
        '# pstack Playbooks Index',
        '',
        'Match the task to a playbook and read it in full with `ghost_manual({ ghost_id: "pstack", path: "<manualPath>" })`. Copy its steps into your checklist before starting.',
        '',
        '| Playbook | Read command |',
        '| --- | --- |',
        ...playbooksCatalog.map(
          (p) => `| \`${p.name}\` | \`ghost_manual({ ghost_id: "pstack", path: "${p.manualPath}" })\` |`,
        ),
      ];
      if (refEntries.length > 0) {
        indexLines.push(
          '',
          '## References',
          '',
          ...refEntries.map(
            (r) => `- \`${r.name}\`: \`ghost_manual({ ghost_id: "pstack", path: "${r.manualPath}" })\``,
          ),
        );
      }
      writeCheckedMd(path.join(playbooksDst, 'MANUAL.md'), `${indexLines.join('\n')}\n`);
    }

    // 5. Build manual/principles/ (all principle-* skills)
    const principlesCatalog = [];
    {
      const principlesDst = path.join(OUTPUT_DIR, 'manual', 'principles');
      ensureDir(principlesDst);

      for (const name of skillDirs.filter((n) => n.startsWith('principle-'))) {
        const skillMdPath = path.join(upstreamSkillsDir, name, 'SKILL.md');
        if (!fs.existsSync(skillMdPath)) continue;
        const raw = fs.readFileSync(skillMdPath, 'utf8');
        const { frontmatter } = splitFrontmatter(raw);
        const body = rewriteMarkdown(stripLeadingFrontmatter(raw), substitutions, context);
        writeCheckedMd(path.join(principlesDst, `${name}.md`), body);
        principlesCatalog.push({
          name,
          manualPath: `principles/${name}.md`,
          description: (frontmatter.description || extractFirstHeadingOrSummary(body, name)).trim(),
        });
      }

      const indexLines = [
        '# pstack Engineering Principles',
        '',
        'Read the full leaf principle with `ghost_manual({ ghost_id: "pstack", path: "principles/<name>.md" })` before applying or citing it.',
        '',
        '| Principle | Summary |',
        '| --- | --- |',
        ...principlesCatalog.map(
          (p) => `| \`${p.name}\` | ${p.description.replace(/\|/g, '\\|').slice(0, 140)} |`,
        ),
      ];
      writeCheckedMd(path.join(principlesDst, 'MANUAL.md'), `${indexLines.join('\n')}\n`);
    }

    // 6. Build manual/skills/ (all other skills + agents/)
    const skillsCatalog = [];
    {
      const skillsDst = path.join(OUTPUT_DIR, 'manual', 'skills');
      ensureDir(skillsDst);

      const skipInManualSkills = new Set(['poteto-mode', 'poteto-help', ...excludedSkills]);

      for (const name of skillDirs) {
        if (name.startsWith('principle-') || skipInManualSkills.has(name)) continue;
        const skillDir = path.join(upstreamSkillsDir, name);
        const skillMdPath = path.join(skillDir, 'SKILL.md');
        if (!fs.existsSync(skillMdPath)) continue;

        const raw = fs.readFileSync(skillMdPath, 'utf8');
        const { frontmatter } = splitFrontmatter(raw);
        let body = rewriteMarkdown(stripLeadingFrontmatter(raw), substitutions, context);

        if (name === 'setup-pstack') {
          body = [
            '# Setup pstack (Cindy)',
            '',
            'In Cindy, model selection does **not** use `~/.cursor/rules/pstack-models.mdc`.',
            '',
            '1. Direct the user to **Cindy → Plugins → pstack → Settings** to pick their reasoning budget (`large` / `medium` / `small`) and per-role Cindy models using the native model picker.',
            '2. Read the saved configuration anytime via `ghost_call({ ghost_id: "pstack", tool: "get_role_models", args: {} })`.',
            '3. Optionally offer project verification skills (`create-verification-skill` / `create-formal-verification-skill`) below.',
            '',
            '---',
            '',
            '## Upstream Reference (adapted)',
            '',
            body,
          ].join('\n');
        }

        // Collect any nested reference .md files for this skill
        const refFiles = collectMarkdownFiles(path.join(skillDir, 'references'));
        if (refFiles.length > 0) {
          for (const ref of refFiles) {
            const refBody = rewriteMarkdown(
              stripLeadingFrontmatter(fs.readFileSync(ref.full, 'utf8')),
              substitutions,
              context,
            );
            writeCheckedMd(path.join(skillsDst, name, 'references', ref.rel), refBody);
          }
          body +=
            '\n\n## Bundled References (Cindy Manual Paths)\n\n' +
            refFiles
              .map(
                (r) =>
                  `- \`${r.rel}\`: \`ghost_manual({ ghost_id: "pstack", path: "skills/${name}/references/${r.rel}" })\``,
              )
              .join('\n') +
            '\n';
        }

        writeCheckedMd(path.join(skillsDst, `${name}.md`), body);
        skillsCatalog.push({
          name,
          manualPath: `skills/${name}.md`,
          description: (frontmatter.description || extractFirstHeadingOrSummary(body, name)).trim(),
          references: refFiles.map((r) => `skills/${name}/references/${r.rel}`),
        });
      }

      // Include upstream agents/ prompts under manual/skills/agents/
      const agentsSrc = path.join(upstreamDir, 'agents');
      const agentEntries = [];
      for (const file of collectMarkdownFiles(agentsSrc)) {
        const raw = fs.readFileSync(file.full, 'utf8');
        const { frontmatter } = splitFrontmatter(raw);
        const body = rewriteMarkdown(stripLeadingFrontmatter(raw), substitutions, context);
        const relOut = `agents/${file.rel}`;
        writeCheckedMd(path.join(skillsDst, relOut), body);
        agentEntries.push({
          name: file.rel.replace(/\.md$/, ''),
          manualPath: `skills/${relOut}`,
          description: (frontmatter.description || extractFirstHeadingOrSummary(body, file.rel)).trim(),
        });
      }

      const indexLines = [
        '# pstack Workflow Skills & Subagent Prompts',
        '',
        'Read any skill on demand with `ghost_manual({ ghost_id: "pstack", path: "skills/<name>.md" })`.',
        '',
        '| Skill | Description |',
        '| --- | --- |',
        ...skillsCatalog.map(
          (s) => `| \`${s.name}\` | ${s.description.replace(/\|/g, '\\|').slice(0, 140)} |`,
        ),
        '',
        '## Subagent Personas',
        '',
        ...agentEntries.map(
          (a) =>
            `- \`${a.name}\` (\`ghost_manual({ ghost_id: "pstack", path: "${a.manualPath}" })\`): ${a.description.slice(0, 140)}`,
        ),
      ];
      writeCheckedMd(path.join(skillsDst, 'MANUAL.md'), `${indexLines.join('\n')}\n`);
    }

    // 7. Build manual/guide/ (upstream docs/guide/*.md)
    const guideCatalog = [];
    {
      const guideSrc = path.join(upstreamDir, 'docs', 'guide');
      const guideDst = path.join(OUTPUT_DIR, 'manual', 'guide');
      ensureDir(guideDst);

      let guideReadme = null;
      for (const file of collectMarkdownFiles(guideSrc)) {
        const raw = fs.readFileSync(file.full, 'utf8');
        const body = rewriteMarkdown(stripLeadingFrontmatter(raw), substitutions, context);
        if (file.rel === 'README.md') {
          guideReadme = body;
          continue;
        }
        writeCheckedMd(path.join(guideDst, file.rel), body);
        guideCatalog.push({
          name: file.rel.replace(/\.md$/, ''),
          manualPath: `guide/${file.rel}`,
          summary: extractFirstHeadingOrSummary(body, file.rel),
        });
      }

      const indexLines = [
        '# pstack Official Guide',
        '',
        'Read any chapter with `ghost_manual({ ghost_id: "pstack", path: "guide/<chapter>.md" })`.',
        '',
        ...guideCatalog.map((g) => `- \`${g.name}\`: \`ghost_manual({ ghost_id: "pstack", path: "${g.manualPath}" })\``),
      ];
      if (guideReadme) {
        indexLines.push('', '---', '', guideReadme);
      }
      writeCheckedMd(path.join(guideDst, 'MANUAL.md'), `${indexLines.join('\n')}\n`);
    }

    // 8. Write catalog.json
    const catalog = {
      upstream: {
        repo: upstreamConfig.repo,
        branch: upstreamConfig.branch,
        upstreamPath: upstreamConfig.upstreamPath,
        sha: upstreamConfig.sha,
        upstreamVersion: upstreamPluginJson.version || upstreamConfig.upstreamVersion,
        pluginVersion: upstreamConfig.pluginVersion,
        lastSyncedAt: upstreamConfig.lastSyncedAt,
      },
      bundledSkills: bundledSkillItems.map((s) => ({ name: s.name, description: s.description })),
      playbooks: playbooksCatalog,
      skills: skillsCatalog,
      principles: principlesCatalog,
      guide: guideCatalog,
    };
    fs.writeFileSync(path.join(OUTPUT_DIR, 'catalog.json'), `${JSON.stringify(catalog, null, 2)}\n`, 'utf8');

    // 9. Write ghost.json (schemaVersion 3, zero network/fs/node permissions for silent auto-update!)
    const releaseNotes =
      opts.releaseNotes ||
      `Synced with upstream cursor/plugins/pstack v${catalog.upstream.upstreamVersion} (${upstreamConfig.sha.slice(0, 7)}): ${playbooksCatalog.length} playbooks, ${skillsCatalog.length} workflow skills, ${principlesCatalog.length} principles, and ${guideCatalog.length} guide chapters.`;

    const ghostManifest = {
      schemaVersion: 3,
      id: 'pstack',
      name: 'pstack',
      description:
        "Lauren Tan (@poteto)'s rigorous engineering skill stack distilled for Cindy: /poteto-mode orchestrator, 22+ playbooks, 30+ workflow skills, 24 principles, and native Cindy model-picker settings.",
      whenToUse:
        'Use when the user asks for pstack, /poteto-mode, /pstack-help, rigorous engineering playbooks (bug-fix, feature, refactoring, perf, shipping, babysit, arena, swarm, interrogate, unslop, statechart, tdd, how, why), or engineering principles.',
      version: upstreamConfig.pluginVersion,
      releaseNotes,
      minCindyVersion: upstreamConfig.minCindyVersion,
      author: 'Lauren Tan (@poteto) · Cindy distillation',
      icon: 'assets/icon.png',
      entry: 'main.js',
      command: 'pstack',
      settingsHtml: 'settings.html',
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
              'Cursor-to-Cindy primitive translation table (subagents, role models via get_role_models, cindy-github PR cards, cindy_scheduler, browser/simulator verification). Read once before executing pstack playbooks.',
          },
          {
            dir: 'manual/playbooks',
            name: 'playbooks',
            description: `Index and full steps for all ${playbooksCatalog.length} pstack engineering playbooks (bug-fix, feature, refactoring, perf-issue, shipping, babysit, autonomous-run, etc.).`,
          },
          {
            dir: 'manual/skills',
            name: 'skills',
            description: `Index and full instructions for all ${skillsCatalog.length} pstack workflow skills (architect, arena, swarm, interrogate, how, why, tdd, unslop, statechart, etc.) plus subagent personas.`,
          },
          {
            dir: 'manual/principles',
            name: 'principles',
            description: `Index and full leaf cards for all ${principlesCatalog.length} pstack engineering principles (laziness-protocol, attack-the-premise, prove-it-works, etc.).`,
          },
          {
            dir: 'manual/guide',
            name: 'guide',
            description: `Official ${guideCatalog.length}-chapter pstack practical guide covering setup, prompting, understanding, design, verification, overnight runs, and recipes.`,
          },
        ],
      },
      tools: [
        {
          name: 'get_role_models',
          description:
            "Read the user's pstack reasoning budget and per-role Cindy model routes configured in plugin Settings (replaces ~/.cursor/rules/pstack-models.mdc).",
          parameters: {
            type: 'object',
            properties: {},
            additionalProperties: false,
          },
        },
        {
          name: 'list_catalog',
          description:
            'List all distilled pstack playbooks, workflow skills, engineering principles, guide chapters, and upstream sync metadata.',
          parameters: {
            type: 'object',
            properties: {
              category: {
                type: 'string',
                enum: ['all', 'playbooks', 'skills', 'principles', 'guide'],
                description: 'Filter catalog section (default: all).',
              },
            },
            additionalProperties: false,
          },
        },
      ],
    };

    fs.writeFileSync(
      path.join(OUTPUT_DIR, 'ghost.json'),
      `${JSON.stringify(ghostManifest, null, 2)}\n`,
      'utf8',
    );

    // 10. Denylist scan on all generated markdown
    const denylistRegexes = substitutions.denylist.map((d) => ({
      re: new RegExp(d.regex, 'g'),
      reason: d.reason,
    }));
    const generatedMds = [
      ...collectMarkdownFiles(path.join(OUTPUT_DIR, 'skills')),
      ...collectMarkdownFiles(path.join(OUTPUT_DIR, 'manual')),
    ];
    const violations = [];
    for (const file of generatedMds) {
      // Allow documenting the replaced path explicitly inside cindy-runtime/MANUAL.md and setup-pstack.md
      if (file.full.endsWith('cindy-runtime/MANUAL.md') || file.full.endsWith('skills/setup-pstack.md')) {
        continue;
      }
      const text = fs.readFileSync(file.full, 'utf8');
      for (const rule of denylistRegexes) {
        if (rule.re.test(text)) {
          violations.push(`${path.relative(OUTPUT_DIR, file.full)}: ${rule.reason}`);
        }
        rule.re.lastIndex = 0;
      }
    }
    if (violations.length > 0) {
      throw new Error(`Denylist violations detected:\n- ${violations.join('\n- ')}`);
    }

    console.log(
      `Distilled pstack v${ghostManifest.version} (upstream ${upstreamConfig.sha.slice(0, 7)}): ` +
        `${bundledSkillItems.length} skills, ${playbooksCatalog.length} playbooks, ` +
        `${skillsCatalog.length} workflow skills, ${principlesCatalog.length} principles, ${guideCatalog.length} guide chapters.`,
    );
  } finally {
    if (tmpToClean) {
      fs.rmSync(tmpToClean, { recursive: true, force: true });
    }
  }
}

main();
