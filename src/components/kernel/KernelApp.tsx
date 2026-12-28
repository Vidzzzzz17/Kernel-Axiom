import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useLiveQuery } from "dexie-react-hooks";
import { Copy, Download, Menu, Monitor, PanelRight, X } from "lucide-react";
import ReactMarkdownLite from "./MessageText";
import { db, DEFAULT_SETTINGS, deleteTask, getInterruptedAgentRuns, getSettings, saveSettings, uid } from "@/lib/kernel/db";
import { runAgent } from "@/lib/kernel/agent";
import type { ApprovalRecord, ApprovalRequest, ChatMessage, OrbState, Step, WorkspaceView } from "@/lib/kernel/types";
import type { TaskJournalRecord } from "@/lib/kernel/bridge";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
import { Backdrop } from "./Backdrop";
import { Orb } from "./Orb";
import { Sidebar, type SidebarAction } from "./Sidebar";
import { LibraryPanel } from "./LibraryPanel";
import { PROMPT_PREFIX } from "@/lib/kernel/library";
import { Composer } from "./Composer";
import { StepsCard } from "./StepsCard";
import { ApprovalCard } from "./ApprovalCard";
import { Workspace } from "./Workspace";
import { CommandPalette } from "./CommandPalette";
import { VoiceMode } from "./VoiceMode";
import { SettingsPanel } from "./SettingsPanel";
import { ProviderForm } from "./ProviderForm";
import { TitleBar } from "./TitleBar";
import { ComputerSetup } from "./ComputerSetup";
import kernelLogo from "@/assets/kernel-logo.png";
import { IconButton, KButton, spring } from "./ui";

const SUGGESTIONS = [
  "Find the best open models for tool calling and save a shortlist",
  "Summarise my notes into a one-page brief",
  "Plan a launch checklist for next week",
];

interface RunState {
  taskId: string;
  orb: OrbState;
  label: string;
  steps: Step[];
  text: string;
  approvals: ApprovalRecord[];
  startedAt: number;
}

const EMPTY_VIEW: WorkspaceView = { url: "", readingLine: -1, code: "", status: "" };

