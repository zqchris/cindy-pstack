const UPSTREAM_REPO = 'cursor/plugins';
const UPSTREAM_BRANCH = 'main';
const UPSTREAM_PATH = 'pstack';
const RAW_BASE = `https://raw.githubusercontent.com/${UPSTREAM_REPO}`;
const API_BASE = `https://api.github.com/repos/${UPSTREAM_REPO}`;

const SYNC_TTL_MS = 6 * 60 * 60 * 1000;
const API_FALLBACK_TTL_MS = 24 * 60 * 60 * 1000;
const CACHE_PATH = 'cache/bundle.json';
const META_PATH = 'cache/sync-meta.json';
const EXCLUDED_SKILLS = new Set(['make-bot-ui']);

const ROLE_KEYS = [
  'code',
  'prose_and_judgment',
  'swarm_workers',
  'arena_runners',
  'arena_cross_judge',
  'interrogate_reviewers',
];
const PANEL_ROLE_KEYS = new Set(['arena_runners', 'arena_cross_judge', 'interrogate_reviewers']);
const VALID_BUDGETS = new Set(['large', 'medium', 'small']);

let memoryBundle = null;
let memoryMeta = null;
let inFlightSync = null;

function broadcast(payload) {
  try {
    new BroadcastChannel('cindy-pstack').postMessage(payload);
  } catch {
    // ignore if unavailable
  }
}

function normalizeRoute(route) {
  if (!route || typeof route !== 'object') return null;
  if (typeof route.model !== 'string' || !route.model.trim()) return null;
  const out = {
    model: route.model,
    providerId: typeof route.providerId === 'string' ? route.providerId : undefined,
    agentKind: typeof route.agentKind === 'string' ? route.agentKind : undefined,
    effort: typeof route.effort === 'string' ? route.effort : undefined,
    fastMode: route.fastMode ?? undefined,
    agentDeviceId: typeof route.agentDeviceId === 'string' ? route.agentDeviceId : undefined,
    modelGroup: typeof route.modelGroup === 'string' ? route.modelGroup : undefined,
  };
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined));
}

function normalizeKv(raw) {
  const input = raw && typeof raw === 'object' ? raw : {};
  const budget = VALID_BUDGETS.has(input.budget) ? input.budget : 'large';
  const rawRoles = input.roles && typeof input.roles === 'object' ? input.roles : {};
  const roles = {};
  for (const key of ROLE_KEYS) {
    if (PANEL_ROLE_KEYS.has(key)) {
      roles[key] = Array.isArray(rawRoles[key]) ? rawRoles[key].map(normalizeRoute).filter(Boolean) : [];
    } else {
      roles[key] = normalizeRoute(rawRoles[key]);
    }
  }
  const syncMeta = input.syncMeta && typeof input.syncMeta === 'object' ? input.syncMeta : null;
  return { budget, roles, ...(syncMeta ? { syncMeta } : {}) };
}

async function readKv() {
  try {
    const res = await fetch('/kv');
    if (!res.ok) return normalizeKv({});
    return normalizeKv(await res.json());
  } catch {
    return normalizeKv({});
  }
}

