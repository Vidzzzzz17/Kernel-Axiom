# Autonomous platform implementation record

Updated 2026-12-13 (Asia/Kolkata). Repository: **vidit5791/Kernel-Axiom**,
ID 1452148666; previously Vidzzzzz17/Kernel-Axiom. Continue on
**codex/autonomous-platform**, existing **draft PR #3**. Initial main:
2eeab3bcf0cedeae51eb9cb2eec16f408f6cae71. See [repository boundaries](REPOSITORIES.md).

**The master prompt is not complete. This is not yet a production-verified Dots/Grokbot equivalent.**
Keep implementation, integration tests and production evidence separate.
No credentials, production data migrations or model defaults have been fabricated.

## My Day weekly planning — 2026-12-13

- Implemented a seven-day agenda in My Day and the local /week shortcut.
  Select a date to add tasks. Open counts exclude past-due tasks from other
  dates. Today still includes overdue work. The quick move action offers
  tomorrow for due work or today for future work, with one level of undo.
- Daily, weekday and weekly repeats create one future task on completion.
  The first due date is explicit. Weekly repeats follow its weekday.
  Editing or moving the open occurrence changes the anchor. Turn repeat off
  in Edit task to stop it. Reopening history restores a one-off task.
  No background process or provider is involved. JSON backups retain repeats.
- Local planner assertions passed in Asia/Kolkata, America/New_York and UTC.
  An independent date comparison covered 140,256 cases across four zones.
