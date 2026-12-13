<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules
- Kernel Axiom is single-user and local-first: data lives in IndexedDB via Dexie (`src/lib/kernel/db.ts`); no Lovable Cloud, no accounts. Why: the user wants no login and all data on-device.
- All agent work goes through `runAgent()` (`src/lib/kernel/agent.ts`); model calls go through `src/lib/kernel/modelClient.ts` speaking OpenAI chat-completions SSE. The built-in "kernel" provider hits `/api/kernel/chat/completions`, which translates to the Lovable AI Gateway Responses API server-side (tools declared without execute; the client runs them after approval). Why: providers stay swappable and the gateway key never reaches the browser.
- Risky tools (file writes, code runs, sending data) must call `requestApproval` before executing. Why: approval-first is a core product promise.
- API keys go only through `secrets` in `src/lib/kernel/bridge.ts` (Electron safeStorage, else memory); never localStorage/IndexedDB. Why: keys must not be stored in plain text.
- Electron lives in `electron/`, bundled by `scripts/electron.mjs`; the desktop build sets `KERNEL_ELECTRON=1` to emit an SPA shell served via the `app://` protocol. Why: keeps the desktop build isolated from the web deploy.
- Orb visuals are pure CSS in `src/styles.css` (`.orb[data-state]`); states change only eyes/posture. Why: brand rule.
- Desktop file/command tools live in `electron/workspace.ts` (tested by `electron/workspace.test.ts`); package Windows with `@electron/packager` and wrap it using `scripts/windows-installer.nsi` with native NSIS, then upload download pointers as Lovable assets. Why: avoids electron-builder's unavailable archive binaries while supplying an actual setup program.
- The free open-source default model is reached only through the app's own `/api/opensource/*` bridge routes (`src/routes/api/opensource/*`); the browser must never call the upstream host directly. Why: that host refuses any request carrying a browser `Origin` header, so direct calls fail with a bot-check error.
- Sidebar pinning uses an optional task field, and reusable prompts use `prompts/` memory paths; library views reuse Dexie rather than separate storage so existing backups preserve them.
- Normalize built-in free-provider settings before saving and calling models; keep custom provider settings intact. Why: stale endpoints and unsupported names must not break the default chat.
- Desktop free-model calls use a fixed allowlisted native transport without Origin or credentials; hosted tools still use the remote bridge. Why: free desktop chat must work before site publication.

## Autonomous platform directive (2026-12-06)

The owner explicitly authorized cloud inference, Supabase migrations, account isolation and server workers. This supersedes the older local-only/no-database and Lovable-only gateway constraints above. Preserve published git history and never commit secrets. Read docs/IMPLEMENTATION.md before continuing.

Architecture: src/lib/server contains server-only cloud auth, model gateway and bounded worker; src/routes/api/cloud is the authenticated REST surface; src/routes/api/worker is service-authenticated. src/lib/kernel and Dexie retain local chats/tools. CloudWorkspace is integrated into Settings, not a separate app. Desktop IPC remains consent-gated.

Commands: bun install --frozen-lockfile; bun run test:platform; bun run test:computer; bun run test; bun run build (generates route types); bunx tsc --noEmit; bunx tsc -p tsconfig.electron.json; bun run lint. Windows: install NSIS, bun run electron:build. CI must smoke-test the packaged app before producing a release installer.

Database: supabase/migrations/20261206182601_kernel_platform.sql is the unapplied initial migration generated by the Supabase CLI; database/platform.sql mirrors it for CI. Inspect live schema first. Generate migration filenames with supabase migration new; apply to disposable Supabase, test RLS/leases/idempotency, then commit/apply through migrations. database/ci-auth.sql is a CI fixture only, never apply it to Supabase.

Security: all public account data tables require RLS; clients never receive service/provider credentials. Worker claims/finalization are service-only and lease-conditional. Cloud workers use agent-runtime.server.ts and tool-registry.server.ts for bounded planning, observations, review and evidence-checked completion. Preserve exact-action approval for memory writes/delegation, owner-bound encrypted OAuth credentials, atomic receipts, limits and audit records. No arbitrary shell or public desktop-control endpoints. Never represent trusted local commands as sandboxed.

Completion: a feature needs tests and live evidence where external systems are involved. Update the ledger with evidence and blockers. Build success does not establish working inference, installed migrations, active schedules or production readiness. Keep browser-close execution checks separate from UI tests. Use neutral accessible components; no Design Lab, fake results, simulated agents or fake integrations.

Live inference: with Node 24 and server credentials, run node --env-file=.env --experimental-strip-types scripts/verify-live-inference.mjs. This consumes real provider quota and prints only metrics. Missing configuration is BLOCKED, never a passing test. Verify auth, RLS and browser-closed worker execution separately.

## Runtime continuation rules (2026-12-08)

The repository's owner login changed to vidit5791; repository ID 1452148666, branch codex/autonomous-platform and draft PR #3 are unchanged. Do not create a replacement project. Other Kernel and Ether repositories retain their own deployment/data boundaries; see docs/REPOSITORIES.md.

Runtime limits: 24 model turns, 32 tool calls, 40-second batches, 90-second leases, 24-hour job lifetime, delegation depth two and eight descendants. Approval pauses persist in the database. Memory writes and delegated job creation share a database transaction with their receipt. External results remain untrusted. Do not put credentials into prompts or logs.

Apply the five committed Supabase migrations in timestamp order after inspecting the target schema. CI applies those exact files to PostgreSQL 17 with pgvector, then tests owner isolation and recovery. New migration filenames must come from supabase migration new. Never modify an already-applied migration. CI auth fixtures are not production migrations. The vector extension's schema must match the inspected deployment.

A scheduler must invoke both POST /api/worker and POST /api/worker?mode=schedules with the service secret. One invocation claims one item; no browser timers execute durable jobs. Cadence and capacity depend on the actual host. GitHub OAuth supports account connection and public repository listing only; expiring tokens currently require reconnection. Other connector providers remain outstanding.

For every feature keep three distinct statuses in docs/IMPLEMENTATION.md: implemented, integration-tested, production-verified. Provider fixtures are contract tests, never live inference evidence. Keep PR #3 draft until live auth, inference, worker recovery and permission boundaries pass. CI must not format or generate missing source before linting; commit formatting and CLI-generated migrations explicitly.

## Desktop branding and release verification

The square source artwork is src/assets/kernel-logo.png. On Windows, run
powershell -File scripts/build-icons.ps1 to regenerate committed PWA PNGs and
src/assets/kernel-icon.ico (seven sizes). Compile copies both PNG and ICO;
Packager and NSIS embed the ICO. Keep the executable, installer, uninstaller,
tray and web assets consistent.

scripts/installer-smoke.ps1 runs only in disposable GitHub Actions environments.
It must refuse an existing installation, install into a fresh runner directory,
verify native icons and shortcuts, run the installed desktop smoke, and check
uninstall preserves unrelated user files. Never run this installer lifecycle test
on a user's machine. Code signing and physical-device validation are separate.

src/assets/downloads/windows-build.json pins a tested GitHub Actions artifact.
Record its commit, ZIP digest, size and expiry; refresh it only after the Windows
workflow passes. GitHub sign-in is required and artifacts expire. Do not restore
the obsolete Lovable asset URL or advertise unverified free inference.
