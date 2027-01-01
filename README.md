# Kernel Axiom

**A local-first AI assistant for understanding and working with your desktop.**

Kernel Axiom brings model-powered chat, a personal workspace, and approval-gated Windows computer interaction into one desktop application. It is designed around a simple principle: the user stays in control of their data and every consequential computer action.

> **Project status:** Windows-first release candidate (0.2.0-rc.1). The build is an unsigned, owner-test prerelease, not a stable public release. Computer interaction and user-invoked code execution can affect real files and applications. Review every approval request and keep backups of important data.

## Working alongside a Windows app

- **Show me where.** With PC control off, open **Screen guide** from the header or tray. Choose a visible window, type a label such as “Where is the Save button?” or use **Mic**, then select **Find**. Choose a result if several match. The guide reads Windows accessibility labels locally. It never clicks or sends the labels to a model. It rechecks the highlighted control for up to eight seconds and clears the marker if the control disappears, moves or becomes covered. Press Escape in the panel to close it. Custom canvases and controls without accessible names may have no match.
- **Do it with me.** Choose a tool-capable model, enable **PC setup**, and use the floating panel to start a task or change the instructions. **Mic** drafts text locally for review. Only **Send** submits the draft. A new instruction withdraws a pending approval and skips remaining calls from the old reply. After steering, pointer actions require another inspection. Work already sent to Windows cannot be undone by steering.
- **Review or stop.** **Review in Axiom** opens the app for a decision. It cannot approve a request. Use **Stop** or **Ctrl + Alt + Esc** to revoke control immediately.

## What it does today

- **Local-first conversations and notes.** Chats, tasks, memory notes, and settings are stored in the browser's IndexedDB database through Dexie.
- **Local text or bring your own model.** Windows x64 offers an optional verified Qwen2.5-Coder 1.5B download (~1.12 GB) that runs without an API key or Ollama. It is text-only; agent tasks require a separately configured tool-capable model.
- **Desktop credential handling.** On Electron, API keys are protected with Electron `safeStorage`; in a normal browser session, keys are held in memory only.
- **Windows computer interaction.** The desktop app can inspect Windows accessibility information and, with approval, click, type text, use keyboard shortcuts, and scroll.
- **Workspace tools.** Choose a folder for file operations. File APIs validate paths against that workspace; approved supported commands can run on Windows with the native AppContainer launcher. The staged workspace is bounded, network access is denied, and changes are copied back only on successful completion.
- **User-controlled actions.** Risky agent tools request approval before execution. Computer observations expire and are consumed by one action; stopping the session revokes access.
- **Offline voice commands.** Explicit listening with Windows English speech recognition; input detaches between utterances. Voice cannot approve computer or file actions.
- **Bounded task recovery.** Multi-step plans have ordered progress and capped retries. Interrupted, stopped, or failed conversations can be explicitly continued after reviewing recorded progress; unresolved side effects stay locked while read-only inspection remains available.

## What it is not yet

Kernel Axiom is not yet a continuous live-video computer agent, a multi-agent research framework, or a cross-platform computer-control runtime. Visual inspection is a one-shot, approval-gated selected-window capability on Windows. macOS native PC control, continuous vision, and reliable embedded local agent tool calling are not current capabilities.

The project takes inspiration from research into computer-use agents and real-time desktop assistance, including NVIDIA NOCA and OpenAI Skydive. Kernel Axiom is an independent project and is not affiliated with or endorsed by either organization.

## Screenshots and product direction

The agent validates bounded plans before tool execution and requires a fresh desktop inspection after each successful computer action. Optional visual inspection captures one selected window after approval; visual clicks name their target, disclose model-reported confidence, and are rejected if the window changed after capture. These controls improve task discipline but do not establish full visual understanding or guarantee task success. See [the architecture](docs/architecture.md), [security model](docs/security.md), and [roadmap](docs/roadmap.md) for the current design and planned work.

## Windows release candidate

See [release notes and installation requirements](docs/RELEASE-CANDIDATE.md). Obtain the exact installer and SHA-256 checksum from a verified GitHub release. Until a draft is deliberately published, it is available only to authorized maintainers. This unsigned preview does not check for or install automatic updates.

## Developer quick start

### Requirements

- Windows 10/11 for the current Electron computer-control experience.
- Node.js 24.
- Bun.

### Install and run

```powershell
bun install --frozen-lockfile
bun run dev
```

In a second terminal:

```powershell
bun run electron:dev
```

Axiom opens directly in chat. Type a request or choose an example to edit before sending.
Existing model settings stay in place. On a fresh profile, online messages go to
Pollinations. Availability varies. Open **Free online chat** to test with a
short question or select **Other models** for advanced settings.

