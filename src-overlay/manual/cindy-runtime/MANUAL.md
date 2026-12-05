# pstack on Cindy — Runtime Mapping

This plugin distills Lauren Tan's [`pstack`](https://github.com/cursor/plugins/tree/main/pstack) for Cindy so it works cleanly across Claude Code, Codex, Pi, and Antigravity sessions managed by Cindy.

Upstream skill prose is kept as close to original as possible to preserve zero-drift automatic updates. Whenever an upstream skill or playbook mentions a Cursor primitive, apply the mapping below.

## 1. Reading Playbooks, Skills, Principles, and Guide Pages

Instead of looking for sibling directories under `../<name>/SKILL.md` or `~/.cursor/plugins/`, read everything on demand with `ghost_manual`:

- **Playbooks (22+):** `ghost_manual({ ghost_id: "pstack", path: "playbooks/MANUAL.md" })` then `ghost_manual({ ghost_id: "pstack", path: "playbooks/<kebab-name>.md" })`
- **Workflow skills:** `ghost_manual({ ghost_id: "pstack", path: "skills/MANUAL.md" })` then `ghost_manual({ ghost_id: "pstack", path: "skills/<name>.md" })`
- **Principles (24+):** `ghost_manual({ ghost_id: "pstack", path: "principles/MANUAL.md" })` then `ghost_manual({ ghost_id: "pstack", path: "principles/principle-<name>.md" })`
- **Subagent prompts:** `ghost_manual({ ghost_id: "pstack", path: "skills/agents/poteto-agent.md" })` and `ghost_manual({ ghost_id: "pstack", path: "skills/agents/comment-sicko.md" })`
- **Guide pages:** `ghost_manual({ ghost_id: "pstack", path: "guide/MANUAL.md" })`
- **Catalog & upstream sync metadata:** `ghost_call({ ghost_id: "pstack", tool: "list_catalog", args: {} })`

Note: If you installed `pstack` from a local/custom namespace, pass the exact `namespace` shown by `ghost_list` when calling `ghost_manual` or `ghost_call`.

## 2. Role Models & Reasoning Budget (Replaces `/setup-pstack`)

Do **not** look for or write `~/.cursor/rules/pstack-models.mdc`.

Call:

```json
ghost_call({ "ghost_id": "pstack", "tool": "get_role_models", "args": {} })
```

Users configure per-role models and reasoning budget directly in **Cindy → Plugins → pstack → Settings** using Cindy's native model picker (`pickModel`, including connected providers, reasoning efforts, Fast mode, Smart Routing, and remote routes).

- When a role route is `null` or `"inherit-parent"`, omit the model override and run on the current session's model.
- When a role route specifies a model/effort that the current harness's subagent API cannot set verbatim, pick the closest supported tier (`pro` / `inherit` / `flash` or equivalent model slug) and report the fallback in one line.
- Never invent or force Cursor-specific slugs if the active Cindy harness rejects them.

## 3. Cursor Primitive -> Cindy Equivalent

| Upstream pstack / Cursor concept | Cindy equivalent |
| --- | --- |
| `Task` tool / `poteto-agent` / `generalPurpose` | Active harness's native subagent tool (`invoke_subagent`, Claude Code `Agent`, Codex subagent, or `cindy_orca` workers for multi-worker teams). Start every delegate kickoff with `Read <poteto-mode-dir>/worker.md before anything else.` and tell delegates to read `ghost_manual({ ghost_id: "pstack", path: "..." })` for referenced principles/skills. |
| `todolist` / `TodoWrite` | Active harness's checklist tool (`update_steps`, `TodoWrite`, etc.). Copy playbook steps into it before starting work. |
| `AskQuestion` | Native structured question tool (`ask_question` / `AskUserQuestion`) when available, otherwise concise numbered options in plain text. |
| `babysit` / `watch-pr` / Cursor `/autopilot` | Prefer Cindy's `cindy-github` plugin `pr_card` (native PR card + automatic CI & review follow-up) and `cindy_scheduler` for recurring checks. Never spin a shell `sleep` loop. |
| `control-ui` (`cursor-team-kit`) | Cindy's `cindy_browser`, `cindy_computer`, or `baguette-simulator` (for iOS/Android simulators and real devices). |
| `control-cli` (`cursor-team-kit`) | Direct shell commands / PTY / `cindy_exec` Bash in the workspace. |
| `/deslop` (`cursor-team-kit`) | Apply `skills/unslop.md` + `skills/no-comments.md` + `skills/agents/comment-sicko.md` on the diff against base branch before committing. |
| `/create-skill` (Cursor built-in) | Cindy's built-in `cindy-skill-creator` skill or project `.agents/skills/<name>/SKILL.md`. |
| `.cursor/skills/` / `~/.cursor/skills/` | Project `.agents/skills/` (or `.claude/skills/` when repo uses Claude convention). |
| `.cursor/worktrees/` | Git worktrees managed by `git worktree list` (and Cindy worktrees). Use `scripts/worktree-audit.sh` inside the `poteto-mode` skill directory. |
| Cursor Bugbot / Cursor Automations (`benny`) | If the repo uses GitHub review bots, triage their comments via `playbooks/babysit.md` and `playbooks/references/bugbot-triage.md`; skip Cursor-cloud-only automation steps with a one-line note. |

## 4. Bundled Runnable Scripts

The `poteto-mode` skill directory ships executable upstream scripts directly beside `SKILL.md`:

- `scripts/worktree-audit.sh` — audits git worktrees for cleanup (`playbooks/worktree-cleanup.md`)
- `scripts/log.sh` — appends timestamped decision/run rows for `skills/show-me-your-work.md`

For long-lived scheduled commands, resolve `realpath` of the `poteto-mode` skill directory first so Cindy rewrites it to the version-stable `/agent-skills/skills/` path.
