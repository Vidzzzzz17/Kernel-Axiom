# Security Policy

Kernel Axiom interacts with local applications and files. Security reports are especially important.

## Supported versions

Security fixes are currently considered for the latest code on the default branch. There are no formal long-term-support branches or guaranteed maintenance windows yet.

## Reporting a vulnerability

Please do not publish exploit details in a public issue, discussion, or pull request.

If GitHub private vulnerability reporting is enabled for this repository, use **Security → Report a vulnerability**. Otherwise, contact the repository owner privately through a trusted channel available from the GitHub profile and ask for a secure reporting route. Do not include secrets or personal data in the initial report.

Please include, where safe:

- A concise description of the affected component.
- The impact and conditions required to reproduce the issue.
- A minimal proof of concept that does not access another person's data or cause damage.
- The affected commit or release, if known.

## What to expect

This is a maintainer-led project and does not currently promise a response or remediation deadline. Reports will be assessed as soon as practical. Please allow maintainers time to investigate before public disclosure.

## Security-sensitive design areas

- Electron main/preload process boundaries and IPC sender validation.
- Credential storage and provider/backend request routing.
- Approval, cancellation, and revocation for computer and workspace tools.
- Workspace path validation and process execution.
- Untrusted content passed to the agent.
- Dependency and release workflow integrity.

## Known limitations

The project is experimental. Approved Windows command execution uses an AppContainer and disposable staged workspace with no declared network capabilities; it is not a VM or a defense against OS-level exploits. Selecting a workspace alone is not a security boundary. Non-Windows development fallback is unrestricted and not suitable for untrusted commands. See [security model](docs/security.md). The unsigned release candidate is for owner testing only; automatic updates are disabled. Computer interaction is Windows-only and approval-gated; it is not a guarantee that every downstream application action can be reversed.