async function writeKvSyncMeta(syncMeta) {
  try {
    const current = await readKv();
    const next = { ...current, syncMeta };
    await fetch('/kv', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(next),
    });
  } catch {
    // non-fatal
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

function adaptMarkdownForCindy(rawMarkdown, docKey) {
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
    if (EXCLUDED_SKILLS.has(name)) {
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

function mapUpstreamPathToDocKey(repoRelPath) {
  if (!repoRelPath.startsWith(`${UPSTREAM_PATH}/`) || !repoRelPath.endsWith('.md')) return null;
  const rel = repoRelPath.slice(`${UPSTREAM_PATH}/`.length);

  if (rel === 'skills/poteto-mode/SKILL.md') return { docKey: 'poteto-mode', category: 'core', name: 'poteto-mode' };
  if (rel === 'skills/poteto-mode/worker.md') return { docKey: 'poteto-mode/worker', category: 'core', name: 'worker' };
  if (rel === 'skills/poteto-help/SKILL.md') return { docKey: 'pstack-help', category: 'core', name: 'pstack-help' };

  let m;
  if ((m = rel.match(/^skills\/poteto-mode\/playbooks\/(.+)\.md$/))) {
    return { docKey: `playbooks/${m[1]}`, category: 'playbooks', name: m[1] };
  }
  if ((m = rel.match(/^skills\/poteto-mode\/references\/(.+)\.md$/))) {
    return { docKey: `playbooks/references/${m[1]}`, category: 'references', name: m[1] };
  }
  if ((m = rel.match(/^skills\/poteto-help\/references\/(.+)\.md$/))) {
    return { docKey: `pstack-help/references/${m[1]}`, category: 'references', name: m[1] };
  }
  if ((m = rel.match(/^skills\/(principle-[a-z0-9-]+)\/SKILL\.md$/))) {
    return { docKey: `principles/${m[1]}`, category: 'principles', name: m[1] };
  }
  if ((m = rel.match(/^skills\/([a-z0-9-]+)\/SKILL\.md$/))) {
    if (EXCLUDED_SKILLS.has(m[1])) return null;
    return { docKey: `skills/${m[1]}`, category: 'skills', name: m[1] };
  }
  if ((m = rel.match(/^skills\/([a-z0-9-]+)\/references\/(.+)\.md$/))) {
    if (EXCLUDED_SKILLS.has(m[1])) return null;
    return { docKey: `skills/${m[1]}/references/${m[2]}`, category: 'references', name: `${m[1]}/${m[2]}` };
  }
  if ((m = rel.match(/^agents\/(.+)\.md$/))) {
    return { docKey: `agents/${m[1]}`, category: 'agents', name: m[1] };
  }
  if ((m = rel.match(/^docs\/guide\/(.+)\.md$/))) {
    return { docKey: `guide/${m[1]}`, category: 'guide', name: m[1] };
  }
  return null;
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

async function readBundledSnapshot() {
  const res = await fetch('/bundle.json');
  if (!res.ok) throw new Error(`Could not load bundled snapshot (/bundle.json: HTTP ${res.status})`);
  return await res.json();
}

async function readDataJson(filePath) {
  try {
    const r = await cindy.fs({ op: 'read', root: 'data', path: filePath });
    if (!r || !r.ok || typeof r.content !== 'string') return null;
    return JSON.parse(r.content);
  } catch {
    return null;
  }
}

async function writeDataJson(filePath, obj) {
  const r = await cindy.fs({
    op: 'write',
    root: 'data',
    path: filePath,
    content: JSON.stringify(obj),
  });
  if (!r || !r.ok) {
    throw new Error(r?.message || `Failed to write data/${filePath}`);
  }
}

async function loadActiveBundle() {
  if (memoryBundle) return memoryBundle;
  const bundled = await readBundledSnapshot();
  const cached = await readDataJson(CACHE_PATH);
  const meta = await readDataJson(META_PATH);
  memoryMeta = meta || {};

  if (
    cached &&
    cached.docs &&
    typeof cached.docs === 'object' &&
    cached.upstream &&
    cached.upstream.sha &&
    (!bundled.upstream.syncedAt ||
      !cached.upstream.syncedAt ||
      cached.upstream.syncedAt >= bundled.upstream.syncedAt)
  ) {
    memoryBundle = { ...cached, source: 'synced' };
  } else {
    memoryBundle = { ...bundled, source: 'bundled' };
  }
  return memoryBundle;
}

function buildPublicSyncMeta(bundle, meta, extra = {}) {
  return {
    source: bundle.source || 'bundled',
    upstreamVersion: bundle.upstream.upstreamVersion,
    sha: bundle.upstream.sha,
    shortSha: String(bundle.upstream.sha || '').slice(0, 7),
    syncedAt: bundle.upstream.syncedAt || null,
    lastCheckedAt: meta?.lastCheckedAt || bundle.upstream.syncedAt || null,
    counts: {
      playbooks: bundle.catalog.playbooks.length,
      skills: bundle.catalog.skills.length,
      principles: bundle.catalog.principles.length,
      agents: bundle.catalog.agents.length,
      guide: bundle.catalog.guide.length,
    },
    ...(meta?.lastError ? { lastError: meta.lastError } : {}),
    ...extra,
  };
}

async function fetchRawText(url) {
  const r = await cindy.fetch({ url, method: 'GET', timeoutMs: 25000 });
  if (!r || !r.ok) {
    throw new Error(r?.message || `Network fetch failed for ${url}`);
  }
  if (r.status < 200 || r.status >= 300) {
    throw new Error(`HTTP ${r.status} for ${url}`);
  }
  return r.body;
}

async function fetchGithubJson(url, etag) {
  const headers = { Accept: 'application/vnd.github+json' };
  if (etag) headers['If-None-Match'] = etag;
  const r = await cindy.fetch({ url, method: 'GET', headers, timeoutMs: 25000 });
  if (!r || !r.ok) {
    throw new Error(r?.message || `GitHub API fetch failed for ${url}`);
  }
  if (r.status === 304) {
    return { notModified: true, status: 304, etag: r.headers?.etag || etag };
  }
  if (r.status === 403 || r.status === 429) {
    throw new Error(`GitHub API rate-limited (HTTP ${r.status}); keeping local cache`);
  }
  if (r.status < 200 || r.status >= 300) {
    throw new Error(`GitHub API HTTP ${r.status} for ${url}`);
  }
  return {
    notModified: false,
    status: r.status,
    etag: r.headers?.etag || null,
    data: JSON.parse(r.body),
  };
}

async function fetchMarkdownBatch(sha, repoPaths) {
  const results = [];
  const CONCURRENCY = 6;
  for (let i = 0; i < repoPaths.length; i += CONCURRENCY) {
    const slice = repoPaths.slice(i, i + CONCURRENCY);
    const settled = await Promise.all(
      slice.map(async (repoPath) => {
        const mapped = mapUpstreamPathToDocKey(repoPath);
        if (!mapped) return null;
        const raw = await fetchRawText(`${RAW_BASE}/${sha}/${repoPath}`);
        const adapted = adaptMarkdownForCindy(raw, mapped.docKey);
        return { docKey: mapped.docKey, adapted };
      }),
    );
    for (const item of settled) {
      if (item) results.push(item);
    }
  }
  return results;
}

async function syncUpstream({ force = false } = {}) {
  if (inFlightSync) return await inFlightSync;

  const task = (async () => {
    const bundle = await loadActiveBundle();
    const meta = memoryMeta || {};
    const now = Date.now();
    const lastCheckedMs = meta.lastCheckedAt ? Date.parse(meta.lastCheckedAt) : 0;

    if (!force && lastCheckedMs && now - lastCheckedMs < SYNC_TTL_MS) {
      return {
        ok: true,
        updated: false,
        skipped: true,
        syncMeta: buildPublicSyncMeta(bundle, meta),
      };
    }

    try {
      // Step 1: Zero-API-quota probe via raw.githubusercontent.com
      const rawPluginText = await fetchRawText(`${RAW_BASE}/${UPSTREAM_BRANCH}/${UPSTREAM_PATH}/plugin.json`);
      const remotePlugin = JSON.parse(rawPluginText);
      const remoteVersion = typeof remotePlugin.version === 'string' ? remotePlugin.version : bundle.upstream.upstreamVersion;

      const lastApiCheckMs = meta.lastApiCheckAt ? Date.parse(meta.lastApiCheckAt) : 0;
      const versionChanged = remoteVersion !== bundle.upstream.upstreamVersion;
      const apiFallbackDue = !lastApiCheckMs || now - lastApiCheckMs >= API_FALLBACK_TTL_MS;

      if (!force && !versionChanged && !apiFallbackDue) {
        const nextMeta = { ...meta, lastCheckedAt: new Date(now).toISOString(), lastError: null };
        memoryMeta = nextMeta;
        await writeDataJson(META_PATH, nextMeta);
        const pub = buildPublicSyncMeta(bundle, nextMeta);
        await writeKvSyncMeta(pub);
        return { ok: true, updated: false, syncMeta: pub };
      }

      // Step 2: Check latest commit touching pstack/ using ETag (304 costs 0 API quota)
      const commitRes = await fetchGithubJson(
        `${API_BASE}/commits?sha=${encodeURIComponent(UPSTREAM_BRANCH)}&path=${encodeURIComponent(UPSTREAM_PATH)}&per_page=1`,
        force ? null : meta.commitsEtag,
      );

      if (commitRes.notModified) {
        const nextMeta = {
          ...meta,
          lastCheckedAt: new Date(now).toISOString(),
          lastApiCheckAt: new Date(now).toISOString(),
          lastError: null,
        };
        memoryMeta = nextMeta;
        await writeDataJson(META_PATH, nextMeta);
        const pub = buildPublicSyncMeta(bundle, nextMeta);
        await writeKvSyncMeta(pub);
        return { ok: true, updated: false, syncMeta: pub };
      }

      const latestCommit = Array.isArray(commitRes.data) ? commitRes.data[0] : null;
      const latestSha = latestCommit?.sha;
      if (!latestSha) {
        throw new Error('Upstream commit response was empty');
      }

      if (latestSha === bundle.upstream.sha && !versionChanged) {
        const nextMeta = {
          ...meta,
          commitsEtag: commitRes.etag || meta.commitsEtag || null,
          lastCheckedAt: new Date(now).toISOString(),
          lastApiCheckAt: new Date(now).toISOString(),
          lastError: null,
        };
        memoryMeta = nextMeta;
        await writeDataJson(META_PATH, nextMeta);
        const pub = buildPublicSyncMeta(bundle, nextMeta);
        await writeKvSyncMeta(pub);
        return { ok: true, updated: false, syncMeta: pub };
      }

      // Step 3: Incremental Markdown sync via GitHub Compare API (fallback to full tree)
      const nextDocs = { ...bundle.docs };
      let updatedFilesCount = 0;
      let removedFilesCount = 0;
      let usedFullTree = false;

      try {
        const compareRes = await fetchGithubJson(`${API_BASE}/compare/${bundle.upstream.sha}...${latestSha}`, null);
        const files = Array.isArray(compareRes.data?.files) ? compareRes.data.files : [];
        if (files.length >= 250) {
          throw new Error('Compare list truncated; switching to full tree sync');
        }
        const toFetch = [];
        for (const f of files) {
          if (f.status === 'removed' && typeof f.filename === 'string') {
            const mapped = mapUpstreamPathToDocKey(f.filename);
            if (mapped && nextDocs[mapped.docKey]) {
              delete nextDocs[mapped.docKey];
              removedFilesCount++;
            }
          } else if (f.status === 'renamed') {
            if (typeof f.previous_filename === 'string') {
              const oldMapped = mapUpstreamPathToDocKey(f.previous_filename);
              if (oldMapped && nextDocs[oldMapped.docKey]) {
                delete nextDocs[oldMapped.docKey];
                removedFilesCount++;
              }
            }
            if (typeof f.filename === 'string' && mapUpstreamPathToDocKey(f.filename)) {
              toFetch.push(f.filename);
            }
          } else if (typeof f.filename === 'string' && mapUpstreamPathToDocKey(f.filename)) {
            toFetch.push(f.filename);
          }
        }
        const fetched = await fetchMarkdownBatch(latestSha, toFetch);
        for (const item of fetched) {
          nextDocs[item.docKey] = item.adapted;
          updatedFilesCount++;
        }
      } catch {
        usedFullTree = true;
        const treeRes = await fetchGithubJson(`${API_BASE}/git/trees/${latestSha}?recursive=1`, null);
        const tree = Array.isArray(treeRes.data?.tree) ? treeRes.data.tree : [];
        const allEligible = tree
          .filter((node) => node.type === 'blob' && typeof node.path === 'string' && mapUpstreamPathToDocKey(node.path))
          .map((node) => node.path);
        const freshDocs = {};
        const fetched = await fetchMarkdownBatch(latestSha, allEligible);
        for (const item of fetched) {
          freshDocs[item.docKey] = item.adapted;
          updatedFilesCount++;
        }
        for (const k of Object.keys(nextDocs)) delete nextDocs[k];
        Object.assign(nextDocs, freshDocs);
      }

      const nowIso = new Date(now).toISOString();
      const nextBundle = {
        schema: 1,
        upstream: {
          repo: UPSTREAM_REPO,
          branch: UPSTREAM_BRANCH,
          upstreamPath: UPSTREAM_PATH,
          sha: latestSha,
          upstreamVersion: remoteVersion,
          syncedAt: nowIso,
        },
        catalog: rebuildCatalog(nextDocs),
        docs: nextDocs,
      };

      await writeDataJson(CACHE_PATH, nextBundle);
      memoryBundle = { ...nextBundle, source: 'synced' };

      const nextMeta = {
        commitsEtag: commitRes.etag || null,
        lastCheckedAt: nowIso,
        lastApiCheckAt: nowIso,
        lastError: null,
      };
      memoryMeta = nextMeta;
      await writeDataJson(META_PATH, nextMeta);

      const pub = buildPublicSyncMeta(memoryBundle, nextMeta, {
        updatedFilesCount,
        removedFilesCount,
        usedFullTree,
      });
      await writeKvSyncMeta(pub);
      return { ok: true, updated: true, syncMeta: pub };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const nextMeta = {
        ...meta,
        lastCheckedAt: new Date(now).toISOString(),
        lastError: message,
      };
      memoryMeta = nextMeta;
      try {
        await writeDataJson(META_PATH, nextMeta);
      } catch {
        // ignore storage error on fallback
      }
      const pub = buildPublicSyncMeta(bundle, nextMeta);
      await writeKvSyncMeta(pub);
      return { ok: false, updated: false, error: message, syncMeta: pub };
    }
  })();

  inFlightSync = task;
  try {
    return await task;
  } finally {
    inFlightSync = null;
  }
}

function normalizeDocPath(rawPath) {
  let key = String(rawPath || '').trim().replace(/^\/+/, '').replace(/\.md$/i, '');
  if (key.startsWith('manual/')) key = key.slice('manual/'.length);
  return key;
}

function maybeBackgroundRefresh() {
  void syncUpstream({ force: false }).then((res) => {
    if (res && res.updated) {
      broadcast({ type: 'sync-state', syncMeta: res.syncMeta });
    }
  });
}

try {
  const bc = new BroadcastChannel('cindy-pstack');
  bc.addEventListener('message', async (ev) => {
    const data = ev?.data;
    if (!data || typeof data !== 'object') return;
    if (data.type === 'sync-now') {
      const res = await syncUpstream({ force: true });
      broadcast({
        type: 'sync-result',
        requestId: data.requestId || null,
        ok: res.ok,
        updated: res.updated,
        error: res.error || null,
        syncMeta: res.syncMeta,
      });
    } else if (data.type === 'get-sync-state') {
      const bundle = await loadActiveBundle();
      broadcast({
        type: 'sync-state',
        requestId: data.requestId || null,
        syncMeta: buildPublicSyncMeta(bundle, memoryMeta || {}),
      });
      maybeBackgroundRefresh();
    }
  });
} catch {
  // ignore
}

cindy.onHostMessage(async function (msg) {
  if (!msg || typeof msg !== 'object') return;

  if (msg.type === 'host-context-changed') {
    broadcast({ type: 'host-context-changed', context: msg.context ?? null });
    return;
  }

  if (msg.type !== 'tool-call') return;

  try {
    if (msg.tool === 'get_role_models') {
      const kv = await readKv();
      const hasCustomRoutes = ROLE_KEYS.some((key) => {
        const value = kv.roles[key];
        return Array.isArray(value) ? value.length > 0 : value !== null;
      });
      cindy.send({
        type: 'tool-result',
        callId: msg.callId,
        ok: true,
        result: {
          budget: kv.budget,
          hasCustomRoutes,
          roles: kv.roles,
          guidance: hasCustomRoutes
            ? 'Use each configured role route when spawning delegates. For any null or empty role, inherit the parent session model.'
            : 'No custom per-role overrides saved yet. Inherit the parent session model (or let the user configure models in Cindy -> Plugins -> pstack -> Settings).',
        },
      });
      return;
    }

    if (msg.tool === 'sync_upstream') {
      const force = msg.args?.force === true;
      const res = await syncUpstream({ force });
      broadcast({ type: 'sync-state', syncMeta: res.syncMeta });
      cindy.send({
        type: 'tool-result',
        callId: msg.callId,
        ok: true,
        result: {
          updated: res.updated,
          skipped: Boolean(res.skipped),
          ...(res.error ? { warning: res.error } : {}),
          upstream: res.syncMeta,
        },
      });
      return;
    }

    if (msg.tool === 'list_catalog') {
      const bundle = await loadActiveBundle();
      maybeBackgroundRefresh();
      const category = typeof msg.args?.category === 'string' ? msg.args.category : 'all';
      const syncMeta = buildPublicSyncMeta(bundle, memoryMeta || {});
      const payload = {
        upstream: syncMeta,
        usage: 'Read any entry with ghost_call({ ghost_id: "pstack", tool: "read_doc", args: { path: "<path>" } }).',
      };
      if (category === 'all' || category === 'playbooks') payload.playbooks = bundle.catalog.playbooks;
      if (category === 'all' || category === 'skills') payload.skills = bundle.catalog.skills;
      if (category === 'all' || category === 'principles') payload.principles = bundle.catalog.principles;
      if (category === 'all' || category === 'agents') payload.agents = bundle.catalog.agents;
      if (category === 'all' || category === 'guide') payload.guide = bundle.catalog.guide;

      cindy.send({
        type: 'tool-result',
        callId: msg.callId,
        ok: true,
        result: payload,
      });
      return;
    }

    if (msg.tool === 'read_doc') {
      if (msg.args?.refresh === true) {
        await syncUpstream({ force: true });
      }
      const bundle = await loadActiveBundle();
      if (msg.args?.refresh !== true) {
        maybeBackgroundRefresh();
      }
      const requested = normalizeDocPath(msg.args?.path);
      if (!requested) {
        cindy.send({
          type: 'tool-result',
          callId: msg.callId,
          ok: false,
          errorCode: 'INVALID_ARGS',
          message: 'Pass a document path such as "poteto-mode", "playbooks/bug-fix", "skills/arena", or "principles/principle-laziness-protocol". Call list_catalog to see all paths.',
        });
        return;
      }

      const candidates = [
        requested,
        `playbooks/${requested}`,
        `skills/${requested}`,
        `principles/${requested}`,
        `principles/principle-${requested}`,
        `agents/${requested}`,
        `guide/${requested}`,
      ];
      let hitKey = null;
      for (const candidate of candidates) {
        if (Object.prototype.hasOwnProperty.call(bundle.docs, candidate)) {
          hitKey = candidate;
          break;
        }
      }
      if (!hitKey) {
        cindy.send({
          type: 'tool-result',
          callId: msg.callId,
          ok: false,
          errorCode: 'DOC_NOT_FOUND',
          message: `Document "${requested}" was not found. Call list_catalog to inspect valid pstack paths.`,
        });
        return;
      }

      const doc = bundle.docs[hitKey];
      cindy.send({
        type: 'tool-result',
        callId: msg.callId,
        ok: true,
        result: {
          path: hitKey,
          source: bundle.source,
          upstreamVersion: bundle.upstream.upstreamVersion,
          upstreamSha: String(bundle.upstream.sha || '').slice(0, 7),
          content: doc.content,
        },
      });
      return;
    }

    cindy.send({
      type: 'tool-result',
      callId: msg.callId,
      ok: false,
      errorCode: 'UNKNOWN_TOOL',
      message: `Unknown tool "${msg.tool}". Available tools: read_doc, list_catalog, get_role_models, sync_upstream.`,
    });
  } catch (err) {
    cindy.send({
      type: 'tool-result',
      callId: msg.callId,
      ok: false,
      errorCode: 'EXECUTION_FAILED',
      message: err instanceof Error ? err.message : String(err),
    });
  }
});
