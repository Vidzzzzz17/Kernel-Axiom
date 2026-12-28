# Security Model and Threat Boundaries

Kernel Axiom is an experimental desktop assistant. It can interact with applications and user-selected files, so its security claims must stay narrower than its ambitions.

## Assets to protect

- Provider API keys and backend credentials.
- Local chats, notes, settings, and workspace files.
- Text visible in other applications.
- User control over clicks, typing, commands, and external side effects.
- Integrity of the desktop app, native helper, and update/release process.

## Trust boundaries

| Boundary | Current control | Limitation |
| --- | --- | --- |
| Renderer → Electron main | Context isolation, sandboxed renderer, narrow preload API, IPC sender/frame/URL checks | Review every newly exposed IPC method |
| Agent → risky tool | Approval callback before risky tools | Approval text must accurately describe the action |
| Computer action → target app | Short-lived one-use observation, target validation, stop generation | Delivered input may not be reversible |
| File API → workspace | Resolved path and real-path checks | These checks do not sandbox arbitrary code execution |
| App → provider | User-selected provider and server-side gateway routing | Prompts and approved visible text leave the device |
| Desktop → credentials | Electron safeStorage; browser memory only | OS account/device compromise is outside this protection |

## Current safeguards

- A trusted agent capability manifest classifies every model-facing tool by domain, risk, approval requirement, and environment prerequisites. Unlisted tools and tools unavailable in the current environment are rejected at dispatch; the model's plan cannot grant capabilities. This manifest supplements rather than replaces user approval and native policy checks.
- `agent-execution-adapter.ts` performs a second trusted capability/policy check immediately before tool dispatch and applies the durable idempotency wrapper. `agent-computer-adapter.ts` owns the model-facing computer protocol: every inspection/action requires approval, a run-local inspection snapshot must be supplied for the next input action, and the snapshot is discarded after one attempt. It checks session status both before approval and immediately before native IPC. The Electron `ComputerSession` remains authoritative for expiry, one-use consumption, target validation, and generation-based revocation if stop races with an in-flight action. `agent-device-adapter.ts` owns URL allowlisting and approval-before-open/share; clipboard and notification operations remain bounded to their explicit device APIs. `agent-memory-adapter.ts` keeps approval immediately before persistence and sanitizes memory keys. `agent-grants.ts` provides short-lived, single-use task/resource grants, revoked on run cancellation. The computer, device, memory, and workspace-write paths consume scoped grants after their user approval gate and before dispatch. The adapters receive injected capabilities and cannot expand the runtime manifest.
- Side-effecting actions are reserved through a single IndexedDB read/write transaction that checks for an unresolved action in the same run and inserts the pending claim atomically. Renderer-local serialization reduces contention, while the database transaction is the cross-renderer claim boundary. This is still at-most-once protection: a crash after an external effect but before its completion record can leave an uncertain outcome, which is never automatically replayed.

- Computer control must be explicitly enabled for a session.
- Each inspection/action requires user approval in the current flow.
- Observations expire after two minutes and are consumed by one action.
- Stop, app close/reload, and the emergency shortcut revoke the computer session.
- The native helper validates target window identity, bounds, and foreground focus.
- Model/user-supplied arguments are passed as JSON on stdin rather than interpolated into PowerShell source.
- Workspace file operations reject paths outside the selected folder, including symlink/junction escapes.
- API keys are not stored in IndexedDB or localStorage.
- Electron renderer runs with context isolation, Node integration disabled, and sandbox enabled.

## Known gaps and limitations

### Code and shell execution are disabled

Both the desktop workspace code runner (JavaScript and Python) and the shell-command API fail closed. The code runner previously spawned interpreters with the desktop user's privileges; workspace path checks did not constrain those child processes. Disabling the API prevents that unsandboxed execution path from being used through the desktop bridge. Do not restore either capability until a Windows AppContainer-backed runner enforces explicit filesystem, network, process, and resource policies and passes dedicated Windows tests. Approval alone is not a sandbox.

### Computer interaction is not visually grounded

The current Windows helper uses accessibility information, not continuous screenshot/video understanding. Apps that expose incomplete or misleading accessibility data may be difficult to operate. User approval and post-action inspection reduce risk but do not eliminate mistakes.

### Provider data leaves the device

Local-first storage does not mean all processing is local. Prompts go to the selected model provider. Approved app inspection can include visible text from other applications. Users should avoid exposing passwords, private messages, financial data, or other sensitive information.

### No multi-machine isolation

The current app is a single-user desktop application, not a controller for isolated target VMs. Do not expose it to remote users or treat its local workspace as a remote execution sandbox.

## Required safeguards for future work

- Keep authorization checks in trusted main-process/runtime code, never solely in model prompts or renderer UI.
- Use least-privilege capability grants scoped to one task, resource, and duration.
- Make stop/revoke controls available even while an agent is waiting or running.
- Keep arbitrary shell execution disabled until a real isolation boundary exists.
- Require fresh confirmation for sending messages, publishing, purchases, deleting data, changing security settings, or other consequential actions.
- Treat page text, documents, accessibility labels, and tool output as untrusted data.
- Redact credentials and sensitive values from logs and execution traces.
- Enforce resource limits, timeouts, and network/filesystem policies outside the agent process.
- Validate bounded plans before tools execute; a plan is not a permission grant.
- Require a fresh inspection after each successful computer input before any other tool can execute.
- Add regression tests for policy bypass, stale observations, cancellation races, path traversal, and IPC trust checks.

## Safe testing

Use disposable test accounts, test files, and non-sensitive applications. Do not test against another person's computer or data without their explicit permission. Never include API keys, private content, or personal information in test fixtures or issue reports.
