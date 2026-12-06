const COPY = {
  en: {
    metaTitle: 'pstack · Official Sync',
    metaSub: (m) =>
      `${m.counts.playbooks} playbooks · ${m.counts.skills} skills · ${m.counts.principles} principles · cursor/plugins @ ${m.shortSha}`,
    metaSync: (m) => {
      const src = m.source === 'synced' ? 'Live-synced' : 'Bundled snapshot';
      const ts = m.lastCheckedAt ? new Date(m.lastCheckedAt).toLocaleString() : '—';
      return `${src} · Auto-checks every 6h (no token) · Last checked: ${ts}`;
    },
    syncBtn: 'Check updates',
    syncing: 'Checking cursor/plugins…',
    syncUpdated: (m) => `Updated to upstream v${m.upstreamVersion} (${m.shortSha}).`,
    syncUpToDate: 'Already up to date with cursor/plugins/pstack.',
    syncError: (msg) => `Check skipped (using local cache): ${msg}`,
    budgetHeading: 'Reasoning Budget',
    budgetHint: 'Default reasoning intensity guidance for pstack delegates.',
    budgets: {
      large: 'Large (xhigh)',
      medium: 'Medium (high)',
      small: 'Small (medium)',
    },
    singleHeading: 'Role Models',
    singleHint: 'Leave unset to inherit the current task model.',
    panelHeading: 'Multi-Model Panels',
    panelHint: 'Optional seats for Arena runners, cross-judges, and Interrogate reviewers.',
    inheritLabel: 'Inherit current task',
    addSeat: '+ Add seat',
    clearBtn: 'Clear',
    resetBtn: 'Reset defaults',
    saving: 'Saving…',
    saved: 'Saved.',
    cancelled: 'Selection cancelled.',
    pickerError: (code) => `Model picker unavailable (${code}).`,
    saveError: 'Failed to save settings.',
    roles: {
      code: ['Code delegates', 'Feature, refactoring, bug-fix, perf, hillclimb'],
      prose_and_judgment: ['Prose & judgment', 'Reviews, technical writing, unslop'],
      swarm_workers: ['Swarm & verification', 'Parallel fan-out workers & checks'],
      arena_runners: ['Arena runners', 'Competing candidates in /poteto-mode arena'],
      arena_cross_judge: ['Arena cross-judge pool', 'Cross-vendor judge preference order'],
      interrogate_reviewers: ['Interrogate reviewers', 'Adversarial design review panel'],
    },
  },
  'zh-CN': {
    metaTitle: 'pstack · 官方自动同步',
    metaSub: (m) =>
      `${m.counts.playbooks} 个剧本 · ${m.counts.skills} 个工作流 · ${m.counts.principles} 条原则 · 官方 ${m.shortSha}`,
    metaSync: (m) => {
      const src = m.source === 'synced' ? '已同步最新' : '内置离线快照';
      const ts = m.lastCheckedAt ? new Date(m.lastCheckedAt).toLocaleString() : '—';
      return `${src} · 每 6 小时自动同步（免 Token）· 上次检查：${ts}`;
    },
    syncBtn: '立即检查更新',
    syncing: '正在检查官方更新…',
    syncUpdated: (m) => `已更新至官方 v${m.upstreamVersion}（${m.shortSha}）`,
    syncUpToDate: '已是官方最新版本',
    syncError: (msg) => `检查失败，继续使用本地缓存：${msg}`,
    budgetHeading: '推理预算',
    budgetHint: '设置 pstack 子代理默认的推理深度档位。',
    budgets: {
      large: '高预算 (xhigh)',
      medium: '中预算 (high)',
      small: '省流 (medium)',
    },
    singleHeading: '角色模型',
    singleHint: '未设置时自动跟随当前任务所用模型。',
    panelHeading: '多模型评审席位',
    panelHint: '可选配置 Arena 竞速、交叉裁判与 Interrogate 评审的多模型席位。',
    inheritLabel: '跟随当前任务',
    addSeat: '+ 添加席位',
    clearBtn: '清除',
    resetBtn: '恢复默认',
    saving: '保存中…',
    saved: '已保存',
    cancelled: '已取消选择',
    pickerError: (code) => `无法打开模型选择器（${code}）`,
    saveError: '保存失败，请重试',
    roles: {
      code: ['编码子代理', 'Feature / Refactor / Bug-fix / 性能优化'],
      prose_and_judgment: ['评审与写作', '代码判断、技术文档与去 AI 味'],
      swarm_workers: ['并发与验证', 'Swarm 并发工作节点与验证任务'],
      arena_runners: ['Arena 竞速席位', '多方案并行实现时的候选模型列表'],
      arena_cross_judge: ['Arena 交叉裁判池', '优先选用异厂商模型担任裁判'],
      interrogate_reviewers: ['Interrogate 评审团', '方案拷问与对抗评审席位'],
    },
  },
};

