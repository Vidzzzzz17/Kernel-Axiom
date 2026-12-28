# Architecture

This document separates the architecture that exists today from the direction being explored. Planned components are not implemented merely because they appear in the target design.

## Current system

Kernel Axiom is a local-first React application with an Electron desktop shell.

```text
React UI
  └─ runAgent()                         src/lib/kernel/agent.ts
       ├─ model client / provider API   src/lib/kernel/modelClient.ts
       ├─ local persistence            src/lib/kernel/db.ts
       └─ bridge                       src/lib/kernel/bridge.ts
            └─ Electron preload
                 └─ Electron main
                      ├─ computer API + policy
                      ├─ workspace API
                      ├─ credential storage
                      └─ same-origin API proxy
```

### Main boundaries

- **UI and orchestration:** agent work enters through `runAgent()`. The UI supplies cancellation, approval callbacks, and user steering.
- **Task scheduler:** tool-based runs validate one bounded dependency-aware plan, then assign one eligible subtask at a time. Tools are gated to the active subtask; completion requires a result summary and verification note. Failed prerequisites block descendants, while independent tasks may continue.
- **Task journal:** Electron stores bounded plan and subtask lifecycle metadata in an append-only local journal. It excludes prompts and generated response bodies. Startup can flag an interrupted run for review, but it never replays or automatically resumes side effects.
- **Model providers:** `modelClient.ts` handles the provider protocol. Provider settings remain swappable; hosted gateway credentials stay server-side.
- **Local data:** Dexie stores tasks, messages, memory notes, and settings in IndexedDB.
- **Secrets:** the bridge uses Electron `safeStorage` on desktop and memory-only storage in a regular browser session.
- **Desktop capabilities:** the preload exposes a narrow API. The Electron main process validates IPC senders and owns filesystem, process, and computer-control operations.
- **Computer policy:** an enabled session maintains a short-lived observation. A non-inspection action must consume the matching observation. Stop/revocation invalidates the session generation.
- **Workspace:** file APIs resolve paths against a selected folder and check real paths to reject escapes through links.

## Current computer interaction

The current implementation is Windows-only and uses Windows accessibility information through a native helper. It can inspect exposed controls and perform approved click, text-entry, keyboard, and scroll actions. When accessibility is insufficient, it can capture one selected app window after separate approval and send that screenshot to an image-capable configured model. Visual clicks are mapped from screenshot coordinates, bounds-checked, and rejected if a fresh native capture no longer matches the observed image fingerprint. The agent reinspects after actions to check outcomes.

This is a bounded one-shot visual inspection path, not a continuous screen-video pipeline, live desktop stream, multi-agent runtime, or multi-machine controller. A separate always-on-top Windows control panel remains visible while PC control is enabled and can send text steering to the active run or stop PC control. Voice and in-app text steering are also available, but do not create a continuous screen feed. Some apps do not expose usable accessibility information; image-capable model support varies by provider.

## Target architecture

The intended evolution is a Windows-first desktop agent with cross-platform boundaries designed from the start:

1. **Perception:** gather only the screen, accessibility, and application context needed for the current task. Clearly label uncertain observations.
2. **Planner:** turn the user's request into a bounded, inspectable task plan.
3. **Executors:** use narrowly scoped computer, browser, and workspace adapters. Each adapter declares its capabilities and permission requirements.
4. **Policy and approval:** enforce permissions outside the model. Require fresh user approval for consequential actions and keep cancellation/revocation independent of the planner.
5. **Assessor:** verify outcomes using new observations and report partial failures rather than claiming success.
6. **Event history:** retain a local, inspectable record of plans, approvals, actions, and results, with controls to clear it.

A future planner/executor/assessor split should not imply unrestricted autonomous access. Executors must remain subject to the same policy layer, and untrusted screen/page content must never grant new permissions.

## Design constraints

- Local-first storage remains the default.
- No cloud account or sync requirement is introduced without a deliberate product decision.
- Model calls use the configured provider; sensitive data is not sent without a clear product reason and user consent.
- User interruption and stop controls take priority over agent progress.
- External, irreversible, destructive, or identity-bearing actions need stronger confirmation than ordinary navigation.
- OS-specific APIs stay behind adapters rather than leaking into shared UI code.
- Command execution must move into an explicitly isolated runtime before it can be described as sandboxed.

## Related documents

- [Security model](security.md)
- [Roadmap](roadmap.md)
- [Contributing](../CONTRIBUTING.md)
