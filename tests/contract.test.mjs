import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const PLUGIN_DIR = path.join(REPO_ROOT, 'pstack');
const MARKETPLACE_PATH = path.join(REPO_ROOT, '.agents', 'plugins', 'marketplace.json');
const SUBSTITUTIONS_PATH = path.join(REPO_ROOT, 'config', 'substitutions.json');

const MAX_MD_BYTES = 64 * 1024;
const MAX_SKILL_ITEMS = 4;
const MAX_MANUAL_ITEMS = 8;
const SKILL_NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function readJson(p) {
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function walkFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    assert.equal(entry.isSymbolicLink(), false, `Symlink forbidden in plugin package: ${full}`);
    if (entry.isDirectory()) {
      out.push(...walkFiles(full));
    } else {
      out.push(full);
    }
  }
  return out;
}

function parseFrontmatter(content) {
  const normalized = content.replace(/\r\n/g, '\n');
  assert.ok(normalized.startsWith('---\n'), 'SKILL.md must begin with YAML frontmatter');
  const end = normalized.indexOf('\n---\n', 4);
  assert.notEqual(end, -1, 'SKILL.md frontmatter must terminate with ---');
  const map = {};
  for (const line of normalized.slice(4, end).split('\n')) {
    const m = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (!m) continue;
    let val = m[2].trim();
    if (val.startsWith('"') && val.endsWith('"')) {
      val = JSON.parse(val);
    } else if (val.startsWith("'") && val.endsWith("'")) {
      val = val.slice(1, -1);
    }
    map[m[1]] = val;
  }
  return map;
}

test('Marketplace manifest points cleanly to ./pstack', () => {
  const market = readJson(MARKETPLACE_PATH);
  assert.equal(typeof market.name, 'string');
  assert.ok(market.name.length > 0);
  assert.ok(Array.isArray(market.plugins));
  const entry = market.plugins.find((p) => p.name === 'pstack');
  assert.ok(entry, 'marketplace.json must declare pstack plugin');
  assert.equal(entry.source, './pstack');
  assert.ok(fs.existsSync(path.join(REPO_ROOT, entry.source, 'ghost.json')));
});

test('ghost.json satisfies Cindy v3 manifest, strict minimal permissions, and clean copy', () => {
  const manifest = readJson(path.join(PLUGIN_DIR, 'ghost.json'));
  assert.equal(manifest.schemaVersion, 3);
  assert.equal(manifest.id, 'pstack');
  assert.equal(manifest.command, 'pstack');
  assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
  assert.match(manifest.minCindyVersion, /^\d+\.\d+\.\d+/);
  assert.ok(manifest.releaseNotes && typeof manifest.releaseNotes === 'string');

  // Required files exist
  const iconFile = path.join(PLUGIN_DIR, manifest.icon);
  assert.ok(fs.existsSync(iconFile), 'icon must exist');
  assert.ok(manifest.icon.endsWith('.png'), 'icon must be PNG');
  const iconDataUrl = `data:image/png;base64,${fs.readFileSync(iconFile).toString('base64')}`;
  assert.ok(
    iconDataUrl.length <= 200_000,
    `icon base64 data URL (${iconDataUrl.length} chars) must stay under Cindy mobile 256,000-char avatar limit`,
  );
  assert.ok(fs.existsSync(path.join(PLUGIN_DIR, manifest.entry)), 'entry main.js must exist');
  assert.ok(fs.existsSync(path.join(PLUGIN_DIR, manifest.settingsHtml)), 'settingsHtml must exist');
  assert.ok(fs.existsSync(path.join(PLUGIN_DIR, 'bundle.json')), 'offline bundle.json must exist');
  assert.ok(fs.existsSync(path.join(PLUGIN_DIR, 'THIRD-PARTY-LICENSES.txt')), 'MIT attribution must exist');

  // Strict network host allowlist: only GitHub official public read-only hosts
  assert.deepEqual(manifest.network?.hosts, ['raw.githubusercontent.com', 'api.github.com']);
  assert.equal(manifest.fs, true);
  assert.equal(manifest.node, undefined);
  assert.equal(manifest.agent, undefined);
  assert.equal(manifest.subscribe, undefined);

  // Locales and README
  assert.ok(manifest.locales?.en && fs.existsSync(path.join(PLUGIN_DIR, manifest.locales.en)));
  assert.ok(manifest.readme?.en && fs.existsSync(path.join(PLUGIN_DIR, manifest.readme.en)));
  for (const [, rel] of Object.entries(manifest.locales)) {
    const raw = fs.readFileSync(path.join(PLUGIN_DIR, rel), 'utf8');
    assert.equal(raw.includes('蒸馏'), false, `Unexpected wording in ${rel}`);
    const loc = JSON.parse(raw);
    assert.equal(loc.releaseNotes, undefined, 'locales/*.json must not include releaseNotes');
  }
  for (const [, rel] of Object.entries(manifest.readme)) {
    const raw = fs.readFileSync(path.join(PLUGIN_DIR, rel), 'utf8');
    assert.equal(raw.includes('蒸馏'), false, `Unexpected wording in ${rel}`);
  }
});

