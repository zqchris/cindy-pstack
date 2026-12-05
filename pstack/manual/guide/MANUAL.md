# pstack Official Guide

Read any chapter with `ghost_manual({ ghost_id: "pstack", path: "guide/<chapter>.md" })`.

- `01-setup`: `ghost_manual({ ghost_id: "pstack", path: "guide/01-setup.md" })`
- `02-poteto-mode`: `ghost_manual({ ghost_id: "pstack", path: "guide/02-poteto-mode.md" })`
- `03-understand`: `ghost_manual({ ghost_id: "pstack", path: "guide/03-understand.md" })`
- `04-design`: `ghost_manual({ ghost_id: "pstack", path: "guide/04-design.md" })`
- `05-build-and-clean`: `ghost_manual({ ghost_id: "pstack", path: "guide/05-build-and-clean.md" })`
- `06-verify-and-ship`: `ghost_manual({ ghost_id: "pstack", path: "guide/06-verify-and-ship.md" })`
- `07-overnight`: `ghost_manual({ ghost_id: "pstack", path: "guide/07-overnight.md" })`
- `08-principles`: `ghost_manual({ ghost_id: "pstack", path: "guide/08-principles.md" })`
- `09-make-it-yours`: `ghost_manual({ ghost_id: "pstack", path: "guide/09-make-it-yours.md" })`
- `10-recipes-and-pitfalls`: `ghost_manual({ ghost_id: "pstack", path: "guide/10-recipes-and-pitfalls.md" })`

---

# The pstack guide

pstack works best when you stop micromanaging the agent. You describe what you want and how you'll know it's done. `/poteto-mode` picks the playbook, runs the other skills as the steps need them, and shows you the evidence. This guide teaches that habit with realistic prompts.

Here's what you'll learn:

1. [Set up pstack](./01-setup.md). Install the plugin and pick your models.
2. [Route work through `/poteto-mode`](./02-poteto-mode.md). Give it a goal and watch it pick a playbook.
3. [Understand the code](./03-understand.md). A read-only investigation, then `/how`, `/why`, `/teach`, and `/recall` before you edit anything.
4. [Design the change](./04-design.md). `/architect`, `/arena`, `/swarm`, `/interrogate`, prototypes, and plans before code locks in a shape.
5. [Build and clean the change](./05-build-and-clean.md). The build playbooks, `/tdd`, `/unslop`, and `/no-comments`.
6. [Verify and ship](./06-verify-and-ship.md). Prove behavior on the real app, formally verify what tests rarely reach, vet numbers with `/benchmark-checklist`, then open a focused PR and drive it to merged.
7. [Run work while you sleep](./07-overnight.md). Trust before loops, an overnight contract, a decision log you can audit, and Projects and automations that scale past one agent.
8. [Steer with principle names](./08-principles.md). The 24 names that redirect an agent mid-task.
9. [Make it yours](./09-make-it-yours.md). Your own mode, `/correct` for repeated mistakes, and how to test a skill change.
10. [Recipes and pitfalls](./10-recipes-and-pitfalls.md). Prompts to copy and mistakes to skip.

Read the pages in order the first time. After that, each page stands alone.

When you're stuck, or can't tell which skill fits, type [`/pstack-help`](../../skills/poteto-help/SKILL.md) with your question:

```text
/poteto-help which skill should i use to review this branch?
```

It answers, hands you a prompt to send, and links the skill or guide page the answer came from. It doesn't start the work, because a pstack run spends real tokens, so you send the prompt when you're ready. It runs only when you type it.

## If you only remember one thing

Give the agent a goal and a way to check it, in your own words:

```text
/poteto-mode the export writes duplicate rows when a retry lands mid-run. repro first, then fix and verify.
```

You don't need to name a playbook or list skills. "repro first" and a checkable outcome are all the routing signal `/poteto-mode` needs. It matches the Bug fix playbook, copies the steps into a todo list, and calls the right skills as each step fires.

Next: [Set up pstack](./01-setup.md).