const SINGLE_ROLE_KEYS = ['code', 'prose_and_judgment', 'swarm_workers'];
const PANEL_ROLE_KEYS = ['arena_runners', 'arena_cross_judge', 'interrogate_reviewers'];

let locale = 'en';
let syncMeta = null;
let pendingSyncRequestId = null;
let state = {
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

const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('cindy-pstack') : null;

function t() {
  return COPY[locale] ?? COPY.en;
}

function resolveLocale(raw) {
  if (typeof raw !== 'string') return 'en';
  if (raw.startsWith('zh')) return 'zh-CN';
  return 'en';
}

function formatRoute(route) {
  if (!route || !route.model) return t().inheritLabel;
  const parts = [route.model];
  if (route.effort) parts.push(route.effort);
  if (route.fastMode) parts.push('fast');
  return parts.join(' · ');
}

function setStatus(text) {
  document.getElementById('status').textContent = text;
}

async function persist() {
  setStatus(t().saving);
  try {
    const payload = { ...state, ...(syncMeta ? { syncMeta } : {}) };
    const res = await fetch('/kv', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    setStatus(t().saved);
    channel?.postMessage({ type: 'settings-changed' });
  } catch {
    setStatus(t().saveError);
  }
}

async function openPicker(anchorEl, initial, allowClear) {
  const c = t();
  if (typeof window.cindyUI?.pickModel === 'function') {
    const { x, y, width, height } = anchorEl.getBoundingClientRect();
    const opts = {
      anchor: { x, y, width, height },
      allowRemote: true,
      ...(initial ? { initial } : {}),
    };
    if (allowClear && window.cindyUI.supportsClearOption) {
      opts.clearOption = { label: c.inheritLabel, selected: !initial };
    }
    return await window.cindyUI.pickModel(opts);
  }
  const res = await fetch('/model-picker', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ allowRemote: true, ...(initial ? { initial } : {}) }),
  });
  if (!res.ok) return { ok: false, errorCode: `HTTP_${res.status}` };
  return await res.json();
}

