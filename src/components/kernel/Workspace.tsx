import { useState } from "react";
import { motion } from "motion/react";
import { useLiveQuery } from "dexie-react-hooks";
import { Activity, Code2, FileText, Globe, Monitor, X } from "lucide-react";
import { db } from "@/lib/kernel/db";
import type { WorkspaceView } from "@/lib/kernel/types";
import { cn } from "@/lib/utils";
import { IconButton, KButton, fmtTime, spring } from "./ui";

type WorkspaceTab = "Web" | "Code" | "Saved";

export function Workspace({
  view,
  elapsed,
  running,
  onTakeOver,
  onClose,
}: {
  view: WorkspaceView;
  elapsed: number;
  running: boolean;
  onTakeOver: () => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<WorkspaceTab>("Web");
  const notes = useLiveQuery(() => db.memory.orderBy("updatedAt").reverse().toArray(), []) ?? [];
  const progress = view.readingLine >= 0 ? Math.min(100, ((view.readingLine + 1) / 10) * 100) : 0;

  const tabs: { id: WorkspaceTab; label: string; Icon: typeof Globe }[] = [
    { id: "Web", label: "Web", Icon: Globe },
    { id: "Code", label: "Code", Icon: Code2 },
    { id: "Saved", label: "Saved", Icon: FileText },
  ];

  return (
    <motion.section
      initial={{ x: 60, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      exit={{ x: 60, opacity: 0 }}
      transition={spring}
      className="ka-activity-panel glass absolute inset-1.5 z-30 flex min-h-0 flex-col overflow-hidden rounded-xl lg:relative lg:inset-auto lg:z-auto lg:flex-1"
      aria-label="Agent workspace"
    >
      <header className="flex min-h-14 items-center gap-2 border-b border-border px-3 py-2">
        <div className="mr-2 hidden min-w-0 sm:block">
          <p className="label-mono text-muted-foreground">WORKSPACE</p>
          <p className="truncate text-xs font-medium">Task context</p>
        </div>
        <div role="tablist" aria-label="Workspace views" className="flex gap-1 rounded-xl bg-foreground/[0.035] p-1">
          {tabs.map(({ id, label, Icon }) => (
            <button
              key={id}
              role="tab"
              aria-selected={tab === id}
              aria-controls="kernel-workspace-panel"
              onClick={() => setTab(id)}
              className={cn(
                "flex min-h-9 items-center gap-2 rounded-lg px-3 text-xs transition-colors",
                tab === id ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Icon className="size-3.5" aria-hidden />
              {label}
            </button>
          ))}
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-1">
          {running && (
            <KButton variant="primary" className="min-h-9 rounded-xl text-xs" onClick={onTakeOver}>
              Take over
            </KButton>
          )}
          <IconButton label="Close workspace" onClick={onClose}>
            <X className="size-4" aria-hidden />
          </IconButton>
        </div>
      </header>

      <div id="kernel-workspace-panel" role="tabpanel" className="min-h-0 flex-1 overflow-auto p-4">
        {tab === "Web" && (
          <div className="space-y-3">
            <section className="rounded-2xl border border-border bg-background/65 p-4">
              <div className="flex items-start gap-3">
                <div className="grid size-9 shrink-0 place-items-center rounded-xl bg-foreground/[0.05]">
                  <Globe className="size-4 text-muted-foreground" aria-hidden />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="label-mono text-muted-foreground">WEB ACTIVITY</p>
                  <p className="mt-1 text-sm font-medium">{view.url ? "Current page context" : "No web activity yet"}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{view.status || "When the agent searches or reads a page, its context appears here."}</p>
                </div>
                <span className={cn("mt-1 size-2 shrink-0 rounded-full", running ? "bg-emerald-500" : "bg-muted-foreground/35")} />
              </div>
              {view.url ? (
                <div className="mt-4 rounded-xl border border-border bg-card px-3 py-3">
                  <p className="label-mono text-muted-foreground">{view.url.startsWith("search:") ? "SEARCH QUERY" : "URL"}</p>
                  <p className="mt-1 break-all font-mono text-xs leading-5">{view.url}</p>
                </div>
              ) : (
                <div className="mt-4 rounded-xl border border-dashed border-border px-3 py-6 text-center">
                  <Monitor className="mx-auto size-5 text-muted-foreground/60" aria-hidden />
                  <p className="mt-2 text-xs text-muted-foreground">Start a task that uses web search or page reading to see activity here.</p>
                </div>
              )}
              {view.readingLine >= 0 && (
                <div className="mt-4">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="label-mono text-muted-foreground">READING ACTIVITY</span>
                    <span className="font-mono text-[11px] text-muted-foreground">{Math.round(progress)}%</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-foreground/[0.07]">
                    <motion.div className="h-full rounded-full bg-foreground/65" animate={{ width: progress + "%" }} transition={spring} />
                  </div>
                </div>
              )}
            </section>
            <section className="rounded-2xl border border-border/70 p-4">
              <div className="flex items-center gap-2">
                <Activity className="size-4 text-muted-foreground" aria-hidden />
                <p className="text-xs font-medium">What this panel shows</p>
              </div>
              <p className="mt-2 text-xs leading-5 text-muted-foreground">
                This is the agent's reported web context and activity metadata, not a live screenshot or an interactive browser mirror. Windows PC visual inspection is a separate one-time screenshot, shared with the model only after approval.
              </p>
            </section>
          </div>
        )}

        {tab === "Code" && (
          <section className="overflow-hidden rounded-2xl border border-border bg-background/65">
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <span className="label-mono text-muted-foreground">CODE / COMMAND OUTPUT</span>
              <Code2 className="size-4 text-muted-foreground" aria-hidden />
            </div>
            <pre className="min-h-40 whitespace-pre-wrap break-words p-4 font-mono text-xs leading-relaxed text-foreground/85">
              {view.code || "# No code or command output yet"}
            </pre>
          </section>
        )}

        {tab === "Saved" && (
          <section>
            <div className="mb-3 flex items-center justify-between">
              <div>
                <p className="label-mono text-muted-foreground">LOCAL NOTES</p>
                <p className="mt-1 text-sm font-medium">Saved context</p>
              </div>
              <span className="font-mono text-xs text-muted-foreground">{notes.length} items</span>
            </div>
            <ul className="space-y-2">
              {notes.length === 0 && (
                <li className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-xs text-muted-foreground">
                  Nothing saved yet. Approved file and memory writes will appear here.
                </li>
              )}
              {notes.map((n) => (
                <li key={n.id} className="rounded-xl border border-border bg-background/65 p-3 transition-colors hover:bg-foreground/[0.025]">
                  <p className="break-all font-mono text-xs">{n.path}</p>
                  <p className="mt-2 line-clamp-3 whitespace-pre-wrap text-xs leading-5 text-muted-foreground">{n.content}</p>
                  <p className="mt-2 font-mono text-[10px] text-muted-foreground">{new Date(n.updatedAt).toLocaleString()}</p>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      <footer className="flex items-center justify-between border-t border-border px-4 py-3 text-sm">
        <span className="flex items-center gap-2">
          <span className={cn("size-1.5 rounded-full", running ? "bg-emerald-500" : "bg-foreground/25")} />
          {running ? view.status || "Working" : "Idle"}
        </span>
        <span className="font-mono text-xs text-muted-foreground">{fmtTime(elapsed)}</span>
      </footer>
    </motion.section>
  );
}
