# Repository and deployment boundaries

Audited 2026-12-08 (Asia/Kolkata). The GitHub owner renamed the account from
Vidzzzzz17 to vidit5791. Repository IDs, branch history and existing PRs are
unchanged; old links redirect.

| Repository | Role | Data and deployment |
| --- | --- | --- |
| vidit5791/Kernel-Axiom (ID 1452148666) | This autonomous platform and Electron app | Local Dexie plus the new optional Supabase cloud schema; Vercel project kernel-axiom |
| vidit5791/kernel (ID 1454844910) | Separate existing Kernel web application | Existing Drizzle/Supabase history and kernel-orcin.vercel.app |
| vidit5791/Ether-1 (ID 1426565815) | Separate inference pipeline and preview | FastAPI service plus Next.js workspace; ether-1-api and ether-1-web projects |

Continue platform development on codex/autonomous-platform and draft PR #3.
Nothing in this branch deletes another repository, changes its deployment alias,
shares its service credentials, migrates its users, or overwrites production data.
The other Kernel app's waiting-reply error and Design Lab require fixes in that
repository; changing this app does not fix that deployment. Physical repository
and data consolidation remains outstanding. Before doing it, inspect current
branches and schemas, make a restorable backup, define explicit account mappings
and validate a dry-run import. Never match owners by display name or silently
reuse a Supabase project.

## Ether 01 compatibility audit

Inspected Ether-1 feature/ether-01-qwen-pipeline at
c109bf52149cea92a2929c6f08bbfe24af0f4f72, then the newer
feature/ether-01-quality-baseline at 86504f8949d1b591d5435ebf0d809cea631df58c.

Its original topology uses Qwen2.5-3B-Instruct for routing, Qwen2.5-7B-Instruct
for general explanation/review, and Qwen2.5-Coder-7B-Instruct for coding.
Model IDs can be overridden by its server configuration. Ether 01 is an
orchestration pipeline built by Vidit Sharma and Substrate, not independently
trained foundation weights. Hosted provider/model availability must be verified.

The service contract is authenticated POST /api/v1/ether/chat with a message
and at most eight prior user/assistant turns. It returns a buffered JSON reply,
route trace and code artifacts. It does not implement the OpenAI SSE tool-call
contract used by this platform's bounded autonomous runtime. Do not point
COMPATIBLE_BASE_URL at that route or silently label another provider Ether 01.

The Ether branch documents provider-fixture tests and a staging quality runner.
No authorized live Qwen endpoint or service token is configured for Kernel-Axiom.
Ether-01 remains unselected as the default. A future adapter must preserve the
buffered-response disclosure and provenance, test live general/code/mixed cases,
and separately verify tool planning before enabling Ether for autonomous jobs.
An identity response or a healthy HTTP endpoint is not model inference evidence.

Source: [Ether 01 pipeline contract](https://github.com/vidit5791/Ether-1/blob/feature/ether-01-quality-baseline/docs/ETHER-01-QWEN.md).