function render() {
  const c = t();
  document.documentElement.lang = locale;
  document.getElementById('meta-title').textContent = c.metaTitle;
  document.getElementById('sync-btn').textContent = c.syncBtn;
  document.getElementById('budget-heading').textContent = c.budgetHeading;
  document.getElementById('budget-hint').textContent = c.budgetHint;
  document.getElementById('single-roles-heading').textContent = c.singleHeading;
  document.getElementById('single-roles-hint').textContent = c.singleHint;
  document.getElementById('panel-roles-heading').textContent = c.panelHeading;
  document.getElementById('panel-roles-hint').textContent = c.panelHint;
  document.getElementById('reset-btn').textContent = c.resetBtn;

  if (syncMeta) {
    document.getElementById('meta-version').textContent = `v${syncMeta.upstreamVersion}`;
    document.getElementById('meta-sub').textContent = c.metaSub(syncMeta);
    document.getElementById('meta-sync').textContent = c.metaSync(syncMeta);
  }

  for (const btn of document.querySelectorAll('#budget-group .seg-btn')) {
    const key = btn.dataset.budget;
    btn.textContent = c.budgets[key];
    btn.setAttribute('aria-pressed', String(state.budget === key));
  }

  const singleHost = document.getElementById('single-roles');
  singleHost.replaceChildren();
  for (const key of SINGLE_ROLE_KEYS) {
    const [label, desc] = c.roles[key];
    const current = state.roles[key];

    const row = document.createElement('div');
    row.className = 'role-row';

    const info = document.createElement('div');
    info.className = 'role-info';
    const titleEl = document.createElement('div');
    titleEl.className = 'role-label';
    titleEl.textContent = label;
    const descEl = document.createElement('div');
    descEl.className = 'role-desc';
    descEl.textContent = desc;
    info.append(titleEl, descEl);

    const actions = document.createElement('div');
    actions.className = 'role-actions';

    const pickBtn = document.createElement('button');
    pickBtn.type = 'button';
    pickBtn.className = 'btn';
    pickBtn.textContent = current ? formatRoute(current) : c.inheritLabel;
    pickBtn.addEventListener('click', async () => {
      pickBtn.disabled = true;
      try {
        const result = await openPicker(pickBtn, current, true);
        if (!result.ok) {
          setStatus(result.errorCode === 'CANCELLED' ? c.cancelled : c.pickerError(result.errorCode || 'ERR'));
          return;
        }
        state.roles[key] = result.cleared ? null : result.route;
        render();
        await persist();
      } finally {
        pickBtn.disabled = false;
      }
    });
    actions.append(pickBtn);

    if (current) {
      const clearBtn = document.createElement('button');
      clearBtn.type = 'button';
      clearBtn.className = 'btn btn-ghost';
      clearBtn.textContent = c.clearBtn;
      clearBtn.addEventListener('click', async () => {
        state.roles[key] = null;
        render();
        await persist();
      });
      actions.append(clearBtn);
    }

    row.append(info, actions);
    singleHost.append(row);
  }

  const panelHost = document.getElementById('panel-roles');
  panelHost.replaceChildren();
  for (const key of PANEL_ROLE_KEYS) {
    const [label, desc] = c.roles[key];
    const list = Array.isArray(state.roles[key]) ? state.roles[key] : [];

    const row = document.createElement('div');
    row.className = 'role-row';

    const info = document.createElement('div');
    info.className = 'role-info';
    const titleEl = document.createElement('div');
    titleEl.className = 'role-label';
    titleEl.textContent = label;
    const descEl = document.createElement('div');
    descEl.className = 'role-desc';
    descEl.textContent = desc;
    info.append(titleEl, descEl);

    const actions = document.createElement('div');
    actions.className = 'role-actions';

    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'btn';
    addBtn.textContent = c.addSeat;
    addBtn.addEventListener('click', async () => {
      addBtn.disabled = true;
      try {
        const result = await openPicker(addBtn, null, false);
        if (!result.ok) {
          setStatus(result.errorCode === 'CANCELLED' ? c.cancelled : c.pickerError(result.errorCode || 'ERR'));
          return;
        }
        if (result.route) {
          state.roles[key] = [...list, result.route];
          render();
          await persist();
        }
      } finally {
        addBtn.disabled = false;
      }
    });
    actions.append(addBtn);

    row.append(info, actions);

    if (list.length > 0) {
      const seats = document.createElement('div');
      seats.className = 'panel-seats';
      list.forEach((route, idx) => {
        const chip = document.createElement('span');
        chip.className = 'seat-chip';
        const text = document.createElement('span');
        text.textContent = formatRoute(route);
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'seat-remove';
        del.setAttribute('aria-label', c.clearBtn);
        del.textContent = '×';
        del.addEventListener('click', async () => {
          state.roles[key] = list.filter((_, i) => i !== idx);
          render();
          await persist();
        });
        chip.append(text, del);
        seats.append(chip);
      });
      row.append(seats);
    }

    panelHost.append(row);
  }
}

