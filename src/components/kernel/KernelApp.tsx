import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useLiveQuery } from "dexie-react-hooks";
import { Copy, Download, Menu, Monitor, PanelRight } from "lucide-react";
import ReactMarkdownLite from "./MessageText";
import { db, DEFAULT_SETTINGS, deleteTask, getSettings, uid } from "@/lib/kernel/db";
import { runAgent } from "@/lib/kernel/agent";
import type { ApprovalRecord, ApprovalRequest, ChatMessage, OrbState, Step, WorkspaceView } from "@/lib/kernel/types";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
import { Backdrop } from "./Backdrop";
import { Orb } from "./Orb";
import { Sidebar, type SidebarAction } from "./Sidebar";
import { LibraryPanel } from "./LibraryPanel";
import { PROMPT_PREFIX } from "@/lib/kernel/library";
import { useTaskDrafts } from "./useTaskDrafts";
import { Composer } from "./Composer";
import { StepsCard } from "./StepsCard";
import { ApprovalCard } from "./ApprovalCard";
import { Workspace } from "./Workspace";
import { CommandPalette } from "./CommandPalette";
import { VoiceMode } from "./VoiceMode";
import { SettingsPanel } from "./SettingsPanel";
import { isDesktop } from "@/lib/kernel/bridge";
import { TitleBar } from "./TitleBar";
import { ComputerSetup } from "./ComputerSetup";
import { IconButton, KButton, spring } from "./ui";

