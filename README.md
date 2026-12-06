# cindy-pstack

Cindy-native plugin for Lauren Tan's ([`@poteto`](https://x.com/poteto)) [`cursor/plugins/pstack`](https://github.com/cursor/plugins/tree/main/pstack) (MIT License) — out of the box, zero-token, and automatically synced with official upstream Markdown docs.

## Features

- **Out of the Box**: Works immediately offline using a complete bundled snapshot of `cursor/plugins/pstack`.
- **Automatic Upstream Sync (Zero Token, Markdown Only)**: Every 6 hours (or via **Check updates** in Settings), the plugin probes `raw.githubusercontent.com/cursor/plugins/main/pstack/plugin.json` (zero GitHub API quota) and incrementally syncs changed `.md` files from `cursor/plugins/pstack` into Cindy's isolated plugin cache (`root:'data'`). No remote scripts are ever downloaded or executed.
- **2 Evergreen Slash Skills**: `/poteto-mode` and `/pstack-help` always load the latest synced instructions, 22+ playbooks, 33+ workflow skills, 24 principles, subagent personas, and 10 guide chapters via `read_doc`.
- **Native Cindy Model Picker Settings**: Configure reasoning budget and per-role Cindy models directly in **Plugins → pstack → Settings**.

## Local Development

```bash
npm run build   # Rebuild pstack/ offline snapshot from pinned cursor/plugins/pstack SHA
npm test        # Run Cindy plugin contract & denylist tests
npm run sync    # Check upstream and refresh bundled snapshot
```
