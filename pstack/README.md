# pstack for Cindy

A Cindy-native edition of **Lauren Tan's ([`@poteto`](https://x.com/poteto))** open-source [`cursor/plugins/pstack`](https://github.com/cursor/plugins/tree/main/pstack) (MIT License) — works out of the box offline and automatically stays in sync with official upstream Markdown updates with zero tokens required.

> *"If you want to go fast, go deep first. pstack helps you write less, but higher quality code."*

---

## Quickstart in 30 Seconds

No setup required after installing. Start any coding chat with either slash command:

### 1. `/poteto-mode` — Rigorous Engineering Mode (Main Entry Point)

Prefix serious engineering tasks (bug fixes, features, refactoring, performance hunts, PRs) with `/poteto-mode`, state your **goal** and **how to verify it**, and let the agent pick the matching playbook, pull in needed skills and principles on demand, and prove the result before replying.

**Copy-paste prompt examples:**

- **Fix a bug**
  > `/poteto-mode` Fix the intermittent 401 during session refresh. Reproduce it first, isolate the root cause, add a failing-then-passing regression test, and show the before/after output.
- **Build a feature**
  > `/poteto-mode` Add an "Export settings as JSON" button to the Settings view. Name the data shape first, ship the smallest clean change, and verify it end-to-end.
- **Refactor cleanly**
  > `/poteto-mode` Simplify duplicate state handling in `src/sync/` without changing behavior. Run the test suite and clean up redundant comments.
- **Adversarial design review**
  > `/poteto-mode` Should we cache in SQLite or a local JSON file? Run an interrogate review and give a grounded recommendation.
- **Multi-candidate bakeoff**
  > `/poteto-mode` Use arena to compare two virtual-scrolling approaches on latency and code simplicity, then keep the winner.

### 2. `/pstack-help` — Interactive Guide & Skill Picker

Not sure which playbook fits, or want help reducing token usage? Ask directly:

- `/pstack-help How should I prompt for a tricky performance regression?`
- `/pstack-help Which pstack skills are best for code review?`
- `/pstack-help How do I lower subagent token cost?`

---

## What's Inside

To keep your slash menu clean and context light, the plugin exposes only **2 slash commands** and loads everything else on demand:

| Category | Count | Highlights |
| --- | --- | --- |
| **Playbooks** | 22+ | `bug-fix`, `feature`, `refactoring`, `perf-issue`, `investigation`, `shipping`, `babysit`, `prototype`, `autonomous-run`, `worktree-cleanup`, `opening-a-pr` |
| **Workflow Skills** | 33+ | `architect`, `arena`, `swarm`, `interrogate`, `tdd`, `unslop`, `no-comments`, `how` / `why`, `statechart`, `show-me-your-work`, `technical-writing` |
| **Engineering Principles** | 24+ | `laziness-protocol`, `attack-the-premise`, `prove-it-works`, `subtract-before-you-add`, `foundational-thinking`, `boundary-discipline` |
| **Personas & Guide** | 2 + 10 | `poteto-agent`, `comment-sicko`, plus the 10-chapter official pstack guide |

You never need to memorize skill names—just start with `/poteto-mode` and describe your goal.

---

## Optional Settings: Role Models & Reasoning Budget

Open **Settings** on this plugin page to customize:

- **Reasoning Budget**: Choose `Large (xhigh)`, `Medium (high)`, or `Small (medium)`.
- **Role Models**: Use Cindy's native model picker for Code delegates, Prose & judgment, Swarm workers, Arena runners, Arena cross-judge pool, and Interrogate reviewers (supports Smart Routing, reasoning efforts, Fast mode, and remote devices).
- **Zero-config default**: Any unset role automatically inherits the current task's model.

---

## Automatic Upstream Sync (Zero Token, Markdown Only)

- **Works offline immediately**: Ships with a complete bundled snapshot of `cursor/plugins/pstack`.
- **Zero-token auto-sync**: Every 6 hours (or via **Check updates** in Settings), the plugin checks [`cursor/plugins/pstack`](https://github.com/cursor/plugins/tree/main/pstack) via public read-only HTTPS (`raw.githubusercontent.com` / `api.github.com`) and incrementally caches changed `.md` files in the plugin's private storage.
- **Strict safety boundary**: Only plain Markdown docs and `plugin.json` are synced—no remote scripts are ever fetched or executed. Offline or rate-limited checks silently fall back to the local cache.

---

## Credits & License

- Original author: Lauren Tan ([`@poteto`](https://x.com/poteto)) — [`cursor/plugins/pstack`](https://github.com/cursor/plugins/tree/main/pstack) (MIT License)
- Cindy edition source: [`zqchris/cindy-pstack`](https://github.com/zqchris/cindy-pstack) (MIT License)
