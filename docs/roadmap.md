# Roadmap

This is a direction of travel, not a promise that every item is scheduled or already implemented.

## Stage 1 — Make the current Windows desktop app dependable

- Improve task state, cancellation, and result verification.
- Make approval previews precise and understandable.
- Expand regression coverage for IPC, computer policy, workspace paths, and stop behavior.
- Improve onboarding, provider diagnostics, and recovery from failed actions.
- Document limitations and release readiness honestly.

## Stage 2 — Establish a secure agent runtime

**Progress:** bounded dependency-aware plans, serial subtask scheduling, completion/failure transitions, dependent-task blocking, local metadata journaling, and interruption detection are implemented. This is a model-guided single-run scheduler, not a parallel multi-agent runtime or automatic resume system.

- [x] Add bounded task plans, dependency validation, local event traces, and explicit failure states.
- [x] Preserve user interruption; cancellation marks the active subtask and does not replay work.
- [ ] Separate planning, execution, and assessment into independently enforced runtime roles.
- [ ] Introduce explicit capability manifests for each tool adapter.
- [ ] Add enforceable process, filesystem, network, and resource isolation before offering autonomous command execution.
- [ ] Move authorization enforcement for all consequential tools into a trusted runtime boundary.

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