- Integration-tested on `6039bda1`. [Platform checks](https://github.com/vidit5791/Kernel-Axiom/actions/runs/49123328695)
  passed 38 platform tests, 42 unit tests, database checks, build, types,
  lint and two Chromium runs. The 390px flow opened /week, moved and undid
  a task, navigated weeks, added a daily repeat and verified reopening a
  completed task after reload did not duplicate tomorrow's occurrence.
  [Android 15](https://github.com/vidit5791/Kernel-Axiom/actions/runs/49123325243)
  verified My Day opens, a live routine, chat and both launcher widgets.
  [Windows](https://github.com/vidit5791/Kernel-Axiom/actions/runs/49123328660)
  passed package, install and uninstall checks. The new Week interaction
  was exercised in Chromium only. Windows download points to the tested
  unsigned installer archive.
- Production verification pending. No production deployment performed.

## Axiom Routines — 2026-12-13

- Implemented local scheduling and an inbox. /routine opens the editor.
  An explicit grant covers only the displayed prompt and local date using
  Pollinations Classic. One text-only turn runs through runAgent with no
  memory, prior messages, tools or PC access. Up to ten schedules can keep
  seven results each. Cross-tab claims serialize work. One missed occurrence
  per routine catches up on return. Failed and abandoned runs are recorded.
  Three consecutive failures pause a schedule. Restored schedules are paused.
- Integration tests added for cadence, authorization, inbox and native flows.
  Validation pending.
- Production verification pending. This is local app scheduling. Android
  requires a visible app, and browser or desktop suspension can delay a run.
  No claim of cloud execution while the application is closed.

## Axiom Companion — 2026-12-13

- Implemented local daily briefs, scheduled conversation check-ins, three
  drafting approaches, spoken summaries and editable contextual drafts.
  Open Companion from the orb, sidebar, /brief or idle Peek. Use /follow
  to create a recurring check-in. Review dates use the local calendar.
  Follow-ups stay on their conversation and travel in local JSON exports.
  Deleting a check-in keeps its chat. Branches do not inherit check-ins.
  Android supports an optional approximate daily reminder via AlarmManager.
  No prompts or task titles are passed to Android notifications.
- Integration-tested on `bc414ba4`. [Web and database](https://github.com/vidit5791/Kernel-Axiom/actions/runs/49108627689)
  passed 38 platform tests, 34 unit tests and two browser runs. Tests covered
  tracking a branch, reloading, preparing a day plan, pausing, resuming,
  completing a check-in, excluding unrelated tasks, opening an unsent draft
  and removing the check-in without losing its chat.
  [Android 15 emulator](https://github.com/vidit5791/Kernel-Axiom/actions/runs/49108624277)
  verified OS alarm registration, the off control, live free chat and both
  pinned launcher widgets. Alarm delivery at the chosen time, reboot and
  battery restrictions need physical testing. Debug APK SHA-256
  `272b60218885b654de25dfc23cda55761716b9be5d6ecba6abaf3042f3e573c8`.
  [Windows x64](https://github.com/vidit5791/Kernel-Axiom/actions/runs/49108627830)
  passed packaged and installed checks, including launching Companion from
  idle Peek, shortcuts, stop control and uninstall with user-file preservation.
  Unsigned installer ZIP SHA-256 `742981361fbe177a6f5f2f64bccd30874dcde3be59745fabc85f25a4cb145af7`.
- Production verification pending. This feature does not run inference
  in the background, monitor an inbox, sync devices or bypass approvals.

## Axiom Daily — 2026-12-13

- Implemented local My Day checklists, priority and due dates, reply bookmarks,
  full-message search, source jumps and editable conversation branches.
  The calendar opens My Day. Chat shortcuts are /todo, /find and /saved.
  No model call is needed for these actions. Deleting a chat removes its
  bookmarks and detaches linked tasks. Backups include both. Version 1
  exports import with an empty checklist.
- Integration-tested on `f1547540`. [Web and database](https://github.com/vidit5791/Kernel-Axiom/actions/runs/49102507102)
  passed 38 platform and 30 unit tests. Two browser runs checked reviewed task
  creation, edits, persistence, completion and reopening, bookmarks, search,
  source navigation and the exact prompt when editing in a new branch.
  [Android 15 emulator](https://github.com/vidit5791/Kernel-Axiom/actions/runs/49102502634)
  opened My Day and Saved, received the correct free online reply, and verified
  both pinned widgets. Debug APK SHA-256
  `523be4b8c1f5841bccd95dae223a0e17411d100652fb2152990d2bfbe0738c44`.
  [Windows x64](https://github.com/vidit5791/Kernel-Axiom/actions/runs/49102507048)
  tested the packaged app, My Day, installation, shortcuts, stop control and
  uninstall with user-file preservation. Unsigned installer ZIP SHA-256
  `c1eb253865ad36846fb5f390c1410c4d4eb988d7dc2de90a99b20e4cae1fc305`.
- Production verification pending. These are previews. Tasks and bookmarks
  stay local. No background alerts, cross-device sync or physical phone tests.

## Axiom Peek — 2026-12-13

- Implemented — expandable activity panel and four shortcuts. Windows can pin
  a separate always-on-top window with a restricted preload. Android adds two
  launcher widgets and opt-in status notifications. System surfaces receive
  generic phase and step counts only. The app remains responsible for execution
  and approvals. The Android package installs alongside the previous preview.
- Integration-tested — [Android 15](https://github.com/vidit5791/Kernel-Axiom/actions/runs/49037146477)
  on `fe4f0d56` returned the correct live answer and verified both pinned widgets
  by their separate status and detail labels on Pixel Launcher. The launcher screenshot
  shows both cards together. [Android setup](../android/README.md).
  APK SHA-256 `6e6168e5c7b6e9bb016bdff2b631aedaaee6540b2ee9fe1faabd0895e9a687b4`.
  [Windows build](https://github.com/vidit5791/Kernel-Axiom/actions/runs/49036492113)
  on `76168490` verified floating panel isolation, installation and uninstall.
  Unsigned x64 setup SHA-256 `a3f9b6c87d5508402c06d87d044252ae1a028dae93c48c4921b6563bc1e7411f`.
  The subsequent commit changed the Android test only.
  [Web and database checks](https://github.com/vidit5791/Kernel-Axiom/actions/runs/49037150372)
  and [desktop checks](https://github.com/vidit5791/Kernel-Axiom/actions/runs/49037150371) passed.
- Production-verified — pending. Launcher resizing, lock-screen policies and
  physical phones vary. No new background execution or paid services.

## Android preview and chat controls — 2026-12-13

- Implemented — Android APK with a bundled SPA, origin-restricted native messaging,
  fixed keyless free chat, local history, approval-gated notes, dictation, read-aloud,
  reviewed share drafts, reply sharing, text attachments and JSON backup. Shared UI
  adds editable quick prompts, mobile keyboard handling and supported speech/share controls.
- Integration-tested — [Android 15 run 49018405254, attempt 2](https://github.com/vidit5791/Kernel-Axiom/actions/runs/49018405254/attempts/2)
  on `8cde77ad5fbdc6f5ebc576e92316d75881cb5abb` installed and launched the signed APK,
  opened a plain-text share, verified the draft, tapped Send and received 491 from
  Pollinations for 367 + 124. The read-aloud and share controls were visible.
  The earlier emulator build displayed a connection failure. The new check
  requires a correct live reply. Stream cancellation and framing use fixtures.
  [Web and database](https://github.com/vidit5791/Kernel-Axiom/actions/runs/49018409694)
  and [Windows](https://github.com/vidit5791/Kernel-Axiom/actions/runs/49018409702) passed.
  Preview [artifact](https://github.com/vidit5791/Kernel-Axiom/actions/runs/49018405254/artifacts/16635329558)
  requires GitHub sign-in and expires 2026-12-26 UTC. APK size 6,922,767 bytes.
  APK SHA-256 `8a990f46ab4ad57996cacce05301e46c3219556bc0c63ead64c9290f37553880`.
- Production-verified — pending. See [preview instructions](../android/README.md).
  No stable release signing, Play publication, physical phone tests or Android PC control.
  Actual speech input, audio playback, sending to another app and file round-trips
  still need device checks. Free provider uptime and quota are external limits.

## Live setup progress — 2026-12-09

The active target is now **Substrate.devs** (bbtbuoctnzwuufqruvhn), project
**kernel-axiom** (**ezorovvvpnjmimegnvsh**, ap-south-1). The owner authorized this
alternative after the signed-in browser account could not access Kernel Org.
The earlier Kernel Org project itmpiarnzwhnannfawti still exists; do not use its
credentials for this deployment or delete it without explicit authorization.
The separate Kernel application/database remains outside this change.

The active project's initially empty schema and extension locations were inspected.
Four committed migrations were applied unchanged in source timestamp order:

| Committed migration | Hosted migration version |
| --- | --- |
| 20261206182601_kernel_platform | 20261208163421 |
| 20261207085149_agent_runtime | 20261208163431 |
| 20261207151129_semantic_memory | 20261208163438 |
| 20261207151830_schedules | 20261208163446 |

MCP assigned the hosted timestamps; reconcile names and versions before any CLI
push. The final migration 20261207152351_connectors is **UNAPPLIED**. Its latest
attempt on December 9 returned an expired confirmation. Do not bypass the
confirmation through another SQL surface or assume connector tables exist.

Live SQL on December 9 confirmed RLS on all seven installed public application
tables. This is schema inspection, not a two-account end-to-end security test.
Earlier worker RPC role checks were on the old Kernel Org project, not this one.

Vercel kernel-axiom has the active project's SUPABASE_URL and publishable key for
Preview and Production. December 9 metadata confirms these are the only two
project environment variables. SUPABASE_SERVICE_ROLE_KEY has **not been saved**.
The browser connection was lost during credential transfer before a verified
save; no credential value is recorded here. No deployment with the complete
active-project configuration has been verified. Earlier deployment
dpl_9CwPjTftRn4rNFuV17pdosctSPhB used the old project's public configuration.

## Free-only setup — 2026-12-12

The owner requested zero spend. This supersedes the proposed $1 key. No paid
gateway key was created. The Vercel project now has VITE_KERNEL_FREE_ONLY=true
for Preview and Production. This public flag must be present at build time and
runtime. Existing deployments require a new build to activate it.

- Implemented — The default chat bridge, authenticated chat and worker use
  Pollinations Classic (openai-fast) without credentials in free mode. Requests
  send prompts and tool results to Pollinations and are subject to free limits.
  The client blocks custom providers in this mode. Hosted paid chat, search and
  embeddings are disabled. Memory retrieval uses the existing lexical path.
- Integration-tested — 13 focused Node tests passed, including quota exhaustion
  with paid keys present, no Authorization header and no fallback. The live
  verification script received two complete streams through the local gateway,
  including recovery from a controlled test outage. First output arrived after
  10.5 and 5.0 seconds. A live tool call using Axiom's definitions returned plan
  with a summary. These tests used synthetic data.
- Production-verified — Pending. The free default chat route does not require an
  account or a database service credential. Hosted account isolation, durable
  execution, schedule invocation and GitHub OAuth still require separate checks.
  The service database credential, worker secret, scheduler and final connector
  migration were outstanding at the start of this change.

Preview verification for 1e2c9b6 — Vercel served the keyless setup and the
connection test confirmed tool calling. Two closely spaced chat requests returned
503. A later regeneration correctly answered 37 × 19 with 703. The next revision
increases the keyless first-output timeout from 30 to 65 seconds and the total
budget to 85 seconds. Abort signals and the worker deadline still take priority.
The platform workflow passed on that preview. The active database had no accounts
or jobs. Anonymous and authenticated users could not execute kernel_claim_job,
while service_role could. No closed-browser run was verified.


### Latest free preview smoke check — 2026-12-12

- [Preview for 03b288e](https://kernel-axiom-hym52do69-substrate.vercel.app/) loaded
  without an Axiom account. A fresh browser chat returned `135` to a synthetic
  prompt asking for the number of minutes in 2 hours and 15 minutes. This is
  evidence of a complete free preview chat reply, not production or sustained
  provider availability.
- The exact commit passed [Platform checks](https://github.com/vidit5791/Kernel-Axiom/actions/runs/48974925636)
  and [Desktop checks](https://github.com/vidit5791/Kernel-Axiom/actions/runs/48974925654).
  CI does not establish native PC controls on the owner's Windows machine.
- Current Vercel setting names: `VITE_KERNEL_FREE_ONLY`, `SUPABASE_URL`, and
  `SUPABASE_PUBLISHABLE_KEY`. The free-only switch remains configured for
  Preview and Production, but no production deployment was promoted. Hosted
  Supabase on the intended project still lists the four migrations above, not
  the connector migration.

**Next acceptance gate:** keep the free-only switch on and verify a signed-in
preview chat before enabling any unattended execution. Before testing a
one-shot schedule, verify the host can supply a supported invoker at zero
cost, configure the server-only database and worker credentials in the Preview
environment, and confirm one harmless run completes with the browser closed.
OAuth verification is separate and must wait for the approved connector
migration. Keep secrets out of Git, do not enable a paid fallback, and do not
claim production readiness from a free chat reply or CI alone.

## Current verification

Previous executable/source verification: **9249a949c8d8444a5e608a3d61fcf04931888e8e**.
[Windows workflow](https://github.com/vidit5791/Kernel-Axiom/actions/runs/48026514456)
and [web/database workflow](https://github.com/vidit5791/Kernel-Axiom/actions/runs/48026514249)
both passed. The Windows run repeated packaged and installed native-control tests,
embedded icon checks, actual installation and safe uninstall on a fresh runner.
[Final installer ZIP](https://github.com/vidit5791/Kernel-Axiom/actions/runs/48026514456/artifacts/16152277327)
is 117782002 bytes, SHA-256
`6e8f6485f7620d2c4146b6d03f1c39282e4edd6d51baac78edc6bfc1b2144618`;
expires 2027-03-08. The download page pins the independently verified f0cbccc
installer below; both contain the new icon. Subsequent changes to this record
and AGENTS.md are documentation-only, not a new executable release.

Icon/installer continuation (2026-12-08): the reference blue glass icon has been
prepared as square app artwork and wired into web/PWA PNGs, the desktop window
and tray, a seven-size Windows ICO, Packager executable resources, NSIS setup /
uninstaller resources and the installed-app icon registration. Regenerate the
committed PNG/ICO derivatives with `powershell -File scripts/build-icons.ps1`.
Implementation: present. Integration: passed on a fresh Windows Actions runner
at **f0cbccc6cd2f9fd414dfbd9e5264be4d12cd1977**. Both packaged and installed
app smoke tests passed, including native PC actions. Embedded setup/app/uninstall
icons, shortcut target, registry icon and preservation of an unrelated user file
on uninstall were verified. Production: not verified; installer remains unsigned. The new CI-only installer
smoke installs into a fresh runner directory, checks embedded icons and shortcuts,
launches the installed app, and checks uninstall preserves unrelated user files.
It refuses to run outside GitHub Actions or over an existing installation.
Provider/database configuration and all remaining master-prompt blockers below
remain unchanged. The source artwork is a prepared version of the supplied image,
not a byte-identical copy of the original attachment.

- New [web/database checks](https://github.com/vidit5791/Kernel-Axiom/actions/runs/48025369669)
  passed: 37 platform tests, 20 Vitest tests, five database suites, build, TypeScript,
  lint and two independent browser runs.
- New [Windows checks](https://github.com/vidit5791/Kernel-Axiom/actions/runs/48025369659)
  passed: nine native tests, builds/types, packaged and installed native smoke,
  NSIS install/uninstall and icon checks.
- [Windows build ZIP](https://github.com/vidit5791/Kernel-Axiom/actions/runs/48025369659/artifacts/16151633194):
  117825661 bytes; SHA-256 `514426bd0a6c30376d3ca56b57505e62d77b26e756ffbce66b254ddfc2063571`.
  GitHub sign-in is required; artifact expires 2027-03-08. Extract and run
  KernelAxiom-Setup-x64.exe. This is an unsigned test build, not a signed release.
- Preview for f0cbccc is READY; root GET returned 200. Cloud session still returns
  no-store 503 requiring SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY. Vercel lists
  zero project environment variables; live inference/agents remain blocked.
- The download page now uses this verified GitHub build instead of the obsolete
  Lovable asset endpoint and explains that AI needs provider configuration.
  Its deployed `/download` returned 200 with the verified artifact link, extraction
  instructions and provider requirement; the obsolete asset path was absent.
  The 9249a949 web/database workflow also passed:
  https://github.com/vidit5791/Kernel-Axiom/actions/runs/48026514249.

Previous runtime verification commit: **cbc76e328e6dd122574c36ff4e9e53c6569098c1**. All checks below passed against committed source without CI auto-formatting:
- [Web and database CI](https://github.com/vidit5791/Kernel-Axiom/actions/runs/47908329387):
  37 dependency-free platform tests, 20 Vitest tests, web build, TypeScript,
  lint (zero errors, eight existing warnings), two independent Chromium regeneration/mobile runs.
- [Windows CI](https://github.com/vidit5791/Kernel-Axiom/actions/runs/47908329632):
  nine native policy/proxy tests, Electron TypeScript/build, packaged-app/native
  smoke and NSIS installer build. That earlier run did not cover installation;
  the new run above now covers installation/uninstallation. Code signing and
  physical Windows 10/11 user-machine validation remain outstanding.
- Five SQL suites against disposable PostgreSQL 17 plus pgvector: platform,
  agent runtime, semantic memory, schedules and connectors. These exercise real
  database transactions, RLS, permissions, replay protection and lease recovery,
  using a CI auth fixture. They do not prove a deployed Supabase setup.
- CI applies all five committed migration files and compares them with their SQL
  mirrors; it no longer generates missing migrations or formats source before lint.
  The regeneration smoke awaits committed IndexedDB transactions and verifies both
  source and branch retain user/assistant messages. An earlier async polling defect
  in that test was fixed; the stronger test passed twice in the final run.
- Vercel preview for 40f270b is READY. GET /api/cloud/session returned an explicit
  no-store 503 configuration error on this audit. A deployed error page is not
  successful cloud authentication or inference.

## Feature ledger

“Contract” means deterministic provider fixtures, not an external service login
or response. “Database” means the disposable PostgreSQL integration suites.
No new cloud capability below is production-verified.

| Requirement / feature | Implemented | Integration-tested | Production-verified |
| --- | --- | --- | --- |
| Existing repository audit and preservation | Yes for this branch; other repositories mapped separately | Existing builds/tests preserved | No cross-repository consolidation |
| Groq, OpenRouter, Gemini, compatible model gateway | Yes: server keys/models, SSE cancellation, pre-output fallback, health | Contract and missing-config browser tests | Keyed providers disabled in the free deployment |
| Chat retry, edit and regeneration | Local branching retained; response stays active until final persistence | Branch unit tests and real IndexedDB/browser regeneration | No hosted authenticated chat test |
| Bounded autonomous loop | Yes: plan, tool requests, observations, review, finish evidence, checkpoints | Runtime contract tests plus database receipts/leases | Live local model call passed, deployed worker pending |
| Secure tool registry | Typed parameters, agent grants, limits, exact-action approvals, immutable intents, audit | Schema/rejection tests and database role/replay tests | Not verified live |
| Real research tool adapters | Brave search and SSRF-safe public page reading wired to worker | Contract, DNS/redirect/cancellation tests | No authorized live search-provider test |
| Durable semantic memory | Hosted embeddings, model/dimension fingerprint, owner/agent recall, edit invalidation, delete protection | Provider contracts and real pgvector retrieval/isolation | Blocked: embedding provider and Supabase |
| Memory management | User/agent notes, search, edit/delete, bounded reindex UI | API/SQL contracts; UI builds | Automatic conversation consolidation remains absent |
| One-time and recurring schedules | Daily, selected weekdays, anchored intervals, IANA zones, DST handling | Timezone tests plus real lease/deduplication/recovery SQL | Blocked: deployed scheduler |
| Conditional monitoring | Public text change and phrase transition checks, permission rechecks, baseline | Reader contract and revoked-permission SQL | No real scheduled monitoring run |
| Delegation and coordination | Approved owned-agent child tasks, result collection, depth/descendant bounds | Runtime/SQL tests, atomic replay protection | No live multi-agent task |
| Notifications and activity | Durable approval/completion/failure notifications; audit activity UI | Real database tests | No email or realtime push verification |
| GitHub OAuth | PKCE/state, encrypted owner-bound vault, callback, status, disconnect, public repository tool | Crypto/provider contracts and real SQL state/owner isolation | Blocked: OAuth app credentials and login |
| Other connectors | Not implemented | No | No |
| Ether 01 default | Not enabled; actual Qwen pipeline contract audited | Not integrated with this runtime | Blocked: live backend, credentials and tool-call compatibility |
| Computer control | Existing consent-gated Windows accessibility/input/workspace tools retained | Native policy + packaged Windows fixture | Physical user workflows and broader screen/app tools incomplete |
| Voice, artifacts and advanced chat | Existing browser voice/local workspace retained; expanded requested feature set incomplete | Existing unit/build smoke only | Physical microphone/live voice/sandbox not verified |
| Premium responsive UI | Cloud features integrated into existing settings; no new showcase | Mobile overflow and desktop browser smoke | Full accessibility/device audit outstanding |
| Supabase security | Owner RLS/composite FKs; service-only worker/vault RPCs; quota; same-origin mutations | Real database suites | No live two-account Supabase test |
| Export/deletion/privacy | Existing bounded export and note/agent/task controls retained | Existing tests only | Full account deletion and paginated export incomplete |
| Deployment and installer | Preview builds; unsigned NSIS setup with new app icon | Fresh Windows runner install, installed-app/native smoke, embedded icons, shortcuts and safe uninstall pass | No signing, physical user-machine validation, production promotion or live autonomous verification |

## Runtime behavior and limits

The text-only worker has been replaced. Each authenticated worker invocation
claims one leased task, restores its checkpoint and runs at most a 40-second
batch. The job has a 24-turn, 32-tool-call and 24-hour lifetime bound. Leases last
90 seconds. Retries recover persisted intent and receipts; normal yields reset
transport attempts without resetting the lifetime/turn budgets.

Available external tools: web_search, read_web, memory_search, memory_save,
agents_list, delegate_task, task_results, github_repositories. Internal plan,
review and finish tools record progress and verification. Memory writes and
delegation always require the user's approval of exact persisted arguments.
Their side effect and receipt commit in one SQL transaction. A lost response
does not duplicate a memory or child task. Delegation permits two levels and
eight descendants per root; active tasks are capped per account.

Read-only tools can retry after interruption. External content never grants
permissions. Finish rejects unknown receipt IDs and unobserved citation URLs;
this establishes provenance, not factual correctness of every generated claim.
No public shell, unrestricted desktop, arbitrary REST or messaging tool exists.

Semantic recall uses exact owner-filtered cosine search over matching embedding
model/dimension fingerprints, with explicit lexical mode when embeddings are
not configured. No ANN index or automatic consolidation is claimed. Embeddings
send note text to the chosen hosted provider. Editing clears stale vectors;
index writes compare expected content and cannot resurrect deleted notes.

Schedules persist separately from jobs. Each schedule check advances its next
occurrence and optionally enqueues one idempotent task atomically. Missed
occurrences combine into one run; intervals preserve cadence. Nonexistent DST
times are skipped and repeated wall times run once per local date. Page-change
monitoring first saves a baseline; phrase monitoring triggers on a new match.
Only the first 12,000 characters of public readable page text are monitored.
Three failed checks pause the schedule and notify the owner. Pause invalidates
the lease; deleting a schedule preserves existing task history.

GitHub OAuth uses S256 PKCE, a ten-minute single-use owner-bound state, AES-256-GCM
with owner/purpose authenticated data, and private database credential storage.
Disconnect cancels an in-flight callback, removes local credentials and attempts
remote grant revocation. Remote failure is disclosed. Only read:user is requested;
the tool lists up to 20 public owned repositories. No private-repository/write
scope is requested. Expiring tokens currently require reconnection; refresh
rotation, key rotation and the other providers are still outstanding. Sessions
use HttpOnly SameSite=Lax cookies for the OAuth return, with same-origin checks
on mutations.

## Earlier infrastructure audit and optional setup

The initial audit found **zero environment variables on Vercel kernel-axiom** and
**no projects visible through either connected Supabase account** (Primary or
kernel). No target database or authorized provider credentials can be inferred
from the separate Kernel application. Do not ask for secret values in chat.

1. Connect the intended Supabase project and inspect existing tables, extension
   schemas and migration history. Back up existing data. Apply the five committed
   migrations in timestamp order to disposable staging first, then run all SQL
   suites with appropriate staging test accounts. Never apply database/ci-auth.sql
   to a real Supabase project. The vector extension is expected in extensions;
   inspect/adapt an unapplied migration if an existing project differs.
2. Set server-only SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY (or SUPABASE_ANON_KEY),
   SUPABASE_SERVICE_ROLE_KEY, and a random KERNEL_WORKER_SECRET of at least 32
   characters. Create a real Supabase test account. Existing cloud login remains
   password-only with one-hour sessions; signup/recovery/refresh are unfinished.
3. Configure at least one hosted provider key and its supported model ID from
   .env.example. Set BRAVE_SEARCH_API_KEY for web search. Configure
   EMBEDDING_BASE_URL, EMBEDDING_API_KEY, EMBEDDING_MODEL and EMBEDDING_DIMENSIONS
   for semantic recall; enable EMBEDDING_SEND_DIMENSIONS only if supported.
   Free-tier quotas are provider-dependent.
4. Configure a durable external invoker to POST both /api/worker and
   /api/worker?mode=schedules with Authorization: Bearer <KERNEL_WORKER_SECRET>.
   Each invocation claims one item. Allow the request duration and cadence needed
   by the host; do not assume high-frequency Hobby cron or an indefinite request.
   Monitor queue delay and schedule lag. Browser polling is not the worker.
5. Register a GitHub OAuth app with callback
   https://<canonical-app-host>/api/cloud/connectors/github/callback.
   Set KERNEL_PUBLIC_URL to that HTTPS origin, GITHUB_OAUTH_CLIENT_ID,
   GITHUB_OAUTH_CLIENT_SECRET and CONNECTOR_ENCRYPTION_KEY (32 random bytes as
   64 hex characters). Keep the encryption key stable and server-side. Changing
   it without a migration invalidates stored connections.
6. Test two-account isolation, approval replay/denial, revoked permissions,
   crash-after-write recovery, delegation, monitoring, expired leases and real
   browser-closed execution. Verify the actual GitHub consent/callback/disconnect.
   No browser or mocked provider test substitutes for these checks.
7. Run live inference with Node 24:
   node --env-file=.env --experimental-strip-types scripts/verify-live-inference.mjs
   It consumes real provider quota, prints metrics only, and exits 2 if blocked.
   Controlled fallback injects an initial outage then requires a real response.
   Verify general/code/tool-call tasks separately; catalog health is insufficient.
8. Keep PR #3 draft until critical live/security checks pass. No production
   migration or promotion has been performed by this work.

## Outstanding implementation checklist

- [ ] Full cloud account lifecycle, refresh/recovery/revocation and desktop cloud login.
- [ ] Cloud conversation storage, projects/folders/search/pins, temporary chats,
      authenticated sharing and model comparison; preserve local conversations.
- [ ] Automatic semantic conversation recall/consolidation, project knowledge,
      agent workspaces and proactive recommendation policy.
- [ ] News/deep-research reports, source reliability, document/PDF/image analysis
      and authorized social/trend APIs.
- [ ] General event/webhook triggers, email delivery, realtime push/activity,
      scheduling capacity/lag monitoring and configurable retry policy.
- [ ] GitHub refresh rotation/private-scoped GitHub App tools; Gmail, Calendar,
      Drive, Docs, Sheets, Notion, Slack, Discord, Outlook, OneDrive, REST and MCP
      OAuth/tool adapters with provider-specific permissions and approval gates.
- [ ] Live Ether 01 integration, accurate provider/model provenance and tool-call
      compatibility. Do not default to an unverified backend.
- [ ] Resolve separate Kernel production application/data integration without
      deleting functionality; repair its waiting-reply path and Design Lab there.
- [ ] Screen/image understanding, application launching and verified multistep
      desktop workflows; no public computer-control endpoint.
- [ ] File/image/PDF attachments, isolated code execution, artifacts/interactive
      previews, mathematical rendering and advanced voice conversations.
- [ ] Licensed Bluma/Skiper/Bencho effects in functional components, broader
      keyboard/accessibility/light-dark/device validation.
- [ ] Paginated export, full account deletion, usage monitoring, structured
      production observability, secrets rotation and independent security review.
- [ ] Real provider/embedding/OAuth/Supabase/worker E2E, code signing and physical
      Windows 10/11 user-machine validation, followed by authorized production deployment.
