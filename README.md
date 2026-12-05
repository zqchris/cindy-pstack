# cindy-pstack

Automated Cindy plugin distillation & **Custom Git Marketplace** for Lauren Tan's ([`@poteto`](https://x.com/poteto)) [`cursor/plugins/pstack`](https://github.com/cursor/plugins/tree/main/pstack) (MIT License).

## Install in Cindy (Auto-Updating)

1. Open **Cindy → Plugins → Marketplaces → Add Custom Git Marketplace**.
2. Paste this repository URL:
   ```text
   https://github.com/zqchris/cindy-pstack.git
   ```
3. Install **pstack** from the `pstack for Cindy` marketplace.
4. Optional: Open **Plugins → pstack → Settings** to pick your reasoning budget and per-role Cindy models via Cindy's native model picker.
5. Start any rigorous engineering task with `/poteto-mode <goal and verification criteria>`, or ask `/pstack-help`.

## How Continuous Updates Work

1. **Upstream Tracking (every 6 hours):** `.github/workflows/sync-upstream.yml` checks `cursor/plugins` for new commits touching `pstack/`.
2. **Deterministic Distillation:** `scripts/distill.mjs` compiles upstream skills, playbooks, principles, agent personas, and guides into Cindy's native architecture:
   - **2 Bundled Skills** (`/poteto-mode` with `worker.md` + runnable scripts, and `/pstack-help`) — respects Cindy's 4-skill limit and keeps slash menus clean.
   - **5 On-Demand Manual Units** (`cindy-runtime`, `playbooks`, `skills`, `principles`, `guide`) — zero context bloat, frontmatter stripped, ≤64KB verified.
   - **Native Cindy Settings UI** (`settings.html` + `pickModel` + `/kv`) — replaces Cursor's `~/.cursor/rules/pstack-models.mdc`.
3. **Contract Gate + Silent Cindy Auto-Update:** `tests/contract.test.mjs` enforces Cindy manifest schemas, verbatim skill frontmatter, manual rules, denylist checks, and **zero permission expansion** (`network`/`fs`/`node` absent). Clean syncs push directly to `main`, and Cindy's Custom Git Marketplace reconciler pulls every 30 minutes and **silently auto-updates** the installed plugin. If upstream introduces an unmapped Cursor-only primitive, `main` stays green and an adaptation PR is opened automatically.

## Local Development

```bash
npm run distill   # Re-distill pstack/ from pinned upstream SHA
npm test          # Run Cindy contract + denylist tests
npm run sync      # Check upstream for newer commits and re-distill
```