const SUGGESTIONS = [
  "Help me plan my day",
  "Turn my notes into a checklist",
  "Walk me through a Windows setting",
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
  const messages =
    useLiveQuery(
      () => (activeId ? db.messages.where("taskId").equals(activeId).sortBy("createdAt") : Promise.resolve([] as ChatMessage[])),
      [activeId],
    ) ?? [];

  const visibleTask = useRef(activeId);
  useEffect(() => { visibleTask.current = activeId; }, [activeId]);
  const [run, setRun] = useState<RunState | null>(null);
  const [pending, setPending] = useState<{ req: ApprovalRequest; resolve: (ok: boolean) => void } | null>(null);
  const [view, setView] = useState<WorkspaceView>(EMPTY_VIEW);
  const [wsOpen, setWsOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState<false | "Model" | "Memory" | "Data">(false);
  const [library, setLibrary] = useState<"notes" | "prompts" | null>(null);
  const draft = useTaskDrafts(activeId);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [setup, setSetup] = useState<"pc" | "chat" | null>(null);
  const [saving, setSaving] = useState(false);
  const [storageError, setStorageError] = useState("");
  const [computerEnabled, setComputerEnabled] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const [restOrb, setRestOrb] = useState<OrbState>("looking");
  const [now, setNow] = useState(Date.now());
  const abortRef = useRef<AbortController | null>(null);
  const sendInFlight = useRef(false);
  const [viewTaskId, setViewTaskId] = useState<string | null>(null);
  const steerRef = useRef<string[]>([]);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const isMobile = useIsMobile();
  const running = !!run && !["done", "celebrating", "error", "paused"].includes(run.orb);
  useEffect(() => {
    void window.kernel?.computer?.status().then(s => setComputerEnabled(s.enabled)).catch(() => undefined);
    return window.kernel?.computer?.onStopped(() => {
      setComputerEnabled(false);
      abortRef.current?.abort();
    });
  }, []);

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
    async (text: string) => {
      if (running) {
        if (run?.taskId !== activeId) return;
        steerRef.current.push(text);
        return;
      }
      if (sendInFlight.current) return;
      sendInFlight.current = true;
      let recorded = false;
      try {
      setSaving(true);
      setStorageError("");
      const s = settings ?? DEFAULT_SETTINGS;
      const taskId = activeId ?? uid();
      const ts = Date.now();
      const history = await db.transaction("rw", db.tasks, db.messages, async () => {
        if (!activeId) {
          await db.tasks.put({ id: taskId, title: text.slice(0, 48), createdAt: ts, updatedAt: ts });
        } else if (!(await db.tasks.update(taskId, { updatedAt: ts }))) {
          throw new Error("Task no longer available.");
        }
        const previous = await db.messages.where("taskId").equals(taskId).sortBy("createdAt");
        await db.messages.put({ id: uid(), taskId, role: "user", content: text, createdAt: ts });
        return previous.filter((message, index) => {
          if (message.failed) return false;
          const response = previous[index + 1];
          return !(message.role === "user" && response?.failed && !response.steps?.length && !response.approvals?.length);
        });
      });
      recorded = true;
      if (!activeId) setActiveId(taskId);
      setSaving(false);

      const ctrl = new AbortController();
      abortRef.current = ctrl;
      steerRef.current = [];
      setView(EMPTY_VIEW);
      setViewTaskId(taskId);
      const state: RunState = { taskId, orb: "thinking", label: "Working", steps: [], text: "", approvals: [], startedAt: ts };
      setRun({ ...state });
      const commit = () => setRun({ ...state, steps: [...state.steps], approvals: [...state.approvals] });

      try {
        await runAgent({
          prompt: text,
          history,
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
            if (e.type === "status") Object.assign(state, { orb: e.orb, label: e.label });
            if (e.type === "text") state.text += e.delta;
            if (e.type === "step") {
              const i = state.steps.findIndex((x) => x.id === e.step.id);
              if (i >= 0) state.steps[i] = { ...e.step };
              else state.steps.push({ ...e.step });
            }
            if (e.type === "approval-result") state.approvals.push(e.record);
            if (e.type === "workspace") {
              setView((v) => ({ ...v, ...e.patch }));
              if (e.patch.url && !isMobile && visibleTask.current === taskId) setWsOpen(true);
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
      await db.messages.put({
        id: uid(),
        taskId,
        role: "assistant",
        content: state.text,
        failed: state.orb === "error",
        steps: state.steps,
        approvals: state.approvals,
        createdAt: Date.now(),
      });
      setRestOrb(state.orb);
      setRun(null);
      setTimeout(() => setRestOrb("idle"), 2400);
      composerRef.current?.focus();
      } catch {
        if (!recorded) draft.setValue(current => current || text);
        setStorageError("Could not save this conversation. Check device storage and review any completed actions before trying again.");
        setRun(null);
      } finally {
        setSaving(false);
        sendInFlight.current = false;
      }
    },
    [running, run?.taskId, settings, activeId, isMobile],
  );

  const stop = () => abortRef.current?.abort();
  const takeOver = () => {
    setRun((r) => (r ? { ...r, orb: "paused", label: "Paused, you have control" } : r));
    abortRef.current?.abort();
  };
  const removeTask = async (id: string) => {
    if (run?.taskId === id) { stop(); return; }
    if (activeId === id) { setActiveId(null); setWsOpen(false); }
    await deleteTask(id);
    draft.clear(id);
  };
  const newTask = () => {
    if (running) stop();
    setActiveId(null);
    setLibrary(null);
    setWsOpen(false);
    setNavOpen(false);
    setTimeout(() => composerRef.current?.focus(), 50);
  };

  const selectTask = (id: string) => { setActiveId(id); setLibrary(null); setNavOpen(false); setWsOpen(false); };
  const sidebarAction = (action: SidebarAction) => {
    setNavOpen(false);
    if (action === "notes" || action === "prompts") { setLibrary(action); setWsOpen(false); }
    if (action === "memory") setSettingsOpen("Memory");
    if (action === "data") setSettingsOpen("Data");
    if (action === "voice" && !blocked) setVoiceOpen(true);
    if (action === "computer") setSetup("pc");
  };
  const usePrompt = (text: string) => {
    newTask();
    draft.insertPrompt(text);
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
  const desktop = isDesktop() && !!window.kernel?.computer;

  const activeTask = tasks.find((t) => t.id === activeId);
  const showRun = run && run.taskId === activeId;
  const isHome = !activeId;
  const blocked = saving || (!!run && (!running || run.taskId !== activeId));
  const last = messages.at(-1);
  const previous = messages.at(-2);
  const failure = last?.taskId === activeId && last?.failed && !run ? last : null;
  const editable = failure && !failure.steps?.length && !failure.approvals?.length &&
    previous?.taskId === activeId && previous?.role === "user" ? previous.content : "";

  return (
    <div className="flex h-dvh flex-col">
      <TitleBar />
      <Backdrop />
      <div className="flex min-h-0 flex-1 gap-3 p-3">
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
          <header className="flex min-h-12 items-center gap-2 px-1">
            <IconButton label="Open tasks" className="md:hidden" onClick={() => setNavOpen(true)}>
              <Menu className="size-5" aria-hidden />
            </IconButton>
            <h1 className="truncate text-sm">{activeTask?.title ?? ""}</h1>
            <div className="ml-auto flex items-center gap-1">
              {desktop && <KButton variant="glass" className="gap-2 text-xs" onClick={() => setSetup("pc")}>
                <Monitor className="size-4" aria-hidden />{computerEnabled ? "PC control on" : "PC setup"}
              </KButton>}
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

          {running && run && (activeId !== run.taskId || library) && (
            <div className="m-2 flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card p-2 text-xs" role="status">
              <span className="min-w-0 flex-1 truncate">{pending ? "Approval needed" : "Task running"} · {run.label}</span>
              <KButton variant="ghost" className="min-h-9 rounded-lg px-3 text-xs" onClick={() => selectTask(run.taskId)}>Open active task</KButton>
              <KButton variant="ghost" className="min-h-9 rounded-lg px-3 text-xs text-destructive" onClick={stop}>Stop task</KButton>
            </div>
          )}
          {storageError && <p role="alert" className="mx-auto px-4 py-2 text-sm text-destructive">{storageError}</p>}
          {library ? <LibraryPanel key={library} kind={library} onClose={() => setLibrary(null)} onUse={usePrompt} /> : isHome ? (
            <div className="flex min-h-0 flex-1 flex-col items-center justify-center-safe overflow-y-auto px-4 pb-10">
              <Orb size={96} state="looking" follow className="sm:hidden" />
              <Orb size={128} state="looking" follow className="hidden sm:block" />
              <h2 className="rise-in mt-8 text-center text-4xl sm:text-5xl">What should we work on?</h2>
              <Composer ref={composerRef} input={draft} blocked={blocked} className="mt-8 w-full max-w-2xl" onSend={send} onVoice={() => setVoiceOpen(true)} hint />
              <div className="mt-2 flex max-w-2xl flex-wrap items-center justify-center gap-x-2 text-center text-xs text-muted-foreground">
                <span>{settings.provider === "opensource" ? "Free online chat sends your message to Pollinations. Availability varies." : settings.provider === "demo" ? "Demo replies are simulated." : settings.model}</span>
                <button aria-label="Chat connection" className="min-h-10 px-1 font-medium text-foreground underline underline-offset-4" onClick={() => setSetup("chat")}>Change connection</button>
              </div>
              <ul className="mt-4 flex max-w-2xl flex-wrap justify-center gap-2">
                {SUGGESTIONS.map((s) => (
                  <li key={s}>
                    <KButton variant="glass" className="text-left text-xs sm:text-sm" onClick={() => { draft.insertPrompt(s); composerRef.current?.focus(); }}>
                      {s}
                    </KButton>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <>
              <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
                <div className={cn("mx-auto space-y-6 px-1 py-4", wsOpen ? "max-w-full" : "max-w-3xl")}>
                  <AnimatePresence initial={false}>
                    {messages.filter(m => m.taskId === activeId).map((m) => (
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
                {failure && <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
                  <KButton className="rounded-xl text-xs" onClick={() => setSetup("chat")}>Check or change connection</KButton>
                  {editable && !draft.value && <KButton variant="ghost" className="rounded-xl text-xs" onClick={() => {
                    draft.setValue(editable);
                    composerRef.current?.focus();
                  }}>Edit request</KButton>}
                </div>}
                <Composer
                  key={activeId}
                  ref={composerRef}
                  input={draft}
                  blocked={blocked}
                  running={running && run?.taskId === activeId}
                  onSend={send}
                  onStop={stop}
                  onVoice={() => setVoiceOpen(true)}
                  placeholder={blocked ? "Draft a message" : running ? "Steer while it works" : wsOpen ? "Ask anything" : undefined}
                />
                <div className="mt-1 flex flex-wrap items-center justify-center gap-x-3 text-xs text-muted-foreground">
                  <button type="button" aria-label="Chat connection" className="min-h-10 max-w-full truncate font-medium text-foreground hover:underline" onClick={() => setSetup("chat")}>
                    {settings.provider === "opensource" ? "Free online chat · Pollinations" : settings.provider === "demo" ? "Demo mode" : settings.model} · Change connection
                  </button>
                  <span>File changes and shared data require approval.</span>
                </div>
              </div>
            </>
          )}
        </main>

        {/* Workspace */}
        <AnimatePresence>
          {wsOpen && activeId && (
            <Workspace view={activeId === viewTaskId ? view : EMPTY_VIEW} running={!!showRun && running} elapsed={showRun && run ? now - run.startedAt : 0} onTakeOver={takeOver} onClose={() => setWsOpen(false)} />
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
          if (a === "voice" && !blocked) setVoiceOpen(true);
          if (a === "workspace" && activeId && !library) setWsOpen(true);
        }}
      />
      {setup && <ComputerSetup key={setup} mode={setup} settings={settings} onClose={() => setSetup(null)} onStatus={setComputerEnabled} />}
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
