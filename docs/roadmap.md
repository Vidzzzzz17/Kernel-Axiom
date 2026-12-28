# Roadmap

This is a direction of travel, not a promise that every item is scheduled or already implemented.

## Stage 1 — Make the current Windows desktop app dependable

- Improve task state, cancellation, and result verification.
- Make approval previews precise and understandable.
- Expand regression coverage for IPC, computer policy, workspace paths, and stop behavior.
- Improve onboarding, provider diagnostics, and recovery from failed actions.
- Document limitations and release readiness honestly.

**Phase 1 validation note:** ordered plan steps and local metadata traces are implemented. The test suite exercises plan acceptance, explicit step start/completion, and the requirement that computer actions still receive separate approval.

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

## Agent intelligence foundation — implementation status

The current implementation now includes bounded plans (1–8 steps), ordered step transitions, explicit progress events, a three-attempt per-step retry ceiling, and a local IndexedDB trace of run lifecycle, status changes, plan steps, and approval decisions. Trace records omit approval previews and workspace/screen payloads and are included in local backup/restore. A fresh accessibility inspection remains mandatory after each successful computer input.

This is a foundation, not the full planner/executor/assessor architecture. The current phase includes step completion gated on a bounded evidence statement, a durable action ledger, and a user-initiated recovery path for interrupted tasks. Long-running background execution and a separate independent assessor remain future work.


### Phase 1 hardening update

Side-effecting tools now use a durable at-most-once ledger keyed by run, tool, and a compact deterministic fingerprint of canonical arguments; raw tool arguments are not copied into ledger keys. An atomic unique-key claim prevents concurrent duplicate execution, and completed results are reused instead of repeating the same operation. Demo-mode writes use the same ledger. A ledger entry left pending or uncertain by an interrupted process is not automatically replayed; the agent must inspect the current state and obtain user direction before attempting the action again. Read-only tools are not deduplicated. Plan completion now requires a bounded evidence statement that quotes an exact excerpt from a successful read-only tool observation produced during the active step. Trusted code checks the quote against the captured observation and rejects unsupported claims. This is deterministic evidence binding, not a semantic truth oracle; deeper independent evaluation remains future work. Merely issuing a tool call is not sufficient.

This is at-most-once protection within a stable run identity, not exactly-once execution. If a process stops mid-action, the outside-world outcome can be indeterminate. The conversation now surfaces interrupted runs and offers an explicit recovery action. Recovery reuses the prior run identity, reviews prior conversation context, and instructs the agent to inspect current state before proceeding; pending or uncertain actions remain blocked from replay for the entire recovery run. If inspection shows an action truly needs another attempt, the user starts a new task so it receives a new run identity and fresh approval. This is safe conversational recovery, not restoration of the exact in-memory model/tool-call state. A separate independent evaluator and background execution remain future work.


### Evidence gate update

A plan step can no longer be completed merely by supplying a sufficiently long model-authored statement. The runtime captures successful read-only observations made during the active step (file reads/listings, page fetches/search results, and fresh computer inspections). Completion evidence must contain a quoted excerpt that matches one of those observations. Starting a new step clears the previous step's observations. The gate is deterministic and test-covered; it improves provenance and prevents unsupported completion claims, but it does not independently infer whether the underlying task outcome is correct.


### Phase 2 capability-manifest increment

The secure-runtime work now separates bounded plan validation, execution-state transitions, deterministic evidence provenance checks, and trusted tool capability declarations. Every model-facing tool is declared with a domain, risk class, approval requirement, and any desktop/session prerequisites. The model only receives tools available in the current environment, and dispatch independently fails closed for unknown or unavailable names. The manifest does not grant permissions: user approvals, computer-session checks, plan-state checks, and the existing native policies remain authoritative. Side-effect claims now check unresolved run state and insert their pending record in one IndexedDB read/write transaction, protecting separate renderer contexts from independently claiming a run. The lock remains at-most-once, not exactly-once, because a process can stop after an external effect but before recording completion. This is an initial policy boundary, not yet a separate planner/executor/semantic-assessor architecture. OS-enforced execution isolation remains unimplemented and shell execution stays disabled.

### Phase 2 execution-adapter boundary

Model tool calls now pass through `agent-execution-adapter.ts`, which rechecks the trusted capability manifest and live plan/computer policy state immediately before dispatch, then applies the durable at-most-once action ledger. The adapter delegates to domain handlers while preserving their approval callbacks and native enforcement. Focused tests cover unknown-tool rejection, plan gating, the computer-inspection barrier, abort handling, and idempotent writes. Web, workspace/notes, computer control, device actions, and memory context/writes now have dedicated adapters. The computer adapter requires an approved inspection before an input action, tracks the returned snapshot within the current agent run, discards it after one attempt, and rechecks that the native session is still enabled after approval. Native `ComputerSession` continues to enforce snapshot expiry, one-use consumption, target binding, and stop-generation revocation. Device and memory adapters preserve approval and cancellation boundaries. Short-lived single-use grants now bind approved computer, device, memory, and workspace-write operations to the current task and resource. This increment does not enable arbitrary code or shell execution.
