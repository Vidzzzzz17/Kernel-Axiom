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
- **Model providers:** `modelClient.ts` handles the provider protocol. Provider settings remain swappable; hosted gateway credentials stay server-side.
- **Local data:** Dexie stores tasks, messages, memory notes, and settings in IndexedDB.
- **Secrets:** the bridge uses Electron `safeStorage` on desktop and memory-only storage in a regular browser session.
- **Desktop capabilities:** the preload exposes a narrow API. The Electron main process validates IPC senders and owns filesystem, process, and computer-control operations.
- **Agent runtime policy:** `agent-capabilities.ts` declares each model-facing tool's domain, risk class, approval requirement, and environment prerequisites. The runtime filters advertised tools and independently rejects unknown or unavailable calls before dispatch. Model-generated plans are bounded and validated before tools can execute. Each plan step has an explicit pending/running/done/failed lifecycle, must run in order, and can be retried at most three times. A successful computer input blocks other tools until a fresh inspection is completed.
- **Local execution trace:** run start/end/cancellation, status changes, plan steps, and approval decisions are persisted in IndexedDB. Approval previews and workspace/screen contents are deliberately excluded from the trace. Trace records are included in local export/import and cleared with chat history.
- **Computer policy:** an enabled session maintains a short-lived observation. A non-inspection action must consume the matching observation. Stop/revocation invalidates the session generation.
- **Workspace:** file APIs resolve paths against a selected folder and check real paths to reject escapes through links.

## Current computer interaction

The current implementation is Windows-only and uses Windows accessibility information through a native helper. It can inspect exposed controls and perform approved click, text-entry, keyboard, and scroll actions. The agent reinspects after actions to check outcomes.

This is not a continuous screen-video pipeline, visual grounding model, or multi-machine runtime. Some apps do not expose usable accessibility information.

## Target architecture

The intended evolution is a Windows-first desktop agent with cross-platform boundaries designed from the start:

1. **Perception:** gather only the screen, accessibility, and application context needed for the current task. Clearly label uncertain observations.
2. **Planner:** turn the user's request into a bounded, inspectable task plan.
3. **Executors:** use narrowly scoped computer, browser, and workspace adapters. Each adapter declares its capabilities and permission requirements.
4. **Policy and approval:** enforce permissions outside the model. Require fresh user approval for consequential actions and keep cancellation/revocation independent of the planner.
5. **Assessor:** verify outcomes using new observations and report partial failures rather than claiming success. The current implementation enforces a fresh accessibility inspection after each computer input; richer visual and semantic assessment remains future work.
6. **Event history:** retain a local, inspectable record of plans, approvals, actions, and results, with controls to clear it.

The Phase 2 increment separates bounded plan validation/transitions (`agent-planner.ts`), ordered execution-state transitions (`agent-runtime.ts`), deterministic evidence provenance checks (`agent-assessment.ts`), tool capability declarations (`agent-capabilities.ts`), and the policy/idempotency execution boundary (`agent-execution-adapter.ts`). The execution adapter re-checks the trusted capability manifest and plan/computer state immediately before dispatch, then applies the durable at-most-once wrapper before invoking the concrete tool implementation. Web fetching and search now run through `agent-web-adapter.ts`, which owns same-origin service requests, response/error handling, and cancellation propagation. Device and memory actions are also separated behind injected adapters. `agent-grants.ts` provides expiring, single-use grants scoped to the owning task and resource; approved computer, device, memory, and workspace-write paths consume these grants before dispatch. Workspace and saved-note I/O now run through `agent-workspace-adapter.ts`; it receives trusted workspace/database functions as dependencies and does not own approval or idempotency. Computer actions now run through `agent-computer-adapter.ts`, which owns the per-run inspect-then-act protocol, per-action approval, pre/post-approval session checks, and one-use local snapshot tracking. Electron's native `ComputerSession` remains authoritative for snapshot expiry/consumption, target validation, and generation-based revocation. Device actions now run through `agent-device-adapter.ts`, which owns URL validation, approval sequencing, clipboard/share/notification dispatch, and cancellation. Memory context and approved writes now run through `agent-memory-adapter.ts`; it sanitizes note keys, filters context to memory-prefixed notes, and keeps approval before persistence. Side-effect claims are reserved with a transaction that checks unresolved run state and inserts the pending record atomically. Evidence checks remain deterministic provenance checks rather than independent semantic assessment. This is not yet a full planner/executor/independent semantic-assessor architecture, and it does not grant unrestricted autonomous access. Executors must remain subject to the same policy layer, and untrusted screen/page content must never grant new permissions.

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

The plan lifecycle is explicit: a bounded plan is validated before tools are exposed, one step must be marked running before tools may execute, and each step must be completed or failed through a separate transition. Local traces retain run, status, step, and approval-decision metadata; they intentionally omit approval previews and user workspace contents.