For private text chat, choose **Download and use local chat** and confirm the 1.12 GB download. Axiom tests a local reply before switching. This model cannot use PC tools.

In the Windows app, open **PC setup** and choose **Check and enable PC control**.
Axiom tests the current model with a single harmless tool request, then asks for
native session permission. Review each action. Try inspecting a blank Notepad
window first. **Stop PC** or **Ctrl+Alt+Esc** revokes access. Actions already
sent cannot be undone. Choose a folder under **Files and commands** only for
file tasks. Command execution requires separate approval and the isolation helper.

Legacy hosted free models and Kernel AI require a working backend and available provider quota. For offline text, select Built-in local text and approve the one-time verified download; no Ollama required. For agent tasks, use a configured reliable tool-capable provider or Ollama model. Configure Ollama origins for `app://kernel` and `http://localhost:8080`. OpenAI-compatible endpoints can also be configured. Demo mode cannot enable PC control.

## Computer interaction and safety

- Computer interaction is currently supported only in the Windows Electron app. The website cannot control your PC.
- The agent reads Windows accessibility labels and controls, and can optionally request a one-shot screenshot of a selected app window after approval. Canvas-based apps and some browser content may still be difficult to interpret.
- Inspection may send visible application text to your selected model provider after approval. Do not approve inspection when sensitive information is visible unless you intend to share it.
- Password fields, elevated applications, and Windows security prompts require manual interaction.
- **Stop PC**, the tray menu, or **Ctrl+Alt+Escape** revoke computer access and terminate the automation helper. Input already delivered to another application cannot be undone.
- Observations expire after two minutes and authorize one action. The native helper validates the target window, bounds, and foreground focus.
- Workspace file APIs reject paths that resolve outside the selected folder, including through links.
- **Command execution:** Windows commands require a separate native confirmation and a verified AppContainer launcher, which uses a disposable workspace copy and no declared network capability. This is not a VM, and the folder itself is not a sandbox. Read [the limits](docs/security.md) before use.

Read the [security model and threat boundaries](docs/security.md) before enabling computer interaction.

## Development

Common commands:

| Command | Purpose |
| --- | --- |
| `bun run dev` | Start the web development server |
| `bun run electron:dev` | Start the Electron desktop app |
| `bun run test` | Run the Vitest suite |
| `bun run test:computer` | Run native computer-policy and API-proxy tests |
| `bun run lint` | Run ESLint |
| `bunx tsc --noEmit` | Type-check the web application |
| `bunx tsc -p tsconfig.electron.json` | Type-check Electron code |
| `bun run build` | Build the web application |
| `bun run electron:build` | Build the desktop application and Windows installer |

Before submitting a change, run the relevant tests and type checks. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Repository map

```text
.
├── electron/                 # Electron main process, preload, native desktop APIs
├── public/                   # Static public assets
├── scripts/                  # Desktop build and installer scripts
├── src/
│   ├── routes/               # App routes and server/API routes
│   ├── components/           # React UI components
│   ├── lib/kernel/            # Agent, model client, local database, bridge and types
│   └── ...                   # App entry points, styles and assets
├── docs/                     # Architecture, security and roadmap documentation
├── .github/                  # Issue and pull-request templates
├── AGENTS.md                 # Repository-specific engineering rules
└── README.md
```

The map highlights the main boundaries; consult the source tree for the complete file layout.

## Privacy overview

Kernel Axiom is local-first, not fully offline. Conversation and note data are stored locally by default, but model prompts are sent to the provider you select. Approved computer inspection can also send visible app text to that provider. Hosted backend features may process requests on their server. Review the provider and backend privacy terms before using sensitive information.

API keys must never be committed to this repository, placed in browser storage, or included in issue reports.

## Roadmap

The planned direction is to evolve the current Windows-first app into a more capable computer-use system through:

1. Stronger perception and task-state verification.
2. A planner / executor / assessor architecture with inspectable execution traces.
3. Explicitly isolated execution and tighter permission boundaries.
4. A richer real-time desktop interaction layer, with user interruption taking priority.
5. Cross-platform support after the runtime boundaries are ready.

These are goals, not claims about features already shipped. See [ROADMAP.md](docs/roadmap.md).

## Contributing

Bug reports, security reports, documentation improvements, and code contributions are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md).

## License

Kernel Axiom is licensed under the [Apache License, Version 2.0](LICENSE). You may obtain a copy of the License at https://www.apache.org/licenses/LICENSE-2.0. Unless required by applicable law or agreed to in writing, software distributed under the License is provided on an “AS IS” BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND. See [NOTICE](NOTICE) for project attribution and third-party notices.

---

Kernel Axiom is an independent project. Product names and marks belonging to other organizations remain the property of their respective owners.
