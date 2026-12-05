const ROLE_KEYS = [
  'code',
  'prose_and_judgment',
  'swarm_workers',
  'arena_runners',
  'arena_cross_judge',
  'interrogate_reviewers',
];

const DEFAULT_CONFIG = {
  budget: 'large',
  roles: {
    code: null,
    prose_and_judgment: null,
    swarm_workers: null,
    arena_runners: [],
    arena_cross_judge: [],
    interrogate_reviewers: [],
  },
};

const VALID_BUDGETS = new Set(['large', 'medium', 'small']);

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

function normalizeConfig(raw) {
  const input = raw && typeof raw === 'object' ? raw : {};
  const budget = VALID_BUDGETS.has(input.budget) ? input.budget : DEFAULT_CONFIG.budget;
  const rawRoles = input.roles && typeof input.roles === 'object' ? input.roles : {};
  const panelKeys = new Set(['arena_runners', 'arena_cross_judge', 'interrogate_reviewers']);
  const roles = {};
  for (const key of ROLE_KEYS) {
    if (panelKeys.has(key)) {
      const list = Array.isArray(rawRoles[key]) ? rawRoles[key].map(normalizeRoute).filter(Boolean) : [];
      roles[key] = list;
    } else {
      roles[key] = normalizeRoute(rawRoles[key]);
    }
  }
  return { budget, roles };
}

async function readKvConfig() {
  try {
    const res = await fetch('/kv');
    if (!res.ok) return normalizeConfig({});
    const data = await res.json();
    return normalizeConfig(data);
  } catch {
    return normalizeConfig({});
  }
}

async function readCatalog() {
  try {
    const res = await fetch('/catalog.json');
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

cindy.onHostMessage(async function (msg) {
  if (!msg || typeof msg !== 'object') return;

  if (msg.type === 'host-context-changed') {
    try {
      new BroadcastChannel('cindy-pstack').postMessage({
        type: 'host-context-changed',
        context: msg.context ?? null,
      });
    } catch {
      // ignore if BroadcastChannel unavailable
    }
    return;
  }

  if (msg.type !== 'tool-call') return;

  try {
    if (msg.tool === 'get_role_models') {
      const config = await readKvConfig();
      const hasCustomRoutes = ROLE_KEYS.some((key) => {
        const value = config.roles[key];
        return Array.isArray(value) ? value.length > 0 : value !== null;
      });
      cindy.send({
        type: 'tool-result',
        callId: msg.callId,
        ok: true,
        result: {
          budget: config.budget,
          hasCustomRoutes,
          roles: config.roles,
          guidance: hasCustomRoutes
            ? 'Use each configured role route when spawning delegates. For any null or empty role, inherit the parent session model.'
            : 'No custom per-role overrides saved yet. Inherit the parent session model (or ask the user to configure models in Cindy -> Plugins -> pstack -> Settings).',
        },
      });
      return;
    }

    if (msg.tool === 'list_catalog') {
      const catalog = await readCatalog();
      if (!catalog) {
        cindy.send({
          type: 'tool-result',
          callId: msg.callId,
          ok: false,
          errorCode: 'CATALOG_UNAVAILABLE',
          message: 'Could not read catalog.json from the pstack package. Reinstall or update the plugin.',
        });
        return;
      }
      const category = typeof msg.args?.category === 'string' ? msg.args.category : 'all';
      const payload = {
        upstream: catalog.upstream,
        bundledSkills: catalog.bundledSkills,
        counts: {
          playbooks: catalog.playbooks.length,
          skills: catalog.skills.length,
          principles: catalog.principles.length,
          guide: catalog.guide.length,
        },
        usage: 'Read any entry with ghost_manual({ ghost_id: "pstack", path: "<manualPath>" }).',
      };
      if (category === 'all' || category === 'playbooks') payload.playbooks = catalog.playbooks;
      if (category === 'all' || category === 'skills') payload.skills = catalog.skills;
      if (category === 'all' || category === 'principles') payload.principles = catalog.principles;
      if (category === 'all' || category === 'guide') payload.guide = catalog.guide;

      cindy.send({
        type: 'tool-result',
        callId: msg.callId,
        ok: true,
        result: payload,
      });
      return;
    }

    cindy.send({
      type: 'tool-result',
      callId: msg.callId,
      ok: false,
      errorCode: 'UNKNOWN_TOOL',
      message: `Unknown tool "${msg.tool}". Available tools: get_role_models, list_catalog.`,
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
