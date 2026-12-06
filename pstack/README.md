# pstack for Cindy

Lauren Tan's ([`@poteto`](https://x.com/poteto)) [`cursor/plugins/pstack`](https://github.com/cursor/plugins/tree/main/pstack) (MIT License), natively adapted for Cindy with bundled offline docs and automatic zero-token upstream Markdown sync.

> *"If you want to go fast, go deep first. pstack helps you write less, but higher quality code."*

## Out of the Box

1. **Start rigorous tasks with `/poteto-mode`**: State your goal and how to verify it. `/poteto-mode` loads the latest instructions, picks the matching playbook, pulls in needed workflow skills and engineering principles on demand, and verifies before shipping.
2. **Need help picking a skill?** Run `/pstack-help` with a question.
3. **Configure role models (optional)**: Open **Settings** on this plugin page to choose your reasoning budget and per-role Cindy models using Cindy's native model picker (supports Smart Routing, reasoning efforts, Fast mode, and remote devices). Leave any role unset to inherit the current task's model.

## Automatic Upstream Sync (Zero Token, Markdown Only)

- Ships with a complete offline snapshot so everything works immediately without internet access.
- Every 6 hours (or via **Check updates** in Settings), the plugin checks `cursor/plugins/pstack` using public read-only HTTPS (`raw.githubusercontent.com` / `api.github.com`, no GitHub token required).
- Only plain `.md` documentation files and `plugin.json` are synced into the plugin's private cache; no remote scripts are ever downloaded or executed.
- If offline or rate-limited, the plugin silently keeps using the local cache or bundled snapshot.