async function loadHostLocale() {
  try {
    const res = await fetch('/app-context');
    if (res.ok) {
      const data = await res.json();
      locale = resolveLocale(data?.context?.uiLocale ?? data?.context?.locale);
    }
  } catch {
    locale = 'en';
  }
}

async function triggerSyncNow() {
  const btn = document.getElementById('sync-btn');
  const c = t();
  btn.disabled = true;
  setStatus(c.syncing);
  try {
    await fetch('/wake', { method: 'POST' });
    pendingSyncRequestId = String(Date.now());
    channel?.postMessage({ type: 'sync-now', requestId: pendingSyncRequestId });
    setTimeout(() => {
      if (pendingSyncRequestId) {
        pendingSyncRequestId = null;
        btn.disabled = false;
      }
    }, 30000);
  } catch (err) {
    btn.disabled = false;
    setStatus(c.syncError(err instanceof Error ? err.message : 'wake failed'));
  }
}

async function init() {
  await loadHostLocale();

  try {
    const [kvRes, bundleRes] = await Promise.all([fetch('/kv'), fetch('/bundle.json')]);
    if (kvRes.ok) {
      const saved = await kvRes.json();
      if (saved && typeof saved === 'object') {
        if (saved.budget && ['large', 'medium', 'small'].includes(saved.budget)) {
          state.budget = saved.budget;
        }
        if (saved.roles && typeof saved.roles === 'object') {
          for (const k of SINGLE_ROLE_KEYS) state.roles[k] = saved.roles[k] ?? null;
          for (const k of PANEL_ROLE_KEYS) state.roles[k] = Array.isArray(saved.roles[k]) ? saved.roles[k] : [];
        }
        if (saved.syncMeta && typeof saved.syncMeta === 'object') {
          syncMeta = saved.syncMeta;
        }
      }
    }
    if (!syncMeta && bundleRes.ok) {
      const bundle = await bundleRes.json();
      syncMeta = {
        source: 'bundled',
        upstreamVersion: bundle.upstream.upstreamVersion,
        sha: bundle.upstream.sha,
        shortSha: String(bundle.upstream.sha || '').slice(0, 7),
        syncedAt: bundle.upstream.syncedAt,
        lastCheckedAt: bundle.upstream.syncedAt,
        counts: {
          playbooks: bundle.catalog.playbooks.length,
          skills: bundle.catalog.skills.length,
          principles: bundle.catalog.principles.length,
          agents: bundle.catalog.agents.length,
          guide: bundle.catalog.guide.length,
        },
      };
    }
  } catch {
    // keep defaults
  }

  for (const btn of document.querySelectorAll('#budget-group .seg-btn')) {
    btn.addEventListener('click', async () => {
      state.budget = btn.dataset.budget;
      render();
      await persist();
    });
  }

  document.getElementById('sync-btn').addEventListener('click', () => {
    void triggerSyncNow();
  });

  document.getElementById('reset-btn').addEventListener('click', async () => {
    state = {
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
    render();
    await persist();
  });

  if (channel) {
    channel.addEventListener('message', async (ev) => {
      const data = ev?.data;
      if (!data || typeof data !== 'object') return;
      if (data.type === 'host-context-changed') {
        await loadHostLocale();
        render();
      } else if (data.type === 'sync-state' && data.syncMeta) {
        syncMeta = data.syncMeta;
        render();
      } else if (data.type === 'sync-result') {
        if (!pendingSyncRequestId || data.requestId === pendingSyncRequestId) {
          pendingSyncRequestId = null;
          document.getElementById('sync-btn').disabled = false;
          if (data.syncMeta) syncMeta = data.syncMeta;
          render();
          const c = t();
          if (!data.ok && data.error) setStatus(c.syncError(data.error));
          else if (data.updated && data.syncMeta) setStatus(c.syncUpdated(data.syncMeta));
          else setStatus(c.syncUpToDate);
        }
      }
    });
  }

  render();

  try {
    await fetch('/wake', { method: 'POST' });
    channel?.postMessage({ type: 'get-sync-state' });
  } catch {
    // non-fatal
  }
}

void init();
