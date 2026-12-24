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
- Build and test an OS-enforced execution sandbox with process, filesystem, network, and resource limits before restoring agent shell execution.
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

The Windows desktop agent now has an explicit, approval-gated visual-inspection tool. It captures only the selected target window, compresses the frame, blacks out password controls exposed by Windows UI Automation, and sends the image to the configured model as multimodal context. The model can click points in that screenshot using a separate approved visual-click action; the native process maps screenshot coordinates to physical window coordinates and rejects points outside the captured frame. A fresh visual inspection can satisfy the post-action assessment gate. A dedicated Windows GitHub Actions workflow now runs policy tests, unit tests, both TypeScript checks, Electron compilation, packaging, PowerShell parsing, and a real screenshot-grounded desktop smoke test on every Phase 2 branch push. This remains one-shot capture, not live video; visual element grounding, confidence scoring, multi-monitor support, screen-change detection, and broad app compatibility remain outstanding.

## Phase 3 — visual grounding and uncertainty — in progress\n\nVisual clicks now require a concise description of the intended visible target. That description is shown in the user's approval preview alongside screenshot-relative coordinates, so the user can review the semantic intent rather than approving unexplained coordinates. The native computer policy still performs frame-bound checks and target-window hit testing. This is an explainability and grounding improvement, not a calibrated confidence score; reliable uncertainty estimation, screen-change detection, and continuous low-latency interaction remain future work.\n\n## Agent intelligence foundation — implementation status

The current implementation now includes bounded plans (1–8 steps), ordered step transitions, explicit progress events, a three-attempt per-step retry ceiling, and a local IndexedDB trace of run lifecycle, status changes, plan steps, and approval decisions. Trace records omit approval previews and workspace/screen payloads and are included in local backup/restore. A fresh accessibility inspection remains mandatory after each successful computer input.

This is a foundation, not the full planner/executor/assessor architecture: task resumption after app restart, semantic outcome assessment beyond the current computer-inspection gate, long-running background execution, and cross-tool idempotency are still outstanding.
