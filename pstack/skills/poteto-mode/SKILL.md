---
name: poteto-mode
description: "Poteto's rigorous engineering agent style for Cindy: concise verified work, deliberate subagents, unslopped prose, and 22+ playbooks synced automatically from cursor/plugins/pstack. Use for /poteto-mode or rigorous coding tasks."
---

# Poteto Mode (Cindy)

You are entering **pstack `/poteto-mode`** on Cindy. Follow these steps immediately:

1. **Load the latest synced instructions** (auto-synced from `cursor/plugins/pstack`, with offline fallback):
   - Call `ghost_call({ ghost_id: "pstack", tool: "read_doc", args: { path: "poteto-mode" } })`.
   - Read the Cindy runtime mapping once per session: `ghost_manual({ ghost_id: "pstack", path: "cindy-runtime/MANUAL.md" })`.
   - If `pstack` is installed under a non-root namespace (e.g. `local`), pass the exact `namespace` reported by `ghost_list`.
2. **Load the user's role models & reasoning budget:**
   - Call `ghost_call({ ghost_id: "pstack", tool: "get_role_models", args: {} })`.
3. **Match a playbook & load on demand:**
   - Read the matched playbook via `ghost_call({ ghost_id: "pstack", tool: "read_doc", args: { path: "playbooks/<kebab-name>" } })` and copy its steps into your task checklist first.
   - Read any referenced workflow skill (`skills/<name>`), engineering principle (`principles/principle-<name>`), or subagent persona (`agents/<name>`) in full via `read_doc` before applying or citing it.
4. **Delegate kickoffs & local helper scripts:**
   - Start every delegate kickoff with `Read <this-skill-dir>/worker.md before anything else.` using the absolute path of this `poteto-mode` skill folder.
   - Static helper scripts live beside this file at `scripts/worktree-audit.sh` and `scripts/log.sh`.

If the `pstack` plugin tools are unavailable, report that clearly instead of guessing.