test('Bundled skills obey Cindy limits and verbatim frontmatter contract', () => {
  const manifest = readJson(path.join(PLUGIN_DIR, 'ghost.json'));
  const items = manifest.skill?.items ?? [];
  assert.ok(items.length >= 1 && items.length <= MAX_SKILL_ITEMS);

  for (const item of items) {
    assert.match(item.name, SKILL_NAME_RE);
    assert.ok(item.name.length <= 64);
    const skillMdPath = path.join(PLUGIN_DIR, item.dir, 'SKILL.md');
    assert.ok(fs.existsSync(skillMdPath), `Missing ${skillMdPath}`);
    const stat = fs.statSync(skillMdPath);
    assert.ok(stat.size <= MAX_MD_BYTES, `${skillMdPath} exceeds 64KB`);
    const fm = parseFrontmatter(fs.readFileSync(skillMdPath, 'utf8'));
    assert.equal(fm.name, item.name, `Frontmatter name must match ghost.json verbatim for ${item.name}`);
    assert.equal(
      fm.description,
      item.description,
      `Frontmatter description must match ghost.json verbatim for ${item.name}`,
    );
  }
});

test('Manual units obey Cindy strict Markdown-only, no-frontmatter, <=64KB, no-symlink rules', () => {
  const manifest = readJson(path.join(PLUGIN_DIR, 'ghost.json'));
  const items = manifest.manual?.items ?? [];
  assert.ok(items.length >= 1 && items.length <= MAX_MANUAL_ITEMS);

  for (const item of items) {
    const unitDir = path.join(PLUGIN_DIR, item.dir);
    assert.ok(fs.existsSync(path.join(unitDir, 'MANUAL.md')), `Missing MANUAL.md in ${item.dir}`);
    const files = walkFiles(unitDir);
    for (const file of files) {
      assert.ok(file.endsWith('.md'), `Non-markdown file forbidden in manual/: ${file}`);
      const buf = fs.readFileSync(file);
      assert.ok(buf.length <= MAX_MD_BYTES, `Manual file exceeds 64KB: ${file}`);
      const text = buf.toString('utf8').replace(/\r\n/g, '\n');
      assert.equal(text.startsWith('---\n'), false, `YAML frontmatter forbidden in manual file: ${file}`);
    }
  }
});

test('Offline bundle.json is complete and passes denylist scan', () => {
  const bundle = readJson(path.join(PLUGIN_DIR, 'bundle.json'));
  assert.equal(bundle.schema, 1);
  assert.ok(bundle.docs['poteto-mode'], 'bundle must include poteto-mode');
  assert.ok(bundle.docs['pstack-help'], 'bundle must include pstack-help');
  assert.ok(bundle.catalog.playbooks.length >= 15, 'Expected bundled playbooks');
  assert.ok(bundle.catalog.skills.length >= 25, 'Expected bundled workflow skills');
  assert.ok(bundle.catalog.principles.length >= 20, 'Expected bundled principles');
  assert.ok(bundle.catalog.agents.length >= 2, 'Expected bundled subagent personas');

  const substitutions = readJson(SUBSTITUTIONS_PATH);
  const denylist = substitutions.denylist.map((d) => ({ re: new RegExp(d.regex, 'g'), reason: d.reason }));

  for (const [docKey, entry] of Object.entries(bundle.docs)) {
    if (docKey === 'skills/setup-pstack') continue;
    for (const rule of denylist) {
      assert.equal(rule.re.test(entry.content), false, `Denylist hit in bundle doc ${docKey}: ${rule.reason}`);
      rule.re.lastIndex = 0;
    }
  }
});
