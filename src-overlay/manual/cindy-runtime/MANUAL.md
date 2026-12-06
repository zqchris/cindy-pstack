# pstack on Cindy — Runtime Mapping

This plugin natively adapts Lauren Tan's [`pstack`](https://github.com/cursor/plugins/tree/main/pstack) for Cindy (Claude Code, Codex, Pi, and Antigravity sessions managed by Cindy) and automatically syncs upstream Markdown docs from `cursor/plugins/pstack` with zero token required.

## 1. Reading the Latest Synced Docs

Always read pstack instructions, playbooks, workflow skills, principles, agent personas, and guide chapters through the plugin's live-synced `read_doc` tool (automatically backed by the latest synced cache, falling back seamlessly to the bundled offline snapshot):

- **Main orchestrator:** `ghost_call({ ghost_id: "pstack", tool: "read_doc", args: { path: "poteto-mode" } })`
- **Help guide:** `ghost_call({ ghost_id: "pstack", tool: "read_doc", args: { path: "pstack-help" } })`
- **Playbooks (22+):** `ghost_call({ ghost_id: "pstack", tool: "read_doc", args: { path: "playbooks/<kebab-name>" } })`
- **Workflow skills (33+):** `ghost_call({ ghost_id: "pstack", tool: "read_doc", args: { path: "skills/<name>" } })`
- **Principles (24+):** `ghost_call({ ghost_id: "pstack", tool: "read_doc", args: { path: "principles/principle-<name>" } })`
- **Subagent personas:** `ghost_call({ ghost_id: "pstack", tool: "read_doc", args: { path: "agents/poteto-agent" } })` and `agents/comment-sicko`
- **Full index & sync status:** `ghost_call({ ghost_id: "pstack", tool: "list_catalog", args: {} })`
- **Force check upstream now:** `ghost_call({ ghost_id: "pstack", tool: "sync_upstream", args: { force: true } })`

Note: If `pstack` is installed under a non-root namespace (such as `local`), pass the exact `namespace` shown by `ghost_list`.

## 2. Role Models & Reasoning Budget

Do not read or write `~/.cursor/rules/pstack-models.mdc`. Call:

```json
ghost_call({ "ghost_id": "pstack", "tool": "get_role_models", "args": {} })
```

Users configure per-role models and reasoning budget in **Cindy → Plugins → pstack → Settings** via Cindy's native model picker (`pickModel`).

- When a role route is `null` or empty, inherit the parent session's model.
- When a configured slug cannot be passed verbatim to the active harness's subagent API, pick the closest supported tier and note the fallback in one line.

## 3. Cursor Primitive -> Cindy Equivalent

| Upstream pstack / Cursor concept | Cindy equivalent |
| --- | --- |
| `Task` tool / `poteto-agent` / `generalPurpose` | Active harness's native subagent tool (`invoke_subagent`, Claude Code `Agent`, Codex subagent, or `cindy_orca` workers). Start every delegate kickoff with `Read <poteto-mode-dir>/worker.md before anything else.` and instruct delegates to read pstack docs via `read_doc`. |
| `todolist` / `TodoWrite` | Active harness's checklist tool (`update_steps`, `TodoWrite`, etc.). Copy playbook steps into it first. |
| `AskQuestion` | Native structured question tool (`ask_question` / `AskUserQuestion`) when available, otherwise concise numbered options. |
| `babysit` / `watch-pr` / Cursor `/autopilot` | Prefer Cindy's `cindy-github` plugin `pr_card` (native PR card + automatic CI & review follow-up) and `cindy_scheduler` for recurring checks. Never run a shell `sleep` loop. |
| `control-ui` (`cursor-team-kit`) | Cindy's `cindy_browser`, `cindy_computer`, or `baguette-simulator`. |
| `control-cli` (`cursor-team-kit`) | Direct shell commands in the workspace. |
| `/deslop` (`cursor-team-kit`) | Apply `skills/unslop` + `skills/no-comments` + `agents/comment-sicko` over the diff before committing. |
| `/create-skill` (Cursor built-in) | Cindy's `cindy-skill-creator` skill or project `.agents/skills/<name>/SKILL.md`. |
| `.cursor/skills/` / `~/.cursor/skills/` | Project `.agents/skills/` (or `.claude/skills/` if the repo uses it). |
| `.cursor/worktrees/` | Git worktrees from `git worktree list`. Use `scripts/worktree-audit.sh` inside the `poteto-mode` skill directory. |
| Cursor Bugbot / Automations (`benny`) | Triage GitHub review bots via `playbooks/babysit` and `playbooks/references/bugbot-triage`; skip Cursor-cloud-only steps with a one-line note. |

## 4. Static Bundled Scripts

The `poteto-mode` skill directory ships two audited local helper scripts beside `SKILL.md` (static in the package, never fetched remotely):

- `scripts/worktree-audit.sh` — audits git worktrees (`playbooks/worktree-cleanup`)
- `scripts/log.sh` — appends timestamped decision rows (`skills/show-me-your-work`)