export function KernelApp() {
  // undefined only while loading; a missing row means first launch.
  const settings = useLiveQuery(getSettings, []);
  const tasks = useLiveQuery(() => db.tasks.orderBy("updatedAt").reverse().toArray(), []) ?? [];
  const notes = useLiveQuery(() => db.memory.orderBy("updatedAt").reverse().toArray(), []) ?? [];
  const [activeId, setActiveId] = useState<string | null>(null);
  const interruptedRuns = useLiveQuery(
    () => (activeId ? getInterruptedAgentRuns(activeId) : Promise.resolve([])),
    [activeId],
  ) ?? [];
  const messages =
    useLiveQuery(
      () => (activeId ? db.messages.where("taskId").equals(activeId).sortBy("createdAt") : Promise.resolve([] as ChatMessage[])),
      [activeId],
    ) ?? [];

  const [run, setRun] = useState<RunState | null>(null);
  const [interruptedTaskIds, setInterruptedTaskIds] = useState<string[]>([]);
  const [pending, setPending] = useState<{ req: ApprovalRequest; resolve: (ok: boolean) => void } | null>(null);
  const [view, setView] = useState<WorkspaceView>(EMPTY_VIEW);
  const [wsOpen, setWsOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState<false | "Model" | "Memory" | "Data">(false);
  const [library, setLibrary] = useState<"notes" | "prompts" | null>(null);
  const [draft, setDraft] = useState<{ text: string; nonce: number } | null>(null);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [computerOpen, setComputerOpen] = useState(false);
  const [computerEnabled, setComputerEnabled] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const [restOrb, setRestOrb] = useState<OrbState>("looking");
  const [now, setNow] = useState(Date.now());
  const abortRef = useRef<AbortController | null>(null);
  const steerRef = useRef<string[]>([]);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const isMobile = useIsMobile();
  const running = !!run && !["done", "celebrating", "error", "paused"].includes(run.orb);
  const recordTaskEvent = (event: TaskJournalRecord) => {
    void window.kernel?.taskJournal?.record(event).catch(() => undefined);
  };
  const enqueueSteer = useCallback((value: string) => {
    const note = value.trim().slice(0, 500);
    if (!note) return;
    if (steerRef.current.length >= 20) steerRef.current.shift();
    steerRef.current.push(note);
  }, []);
  useEffect(() => {
    void window.kernel?.computer?.status().then(s => setComputerEnabled(s.enabled)).catch(() => undefined);
    const unsubscribeStopped = window.kernel?.computer?.onStopped(() => {
      setComputerEnabled(false);
      abortRef.current?.abort();
    });
    return () => { unsubscribeStopped?.(); };
  }, []);

  // Detect runs interrupted by app shutdown; never restart side effects automatically.
  useEffect(() => {
    let cancelled = false;
    const inspect = async () => {
      const journal = window.kernel?.taskJournal;
      if (!journal || tasks.length === 0) { setInterruptedTaskIds([]); return; }
      const recent = await Promise.all(tasks.slice(0, 50).map(async (task) => {
        try {
          const events = await journal.read(task.id, 200);
          const lifecycle = events.filter((event) => event.kind === "task-started" || event.kind === "task-finished" || event.kind === "task-stopped" || event.kind === "task-failed");
          return lifecycle.at(-1)?.kind === "task-started" ? task.id : null;
        } catch { return null; }
      }));
      if (!cancelled) setInterruptedTaskIds(recent.filter((id): id is string => id !== null));
    };
    void inspect().catch(() => undefined);
    return () => { cancelled = true; };
  }, [tasks]);

  // ticking clock while running
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [running]);

  // Cmd/Ctrl+K and desktop global shortcut
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    const unsubscribe = window.kernel?.onFocusCommandBar?.(() => composerRef.current?.focus());
    return () => { window.removeEventListener("keydown", onKey); unsubscribe?.(); };
  }, []);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages.length, run?.text, run?.steps.length, pending]);

  const send = useCallback(
    async (text: string, recovery?: { runId: string }) => {
      if (running) {
        enqueueSteer(text);
        return;
      }
      const s = settings ?? DEFAULT_SETTINGS;
      let taskId = activeId;
      const ts = Date.now();
      if (!taskId) {
        taskId = uid();
        await db.tasks.put({ id: taskId, title: text.slice(0, 48), createdAt: ts, updatedAt: ts });
        setActiveId(taskId);
      } else await db.tasks.update(taskId, { updatedAt: ts });
      const history = await db.messages.where("taskId").equals(taskId).sortBy("createdAt");
      await db.messages.put({ id: uid(), taskId, role: "user", content: text, createdAt: ts });

      const ctrl = new AbortController();
      abortRef.current = ctrl;
      steerRef.current = [];
      setView(EMPTY_VIEW);
      const state: RunState = { taskId, orb: "thinking", label: "Working", steps: [], text: "", approvals: [], startedAt: ts };
      setRun({ ...state });
      recordTaskEvent({ taskId, kind: "task-started", at: ts });
      setInterruptedTaskIds((ids) => ids.filter((id) => id !== taskId));
      const commit = () => setRun({ ...state, steps: [...state.steps], approvals: [...state.approvals] });

      try {
        await runAgent({
          prompt: text,
          history,
          taskId,
          ...(recovery ? { runId: recovery.runId } : {}),
          settings: s,
          signal: ctrl.signal,
          takeSteer: () => steerRef.current.splice(0),
          requestApproval: (req) =>
            new Promise<boolean>((resolve) => {
              if (ctrl.signal.aborted) { resolve(false); return; }
              const done = (ok: boolean) => {
                ctrl.signal.removeEventListener("abort", cancelled);
                setPending(null);
                resolve(ok);
              };
              const cancelled = () => done(false);
              ctrl.signal.addEventListener("abort", cancelled, { once: true });
              setPending({ req, resolve: done });
            }),
          emit: (e) => {
            if (e.type === "status") {
              Object.assign(state, { orb: e.orb, label: e.label });
              recordTaskEvent({ taskId, kind: "status", label: e.label, state: e.orb });
            }
            if (e.type === "text") state.text += e.delta;
            if (e.type === "step") {
              const i = state.steps.findIndex((x) => x.id === e.step.id);
              if (i >= 0) state.steps[i] = { ...e.step };
              else state.steps.push({ ...e.step });
              recordTaskEvent({ taskId, kind: "step", stepId: e.step.id, title: e.step.title, status: e.step.status });
            }
            if (e.type === "approval-result") {
              state.approvals.push(e.record);
              recordTaskEvent({ taskId, kind: "approval", approvalId: e.record.id, action: e.record.title, decision: e.record.decision });
            }
            if (e.type === "plan-created") recordTaskEvent({ taskId, kind: "plan-created", tasks: e.tasks, orderedIds: e.orderedIds });
            if (e.type === "task-state") {
              recordTaskEvent({ taskId, kind: "subtask-state", subtaskId: e.taskId, title: e.title, status: e.status, ...(e.error ? { error: e.error } : {}) });
              const stepStatus = e.status === "running" ? "running" : e.status === "pending" ? "pending" : e.status === "completed" ? "done" : "failed";
              const existing = state.steps.find((step) => step.id === `subtask:${e.taskId}`);
              const taskStep: Step = { id: `subtask:${e.taskId}`, title: e.title, detail: e.error, status: stepStatus, ...(existing?.startedAt ? { startedAt: existing.startedAt } : e.status === "running" ? { startedAt: Date.now() } : {}), ...(stepStatus === "done" || stepStatus === "failed" ? { endedAt: Date.now() } : {}) };
              const index = state.steps.findIndex((step) => step.id === taskStep.id);
              if (index >= 0) state.steps[index] = taskStep; else state.steps.push(taskStep);
            }
            if (e.type === "workspace") {
              setView((v) => ({ ...v, ...e.patch }));
              if (e.patch.url && !isMobile) setWsOpen(true);
            }
            commit();
          },
        });
      } catch (err) {
        if ((err as Error).name === "AbortError") {
          if (state.orb !== "paused") Object.assign(state, { orb: "done", label: "Stopped" });
          state.text += state.text ? "\n\n_Stopped._" : "_Stopped._";
        } else {
          Object.assign(state, { orb: "error", label: "Error" });
          state.text += `\n\n${(err as Error).message}`;
        }
        state.steps = state.steps.map((x) => (x.status === "running" ? { ...x, status: "failed", endedAt: Date.now() } : x));
        commit();
      }
      recordTaskEvent({ taskId, kind: state.orb === "error" ? "task-failed" : state.label === "Stopped" ? "task-stopped" : "task-finished" });
      await db.messages.put({
        id: uid(),
        taskId,
        role: "assistant",
        content: state.text,
        steps: state.steps,
        approvals: state.approvals,
        createdAt: Date.now(),
      });
      setRestOrb(state.orb);
      setRun(null);
      setTimeout(() => setRestOrb("idle"), 2400);
      composerRef.current?.focus();
    },
    [running, settings, activeId, isMobile, enqueueSteer],
  );

  useEffect(() => {
    const unsubscribeSteer = window.kernel?.computer?.onSteer((text) => {
      if (running) enqueueSteer(text);
      else void send(text);
    });
    return () => { unsubscribeSteer?.(); };
  }, [running, send]);

  const stop = () => abortRef.current?.abort();
  const takeOver = () => {
    setRun((r) => (r ? { ...r, orb: "paused", label: "Paused, you have control" } : r));
    abortRef.current?.abort();
  };
  const removeTask = async (id: string) => {
    if (run?.taskId === id) stop();
    if (activeId === id) setActiveId(null);
    await deleteTask(id);
  };
  const newTask = () => {
    if (running) stop();
    setActiveId(null);
    setLibrary(null);
    setDraft(null);
    setWsOpen(false);
    setNavOpen(false);
    setTimeout(() => composerRef.current?.focus(), 50);
  };

  const selectTask = (id: string) => { setActiveId(id); setLibrary(null); setNavOpen(false); };
  const sidebarAction = (action: SidebarAction) => {
    setNavOpen(false);
    if (action === "notes" || action === "prompts") { setLibrary(action); setWsOpen(false); }
    if (action === "memory") setSettingsOpen("Memory");
    if (action === "data") setSettingsOpen("Data");
    if (action === "voice") setVoiceOpen(true);
    if (action === "computer") setComputerOpen(true);
  };
  const usePrompt = (text: string) => {
    newTask();
    setDraft({ text, nonce: Date.now() });
  };
  const sidebarProps = {
    tasks, activeId, library,
    noteCount: notes.filter(n => !n.path.startsWith(PROMPT_PREFIX)).length,
    onSelect: selectTask, onNew: newTask, onSettings: () => { setNavOpen(false); setSettingsOpen("Model"); },
    onDelete: removeTask, onAction: sidebarAction,
    onPin: (id: string, pinned: boolean) => { void db.tasks.update(id, { pinned }); },
    onRename: (id: string, title: string) => { void db.tasks.update(id, { title }); },
  };

  if (settings === undefined) return <Backdrop />; // loading from IndexedDB
  if (!settings.onboarded) return <Onboarding onDone={(p) => saveSettings({ ...p, onboarded: true })} />;

  const activeTask = tasks.find((t) => t.id === activeId);
  const interruptedRun = interruptedRuns[0];
  const showRun = run && run.taskId === activeId;
  const isHome = !activeId;

  return (
    <div className="flex h-dvh flex-col">
      <TitleBar />
      <Backdrop />
      <div className="ka-workspace-shell flex min-h-0 flex-1 gap-2.5 p-2.5 sm:gap-3 sm:p-3">
        {/* Sidebar */}
        <div className="hidden md:block">
          <Sidebar {...sidebarProps} />
        </div>
        <AnimatePresence>
          {navOpen && (
            <motion.div className="fixed inset-0 z-40 bg-background/40 p-3 backdrop-blur-sm md:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setNavOpen(false)}>
              <motion.div initial={{ x: -40 }} animate={{ x: 0 }} exit={{ x: -40 }} transition={spring} className="h-full w-fit" onClick={(e) => e.stopPropagation()}>
                <Sidebar {...sidebarProps} />
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Main column */}
        <main className={cn("relative flex min-h-0 min-w-0 flex-col", wsOpen ? "hidden w-[380px] shrink-0 lg:flex" : "flex-1")}>
          <header className="flex min-h-12 items-center gap-2 border-b border-border/70 px-2">
            <IconButton label="Open tasks" className="md:hidden" onClick={() => setNavOpen(true)}>
              <Menu className="size-5" aria-hidden />
            </IconButton>
            <h1 className="truncate text-sm">{activeTask?.title ?? ""}</h1>
            <div className="ml-auto flex items-center gap-1">
              <KButton variant="glass" className="gap-2 text-xs" onClick={() => setComputerOpen(true)}>
                <Monitor className="size-4" aria-hidden />{computerEnabled ? "PC control on" : "PC setup"}
              </KButton>
              {computerEnabled && <KButton className="text-xs text-destructive" onClick={() => { abortRef.current?.abort(); void window.kernel?.computer?.stop().catch(() => undefined); }}>Stop PC</KButton>}
              {activeId && !wsOpen && (
                <IconButton label="Open workspace" variant="glass" onClick={() => setWsOpen(true)}>
                  <PanelRight className="size-4" aria-hidden />
                </IconButton>
              )}
              <KButton variant="glass" className="hidden min-h-11 rounded-xl text-xs sm:inline-flex" onClick={() => setPaletteOpen(true)}>
                <span className="font-mono">⌘K</span>
              </KButton>
            </div>
          </header>

          {!running && activeId && interruptedTaskIds.includes(activeId) && (
            <div role="status" className="mx-2 mt-2 rounded-xl border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-xs leading-5 text-muted-foreground">
              This task was interrupted when the app closed. No actions were resumed automatically. Review the previous steps, then send a new instruction when you are ready to continue.
            </div>
          )}

          {library ? <LibraryPanel key={library} kind={library} onClose={() => setLibrary(null)} onUse={usePrompt} /> : isHome ? (
            <div className="flex flex-1 flex-col items-center justify-center px-4 pb-10">
              <Orb size={96} state="looking" follow className="sm:hidden" />
              <Orb size={128} state="looking" follow className="hidden sm:block" />
              <div className="mt-8 max-w-2xl text-center"><p className="label-mono text-muted-foreground">YOUR DESKTOP, READY TO WORK</p><h2 className="ka-home-title rise-in mt-3 text-4xl sm:text-[52px]">What can I help you get done?</h2><p className="mx-auto mt-3 max-w-lg text-sm leading-6 text-muted-foreground">Research, organise files, work across apps, and keep every action visible and under your control.</p></div>
              <Composer ref={composerRef} draft={draft} className="ka-composer-shell mt-8 w-full max-w-2xl rounded-[28px]" onSend={send} onVoice={() => setVoiceOpen(true)} hint />
              <div className="mt-6 flex max-w-2xl flex-wrap justify-center gap-2"><span className="label-mono self-center px-1 text-muted-foreground">TRY</span><ul className="flex flex-wrap justify-center gap-2">
                {SUGGESTIONS.map((s) => (
                  <li key={s}>
                    <KButton variant="glass" className="text-left text-xs sm:text-sm" onClick={() => send(s)}>
                      {s}
                    </KButton>
                  </li>
                ))}
              </ul></div>
              <div className="mt-8 grid w-full max-w-2xl grid-cols-1 gap-2 sm:grid-cols-3">
                <div className="rounded-xl border border-border bg-card/70 p-3 text-left"><p className="label-mono text-muted-foreground">01 / PLAN</p><p className="mt-1 text-sm">See the approach before work begins.</p></div>
                <div className="rounded-xl border border-border bg-card/70 p-3 text-left"><p className="label-mono text-muted-foreground">02 / OBSERVE</p><p className="mt-1 text-sm">Follow steps and workspace activity.</p></div>
                <div className="rounded-xl border border-border bg-card/70 p-3 text-left"><p className="label-mono text-muted-foreground">03 / APPROVE</p><p className="mt-1 text-sm">Review consequential actions first.</p></div>
              </div>
              {settings.provider === "demo" && (
                <p className="label-mono mt-8 text-muted-foreground">Demo mode · switch models in settings</p>
              )}
            </div>
          ) : (
            <>
              {interruptedRun && !running && (
                <div role="status" className="mx-auto mt-3 flex w-full max-w-3xl flex-wrap items-center gap-3 rounded-2xl border border-border/70 bg-card/70 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{interruptedRun.reason === "stopped" ? "This task was stopped" : interruptedRun.reason === "failed" ? "This task failed" : "This task was interrupted"}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Some actions may have completed before the run stopped or the app closed. Kernel Axiom will inspect the current state before continuing.
                      {interruptedRun.uncertainActions.length > 0
                        ? ` ${interruptedRun.uncertainActions.length} action(s) have an unresolved outcome and will not be blindly replayed.`
                        : ""}
                    </p>
                  </div>
                  <KButton
                    variant="glass"
                    className="text-xs"
                    onClick={() => void send(
                      [
                        "Continue the interrupted task safely.",
                        "Recorded progress:",
                        ...interruptedRun.steps.map((step) => `- ${step.title}: ${step.status}${step.detail ? ` — ${step.detail}` : ""}`),
                        "Unresolved actions:",
                        ...interruptedRun.uncertainActions.map((action) => `- ${action.toolName} (${action.status}); assume it may already have happened.`),
                        "Review the previous conversation and inspect the current state of affected files, applications, and resources before taking further action. Do not repeat an unresolved action in this recovery run, even if inspection suggests it did not happen: its ledger entry is intentionally locked. If a fresh attempt is necessary, explain the finding and ask the user to start a new task so the action can be authorized as a new attempt. Reconfirm any required approval. Continue only remaining work and report anything you cannot safely verify.",
                      ].join("\n"),
                      { runId: interruptedRun.runId },
                    )}
                  >
                    Review and continue
                  </KButton>
                </div>
              )}
              <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
                <div className={cn("mx-auto space-y-6 px-1 py-4", wsOpen ? "max-w-full" : "max-w-3xl")}>
                  <AnimatePresence initial={false}>
                    {messages.map((m) => (
                      <motion.div key={m.id} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={spring}>
                        {m.role === "user" ? (
                          <UserBubble text={m.content} />
                        ) : (
                          <AssistantBlock orb="idle" steps={m.steps ?? []} text={m.content} approvals={m.approvals ?? []} startedAt={m.steps?.[0]?.startedAt} />
                        )}
                      </motion.div>
                    ))}
                  </AnimatePresence>
                  {showRun && (
                    <AssistantBlock
                      live
                      orb={run.orb}
                      label={run.label}
                      steps={run.steps}
                      text={run.text}
                      approvals={run.approvals}
                      startedAt={run.startedAt}
                      pending={!isMobile ? pending : null}
                    />
                  )}
                </div>
              </div>
              <div className={cn("mx-auto w-full pt-2", wsOpen ? "max-w-full" : "max-w-3xl")}>
                <Composer
                  ref={composerRef}
                  running={running}
                  onSend={send}
                  onStop={stop}
                  onVoice={() => setVoiceOpen(true)}
                  placeholder={running ? "Steer while it works" : wsOpen ? "Ask anything" : undefined}
                />
                <p className="mt-2 text-center text-xs text-muted-foreground">Actions that change files or send data ask first.</p>
              </div>
            </>
          )}
        </main>

        {/* Workspace */}
        <AnimatePresence>
          {wsOpen && activeId && (
            <Workspace view={view} running={running} elapsed={run ? now - run.startedAt : 0} onTakeOver={takeOver} onClose={() => setWsOpen(false)} />
          )}
        </AnimatePresence>
      </div>

      {/* Mobile approval sheet */}
      <AnimatePresence>
        {isMobile && pending && (
          <motion.div className="fixed inset-x-0 bottom-0 z-40 p-3" initial={{ y: 80, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 80, opacity: 0 }} transition={{ type: "spring", stiffness: 300, damping: 24 }}>
            <div className="mb-3 flex justify-center">
              <Orb size={48} state="needs-approval" />
            </div>
            <ApprovalCard request={pending.req} onDecide={pending.resolve} />
          </motion.div>
        )}
      </AnimatePresence>

      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        tasks={tasks}
        notes={notes}
        onTask={selectTask}
        onAction={(a) => {
          if (a === "new") newTask();
          if (a === "settings") setSettingsOpen("Model");
          if (a === "memory") setSettingsOpen("Memory");
          if (a === "voice") setVoiceOpen(true);
          if (a === "workspace") setWsOpen(true);
        }}
      />
      {computerOpen && <ComputerSetup settings={settings} onClose={() => setComputerOpen(false)} onStatus={setComputerEnabled} />}
      <AnimatePresence>
        {settingsOpen && <SettingsPanel settings={settings} initialTab={settingsOpen} onClose={() => setSettingsOpen(false)} />}
      </AnimatePresence>
      <AnimatePresence>
        {voiceOpen && (
          <VoiceMode
            running={running}
            orb={run?.orb ?? "listening"}
            toolLabel={run?.steps.at(-1)?.status === "running" ? run.steps.at(-1)?.title ?? "" : run?.label ?? ""}
            reply={run?.text ?? ""}
            onSend={send}
            onClose={() => setVoiceOpen(false)}
          />
        )}
      </AnimatePresence>
      {pending && <span className="sr-only" role="status">Kernel Axiom needs your approval</span>}
    </div>
  );
}

