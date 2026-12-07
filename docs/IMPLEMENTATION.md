# Autonomous platform implementation record

Target: `Vidzzzzz17/Kernel-Axiom`, starting at main `2eeab3bcf0cedeae51eb9cb2eec16f408f6cae71`.
There is a separate, newer `Vidzzzzz17/kernel` repository deployed to kernel-orcin.vercel.app. Its Design Lab and waiting-reply message are not present in this repository. Do not claim to have fixed that deployment by changing this one. Repository consolidation is awaiting the owner's decision.

## Verification ledger (2026-12-07)

Verified implementation commit: `b5f96d8b06bf542ca1e24745a34e087fbd5fefbb`.
[Web/database run](https://github.com/Vidzzzzz17/Kernel-Axiom/actions/runs/47776620031) and [Windows run](https://github.com/Vidzzzzz17/Kernel-Axiom/actions/runs/47776620196) both succeeded.

- [x] Audit source tree, current main, desktop implementation, package scripts, environment configuration and connected accounts.
- [x] Dependency-free tests: 20 platform/research/branch/installer tests and 9 native policy/proxy tests pass locally, including the new stalled-DNS cancellation regression.
- [x] Full lint (zero errors; existing warnings remain), frontend and Electron TypeScript, 20 Vitest tests and production builds passed in CI. Local dependency installation remains unavailable.
- [x] PostgreSQL isolation, owner checks, quota, idempotency, service-role authorization, future scheduling, pause/resume, stale leases, retry exhaustion and notifications passed against disposable PostgreSQL 17 with an auth fixture. This is not live Supabase verification.
- [x] Chromium smoke: onboarding, genuine missing-configuration error, persisted regeneration branch, mobile overflow check and Cloud settings. Desktop/mobile screenshots are attached to the web run.
- [x] Packaged Windows app smoke, native input fixture, and NSIS installer build passed. [Download the Windows artifact](https://github.com/Vidzzzzz17/Kernel-Axiom/actions/runs/47776620196/artifacts/16040199082). This is an unsigned CI installer; interactive installation/uninstallation on a clean user machine remains unverified.
- [x] Vercel preview served the expected explicit 503 setup error for the unconfigured cloud workspace.
- [ ] Real AI response, live provider fallback, live auth/RLS and browser-closed execution: blocked on configured credentials and deployed database/worker. The live inference verification command reports BLOCKED locally; it does not substitute mocked responses.
- [x] Full CI passed for the latest cancellation, provider wording and verification-command changes. All 163 tracked workspace files matched the pushed implementation tree before this documentation update.

## Implemented in code, not yet production verified

- Server-only Groq, OpenRouter, Gemini and compatible-provider gateway; explicit server model allowlist; provider health endpoint; bounded streaming; cancellation; fallback before first useful output only.
- Shared bounded SSE decoder fixes partial UTF-8/final-frame loss and detects truncated replies instead of silently accepting partial output.
- Supabase password sign-in with HttpOnly, SameSite cookies; server-verified user identity; same-origin mutation checks; owner-scoped REST calls; atomic database quota.
- Cloud settings workspace with actual agent, task, memory and notification records; one-time schedules stored in UTC with an IANA timezone; pause/resume/terminate; memory edit/delete; bounded data export.
- CLI-generated migration supabase/migrations/20261206182601_kernel_platform.sql with RLS, composite owner foreign keys, private quota table, idempotent enqueue, service-only job claims, lease recovery, bounded retries and transactional completion notifications.
- Bounded server worker for **text analysis/planning only**. It has no external-action or desktop tools. A scheduler must call it; there are no simulated background timers.
- Removed simulated agent execution and the orb showcase from Settings; old demo settings migrate to the existing free provider.
- Repaired duplicated/malformed release workflow and switched Windows packaging to Electron Packager + system NSIS, preserving the native smoke-test gate.

- Conversation editing and regeneration create a new local branch, preserving original messages. Pure branch-selection tests and persisted regeneration browser E2E pass.
- Real Brave search adapter returns structured source records; cloud chat uses it when configured. Public website reads now validate DNS, pin the checked IP, reject private/reserved addresses and revalidate redirects. Four security/search tests pass, including cancellation while DNS is stalled.
- Preview GET /api/cloud/session returns an explicit 503 configuration error without credentials, verified on Vercel.

## Remaining work (do not mark complete without evidence)

- [ ] Repository consolidation decision; repair the actual kernel-orcin chat path and remove its Design Lab if selected.
- [ ] Full cloud account lifecycle (registration/recovery, refresh rotation, per-device revocation) and desktop cloud sign-in. Current cloud login is web-only, existing Supabase accounts, one-hour sessions.
- [ ] Durable cloud conversations, branching/edit/regenerate/search, temporary chats, projects, pins, authenticated shares and comparisons. Existing local chats remain intact.
- [ ] Vector embeddings, semantic recall, conversation memory, consolidation and agent-specific workspace memory. Current cloud memory is user-owned text; automatic recall uses the latest eight notes.
- [ ] Recurring DST-aware schedules, event/conditional monitoring, delegation, agent communication, progress events, proactive recommendations and execution audit timeline.
- [ ] Live web/news/deep research with verifiable citations; website/document/image/PDF analysis and authorized social APIs.
- [ ] Connector OAuth/token vault and complete Gmail/Calendar/Drive/Docs/Sheets/GitHub/Notion/Slack/Discord/Outlook/OneDrive/REST/MCP flows. No placeholder connected states.
- [ ] Sandboxed code execution, artifacts/previews and attachments; advanced voice and real-time voice; broader responsive coverage and accessibility checks.
- [ ] Extend desktop tools for screen images, application launching and multistep workflows. Existing consent-protected Windows accessibility/input bridge remains; it is not an OS sandbox.
- [ ] Email delivery, usage dashboard, complete account deletion/export pagination and production observability.
- [ ] Licensed Bluma/Skiper/Bencho effects integrated into product components; no copied third-party assets have been added.

## Exact deployment requirements

1. Attach a Supabase project to **kernel-axiom**. On audit, that Vercel project had zero env vars; the separate **kernel** project has Supabase settings. Do not silently share accounts/databases between them.
2. Install the current Supabase CLI. Inspect existing hosted schema and migration history. The initial migration was generated with the Supabase CLI in CI and committed. For future schema changes, run `supabase migration new <name>` and add a new migration; do not rewrite applied migrations. Run against a disposable local Supabase instance, then run `database/platform.test.sql`, advisors and RLS checks. Apply the committed migration through the normal migration workflow after verification. The migration has not been applied to a live project. Set BRAVE_SEARCH_API_KEY for real search.
3. Add server env vars from `.env.example`. At least one hosted provider key plus a model ID is required. Free-tier availability and quotas belong to the provider and are not guaranteed. No provider key is collected by the cloud UI.
4. Create/verify a Supabase account using its official dashboard or auth flows. Sign in at Settings > Cloud, then choose Cloud workspace in Model settings. The existing direct providers remain for backwards compatibility; their optional user keys stay in native secure storage/browser memory, not in the new cloud gateway.
5. Configure an external authenticated scheduler/worker invoker to POST `/api/worker` with `Authorization: Bearer <KERNEL_WORKER_SECRET>`. One invocation claims one due task. Allow at least 60 seconds request duration; lease is 90 seconds. Match cadence/capacity to hosting limits. No high-frequency Vercel Hobby cron is assumed or installed.
6. Verify a due task with all browser tabs closed; verify pause invalidates leases, duplicate delivery cannot duplicate completion, expired leases retry and two accounts cannot read or modify each other. Pausing prevents result commitment; an already-running read-only model call may finish before its time limit.
7. Run all CI checks and verify a real cloud chat and two-provider outage fallback in a preview. Only then promote production. Deploying code alone does not configure credentials, migrate data or start a scheduler.

Provider references: https://console.groq.com/docs/openai ; https://ai.google.dev/gemini-api/docs/openai ; https://openrouter.ai/docs/api/reference/overview .

## Live inference verification

With Node 24 and provider credentials set in the server environment, run:

```sh
node --env-file=.env --experimental-strip-types scripts/verify-live-inference.mjs
```

Alternatively use `bun run verify:inference` when the environment is already loaded. The command makes one real short-response request to each configured provider and an additional real request following an injected 503 outage. It reports provider ID, observed first-output time, elapsed time and character count; it never prints credentials or generated text. Calls consume the provider's quota. The controlled-outage check proves fallback to a real response, not an observed outage of another live provider. It does not verify Supabase authentication or deployed workers.

Exit codes: 0 passed, 1 failed, 2 missing configuration. Do not mark live inference complete from unit tests or provider catalog health alone.

The legacy anonymous Pollinations path remains for existing saved settings, but its access and latency are not guaranteed. Current [official Pollinations authentication documentation](https://github.com/pollinations/pollinations/blob/main/gen.pollinations.ai/src/docs/authentication.md) requires a secret key for generation. For the supported authenticated endpoint, configure the server-side compatible provider with `COMPATIBLE_BASE_URL=https://gen.pollinations.ai/v1`, its key and an available model ID; choose Cloud workspace on the web. Do not put a server key into the anonymous bridge.
