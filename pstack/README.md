# pstack for Cindy

Distilled from Lauren Tan's ([`@poteto`](https://x.com/poteto)) [`cursor/plugins/pstack`](https://github.com/cursor/plugins/tree/main/pstack) (MIT License) and kept automatically in sync with upstream.

> *"If you want to go fast, go deep first. pstack helps you write less, but higher quality code."*

## How to Use

1. **Start rigorous tasks with `/poteto-mode`**: Describe your goal and how to verify it. `/poteto-mode` picks the right playbook, loads only the needed skills and principles on demand via Cindy manuals, and verifies before shipping.
2. **Need help picking a skill?** Run `/pstack-help` with a question.
3. **Configure role models (optional)**: Open **Settings** on this plugin page to choose your reasoning budget and per-role Cindy models (supports Smart Routing, reasoning efforts, Fast mode, and remote devices). Leave any role unset to inherit the current task's model.

## What's Inside

- **2 Bundled Slash Skills**: `/poteto-mode` (with `worker.md` and runnable scripts `worktree-audit.sh` & `log.sh`) and `/pstack-help`.
- **5 On-Demand Manual Units**:
  - `cindy-runtime` — Cursor-to-Cindy primitive mapping (subagents, `cindy-github` PR cards, `cindy_scheduler`, `cindy_browser`, `baguette-simulator`)
  - `playbooks` — 22+ engineering playbooks (`bug-fix`, `feature`, `refactoring`, `perf-issue`, `shipping`, `babysit`, `autonomous-run`, etc.)
  - `skills` — 30+ standalone and composable skills (`architect`, `arena`, `swarm`, `interrogate`, `how`, `why`, `tdd`, `unslop`, `statechart`, `show-me-your-work`, etc.)
  - `principles` — 24 engineering principles (`laziness-protocol`, `attack-the-premise`, `prove-it-works`, etc.)
  - `guide` — 10-part official pstack guide
- **Zero Extra Permissions**: No network, filesystem, or Node worker permissions required—so every upstream sync silently auto-updates in Cindy.
