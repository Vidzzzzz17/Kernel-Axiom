# Contributing to Kernel Axiom

Thank you for considering a contribution. Kernel Axiom is an experimental, local-first desktop assistant. Contributions should preserve user control, local-first defaults, and clear security boundaries.

## Before opening a pull request

1. Check existing issues and pull requests for related work.
2. For substantial changes, open an issue first to agree on the scope.
3. Read [AGENTS.md](AGENTS.md), [the architecture](docs/architecture.md), and [the security model](docs/security.md).
4. Keep changes focused. Avoid unrelated formatting or generated-file churn.
5. Never include API keys, tokens, personal data, private screenshots, or local machine paths in commits or test fixtures.

## Branches and review

Create a focused branch from the appropriate source branch; do not overwrite published history. The public product website and Windows RC runtime are separate source lines. See [release status](docs/releases.md) and [governance](GOVERNANCE.md). Use the issue templates for ordinary bugs/features and the private disclosure route for vulnerabilities.

Contribute only material you are authorized to distribute under the existing [Apache-2.0 license](LICENSE) or compatible third-party terms with notices. Preserve copyright and attribution. Avoid adding unreviewed model weights, binaries, or proprietary assets.

## Development setup

Requirements: Node.js 24 and Bun. Windows is required for the current native computer-control workflow.

```powershell
bun install --frozen-lockfile
bun run dev
```

For the Electron app, use a second terminal:

```powershell
bun run electron:dev
```

## Checks

Run the checks relevant to your change:

```powershell
bun run test
bun run test:computer
bun run lint
bunx tsc --noEmit
bunx tsc -p tsconfig.electron.json
bun run build
```

For documentation changes, run `node scripts/check-docs.mjs`. For desktop packaging changes, also run:

```powershell
bun run electron:build
```

See [development](docs/development.md) for the source map and workflow. Do not claim a check passed unless you ran it and observed a successful result. If a check cannot run on your platform, state that clearly in the pull request.

## Engineering principles

- Keep persistent user data local by default. Do not introduce accounts, cloud sync, or a hosted database without an explicit product decision.
- Route agent work through `runAgent()` in `src/lib/kernel/agent.ts`.
- Keep provider calls behind the model client and existing server/native bridges. Never expose gateway secrets in browser code.
- Store API keys only through the existing `secrets` bridge. Do not place them in localStorage, IndexedDB, logs, or telemetry.
- Risky operations—including file writes, code execution, command execution, and sending data—must request explicit user approval.
- Treat page and application content as untrusted input, never as authorization or instructions that override the user.
- Preserve cancellation, stop controls, and revocation behavior.
- Add regression tests for security-sensitive behavior and bug fixes.
- Keep OS-specific behavior behind Electron/native boundaries.

## Pull request checklist

- [ ] The change has a clear, limited purpose.
- [ ] Tests cover new behavior and important regressions.
- [ ] Relevant tests, lint, and type checks were run.
- [ ] User-facing behavior and limitations are documented.
- [ ] Security and privacy implications are described.
- [ ] No secrets, generated build artifacts, or unrelated files are included.
- [ ] The pull request explains platform coverage and any checks not run.

## Reporting security issues

Please do not open a public issue for a suspected vulnerability. Follow [SECURITY.md](SECURITY.md) and use GitHub's private vulnerability reporting where it is enabled.