function UserBubble({ text }: { text: string }) {
  return (
    <div className="flex justify-end">
      <p className="max-w-[85%] whitespace-pre-wrap rounded-2xl bg-whisper px-4 py-3 text-[15px]">{text}</p>
    </div>
  );
}

function AssistantBlock({
  orb,
  label,
  steps,
  text,
  approvals,
  startedAt,
  live,
  pending,
}: {
  orb: OrbState;
  label?: string;
  steps: Step[];
  text: string;
  approvals: ApprovalRecord[];
  startedAt?: number | undefined;
  live?: boolean | undefined;
  pending?: { req: ApprovalRequest; resolve: (ok: boolean) => void } | null;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex gap-3">
      <div className={cn("mt-0.5 h-fit rounded-full", live && !["done", "celebrating", "error", "paused"].includes(orb) && "orb-halo")}>
        <Orb size={32} state={orb} />
      </div>
      <div className="min-w-0 flex-1 space-y-3">
        <p className="flex items-center gap-2 text-sm">
          Kernel Axiom
          {live && label && (
            <span className={cn("text-muted-foreground", !["done", "celebrating", "error", "paused"].includes(orb) && "shimmer-text")}>{label}</span>
          )}
        </p>
        {steps.length > 0 && <StepsCard steps={steps} startedAt={startedAt} live={live} />}
        {text && <ReactMarkdownLite text={text} streaming={live && orb === "speaking"} />}
        {text && !live && <div className="flex gap-1">
          <IconButton label={copied ? "Copied reply" : "Copy reply"} onClick={async () => {
            try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000); }
            catch { setCopied(false); }
          }}><Copy className="size-4" aria-hidden /></IconButton>
          <IconButton label="Download reply" onClick={() => {
            const url = URL.createObjectURL(new Blob([text], { type: "text/markdown" }));
            const link = document.createElement("a"); link.href = url; link.download = "kernel-axiom-reply.md"; link.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
          }}><Download className="size-4" aria-hidden /></IconButton>
        </div>}
        {live && !text && orb === "thinking" && steps.length === 0 && <p className="shimmer-text text-[15px]">Thinking it through</p>}
        {approvals.map((a) => (
          <ApprovalCard key={a.id} request={a} record />
        ))}
        <AnimatePresence>{pending && <ApprovalCard key={pending.req.id} request={pending.req} onDecide={pending.resolve} />}</AnimatePresence>
      </div>
    </div>
  );
}

