# Cursor-style development in Kernel Axiom

Axiom is a desktop assistant, not yet a complete editor. Keep Windows PC
Command separate from coding modes; neither Ask nor Plan needs desktop-control
permission. Use an existing locally configured model for a no-subscription
workflow; hosted provider terms and availability vary.

## This change: Ask and Plan

Open the composer and select **Ask** for an explanation or **Plan** for a
proposal. On Windows, first choose a workspace in **PC setup**. Axiom requests
approval before sharing a directory listing or file text with the configured
model. These modes cannot write, run commands, control the PC, or access the
web. In a browser they can respond to pasted/attached context but cannot read
local folders. Each request is self-contained; paste the relevant context
again for a follow-up. Demo mode cannot run these modes.

**Agent** retains the existing action workflow and separate approvals. A plan
is a chat response; switching to Agent does not auto-apply it.

## Cursor benchmark and remaining work

- [Plan Mode](https://cursor.com/blog/plan-mode): editable plans, clarification,
  references that jump to source, saving a plan, and deliberate handoff to
  execution. This change adds read-only planning, not this whole workflow.
- [Coding with agents](https://cursor.com/blog/agent-best-practices):
  project-aware search/indexing, file references, project rules and skills,
  multi-file review/apply, verification, checkpoints, Git/PR workflows,
  isolation for parallel/background jobs, deployment and integrations.
- Editor fundamentals: project tree, tabs, editor buffers and inline diff,
  Tab completion and inline edits, language-server navigation/refactors,
  debugger, terminal, extensions, keybindings, and accessibility.
- Keep hosted/background work optional and unverified until tested.
  Do not treat approval as an OS sandbox.

Next milestone: a selected-file editor with a diff the user can approve and
undo, then verify it in a disposable Windows test project before rolling it out.
