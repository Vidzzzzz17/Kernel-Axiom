# Roadmap

This is a direction of travel, not a promise that every item is scheduled or already implemented.

## Stage 1 — Make the current Windows desktop app dependable

- Improve task state, cancellation, and result verification.
- Make approval previews precise and understandable.
- Expand regression coverage for IPC, computer policy, workspace paths, and stop behavior.
- Improve onboarding, provider diagnostics, and recovery from failed actions.
- Document limitations and release readiness honestly.

## Stage 2 — Establish a secure agent runtime

- Separate planning, execution, and assessment responsibilities.
- Introduce explicit capability manifests for each tool adapter.
- Add bounded task plans, local event traces, and clear failure states.
- Implement a native Windows AppContainer launcher with a per-run low-privilege identity, explicit filesystem capabilities, no network capability by default, and a kill-on-close Job Object.
- Stage only approved task inputs into an isolated run directory; do not grant the sandbox access to the user's full workspace or profile.
- Capture bounded stdout/stderr, enforce wall-clock and memory/process limits, and terminate the complete process tree on cancellation or timeout.
- Validate the helper's executable path and integrity before launch; fail closed when Windows APIs, policy setup, or the packaged helper are unavailable.
- Add Windows CI integration tests for AppContainer token identity, denied host/workspace access, permitted staged-file access, denied network access, timeout, cancellation, and cleanup.
- Keep JavaScript, Python, and shell execution disabled until those tests pass on the packaged desktop build.
- Preserve user interruption and least-privilege permissions as runtime invariants.

## Stage 3 — Improve desktop perception and interaction

- Combine accessibility metadata with carefully scoped visual context.
- Improve target grounding and uncertainty reporting.
- Explore continuous/low-latency interaction while preserving user visibility and interrupt priority.
- Add visual guidance only where it helps users understand what the agent is doing.
- Keep consequential actions behind explicit confirmation.

## Stage 4 — Expand platform coverage

- Keep shared orchestration and policy code platform-neutral.
- Implement and test macOS-specific adapters before claiming macOS computer control.
- Evaluate additional platforms only after the same safety and test standards can be met.

## Stage 5 — Evaluation and research

- Create reproducible task suites for navigation, form filling, file operations, and recovery.
- Measure task success, policy violations, time, latency, and recovery behavior.
- Publish benchmark methodology and limitations alongside results.
- Do not compare performance claims unless test environments and task definitions are comparable.

## Non-goals

- Unrestricted autonomous control of a user's computer.
- Silent transmission of screen content or personal files.
- Treating a workspace directory as a security sandbox.
- Claiming parity with NVIDIA NOCA or OpenAI Skydive without implementing and independently evaluating comparable capabilities.

## Visual computer intelligence — implementation status

The Windows desktop agent now has an explicit, approval-gated visual-inspection tool. It captures only the selected target window, compresses the frame, blacks out password controls exposed by Windows UI Automation, and sends the image to the configured model as multimodal context. The model can click points in that screenshot using a separate approved visual-click action; it must identify the intended target and report high or medium confidence. The native process maps screenshot coordinates to physical window coordinates, rejects points outside the captured frame, and re-captures the window before input to reject a changed/stale visual frame using a local SHA-256 fingerprint. A fresh visual inspection can satisfy the post-action assessment gate. A dedicated Windows GitHub Actions workflow now runs policy tests, unit tests, both TypeScript checks, Electron compilation, packaging, PowerShell parsing, and a real screenshot-grounded desktop smoke test on every Phase 2 branch push. This remains one-shot capture, not live video. Target descriptions and model-reported confidence are required for visual clicks, and stale-frame changes are detected before input; these checks do not prove semantic target correctness. Richer element grounding, calibrated confidence, multi-monitor support, continuous low-latency perception, and broad app compatibility remain outstanding.

## Agent intelligence foundation — implementation status

The current implementation now includes bounded plans (1–8 steps), ordered step transitions, explicit progress events, a three-attempt per-step retry ceiling, and a local IndexedDB trace of run lifecycle, status changes, plan steps, and approval decisions. Trace records omit approval previews and workspace/screen payloads and are included in local backup/restore. A fresh accessibility inspection remains mandatory after each successful computer input.

This is a foundation, not the full planner/executor/assessor architecture: task resumption after app restart, semantic outcome assessment beyond the current computer-inspection gate, long-running background execution, and cross-tool idempotency are still outstanding.


## Windows execution isolation — implementation status

Agent-invoked JavaScript, Python, and shell execution are currently disabled. The desktop workspace API retains bounded file read/write/list operations, but workspace path validation is not treated as an execution sandbox. Regression tests verify that all three execution entry points fail closed. The latest Windows CI run passed the desktop checks, including installer creation and packaged-app smoke testing.

The native AppContainer launcher is the next implementation milestone; it is not yet present. The implementation must use Windows AppContainer security capabilities at process creation, grant access only to a dedicated staged run directory, apply Job Object limits, and provide reliable cancellation/cleanup. No execution capability will be restored based solely on a PowerShell wrapper, process timeout, or workspace path checks.
