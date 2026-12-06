import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const PLUGIN_DIR = path.join(REPO_ROOT, 'pstack');
const MAIN_JS_PATH = path.join(PLUGIN_DIR, 'main.js');
const BUNDLE_JSON_PATH = path.join(PLUGIN_DIR, 'bundle.json');

function createSandboxHarness({ fetchImpl, initialKv = {}, initialBundleOverride = null } = {}) {
  let kvStore = structuredClone(initialKv);
  const dataFs = new Map();
  const bundledJsonText = initialBundleOverride
    ? JSON.stringify(initialBundleOverride)
    : fs.readFileSync(BUNDLE_JSON_PATH, 'utf8');

  let hostMessageHandler = null;
  const pendingCalls = new Map();
  const broadcasts = [];

  class FakeBroadcastChannel {
    constructor(name) {
      this.name = name;
      this.listeners = [];
    }
    addEventListener(type, fn) {
      if (type === 'message') this.listeners.push(fn);
    }
    postMessage(data) {
      broadcasts.push({ channel: this.name, data });
    }
  }

  const cindy = {
    onHostMessage(fn) {
      hostMessageHandler = fn;
    },
    send(msg) {
      if (msg && msg.type === 'tool-result' && pendingCalls.has(msg.callId)) {
        const resolve = pendingCalls.get(msg.callId);
        pendingCalls.delete(msg.callId);
        resolve(msg);
      }
    },
    async fs(req) {
      if (req.root !== 'data') return { ok: false, message: 'Only root:data allowed in harness' };
      if (req.op === 'read') {
        if (!dataFs.has(req.path)) return { ok: false, message: 'ENOENT' };
        return { ok: true, content: dataFs.get(req.path) };
      }
      if (req.op === 'write') {
        dataFs.set(req.path, String(req.content));
        return { ok: true, bytes: Buffer.byteLength(String(req.content)) };
      }
      if (req.op === 'delete') {
        dataFs.delete(req.path);
        return { ok: true };
      }
      return { ok: false, message: `Unsupported op ${req.op}` };
    },
    async fetch(req) {
      if (fetchImpl) return await fetchImpl(req);
      return { ok: false, message: 'Offline test harness' };
    },
  };

  async function localFetch(url, init = {}) {
    if (url === '/kv') {
      if (init.method === 'PUT' || init.method === 'POST') {
        kvStore = JSON.parse(init.body);
        return { ok: true, status: 204, json: async () => ({}) };
      }
      return { ok: true, status: 200, json: async () => structuredClone(kvStore) };
    }
    if (url === '/bundle.json') {
      return { ok: true, status: 200, json: async () => JSON.parse(bundledJsonText) };
    }
    return { ok: false, status: 404, json: async () => ({}) };
  }

  const context = vm.createContext({
    cindy,
    fetch: localFetch,
    BroadcastChannel: FakeBroadcastChannel,
    console,
    setTimeout,
    clearTimeout,
    URL,
    Date,
    Promise,
    Set,
    Map,
    JSON,
    Object,
    Array,
    String,
    Number,
    Boolean,
    RegExp,
    Error,
    encodeURIComponent,
  });

  const code = fs.readFileSync(MAIN_JS_PATH, 'utf8');
  vm.runInContext(code, context, { filename: 'pstack/main.js' });
  assert.ok(hostMessageHandler, 'main.js must register cindy.onHostMessage');

  let seq = 1;
  function callTool(tool, args = {}) {
    const callId = `call-${seq++}`;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Tool ${tool} timed out`)), 20000);
      pendingCalls.set(callId, (res) => {
        clearTimeout(timer);
        resolve(res);
      });
      hostMessageHandler({ type: 'tool-call', callId, tool, args });
    });
  }

  return { callTool, dataFs, getKv: () => kvStore, broadcasts };
}

test('offline startup serves bundled docs, catalog, and role models cleanly', async () => {
  const h = createSandboxHarness({
    initialKv: {
      budget: 'medium',
      roles: { code: { model: 'claude-opus-5-5-xhigh-fast', providerId: 'anthropic', effort: 'high' } },
    },
  });

  const models = await h.callTool('get_role_models');
  assert.equal(models.ok, true);
  assert.equal(models.result.budget, 'medium');
  assert.equal(models.result.hasCustomRoutes, true);
  assert.equal(models.result.roles.code.model, 'claude-opus-5-5-xhigh-fast');

  const catalog = await h.callTool('list_catalog', { category: 'playbooks' });
  assert.equal(catalog.ok, true);
  assert.equal(catalog.result.upstream.source, 'bundled');
  assert.ok(catalog.result.playbooks.length >= 20);

  const doc = await h.callTool('read_doc', { path: 'playbooks/bug-fix' });
  assert.equal(doc.ok, true);
  assert.equal(doc.result.path, 'playbooks/bug-fix');
  assert.match(doc.result.content, /Bug fix/);

  // Short alias lookup also resolves
  const principle = await h.callTool('read_doc', { path: 'laziness-protocol' });
  assert.equal(principle.ok, true);
  assert.equal(principle.result.path, 'principles/principle-laziness-protocol');

  const missing = await h.callTool('read_doc', { path: 'nonexistent-doc' });
  assert.equal(missing.ok, false);
  assert.equal(missing.errorCode, 'DOC_NOT_FOUND');
});

test('incremental sync updates changed Markdown docs in root:data and gracefully handles rate limits', async () => {
  const baseBundle = JSON.parse(fs.readFileSync(BUNDLE_JSON_PATH, 'utf8'));
  const oldSha = '1111111111111111111111111111111111111111';
  const newSha = '2222222222222222222222222222222222222222';
  baseBundle.upstream.sha = oldSha;
  baseBundle.upstream.upstreamVersion = '0.15.50';

  const requestedUrls = [];
  let rateLimited = false;

  const h = createSandboxHarness({
    initialBundleOverride: baseBundle,
    fetchImpl: async ({ url }) => {
      requestedUrls.push(url);
      if (rateLimited) {
        return { ok: true, status: 403, headers: {}, body: '{"message":"API rate limit exceeded"}' };
      }
      if (url.endsWith('/pstack/plugin.json')) {
        return { ok: true, status: 200, headers: {}, body: JSON.stringify({ version: '0.15.52' }) };
      }
      if (url.includes('/commits?')) {
        return { ok: true, status: 200, headers: { etag: '"etag-v2"' }, body: JSON.stringify([{ sha: newSha }]) };
      }
      if (url.includes(`/compare/${oldSha}...${newSha}`)) {
        return {
          ok: true,
          status: 200,
          headers: {},
          body: JSON.stringify({
            files: [
              { filename: 'pstack/skills/poteto-mode/playbooks/bug-fix.md', status: 'modified' },
              { filename: 'pstack/skills/poteto-mode/scripts/ignore-me.sh', status: 'added' },
            ],
          }),
        };
      }
      if (url.endsWith(`/${newSha}/pstack/skills/poteto-mode/playbooks/bug-fix.md`)) {
        return {
          ok: true,
          status: 200,
          headers: {},
          body: '### Bug fix v2\n\nUpdated upstream rule referencing `~/.cursor/rules/pstack-models.mdc`.\n',
        };
      }
      return { ok: true, status: 404, headers: {}, body: 'not found' };
    },
  });

  const syncRes = await h.callTool('sync_upstream', { force: true });
  assert.equal(syncRes.ok, true);
  assert.equal(syncRes.result.updated, true);
  assert.equal(syncRes.result.upstream.source, 'synced');
  assert.equal(syncRes.result.upstream.upstreamVersion, '0.15.52');
  assert.equal(syncRes.result.upstream.updatedFilesCount, 1);

  // Verify shell script was NEVER fetched remotely
  assert.equal(
    requestedUrls.some((u) => u.endsWith('.sh')),
    false,
    'Remote scripts must never be fetched',
  );

  // Verify updated markdown was adapted on the fly and persisted to root:data
  assert.ok(h.dataFs.has('cache/bundle.json'));
  const updatedDoc = await h.callTool('read_doc', { path: 'playbooks/bug-fix' });
  assert.equal(updatedDoc.ok, true);
  assert.equal(updatedDoc.result.source, 'synced');
  assert.match(updatedDoc.result.content, /Bug fix v2/);
  assert.equal(updatedDoc.result.content.includes('~/.cursor/rules/pstack-models.mdc'), false);

  // Verify rate limit degrades gracefully without breaking read_doc
  rateLimited = true;
  const degradedSync = await h.callTool('sync_upstream', { force: true });
  assert.equal(degradedSync.ok, true);
  assert.equal(degradedSync.result.updated, false);
  assert.match(degradedSync.result.warning, /HTTP 403/);
  const stillWorks = await h.callTool('read_doc', { path: 'playbooks/bug-fix' });
  assert.equal(stillWorks.ok, true);
  assert.match(stillWorks.result.content, /Bug fix v2/);
});

test('live zero-token probe against real cursor/plugins/pstack succeeds without auth token', { skip: !process.env.LIVE_UPSTREAM_TEST }, async () => {
  const baseBundle = JSON.parse(fs.readFileSync(BUNDLE_JSON_PATH, 'utf8'));
  // Simulate being 1 real upstream commit behind (eb55343 -> aa9d1df)
  baseBundle.upstream.sha = 'eb55343ae3a4756eb49fee9367d1e870992414b4';
  baseBundle.upstream.upstreamVersion = '0.15.50';

  const h = createSandboxHarness({
    initialBundleOverride: baseBundle,
    fetchImpl: async ({ url, method = 'GET', headers = {} }) => {
      // Strictly NO Authorization header — verifies zero-token public access
      const res = await fetch(url, { method, headers: { 'User-Agent': 'cindy-pstack-test', ...headers } });
      const body = await res.text();
      return {
        ok: true,
        status: res.status,
        headers: Object.fromEntries(res.headers.entries()),
        body,
      };
    },
  });

  const syncRes = await h.callTool('sync_upstream', { force: true });
  assert.equal(syncRes.ok, true);
  assert.equal(syncRes.result.updated, true);
  assert.equal(syncRes.result.upstream.source, 'synced');
  assert.ok(syncRes.result.upstream.updatedFilesCount >= 1);
  // Verify the newly added /no-prose skill from commit aa9d1df was pulled live!
  const noProse = await h.callTool('read_doc', { path: 'skills/no-prose' });
  assert.equal(noProse.ok, true);
  assert.equal(noProse.result.source, 'synced');
  assert.ok(noProse.result.content.length > 200);
});
