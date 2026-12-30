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
| Agent → local process execution | Native Electron confirmation in the trusted main process; sender/frame/URL validation; bounded command/code size | Windows uses AppContainer and a disposable staged copy; non-Windows development fallback is unrestricted |
| Computer action → target app | Short-lived one-use observation, target validation, stop generation | Delivered input may not be reversible |
| File API → workspace | Resolved path and real-path checks | File APIs do not themselves sandbox arbitrary commands; the Windows AppContainer launcher provides a separate boundary |
| App → provider | User-selected provider and server-side gateway routing | Prompts and approved visible text leave the device |
| Desktop → credentials | Electron safeStorage; browser memory only | OS account/device compromise is outside this protection |

## Current safeguards

- Local shell/code execution requires a native main-process confirmation for each invocation; renderer-side approval alone is not treated as the security boundary.
- Active local child processes are terminated when the desktop app exits, subject to OS process-tree termination behavior.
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

### Windows command execution uses AppContainer isolation

On Windows, every approved shell/code invocation now uses a native launcher that creates a unique AppContainer profile with no declared capabilities. The target is created with `CreateProcessW` and `PROC_THREAD_ATTRIBUTE_SECURITY_CAPABILITIES`, starts suspended, and is assigned to a Job Object before it resumes. The Job Object kills the process tree when closed, limits the tree to 64 processes, applies a 1 GiB per-process and 2 GiB aggregate memory ceiling, and is bounded by the execution timeout. The helper also watches the Electron main-process handle so an unexpected app exit terminates the job.

Each invocation receives a disposable copy of the selected workspace. Staging refuses symbolic links, reparse points, and special filesystem entries, and is limited to 1 GiB and 100,000 entries. The AppContainer SID receives access to the staged tree and read/execute access to the target executable's runtime directory when required. Temporary, user-profile, and application-data environment paths are redirected into the stage. No network capabilities are granted. Missing helpers, ACL failures, and process-creation failures stop execution rather than falling back to unrestricted spawning.

After execution, changed and newly created regular files are copied back only when their original versions have not changed concurrently. Conflicts are skipped and reported; deletions are not propagated. The staged tree is removed after completion. Each invocation has its own AppContainer identity to prevent one task from accessing another task's staging area.

AppContainer is an OS-enforced process boundary, not a virtual machine. The target can still access Windows resources that the OS already exposes to AppContainer processes and the read-only runtime files required to launch it. It is not a defense against Windows kernel vulnerabilities or malicious privileged software. The current policy does not grant network access; tasks requiring network access or files outside the selected workspace are expected to fail. Non-Windows development execution still uses the unrestricted development fallback and must not be described as sandboxed. The current Job Object does not impose a CPU-rate quota.

Windows CI exercises staged workspace writes, denial of reads outside the workspace, denial of loopback network access, timeout, and process-tree cancellation. Do not treat the feature as release-verified until those Windows checks and the packaged-app checks pass.
### Visual inspection is one-shot, not continuous

Windows PC control can capture a compressed screenshot of one selected app window after a separate user approval. Accessibility-exposed password controls are obscured, but other visible sensitive information may remain in the image and is sent to the selected model. Visual clicks use screenshot-relative coordinates, are bounds-checked, and trigger a fresh native capture whose local image fingerprint must match the observed frame. This freshness check reduces stale-target errors but does not prove the model selected the semantically correct target. The product does not provide continuous screen video or a live desktop stream. User approval and post-action inspection reduce risk but do not eliminate mistakes. While PC control is enabled, a separate always-on-top panel provides an independent stop control and a bounded text-steering channel. Hiding the panel does not disable PC control; the Stop button or emergency shortcut does. Voice recognition is opt-in. Windows local speech detaches its input before returning each result, and idle workers time out; browser speech is an explicit separate option that may transmit audio to its service. Voice cannot approve actions.

### Provider data leaves the device

Local-first storage does not mean all processing is local. Prompts go to the selected model provider, except the built-in text model which runs on loopback with verified local weights and no silent cloud fallback. Approved app inspection can include visible text from other applications. Users should avoid exposing passwords, private messages, financial data, or other sensitive information.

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

Use disposable test accounts, test files, and non-sensitive applications. Do not test against another person’s computer or data without their explicit permission. Never include API keys, private content, or personal information in test fixtures or issue reports.