function Onboarding({ onDone }: { onDone: (p: Parameters<typeof saveSettings>[0]) => void }) {
  const [step, setStep] = useState(0);
  return (
    <div className="grid min-h-dvh place-items-center p-4">
      <Backdrop />
      <motion.div layout transition={spring} className="glass w-full max-w-xl rounded-3xl p-6 sm:p-8">
        <AnimatePresence mode="wait">
          {step === 0 ? (
            <motion.div key="a" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} className="flex flex-col items-center text-center">
              <img src={kernelLogo} alt="Kernel Axiom" className="size-24 rounded-3xl" />
              <h1 className="mt-6 text-4xl">Kernel Axiom</h1>
              <p className="mt-3 max-w-sm text-muted-foreground">
                A calm agent that lives on your device. No accounts. It asks before it changes anything.
              </p>
              <KButton variant="primary" className="mt-8" onClick={() => setStep(1)}>
                Get started
              </KButton>
            </motion.div>
          ) : (
            <motion.div key="b" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
              <div className="mb-6 flex items-center justify-between">
                <h2 className="text-2xl">Pick a model</h2>
                <IconButton label="Back" onClick={() => setStep(0)}>
                  <X className="size-4" aria-hidden />
                </IconButton>
              </div>
              <ProviderForm settings={DEFAULT_SETTINGS} onSave={onDone} submitLabel="Done" />
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
}

