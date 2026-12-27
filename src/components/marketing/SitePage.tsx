import { Link } from "@tanstack/react-router";
import { ArrowRight, ArrowUpRight, Check, ChevronRight, CircleDot, Fingerprint, Layers3, Monitor, ShieldCheck, Sparkles, Workflow, Zap } from "lucide-react";

type Page = "home" | "features" | "computer" | "security" | "pricing" | "about" | "memory" | "agents" | "developers" | "blog" | "privacy";
const nav = [
  { label: "Features", to: "/features" as const },
  { label: "Computer use", to: "/computer" as const },
  { label: "Agents", to: "/agents" as const },
  { label: "Memory", to: "/memory" as const },
  { label: "Security", to: "/security" as const },
  { label: "Pricing", to: "/pricing" as const },
];
const content: Record<Exclude<Page, "home">, { eyebrow: string; title: string; intro: string; sections: { title: string; body: string; points: string[] }[] }> = {
  features: {
    eyebrow: "THE WORKSPACE",
    title: "An agent that works with you, not around you.",
    intro: "Kernel Axiom brings planning, research, files, code and computer interaction into one inspectable workspace. Every consequential action stays reviewable.",
    sections: [
      { title: "Plan before acting.", body: "Turn a goal into clear steps, then follow progress as the task moves forward.", points: ["Step-by-step task plans", "Live task status and history", "Pause, stop and steer while it works"] },
      { title: "Work across your tools.", body: "Use web research, saved context and your local workspace without losing the thread.", points: ["Web search and page reading", "Local notes and workspace files", "Model choice and provider settings"] },
      { title: "Keep control.", body: "Review changes before the agent writes files, runs commands or interacts with your desktop.", points: ["Action-by-action approvals", "Visible approval history", "Emergency stop for computer access"] },
    ],
  },
  computer: {
    eyebrow: "COMPUTER USE",
    title: "Your desktop, with you in control.",
    intro: "The Windows desktop app can inspect accessible app controls and perform approved clicks, typing, scrolling and shortcuts. You can stop the session at any time.",
    sections: [
      { title: "Understand app controls.", body: "Axiom reads supported Windows accessibility information from the foreground app after you enable a session.", points: ["Inspect visible windows and controls", "Refresh observations after each action", "No password entry by the agent"] },
      { title: "Act with approval.", body: "Computer actions are individually gated. A session is temporary and can be stopped with the emergency shortcut.", points: ["Click, type, scroll and key actions", "One-action observation snapshots", "Stop revokes the active session"] },
      { title: "A clear boundary.", body: "Continuous screen video, voice-driven live collaboration and visual overlay annotations are not implemented in this build. They are planned capabilities, not current features.", points: ["Windows desktop only today", "Accessibility-based, not continuous vision", "macOS and live overlays are future work"] },
    ],
  },
  security: {
    eyebrow: "SAFETY & PRIVACY",
    title: "Useful autonomy. Visible boundaries.",
    intro: "Axiom is designed around explicit permission, inspectable actions and local-first storage. We state limitations plainly instead of calling an untrusted environment a sandbox.",
    sections: [
      { title: "Permission is explicit.", body: "Desktop access starts only after you enable it. Writes, commands and other consequential tools request approval.", points: ["Temporary computer-control sessions", "Emergency stop shortcut", "No automatic password entry"] },
      { title: "Know where data goes.", body: "Local notes live in IndexedDB. Provider credentials in the desktop app use the operating system's secure storage when available.", points: ["Local task and memory store", "Desktop secrets protected with safeStorage", "Browser provider keys stay in memory"] },
      { title: "Honest limitations.", body: "The current workspace shell is not an OS-level sandbox. Commands run from the chosen workspace folder but are not confined to it. Do not use this build with untrusted commands or files.", points: ["No VM isolation yet", "No network/filesystem policy sandbox yet", "Isolation and audit improvements are roadmap work"] },
    ],
  },
  pricing: {
    eyebrow: "ACCESS",
    title: "Start with the tools you already have.",
    intro: "Kernel Axiom is an experimental desktop agent. There are no paid tiers or usage plans to compare in this build.",
    sections: [
      { title: "Bring your own model.", body: "Connect a supported provider or a local Ollama endpoint in Settings. Model access and provider charges are handled by that provider.", points: ["Choose a supported model provider", "Use a local Ollama endpoint", "Switch models without changing the workspace"] },
      { title: "Desktop app.", body: "The Windows desktop build adds temporary computer access and encrypted credential storage.", points: ["Windows-first experience", "Computer control is opt-in", "Installer availability follows release checks"] },
      { title: "No hidden promises.", body: "Features marked as planned are not part of the current release. Pricing and hosted plans will be announced only when they exist.", points: ["No fabricated plan comparison", "No subscription required for the prototype", "Open development on GitHub"] },
    ],
  },
  about: {
    eyebrow: "ABOUT KERNEL AXIOM",
    title: "A calmer way to work with capable agents.",
    intro: "Kernel Axiom explores a simple idea: agents should be useful, legible and interruptible. The interface should make it easy to understand what is happening and why.",
    sections: [
      { title: "Built for real work.", body: "Research, notes, code and desktop tasks belong in one workspace, with a clear record of what happened.", points: ["One place for tasks and context", "A persistent history", "A human-readable action flow"] },
      { title: "Designed to be directed.", body: "You can provide new instructions while a task is running, approve consequential actions and take over whenever you want.", points: ["Steer ongoing work", "Approve before writes and commands", "Stop computer access immediately"] },
      { title: "Still experimental.", body: "Kernel Axiom is actively developed. Some advanced computer-use and isolation capabilities remain future work.", points: ["Windows desktop prototype", "Open-source development", "Roadmap evolves with testing"] },
    ],
  },
  memory: {
    eyebrow: "MEMORY",
    title: "Keep the context that makes work yours.",
    intro: "Kernel Axiom can save useful notes locally and bring them into later tasks. Your saved context is designed to stay close to your workspace.",
    sections: [
      { title: "A local library.", body: "Saved notes are stored in the browser's local IndexedDB database and can be reviewed from the Library and Memory surfaces.", points: ["Create and revisit saved notes", "Use saved context in later tasks", "No cloud sync in the current build"] },
      { title: "You stay in charge.", body: "The agent asks before saving new memory. You can review and remove saved notes from the library.", points: ["Approval before memory writes", "Visible saved note content", "Local storage controls"] },
      { title: "A clear scope.", body: "This is a local notes and task-context system, not yet a cross-device profile or a continuously learning memory service.", points: ["No background profiling", "No cross-device sync", "More granular memory controls are planned"] },
    ],
  },
  agents: {
    eyebrow: "AGENT RUNTIME",
    title: "Plan. Execute. Verify. Keep the loop visible.",
    intro: "The current agent can plan a task, use its available tools, stream progress and request approval. A fuller multi-role runtime is part of the roadmap.",
    sections: [
      { title: "Plan and execute.", body: "Axiom uses a model-driven task loop with explicit plan steps, tool calls and progress updates.", points: ["Task plans and step status", "Web, file and computer tools", "Steer an active task with new instructions"] },
      { title: "Review and assess.", body: "Tool outcomes and approval decisions are recorded in task history. A separate evidence-based assessor is planned.", points: ["Recorded step outcomes", "Approval history", "Dedicated requirement assessor planned"] },
      { title: "Scale the runtime.", body: "NOCA-inspired multi-agent roles, registered target machines, isolated sandboxes, execution budgets, MCP connections and artifact bundles are roadmap items—not enabled in this release.", points: ["Planner / executor / assessor roles planned", "Sandboxed target execution planned", "MCP, budgets and multi-target orchestration planned"] },
    ],
  },
  developers: {
    eyebrow: "DEVELOPERS",
    title: "Bring a model. Build on an open foundation.",
    intro: "Kernel Axiom supports configurable model providers and an evolving desktop bridge. Developer-facing CLI and MCP integrations are planned rather than advertised as available today.",
    sections: [
      { title: "Choose your model.", body: "Configure supported hosted providers or a local Ollama endpoint from Settings.", points: ["Provider selection", "Model and endpoint configuration", "Local Ollama support"] },
      { title: "Understand the bridge.", body: "The desktop app exposes a narrow, permission-checked bridge for workspace and computer operations.", points: ["Context-isolated Electron preload", "Explicit IPC sender checks", "Approval-gated consequential tools"] },
      { title: "Build what comes next.", body: "A public CLI, MCP server registry, external tool permissions and reproducible agent evaluations are planned.", points: ["CLI and MCP integrations planned", "Tool permission profiles planned", "Reproducible task evaluation planned"] },
    ],
  },
  blog: {
    eyebrow: "NOTES & UPDATES",
    title: "Building a more understandable agent.",
    intro: "A running record of the ideas behind Kernel Axiom. The project is experimental, and updates will be added as releases and technical milestones are verified.",
    sections: [
      { title: "A workspace, not a chat window.", body: "The current redesign brings task history, saved context, computer setup and activity into a single workspace.", points: ["A focused task composer", "Visible step progress", "Separate workspace context panels"] },
      { title: "Computer use with boundaries.", body: "The Windows bridge uses accessibility inspection and individually approved actions, with a session stop mechanism.", points: ["Temporary permission session", "Fresh observation snapshots", "Emergency stop support"] },
      { title: "The next research areas.", body: "Isolation, multi-role orchestration and real-time visual interaction are active directions for future development.", points: ["Sandboxed execution", "Multi-agent task assessment", "Live visual collaboration"] },
    ],
  },
  privacy: {
    eyebrow: "PRIVACY",
    title: "Your work should stay understandable and under your control.",
    intro: "Kernel Axiom is local-first in several important areas, while model requests and web research may leave your device depending on your provider and task.",
    sections: [
      { title: "Local data.", body: "Task history and saved notes use local IndexedDB. Desktop provider secrets use Electron safeStorage when the operating system reports it is available.", points: ["Local task and memory database", "OS-backed secret storage in desktop", "Browser provider keys remain in memory"] },
      { title: "Provider requests.", body: "When you use a hosted model, prompts and relevant context are sent to that provider. Review its data policy before connecting an account.", points: ["Bring your own provider", "Local model endpoint option", "No claim of end-to-end local inference for hosted models"] },
      { title: "Permissions and limitations.", body: "Computer access is opt-in and temporary. The selected workspace folder is a starting directory, not a security sandbox; command execution is not confined to it.", points: ["Session-based computer permission", "Approval before consequential actions", "OS-level isolation remains future work"] },
    ],
  },
};

