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
| Agent → local process execution | Native Electron confirmation in the trusted main process; sender/frame/URL validation; bounded command/code size | Commands still run with the current OS account permissions; the workspace is not a sandbox |
| Computer action → target app | Short-lived one-use observation, target validation, stop generation | Delivered input may not be reversible |
| File API → workspace | Resolved path and real-path checks | Applies to file APIs, not arbitrary shell commands |
| App → provider | User-selected provider and server-side gateway routing | Prompts and approved visible text leave the device |
| Desktop → credentials | Electron safeStorage; browser memory only | OS account/device compromise is outside this protection |

## Current safeguards

- Local shell/code execution requires a native main-process confirmation for each invocation; renderer-side approval alone is not treated as the security boundary.\n- Active local child processes are terminated when the desktop app exits, subject to OS process-tree termination behavior.\n- Computer control must be explicitly enabled for a session.
- Each inspection/action requires user approval in the current flow.
- Observations expire after two minutes and are consumed by one action.
- Stop, app close/reload, and the emergency shortcut revoke the computer session.
- The native helper validates target window identity, bounds, and foreground focus.
- Model/user-supplied arguments are passed as JSON on stdin rather than interpolated into PowerShell source.
- Workspace file operations reject paths outside the selected folder, including symlink/junction escapes.
- API keys are not stored in IndexedDB or localStorage.
- Electron renderer runs with context isolation, Node integration disabled, and sandbox enabled.

## Known gaps and limitations

### Command execution is not sandboxed

The workspace is only the starting directory for shell commands. A command may access files and resources outside the selected workspace with the permissions of the application user. Approval does not make a command safe. Each command now receives a native confirmation from Electron main, after IPC sender validation; output is bounded, the inherited environment is reduced, execution has a hard timeout, and outstanding processes are terminated when the app exits. These are defense-in-depth controls only. Do not run untrusted commands. A true isolation boundary (for example, a restricted OS account or disposable VM/container with enforced filesystem and network policy) is still required before describing this capability as sandboxed.

### Visual inspection is one-shot, not continuous

Windows PC control can capture a compressed screenshot of one selected app window after a separate user approval. Accessibility-exposed password controls are obscured, but other visible sensitive information may remain in the image and is sent to the selected model. Visual clicks use screenshot-relative coordinates, are bounds-checked, and trigger a fresh native capture whose local image fingerprint must match the observed frame. This freshness check reduces stale-target errors but does not prove the model selected the semantically correct target. The product does not provide continuous screen video or a live desktop stream. User approval and post-action inspection reduce risk but do not eliminate mistakes. While PC control is enabled, a separate always-on-top panel provides an independent stop control and a bounded text-steering channel. Hiding the panel does not disable PC control; the Stop button or emergency shortcut does. Voice recognition is opt-in and may be processed by the browser's speech service.

### Provider data leaves the device

Local-first storage does not mean all processing is local. Prompts go to the selected model provider. Approved app inspection can include visible text from other applications. Users should avoid exposing passwords, private messages, financial data, or other sensitive information.

### No multi-machine isolation

The current app is a single-user desktop application, not a controller for isolated target VMs. Do not expose it to remote users or treat its local workspace as a remote execution sandbox.

## Required safeguards for future work

- Keep authorization checks in trusted main-process/runtime code, never solely in model prompts or renderer UI.
- Use least-privilege capability grants scoped to one task, resource, and duration.
- Make stop/revoke controls available even while an agent is waiting or running.
- Require fresh confirmation for sending messages, publishing, purchases, deleting data, changing security settings, or other consequential actions.
- Treat page text, documents, accessibility labels, and tool output as untrusted data.
- Redact credentials and sensitive values from logs and execution traces.
- Enforce resource limits, timeouts, and network/filesystem policies outside the agent process.
- Add regression tests for policy bypass, stale observations, cancellation races, path traversal, and IPC trust checks.

## Safe testing

Use disposable test accounts, test files, and non-sensitive applications. Do not test against another person's computer or data without their explicit permission. Never include API keys, private content, or personal information in test fixtures or issue reports.
