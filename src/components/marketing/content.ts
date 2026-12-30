export type MarketingPage = { key: string; path: string; title:string; label:string; intro:string; kind:string; visual:string; sections:[string,string][]; links:[string,string][] };
export const pages:MarketingPage[]=[
  {
    "key": "browser-agent",
    "path": "/features/browser-agent",
    "title": "Browser & computer use.",
    "label": "Browser & Computer Use",
    "intro": "An AI workspace that works with supported Windows controls, finds information, and lets you approve its next move.",
    "kind": "feature",
    "visual": "computer",
    "sections": [
      [
        "Built for everyday tasks",
        "Inspect accessible foreground controls, prepare research and review proposed edits without surrendering control."
      ],
      [
        "Fresh context, each step",
        "The Windows candidate refreshes observations around individual approved actions; it does not assume the screen is unchanged."
      ],
      [
        "Quicker responses",
        "A persistent native worker reduces repeated process startup. Actual timing varies by device; see the release checks."
      ]
    ],
    "links": [
      [
        "Release verification",
        "/blog/performance"
      ],
      [
        "Getting started",
        "/docs"
      ]
    ]
  },
  {
    "key": "password-manager",
    "path": "/features/password-manager",
    "title": "Keep credentials separate from the agent.",
    "label": "Credential protection",
    "intro": "Connect a model without handing its keys over to your chat history. No general password autofill or payment vault is available yet.",
    "kind": "feature",
    "visual": "security",
    "sections": [
      [
        "OS-protected model keys",
        "Desktop provider credentials use Electron secure storage when the operating system supports it."
      ],
      [
        "No password autofill",
        "Axiom does not provide a general vault, password manager import, passkey handling or automatic card payment."
      ],
      [
        "Review every important action",
        "Desktop permissions are temporary. Stop can revoke an active control session."
      ]
    ],
    "links": [
      [
        "Security and privacy",
        "/privacy"
      ],
      [
        "Data handling",
        "/policy/privacy"
      ]
    ]
  },
  {
    "key": "agents",
    "path": "/features/agents",
    "title": "One agent. A clear sequence of work.",
    "label": "Agents",
    "intro": "Plan a task, use available tools and inspect the evidence before calling it done.",
    "kind": "feature",
    "visual": "agent",
    "sections": [
      [
        "Plan",
        "A bounded task loop records the goal and next steps."
      ],
      [
        "Act and observe",
        "Available tools vary by model and environment. Consequential actions require human review."
      ],
      [
        "Verify",
        "Current-step observations and receipts are used by the release candidate to reject unsupported completion claims."
      ]
    ],
    "links": [
      [
        "Local memory",
        "/features/memory"
      ],
      [
        "Developer documentation",
        "/developers"
      ]
    ]
  },
  {
    "key": "memory",
    "path": "/features/memory",
    "title": "Bring useful context back into view.",
    "label": "Memory",
    "intro": "Save notes and revisit task history on the device, rather than repeating the same background each session.",
    "kind": "feature",
    "visual": "memory",
    "sections": [
      [
        "A local library",
        "Notes and task history use IndexedDB on the device."
      ],
      [
        "Review and remove",
        "Open the relevant workspace surface to inspect and manage saved context."
      ],
      [
        "No hidden syncing",
        "No public cross-device memory synchronization is promised in this release."
      ]
    ],
    "links": [
      [
        "Privacy",
        "/privacy"
      ],
      [
        "Open workspace",
        "/app"
      ]
    ]
  },
  {
    "key": "developers",
    "path": "/developers",
    "title": "Build with Axiom.",
    "label": "Developers",
    "intro": "An open development project for agent runtimes, model providers and native Windows integration.",
    "kind": "feature",
    "visual": "code",
    "sections": [
      [
        "Source and architecture",
        "The Electron bridge, agent loop and React workspace are in the project repository."
      ],
      [
        "Model configuration",
        "Use a supported API endpoint and model in Settings. Optional local text inference in RC1 needs a one-time model download."
      ],
      [
        "CLI & MCP",
        "Developer tool interfaces remain evolving. No public MCP server or CLI compatibility is claimed for the candidate."
      ]
    ],
    "links": [
      [
        "Read source",
        "https://github.com/Vidzzzzz17/Kernel-Axiom"
      ],
      [
        "Documentation",
        "/docs"
      ]
    ]
  },
  {
    "key": "privacy",
    "path": "/privacy",
    "title": "Your work stays yours.",
    "label": "Security & Privacy",
    "intro": "Know what stays local, what leaves your device, and where the current boundaries are.",
    "kind": "feature",
    "visual": "security",
    "sections": [
      [
        "Local-first storage",
        "Task history and saved notes are stored on your device. Hosted inference and explicit web research can send necessary input outside it."
      ],
      [
        "Bounded desktop access",
        "Enable sessions deliberately, review consequential actions and Stop when you want to take over."
      ],
      [
        "Release limitations",
        "Independent dependency review, trusted Windows signing and physical-device testing are not complete. Do not treat this as a production security certification."
      ]
    ],
    "links": [
      [
        "Data handling",
        "/policy/privacy"
      ],
      [
        "Trust and validation",
        "/trust"
      ]
    ]
  },
  {
    "key": "operations",
    "path": "/blog/operations",
    "title": "A little less busywork for operations.",
    "label": "Operations",
    "intro": "Example workflow: turn a set of provided notes into a reviewable project checklist.",
    "kind": "article",
    "visual": "agent",
    "sections": [
      [
        "01. Set the goal",
        "Explain what you need; supply only the relevant project context."
      ],
      [
        "02. Review the plan",
        "Axiom can help structure the work; check the proposed steps before approving any actions."
      ],
      [
        "03. Validate the output",
        "Review the checklist and use it in your existing tools. This example is illustrative, not a deployed operations integration."
      ]
    ],
    "links": [
      [
        "Agents",
        "/features/agents"
      ]
    ]
  },
  {
    "key": "hr",
    "path": "/blog/hr",
    "title": "Organize hiring workflows, thoughtfully.",
    "label": "Hiring teams",
    "intro": "Example workflow: draft a role description and a consistent interview checklist from provided information.",
    "kind": "article",
    "visual": "memory",
    "sections": [
      [
        "Start with public or authorized materials",
        "Avoid sharing sensitive candidate records or unnecessary identifiers."
      ],
      [
        "Draft structured notes",
        "Ask for a checklist, responsibilities or interview topics. Review accuracy and fairness."
      ],
      [
        "Keep decisions human",
        "Axiom is not an automated hiring or candidate-selection system. No recruitment service integration is claimed."
      ]
    ],
    "links": [
      [
        "Privacy boundaries",
        "/privacy"
      ]
    ]
  },
  {
    "key": "sales",
    "path": "/blog/sales",
    "title": "Make research easier for sales teams.",
    "label": "Sales",
    "intro": "Example workflow: build a research brief and draft a follow-up for human review.",
    "kind": "article",
    "visual": "computer",
    "sections": [
      [
        "Gather information",
        "Use available research tools and supplied materials for a concise account brief."
      ],
      [
        "Review the sources",
        "Verify company names, dates and links. Hosted models and search may need internet access."
      ],
      [
        "Prepare, don't send automatically",
        "Draft outreach for review. No CRM or email-send integration is advertised as ready."
      ]
    ],
    "links": [
      [
        "Browser & computer use",
        "/features/browser-agent"
      ]
    ]
  },
  {
    "key": "use-developers",
    "path": "/blog/developers",
    "title": "A workspace for developers.",
    "label": "Developers",
    "intro": "Example workflow: understand an error, plan a small fix and review the changes before proceeding.",
    "kind": "article",
    "visual": "code",
    "sections": [
      [
        "Provide the error",
        "Share the minimum relevant log or code snippet."
      ],
      [
        "Explore an explanation",
        "The optional small local text model can help explain basic code; complex outputs need careful review."
      ],
      [
        "Test the result",
        "Check actual behavior and run the project's tests. Tool actions require a compatible agent model and approval."
      ]
    ],
    "links": [
      [
        "Developer reference",
        "/developers"
      ]
    ]
  },
  {
    "key": "researchers",
    "path": "/blog/researchers",
    "title": "Find the thread in your research.",
    "label": "Researchers",
    "intro": "Example workflow: start with a question, find relevant material, and prepare a cited summary to review.",
    "kind": "article",
    "visual": "memory",
    "sections": [
      [
        "Frame the question",
        "Set the scope and distinguish current facts from background."
      ],
      [
        "Collect and compare",
        "Review retrieved pages and the model's proposed synthesis."
      ],
      [
        "Keep the evidence",
        "Check citations directly before relying on them. The model can make mistakes."
      ]
    ],
    "links": [
      [
        "Memory",
        "/features/memory"
      ]
    ]
  },
  {
    "key": "blog",
    "path": "/blog",
    "title": "Notes from the Axiom team.",
    "label": "Blog",
    "intro": "Product updates, engineering notes and practical ways to work with Axiom.",
    "kind": "listing",
    "visual": "",
    "sections": [],
    "links": [
      [
        "Axiom 0.2.0 RC1",
        "/blog/rc1"
      ],
      [
        "Making native actions faster",
        "/blog/performance"
      ],
      [
        "Operations",
        "/blog/operations"
      ],
      [
        "Hiring teams",
        "/blog/hr"
      ],
      [
        "Sales",
        "/blog/sales"
      ],
      [
        "Developers",
        "/blog/developers"
      ],
      [
        "Researchers",
        "/blog/researchers"
      ]
    ]
  },
  {
    "key": "rc1",
    "path": "/blog/rc1",
    "title": "Axiom 0.2.0 RC1, prepared for review.",
    "label": "0.2.0 RC1",
    "intro": "December 31, 2026 · Windows release candidate",
    "kind": "article",
    "visual": "agent",
    "sections": [
      [
        "The build",
        "The x64 NSIS installer is 148,524,393 bytes. 244 automated checks passed, including an actual Windows CI installation, native control smoke test and uninstall."
      ],
      [
        "What's new",
        "A persistent computer worker, warm speech recognition and more efficient local model startup were developed in the recent integration work."
      ],
      [
        "Release gates",
        "This unsigned owner-only RC is not a stable public release. Dependency audit findings, independent review, physical microphone/vision and device validation, and signing remain."
      ]
    ],
    "links": [
      [
        "Release access",
        "/download"
      ],
      [
        "Exact CI run",
        "https://github.com/Vidzzzzz17/Kernel-Axiom/actions/runs/52838337560"
      ]
    ]
  },
  {
    "key": "performance",
    "path": "/blog/performance",
    "title": "Faster native interaction, measured.",
    "label": "Performance",
    "intro": "Engineering notes from exact Windows CI checks, not competitive benchmark claims.",
    "kind": "article",
    "visual": "metrics",
    "sections": [
      [
        "Native worker",
        "The previous verified integration reduced repeated app inspection to 15–27 ms and approved click/type to 146–217 ms on a runner."
      ],
      [
        "Voice worker",
        "Warm synthetic distinct commands were processed in 94–167 ms. This is synthetic processing, not live speech duration."
      ],
      [
        "Full fixture",
        "One prior integration completed the tested workflow in 2,582 ms; RC1 runner results vary. We do not claim Skydive, NOCA or competitor parity."
      ]
    ],
    "links": [
      [
        "Integration CI",
        "https://github.com/Vidzzzzz17/Kernel-Axiom/actions/runs/52835691767"
      ],
      [
        "RC1 test results",
        "https://github.com/Vidzzzzz17/Kernel-Axiom/actions/runs/52838337560"
      ]
    ]
  },
  {
    "key": "changelog",
    "path": "/changelog",
    "title": "What's new in Axiom.",
    "label": "Changelog",
    "intro": "A record of verified development milestones and release candidates.",
    "kind": "article",
    "visual": "metrics",
    "sections": [
      [
        "0.2.0 RC1 · 31 Dec 2026",
        "Windows CI-tested installer, release provenance, checksum and draft-only release gate. 244 application and native tests passed."
      ],
      [
        "Voice and native speed · 31 Dec",
        "Persistent worker for fixed speech commands, faster native observations, and explicit stop behavior."
      ],
      [
        "Local model · Dec 2026",
        "Optional verified download for text-only inference with no Ollama dependency; a tool-capable model is separately required for agents."
      ]
    ],
    "links": [
      [
        "Release notes",
        "/blog/rc1"
      ],
      [
        "GitHub releases",
        "https://github.com/Vidzzzzz17/Kernel-Axiom/releases"
      ]
    ]
  },
  {
    "key": "docs",
    "path": "/docs",
    "title": "Get started with Axiom.",
    "label": "Docs",
    "intro": "Everything you need to understand the current Windows candidate and the existing web workspace.",
    "kind": "listing",
    "visual": "",
    "sections": [
      [
        "Start on Windows",
        "The test installer requires Windows 10/11 x64. Sign in to the authorized GitHub account to access the draft. Verify checksum and read release notes."
      ],
      [
        "Configure a model",
        "Choose a compatible provider for agent tools, or use the candidate's optional local text runtime after its verified model download."
      ],
      [
        "Enable desktop use",
        "Opt in to the temporary session, choose the appropriate workspace and review actions. Use Stop to end control."
      ]
    ],
    "links": [
      [
        "Downloads",
        "/download"
      ],
      [
        "Model and developer setup",
        "/developers"
      ],
      [
        "Computer use",
        "/features/browser-agent"
      ],
      [
        "Privacy boundaries",
        "/privacy"
      ],
      [
        "Open workspace",
        "/app"
      ]
    ]
  },
  {
    "key": "community",
    "path": "/community",
    "title": "Help shape Axiom.",
    "label": "Community",
    "intro": "Explore the source and share reproducible bug reports or constructive feature ideas.",
    "kind": "article",
    "visual": "memory",
    "sections": [
      [
        "Report an issue",
        "Include steps to reproduce, platform and version. Remove private information and secrets before sharing logs."
      ],
      [
        "Contribute",
        "Read the repository contribution guidance before submitting patches."
      ],
      [
        "Be kind",
        "Keep feedback focused on behavior, design and accessibility. No official chat community is announced yet."
      ]
    ],
    "links": [
      [
        "GitHub issues",
        "https://github.com/Vidzzzzz17/Kernel-Axiom/issues"
      ],
      [
        "Source",
        "https://github.com/Vidzzzzz17/Kernel-Axiom"
      ]
    ]
  },
  {
    "key": "status",
    "path": "/status",
    "title": "Project and release status.",
    "label": "Status",
    "intro": "Current documented readiness rather than a live uptime guarantee.",
    "kind": "article",
    "visual": "metrics",
    "sections": [
      [
        "Website",
        "Product pages and the existing browser workspace are available on this domain."
      ],
      [
        "Windows",
        "0.2.0 RC1 has passed Windows CI checks and remains an unsigned owner-only test build."
      ],
      [
        "Public availability",
        "No stable installer, production uptime SLA or public hosted inference guarantee has been announced."
      ]
    ],
    "links": [
      [
        "Exact Windows CI",
        "https://github.com/Vidzzzzz17/Kernel-Axiom/actions/runs/52838337560"
      ],
      [
        "Changelog",
        "/changelog"
      ]
    ]
  },
  {
    "key": "manifesto",
    "path": "/manifesto",
    "title": "Software should help you do, not just ask.",
    "label": "About",
    "intro": "Axiom is Substrate's exploration of a more deliberate, inspectable AI workspace.",
    "kind": "article",
    "visual": "memory",
    "sections": [
      [
        "Direction",
        "Human attention belongs on the decisions that matter, not repeated mechanical steps."
      ],
      [
        "Agency",
        "An assistant should make its goal, next action and evidence clear, and remain easy to interrupt."
      ],
      [
        "Honesty",
        "A feature is not shipped until there is evidence. Early builds have real limits; improve them through testing."
      ]
    ],
    "links": [
      [
        "Source",
        "https://github.com/Vidzzzzz17/Kernel-Axiom"
      ],
      [
        "Project status",
        "/status"
      ]
    ]
  },
  {
    "key": "careers",
    "path": "/careers",
    "title": "Build better tools with us.",
    "label": "Careers",
    "intro": "There are no announced open roles for Kernel Axiom at this time.",
    "kind": "article",
    "visual": "",
    "sections": [
      [
        "Follow development",
        "The repository tracks the work, and contributions are welcome under its published contribution guidance."
      ],
      [
        "Responsible collaboration",
        "Use public issues for product feedback. Do not send personal employment documents to public issue trackers."
      ]
    ],
    "links": [
      [
        "Community",
        "/community"
      ],
      [
        "GitHub",
        "https://github.com/Vidzzzzz17/Kernel-Axiom"
      ]
    ]
  },
  {
    "key": "terms",
    "path": "/policy/terms",
    "title": "Preview usage notes.",
    "label": "Terms",
    "intro": "This is an informational summary for the experimental build, not final commercial terms of service.",
    "kind": "article",
    "visual": "",
    "sections": [
      [
        "Experimental software",
        "The candidate is for evaluation, not safety-critical or high-stakes work. Public stable distribution has not been approved."
      ],
      [
        "Review outputs and actions",
        "Model output may be incorrect; verify it and approve changes deliberately. Do not enter secrets or use untrusted commands."
      ],
      [
        "Existing license",
        "The repository license and applicable third-party provider terms govern their respective software and services. Formal hosted-service terms require review before public launch."
      ]
    ],
    "links": [
      [
        "Repository license",
        "https://github.com/Vidzzzzz17/Kernel-Axiom/blob/main/LICENSE"
      ],
      [
        "Data handling",
        "/policy/privacy"
      ]
    ]
  },
  {
    "key": "policy-privacy",
    "path": "/policy/privacy",
    "title": "Data handling in the preview.",
    "label": "Privacy policy",
    "intro": "A factual overview of the current architecture. A final formal privacy policy is still subject to review before stable release.",
    "kind": "article",
    "visual": "",
    "sections": [
      [
        "On-device storage",
        "Local notes and task history use IndexedDB. Desktop provider keys use OS-backed storage when available."
      ],
      [
        "External services",
        "Hosted providers receive prompts/context when selected, and web research sends requests to its applicable sources. Hosting infrastructure processes ordinary web requests."
      ],
      [
        "Your controls",
        "Use Settings to manage provider configuration, local workspace surfaces to review saved context, and Stop to end computer sessions. Provider policies apply independently."
      ]
    ],
    "links": [
      [
        "Security design",
        "/privacy"
      ],
      [
        "Service categories",
        "/policy/subprocessors"
      ]
    ]
  },
  {
    "key": "subprocessors",
    "path": "/policy/subprocessors",
    "title": "External services and data flow.",
    "label": "Subprocessors",
    "intro": "Known service categories for the current project, not an audited or contractual subprocessor register.",
    "kind": "article",
    "visual": "",
    "sections": [
      [
        "Website infrastructure",
        "Vercel hosts this website and processes normal connection/request data."
      ],
      [
        "Model providers",
        "Axiom's optional hosted inference depends on the provider chosen by the user. Review that provider's policy before sending data."
      ],
      [
        "Local use",
        "The Windows local text candidate uses downloaded model weights and a local runtime. No certified complete vendor register is asserted."
      ]
    ],
    "links": [
      [
        "Privacy overview",
        "/policy/privacy"
      ],
      [
        "Trust",
        "/trust"
      ]
    ]
  },
  {
    "key": "trust",
    "path": "/trust",
    "title": "Trust comes from evidence.",
    "label": "Trust Center",
    "intro": "Read the checks, constraints and outstanding review items for Axiom before using it.",
    "kind": "feature",
    "visual": "security",
    "sections": [
      [
        "Verification",
        "244 checks passed on the exact RC1 commit, including native Windows actions, installation and uninstall."
      ],
      [
        "Open work",
        "Dependency audits returned nonzero, signing is absent and physical-device validation remains pending."
      ],
      [
        "Responsible reporting",
        "Use the source repository's security guidance for confidential issues; do not post sensitive vulnerabilities in public trackers."
      ]
    ],
    "links": [
      [
        "Security guidance",
        "https://github.com/Vidzzzzz17/Kernel-Axiom/blob/main/SECURITY.md"
      ],
      [
        "Release CI",
        "https://github.com/Vidzzzzz17/Kernel-Axiom/actions/runs/52838337560"
      ]
    ]
  },
  {
    "key": "voice",
    "path": "/features/voice",
    "title": "Speak your next step.",
    "label": "Voice input",
    "intro": "Explicit Windows voice commands help prepare an instruction for review without giving up control of your computer.",
    "kind": "feature",
    "visual": "voice",
    "sections": [
      [
        "Listen only when asked",
        "The fixed local recognizer opens the microphone for an explicit recognition request and disconnects it afterward."
      ],
      [
        "Review a fresh utterance",
        "Recognized text is a proposed instruction; it cannot authorize desktop actions. Stop terminates active recognition and control."
      ],
      [
        "Measured, not overpromised",
        "Warm synthetic command processing on a prior runner was 94–167 ms. Physical microphone and continuous voice collaboration are not verified."
      ]
    ],
    "links": [
      [
        "Architecture",
        "/architecture"
      ],
      [
        "Windows access",
        "/download"
      ],
      [
        "Performance checks",
        "/benchmarks"
      ]
    ]
  },
  {
    "key": "local-model",
    "path": "/features/local-model",
    "title": "Local text. No Ollama setup.",
    "label": "Local model",
    "intro": "The Windows release candidate includes an optional local text runtime. After a verified one-time model download, basic text generation can run on the device.",
    "kind": "feature",
    "visual": "local",
    "sections": [
      [
        "One deliberate download",
        "Get the pinned runtime and Qwen2.5-Coder 1.5B instruction model, approximately 1.12 GB. Setup is explicit and checksum-verified."
      ],
      [
        "Text and coding help",
        "The model can answer basic questions and explain simple code. Small local models can be incorrect; review outputs and complex code."
      ],
      [
        "Separate from tool-capable agents",
        "Local text mode does not provide verified agent tool calling. Configure a reliable compatible provider for autonomous tool workflows."
      ]
    ],
    "links": [
      [
        "Developer documentation",
        "/developers"
      ],
      [
        "Model setup",
        "/docs"
      ],
      [
        "Pricing",
        "/pricing"
      ]
    ]
  },
  {
    "key": "benchmarks",
    "path": "/benchmarks",
    "title": "Performance you can inspect.",
    "label": "Benchmarks",
    "intro": "The exact release checks and engineering timing observations that informed this candidate. No cross-product rankings or unverified benchmark scores.",
    "kind": "benchmark",
    "visual": "metrics",
    "sections": [
      [
        "Verified release candidate",
        "207 application tests and 37 native tests passed at the exact 0.2.0 RC1 commit. The installer was installed and compared against tested packaged files, native control smoke was run, and uninstall removed the executable."
      ],
      [
        "Earlier integration measurements",
        "The native worker measured 15–27 ms for inspection and 146–217 ms for approved click/type in one prior CI run; warm synthetic voice took 94–167 ms. These are runner measurements, not general product latency or actual microphone duration."
      ],
      [
        "Outstanding gates",
        "Dependency audits returned nonzero. Trusted signing, independent dependency review, physical device upgrade and rollback, and real microphone/vision validation remain outstanding."
      ]
    ],
    "links": [
      [
        "RC1 CI",
        "https://github.com/Vidzzzzz17/Kernel-Axiom/actions/runs/52838337560"
      ],
      [
        "Prior integration CI",
        "https://github.com/Vidzzzzz17/Kernel-Axiom/actions/runs/52835691767"
      ],
      [
        "Release access",
        "/download"
      ]
    ]
  },
  {
    "key": "architecture",
    "path": "/architecture",
    "title": "Designed around a visible agent loop.",
    "label": "Architecture",
    "intro": "Axiom combines the existing React workspace, a bounded agent runtime and a permission-gated Windows desktop bridge, with optional local text inference.",
    "kind": "feature",
    "visual": "agent",
    "sections": [
      [
        "Workspace and runtime",
        "The application stores local notes and task history and runs a step-by-step tool loop. Streaming model outputs and tool responses are evaluated within bounded execution."
      ],
      [
        "Desktop bridge",
        "A temporary native session can observe accessible foreground app controls. The worker uses fresh observations, explicit approval and Stop; it does not replay uncertain actions automatically."
      ],
      [
        "Model layer",
        "Hosted model providers can support configured tool use. The optional pinned llama.cpp local text path is separate and does not claim autonomous control or continuous vision."
      ]
    ],
    "links": [
      [
        "Developer documentation",
        "/developers"
      ],
      [
        "Verified checks",
        "/benchmarks"
      ],
      [
        "Security and privacy",
        "/privacy"
      ]
    ]
  }
];
export const repo="https://github.com/Vidzzzzz17/Kernel-Axiom";
export const draft=repo+"/releases/tag/untagged-467eb99517028e3e3b9a";
export const checksum="4a49799ff5412f184dd2f4a99d08559678bfd1acf991818110fec72044fcea53";