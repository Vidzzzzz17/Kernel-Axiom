<div align="center">
  <img src="public/axiom-logo.svg" alt="Kernel Axiom logo" width="88" />
  <h1>Kernel Axiom</h1>
  <p><strong>An open-source, local-first AI workspace for your computer.</strong></p>
  <p>Chat. Understand context. Plan work. Act with your permission.</p>
  <p>
    <a href="https://kernel-axiom.vercel.app/">Website</a> ·
    <a href="https://kernel-axiom.vercel.app/app">Web workspace</a> ·
    <a href="https://github.com/Vidzzzzz17/Kernel-Axiom/releases">Releases</a> ·
    <a href="docs/README.md">Documentation</a>
  </p>
  <p>
    <a href="LICENSE"><img alt="Apache-2.0 license" src="https://img.shields.io/badge/License-Apache--2.0-1677ff" /></a>
    <a href="https://github.com/Vidzzzzz17/Kernel-Axiom/actions"><img alt="GitHub Actions" src="https://img.shields.io/badge/CI-GitHub_Actions-24292f?logo=githubactions" /></a>
    <img alt="Windows first" src="https://img.shields.io/badge/Platform-Windows_x64-0078D4" />
    <img alt="Experimental desktop" src="https://img.shields.io/badge/Desktop-experimental-f4b860" />
  </p>
</div>

## Overview

Axiom is an independent project by Substrate, maintained through this repository. It combines model-powered conversations, a personal workspace and approval-gated desktop tools. The aim is to make AI useful on a user's own machine without surrendering control over files, applications or credentials.

> **Release status:** the website is public. The newer Windows 0.2.0 RC1 is an unsigned, owner-evaluation draft, not a stable public download. See [release status and requirements](docs/releases.md) before installing or redistributing anything. The default branch and the RC source are not identical.

## Capabilities

| Capability | Current default branch | Windows 0.2.0 RC1 source |
| --- | --- | --- |
| Conversations, notes, saved tasks and local history | Available | Available |
| Configurable AI providers | Available | Available |
| Approved accessibility inspection, click, type, keys and scroll | Windows Electron | Faster bounded native helper and result checks |
| Workspace file operations | Selected folder | Selected folder |
| Command execution | **Not sandboxed** | Staged Windows AppContainer path; still experimental |
| Optional local text without Ollama | Not bundled in this branch | Pinned Qwen/llama.cpp download, text only |
| Local speech commands | Not part of the verified main release | Explicit Windows English speech recognition |
| Visual context | Accessibility-first | Optional configured vision provider; not continuous |
| Windows installer | Development build | Runner-tested, unsigned RC; draft only |

The browser workspace cannot control the local PC. Physical-device verification, signing, dependency review, and update/rollback validation remain outstanding. No claim of feature parity with NVIDIA NOCA or OpenAI Skydive is made.

## Getting started

- **Explore:** [Product website](https://kernel-axiom.vercel.app/) and [browser workspace](https://kernel-axiom.vercel.app/app).
- **Develop:** clone the repository, install Node.js 24 and Bun, then run:

```sh
git clone https://github.com/Vidzzzzz17/Kernel-Axiom.git
cd Kernel-Axiom
bun install --frozen-lockfile
bun run dev
```

Follow the URL printed by Vite; use `/app` for the workspace. For desktop development on Windows, open another terminal in the repository:

```powershell
bun run electron:dev
```

Axiom opens directly in chat. Type a request or choose an example to edit before sending.
Existing model settings stay in place. On a fresh profile, online messages go to
Pollinations. Availability varies. Open **Change connection** to test with a
short question or select **Other models** for advanced settings.

In the Windows app, open **PC setup** and choose **Check and enable PC control**.
Axiom tests the current model with a single harmless tool request, then asks for
native session permission. Review each action. Try inspecting a blank Notepad
window first. **Stop PC** or **Ctrl+Alt+Esc** revokes access. Actions already
sent cannot be undone. Choose a folder under **Files and commands** only for
file tasks. Approved commands run without a sandbox.

For the optional no-Ollama local text model, see the separate [RC1 implementation documentation](https://github.com/Vidzzzzz17/Kernel-Axiom/tree/release/axiom-0.2.0-rc.1/docs/EMBEDDED-TEXT.md). It needs a one-time verified download (~1.12 GB) and is not a tool-capable or vision model.

## Repository layout

```text
Kernel-Axiom/
├── .github/              # Community templates, ownership and CI
├── docs/                 # Developer guide, security model and release status
├── electron/             # Main/preload, Windows computer and file boundaries
├── public/               # Public static assets, manifest and branding
├── scripts/              # Build, installer and validation tooling
├── src/
│   ├── assets/           # Application assets
│   ├── components/       # Workspace and marketing UI
│   │   └── marketing/    # Product-site components and illustrations
│   ├── lib/kernel/       # Agent orchestration, model client and local data
│   └── routes/           # Website, /app and hosted API endpoints
├── LICENSE               # Apache-2.0
├── NOTICE                # Project and third-party notice
└── README.md
```

Build outputs and model weights are not source files. Keep platform-specific logic behind the native bridge and preserve the existing route, installer and application boundaries.

## Developer checks

| Command | Purpose |
| --- | --- |
| `bun run test` | Application regression tests |
| `bun run test:computer` | Native policy/proxy tests |
| `bun run lint` | Lint |
| `bunx tsc --noEmit` | Application type check |
| `bunx tsc -p tsconfig.electron.json` | Desktop type check |
| `bun run build` | Web build |
| `bun run electron:build` | Desktop build; not publication |

See the [developer guide](docs/development.md), [architecture](docs/architecture.md), and [contributing guide](CONTRIBUTING.md).

## Security and privacy

Axiom stores conversations and workspace state locally by default, but configured hosted models receive prompts and approved context. Local-first does not mean all inference is offline. Desktop credentials use Electron's OS-backed storage where available; browser credentials are memory-only. Never share secrets, private screenshots, or real user data in public reports.

Computer interaction can affect other applications. Main-branch shell commands are not OS-sandboxed and can operate outside a selected folder. Use a disposable workspace for evaluation. Read the [security policy](SECURITY.md) and [threat boundaries](docs/security.md).

## Project resources

- [Documentation index](docs/README.md) · [Architecture](docs/architecture.md) · [Roadmap](docs/roadmap.md)
- [Release status](docs/releases.md) · [Changelog](CHANGELOG.md) · [Support](SUPPORT.md)
- [Contributing](CONTRIBUTING.md) · [Code of conduct](CODE_OF_CONDUCT.md) · [Governance](GOVERNANCE.md)
- [Security policy](SECURITY.md) · [Licensing and third-party components](docs/licensing.md)

## License

Source code is available under the [Apache License 2.0](LICENSE). See [NOTICE](NOTICE) and [licensing documentation](docs/licensing.md) for attribution and redistribution considerations. Third-party components and project marks may have separate terms.

Axiom is an independent project, not affiliated with or endorsed by OpenAI, NVIDIA or other referenced products.
