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

### Arbitrary shell execution is disabled

The agent no longer advertises shell commands as a tool, and the desktop workspace command API fails closed. This capability must not be restored until an OS-enforced isolated runner has explicit filesystem, network, process, and resource policies. Approval alone is not a sandbox. The JavaScript/Python workspace runner is also disabled until the same OS-enforced isolation boundary is available. Do not re-enable either code runner or shell commands based only on path validation, process flags, or an approval prompt.

### Visual inspection is opt-in and window-scoped

A separate approval is required before a selected app window is captured and its image is sent to the configured model. The helper uses Windows `PrintWindow` for the target window rather than capturing the whole desktop, downsizes and JPEG-compresses the frame, and blacks out password controls that Windows UI Automation exposes. This is not a guarantee that all sensitive content is detected: other visible text, documents, notifications, or secrets may remain in the image. Users should close or obscure sensitive content before approving. The selected provider/model must support image inputs; accessibility-only inspection remains available otherwise. Images are sent to the selected model provider and are not persisted in execution traces.

This is a one-shot window capture, not continuous screen streaming or video understanding. The screenshot is untrusted content and cannot grant permissions. A visual observation is short-lived and still requires a fresh inspection after each action. Screenshot-relative clicks are converted to physical coordinates using the captured frame dimensions and the observed window bounds in the trusted Electron process; out-of-frame coordinates are rejected. A visual click must include a target description and model-reported high/medium confidence, and the approval preview displays these fields. Immediately before input, the native helper captures the target window again and compares a SHA-256 fingerprint with the observed frame; a changed frame is rejected and requires fresh inspection. The fingerprint is held only in the in-memory one-use observation and is not a screenshot or a substitute for semantic target verification. Model-reported confidence is untrusted advisory data, never permission.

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
