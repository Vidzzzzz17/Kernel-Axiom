# Security Policy

## Supported versions and scope

Kernel Axiom is experimental, Windows-first, single-user software with a web workspace and optional desktop capabilities. Security fixes are considered for the default branch and current candidate branches. There are no formal LTS or support deadlines. The 0.2.0 RC1 installer is an unsigned evaluation candidate, not a production release. Consult [release status](docs/releases.md).

## Responsible disclosure

**Do not post vulnerability details, credentials or exploit code in public issues.**

Private vulnerability reporting is enabled. Use the [GitHub Security tab](https://github.com/Vidzzzzz17/Kernel-Axiom/security) → **Report a vulnerability** as a community reporter. If the reporting interface is unavailable, contact the repository owner through a verified private channel to arrange safe disclosure; do not post the details publicly. Include:

- Affected version or exact source commit, component and platform.
- Reproduction conditions, expected vs actual behavior, potential impact.
- Minimal sanitized proof using disposable accounts and files.
- Any relevant logs without secrets, private data or third-party content.

Maintainers aim to assess reports as soon as practical; no SLA or bounty is promised. Coordinate disclosure after the issue has been assessed and remediation timing agreed.

## System and security boundaries

| Surface | Required security properties |
| --- | --- |
| Electron main and preload | Validate sender/frame/origin, argument schema and permissions. Keep renderer sandboxed and Node integration disabled. |
| Agent, tool registry and approval | Treat model output and application/page/document text as untrusted. Bind approval to the exact operation, target and scope. Reject stale, replayed or malformed actions. |
| Native Windows input | Validate fresh, single-use observation, window identity, coordinates and foreground; stop/revoke promptly and never silently retry uncertain side effects. |
| Workspace and process execution | Keep file operations inside selected roots, including links/junctions. Never claim directory selection restricts shell access. RC isolation requires independent testing. |
| Provider and hosted routes | Validate destinations, bound inputs/outputs and maintain credential isolation; be transparent about data leaving the device. |
| Credentials and local persistence | Keep keys out of browser persistent storage, logs, telemetry and public reports; OS-backed desktop protection when available. |
| Release pipeline | Build from reviewed exact commits, pin/verify model and runtime assets, preserve signing and digest checks. Never silently publish unsigned artifacts. |

## Reportable findings

Report bypasses of approval or revocation, unauthenticated/unauthorized IPC, cross-boundary file access, command injection, privilege escalation, credential exposure, unsafe URL routing/SSRF, persistent injection that leads to unintended actions, model/runtime tampering, and release or update-integrity failures. Assess severity by reachable attacker inputs, privileges, data exposure and practical impact. Do not treat tests or product claims as proof that a boundary cannot fail.

## Repository controls

GitHub private vulnerability reporting, dependency graph, Dependabot alerts, secret scanning, push protection and default CodeQL scanning are enabled. Automated checks are additional signals, not an independent security assessment or a guarantee that all vulnerabilities are detected. Review alerts and release audit reports before distribution.

## Known limitations

- Main-branch shell commands are not OS-sandboxed. A selected workspace is only a starting directory for arbitrary commands. RC1's staged AppContainer path is a separate experimental implementation.
- Desktop control is Windows-only; the website cannot perform native PC actions. Accessibility can be incomplete, and delivered input may not be reversible.
- Hosted model prompts and approved context leave the device. Local-only RC text inference is separate from the tool-enabled agent.
- The candidate is unsigned, physical-device and update validation remain outstanding, and dependency audit advisories require triage. No security audit certification is claimed.

These limitations are not blanket exclusions from reporting. Review unexpected boundary failures and real regressions. See [security model](docs/security.md) for implementation context.
