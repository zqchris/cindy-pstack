---
name: pstack-help
description: "Guides users through pstack setup in Cindy, /poteto-mode, and picking the right skill, playbook, or principle for a task. Type /pstack-help with a question."
---

# pstack Help (Cindy)

Answer the user's question about pstack without starting unrequested implementation work:

1. Read the latest synced help guide via `ghost_call({ ghost_id: "pstack", tool: "read_doc", args: { path: "pstack-help" } })`.
2. Inspect live available playbooks, workflow skills, principles, guide chapters, and sync status via `ghost_call({ ghost_id: "pstack", tool: "list_catalog", args: {} })`.
3. Check whether the user configured role models via `ghost_call({ ghost_id: "pstack", tool: "get_role_models", args: {} })`. Direct model configuration to **Cindy → Plugins → pstack → Settings**.
4. Read any referenced skill, playbook, or guide chapter via `read_doc` before quoting it.