function ProductPreview() {
  return <div className="relative mx-auto mt-16 w-full max-w-5xl">
    <div className="absolute -inset-8 -z-10 rounded-[3rem] bg-gradient-to-r from-sky-200/55 via-violet-200/45 to-rose-200/45 blur-3xl" />
    <div className="overflow-hidden rounded-[1.6rem] border border-black/10 bg-white text-left shadow-[0_30px_100px_rgba(40,55,80,.14)]">
      <div className="flex h-11 items-center gap-2 border-b border-black/5 px-4"><span className="size-2.5 rounded-full bg-[#ff6b62]"/><span className="size-2.5 rounded-full bg-[#f5c451]"/><span className="size-2.5 rounded-full bg-[#63c58a]"/><div className="mx-auto rounded-full bg-[#f5f6f8] px-20 py-1 text-[10px] text-neutral-400">kernel-axiom · workspace</div></div>
      <div className="grid min-h-[350px] grid-cols-[190px_1fr] sm:grid-cols-[220px_1fr_250px]">
        <aside className="border-r border-black/5 p-4">
          <div className="flex items-center gap-2 text-xs font-semibold"><span className="grid size-6 place-items-center rounded-lg bg-black text-white"><Workflow size={13}/></span>Kernel Axiom</div>
          <div className="mt-7 rounded-lg bg-neutral-950 px-3 py-2 text-[11px] text-white">＋ New task</div>
          <p className="mt-6 text-[9px] font-semibold tracking-[.18em] text-neutral-400">WORKSPACE</p>
          {["Computer","Task templates","Library"].map(x=><p key={x} className="mt-3 text-[11px] text-neutral-500">{x}</p>)}
          <p className="mt-7 text-[9px] font-semibold tracking-[.18em] text-neutral-400">RECENT TASKS</p>
          <p className="mt-3 rounded-md bg-neutral-100 px-2 py-2 text-[11px] text-neutral-700">Prepare a launch brief</p>
          <p className="mt-2 px-2 text-[11px] text-neutral-400">Research model options</p>
        </aside>
        <main className="flex flex-col justify-center p-5 sm:p-8">
          <p className="text-[9px] font-semibold tracking-[.2em] text-sky-600">YOUR WORKSPACE, READY</p>
          <h3 className="mt-3 max-w-md text-2xl font-medium tracking-[-.05em] text-neutral-900 sm:text-3xl">What would you like to get done?</h3>
          <p className="mt-3 max-w-sm text-xs leading-6 text-neutral-500">Plan the work, follow each step, and stay in control of every important action.</p>
          <div className="mt-7 rounded-2xl border border-neutral-200 p-3 shadow-sm"><p className="text-xs text-neutral-400">Ask Kernel Axiom to research, organise or build something…</p><div className="mt-8 flex justify-end"><span className="rounded-full bg-neutral-950 px-3 py-1.5 text-[10px] text-white">Start task ↗</span></div></div>
          <div className="mt-3 flex flex-wrap gap-2">{["Research a topic","Organise files","Plan a project"].map(x=><span key={x} className="rounded-full border border-neutral-200 px-3 py-1.5 text-[9px] text-neutral-500">{x}</span>)}</div>
        </main>
        <aside className="hidden border-l border-black/5 p-4 sm:block"><div className="text-[9px] font-semibold tracking-[.18em] text-neutral-400">TASK ACTIVITY</div><div className="mt-5 space-y-5">{[{t:"Plan the approach",d:"3 steps prepared"},{t:"Research sources",d:"Gathering context"},{t:"Review changes",d:"Approval required"}].map((x,i)=><div key={x.t} className="flex gap-2"><span className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full ${i===0?"bg-emerald-100 text-emerald-700":"bg-neutral-100 text-neutral-500"}`}>{i===0?<Check size={11}/>:<CircleDot size={11}/>}</span><div><p className="text-[11px] font-medium text-neutral-700">{x.t}</p><p className="mt-1 text-[10px] text-neutral-400">{x.d}</p></div></div>)}</div></aside>
      </div>
    </div>
  </div>;
}

export function SitePage({ page }: { page: Page }) {
  const detail = page === "home" ? null : content[page];
  return <div className="min-h-screen bg-white text-[#17191d] selection:bg-sky-100">
    <header className="sticky top-0 z-40 border-b border-black/[.045] bg-white/85 backdrop-blur-xl">
      <nav className="mx-auto flex h-[72px] max-w-7xl items-center justify-between px-5 sm:px-8">
        <Link to="/" className="flex items-center gap-2.5 text-[15px] font-semibold tracking-[-.04em]"><span className="grid size-8 place-items-center rounded-xl bg-[#16181d] text-white"><Workflow size={17}/></span>Kernel Axiom</Link>
        <div className="hidden items-center gap-8 md:flex">{nav.map(item=><Link key={item.to} to={item.to} className="text-[12px] text-neutral-500 transition-colors hover:text-black">{item.label}</Link>)}</div>
        <div className="flex items-center gap-3"><Link to="/developers" className="hidden text-xs text-neutral-500 hover:text-black sm:block">Developers</Link><Link to="/app" className="rounded-full bg-[#17191d] px-4 py-2.5 text-[11px] font-medium text-white transition-transform hover:-translate-y-0.5">Open app <ArrowUpRight className="ml-1 inline" size={13}/></Link></div>
      </nav>
    </header>
    {page === "home" ? <>
      <section className="relative overflow-hidden px-5 pb-20 pt-24 text-center sm:pt-32">
        <div className="pointer-events-none absolute inset-x-0 top-0 -z-0 h-[520px] bg-[radial-gradient(ellipse_at_50%_10%,rgba(178,222,255,.58),transparent_48%),radial-gradient(ellipse_at_75%_25%,rgba(246,199,220,.32),transparent_38%),radial-gradient(ellipse_at_25%_20%,rgba(218,211,255,.38),transparent_40%)]"/>
        <div className="relative mx-auto max-w-4xl"><div className="mx-auto inline-flex items-center gap-2 rounded-full border border-black/[.07] bg-white/70 px-3 py-1.5 text-[10px] tracking-[.12em] text-neutral-500"><Sparkles size={12}/> A DESKTOP AGENT, BUILT AROUND YOU</div>
          <h1 className="mx-auto mt-8 max-w-4xl text-[clamp(3rem,7.6vw,6.8rem)] font-medium leading-[.94] tracking-[-.075em]">Get more done.<br/><span className="text-neutral-400">Stay in control.</span></h1>
          <p className="mx-auto mt-7 max-w-xl text-[15px] leading-7 text-neutral-500">A thoughtful AI workspace for research, files, code and your desktop. Plan the work, see what happens, and approve the actions that matter.</p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3"><Link to="/app" className="rounded-full bg-[#17191d] px-6 py-3 text-xs font-medium text-white shadow-lg shadow-black/10 transition-transform hover:-translate-y-0.5">Open Kernel Axiom <ArrowUpRight className="ml-2 inline" size={14}/></Link><Link to="/features" className="rounded-full border border-black/10 bg-white/70 px-6 py-3 text-xs font-medium text-neutral-700 hover:bg-white">Explore features <ArrowRight className="ml-2 inline" size={14}/></Link></div>
        </div>
        <ProductPreview/>
      </section>
      <section className="mx-auto max-w-6xl px-5 py-20 sm:px-8"><p className="text-center text-[10px] font-semibold tracking-[.2em] text-sky-700">ONE WORKSPACE. MANY WAYS TO WORK.</p><h2 className="mx-auto mt-5 max-w-2xl text-center text-3xl font-medium leading-tight tracking-[-.055em] sm:text-5xl">A capable agent should feel understandable.</h2><p className="mx-auto mt-5 max-w-lg text-center text-sm leading-7 text-neutral-500">Kernel Axiom connects the pieces of a task without hiding the process behind a single answer.</p>
        <div className="mt-14 grid gap-4 md:grid-cols-3">{[{icon:Workflow,n:"Plan",t:"A clear path forward",d:"Break a goal into steps and keep the work organised."},{icon:Layers3,n:"Observe",t:"See what is happening",d:"Follow task progress, research context and workspace activity."},{icon:ShieldCheck,n:"Approve",t:"You make the call",d:"Review consequential actions before they change anything."}].map(x=><article key={x.n} className="rounded-3xl border border-neutral-200/80 bg-[#fbfcfd] p-7"><x.icon className="size-5 text-sky-700"/><p className="mt-10 text-[10px] tracking-[.18em] text-neutral-400">{x.n.toUpperCase()}</p><h3 className="mt-2 text-xl font-medium tracking-[-.04em]">{x.t}</h3><p className="mt-3 text-sm leading-6 text-neutral-500">{x.d}</p></article>)}</div>
      </section>
      <section className="border-y border-neutral-100 bg-[#fafbfd] px-5 py-20"><div className="mx-auto grid max-w-6xl gap-12 md:grid-cols-2 md:items-center"><div><p className="text-[10px] font-semibold tracking-[.2em] text-sky-700">COMPUTER USE</p><h2 className="mt-5 text-4xl font-medium leading-[1.05] tracking-[-.06em] sm:text-5xl">Bring your agent into the work.</h2><p className="mt-5 max-w-md text-sm leading-7 text-neutral-500">The Windows desktop app can inspect supported controls and perform approved actions across your apps. You stay in charge of the session.</p><Link to="/computer" className="mt-7 inline-flex items-center text-xs font-medium">Explore computer use <ArrowRight className="ml-2" size={14}/></Link></div><div className="rounded-[2rem] border border-neutral-200 bg-white p-6 shadow-[0_20px_70px_rgba(30,50,80,.07)]"><div className="flex items-center justify-between"><span className="text-xs font-medium">Desktop session</span><span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[9px] text-emerald-700">Permission required</span></div><div className="mt-7 rounded-2xl bg-[#f7f9fb] p-5"><div className="flex items-center gap-3"><span className="grid size-9 place-items-center rounded-xl bg-white"><Monitor size={17}/></span><div><p className="text-xs font-medium">Windows accessibility</p><p className="mt-1 text-[10px] text-neutral-400">Inspect supported app controls</p></div></div><div className="mt-5 space-y-3">{["Inspect current window","Review action request","Approve one action"].map((x,i)=><div key={x} className="flex items-center gap-3 text-[11px] text-neutral-600"><span className="grid size-5 place-items-center rounded-full border border-neutral-200 bg-white text-[9px]">{i+1}</span>{x}<ChevronRight className="ml-auto size-3 text-neutral-300"/></div>)}</div></div><p className="mt-4 text-[10px] leading-5 text-neutral-400">Continuous live video, voice-driven operation and on-screen annotation are not yet available.</p></div></div></section>
      <section className="mx-auto max-w-6xl px-5 py-20 sm:px-8"><p className="text-center text-[10px] font-semibold tracking-[.2em] text-sky-700">BUILT WITH BOUNDARIES</p><h2 className="mt-5 text-center text-3xl font-medium tracking-[-.055em] sm:text-5xl">Powerful should not mean opaque.</h2><div className="mt-12 grid gap-8 md:grid-cols-3">{[{i:Fingerprint,t:"Local-first memory",d:"Tasks and saved notes stay in your local browser storage."},{i:ShieldCheck,t:"Approval gates",d:"Writes, commands and desktop actions are designed for review."},{i:Zap,t:"Interruptible",d:"Stop a running task or revoke a desktop session when you need to."}].map(x=><div key={x.t} className="border-t border-neutral-200 pt-5"><x.i size={18} className="text-neutral-500"/><h3 className="mt-5 text-lg font-medium">{x.t}</h3><p className="mt-2 text-sm leading-6 text-neutral-500">{x.d}</p></div>)}</div><p className="mx-auto mt-10 max-w-2xl text-center text-xs leading-6 text-neutral-400">Transparency note: shell commands currently run from the selected workspace folder but are not OS-sandboxed. Isolated execution is a planned improvement.</p></section>
      <section className="mx-5 mb-20 overflow-hidden rounded-[2rem] bg-[radial-gradient(ellipse_at_20%_20%,rgba(191,224,255,.9),transparent_40%),radial-gradient(ellipse_at_80%_80%,rgba(247,211,224,.8),transparent_42%),#f5f7fb] px-6 py-16 text-center sm:mx-8"><h2 className="text-3xl font-medium tracking-[-.06em] sm:text-5xl">Make room for better work.</h2><p className="mx-auto mt-4 max-w-md text-sm leading-7 text-neutral-500">Start with a task. Shape the plan. Stay in control of the outcome.</p><Link to="/app" className="mt-7 inline-flex rounded-full bg-[#17191d] px-6 py-3 text-xs font-medium text-white">Open Kernel Axiom <ArrowUpRight className="ml-2" size={14}/></Link></section>
    </> : <main className="mx-auto max-w-6xl px-5 pb-24 pt-24 sm:px-8 sm:pt-32"><div className="max-w-3xl"><p className="text-[10px] font-semibold tracking-[.2em] text-sky-700">{detail!.eyebrow}</p><h1 className="mt-7 text-[clamp(2.8rem,6vw,5.6rem)] font-medium leading-[.98] tracking-[-.075em]">{detail!.title}</h1><p className="mt-7 max-w-2xl text-base leading-8 text-neutral-500">{detail!.intro}</p><Link to="/app" className="mt-8 inline-flex rounded-full bg-[#17191d] px-5 py-3 text-xs font-medium text-white">Open the app <ArrowUpRight className="ml-2" size={14}/></Link></div><div className="mt-20 grid gap-5 md:grid-cols-3">{detail!.sections.map((section,i)=><article key={section.title} className="rounded-3xl border border-neutral-200 bg-[#fbfcfd] p-7"><span className="text-[10px] tracking-[.18em] text-sky-700">0{i+1} / {detail!.eyebrow}</span><h2 className="mt-8 text-2xl font-medium tracking-[-.05em]">{section.title}</h2><p className="mt-4 min-h-20 text-sm leading-7 text-neutral-500">{section.body}</p><ul className="mt-7 space-y-3 border-t border-neutral-200 pt-5">{section.points.map(point=><li key={point} className="flex gap-2 text-xs leading-5 text-neutral-600"><Check size={14} className="mt-0.5 shrink-0 text-sky-700"/>{point}</li>)}</ul></article>)}</div></main>}
    <footer className="border-t border-neutral-100 px-5 py-10 sm:px-8"><div className="mx-auto flex max-w-7xl flex-col gap-6 sm:flex-row sm:items-center sm:justify-between"><Link to="/" className="text-sm font-semibold tracking-[-.04em]">Kernel Axiom</Link><div className="flex flex-wrap gap-x-6 gap-y-3 text-[11px] text-neutral-500"><Link to="/features">Features</Link><Link to="/computer">Computer use</Link><Link to="/agents">Agents</Link><Link to="/memory">Memory</Link><Link to="/developers">Developers</Link><Link to="/security">Security</Link><Link to="/privacy">Privacy</Link><Link to="/pricing">Pricing</Link><Link to="/download">Download</Link><Link to="/blog">Blog</Link><Link to="/about">About</Link><a href="https://github.com/Vidzzzzz17/Kernel-Axiom" target="_blank" rel="noreferrer">GitHub <ArrowUpRight className="inline" size={11}/></a></div><p className="text-[10px] text-neutral-400">© {new Date().getFullYear()} Kernel Axiom</p></div></footer>
  </div>;
}
