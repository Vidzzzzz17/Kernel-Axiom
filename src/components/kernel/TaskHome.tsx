import { ChevronDown, Clock3, Laptop, Search, ShieldCheck } from "lucide-react";
import type { Settings, Task } from "@/lib/kernel/types";
import { KButton } from "./ui";

export function TaskControls({ settings, computerEnabled, onModel, onPermissions }: {
  settings: Settings; computerEnabled: boolean; onModel: () => void; onPermissions: () => void;
}) {
  const provider = settings.provider === "opensource" ? "Free online chat" : settings.provider === "demo" ? "Demo mode" : settings.provider === "embedded" ? "Local text only" : settings.provider === "ollama" ? "Local endpoint" : "Configured model";
  return <div className="mt-1 flex flex-wrap items-center gap-1 px-1 text-xs">
    <KButton variant="ghost" className="min-h-9 max-w-full gap-1.5 rounded-lg px-2 text-xs text-muted-foreground" onClick={onModel} aria-label="Chat connection">
      <Laptop className="size-3.5 shrink-0" aria-hidden />
      <span className="truncate">{provider}{!["demo","opensource","embedded"].includes(settings.provider) && settings.model ? " · " + settings.model : ""}</span><ChevronDown className="size-3 shrink-0" aria-hidden />
    </KButton>
    {typeof window !== "undefined" && window.kernel?.computer && <KButton variant="ghost" className="min-h-9 gap-1.5 rounded-lg px-2 text-xs text-muted-foreground" onClick={onPermissions} aria-label="Review permissions">
      <ShieldCheck className="size-3.5" aria-hidden /><span>Ask first · PC {computerEnabled ? "on" : "off"}</span><ChevronDown className="size-3" aria-hidden />
    </KButton>}
  </div>;
}

export function RecentTasks({ tasks, runningId, onSelect, onSearch }: {
  tasks: Task[]; runningId?: string | undefined; onSelect: (id: string) => void; onSearch: () => void;
}) {
  const recent = [...tasks].sort((a,b) => Number(b.id === runningId) - Number(a.id === runningId) || b.updatedAt - a.updatedAt).slice(0,6);
  return <section className="mt-10" aria-label="Recent tasks">
    <div className="mb-3 flex items-center justify-between gap-2">
      <h3 className="text-sm font-medium tracking-normal">Recent tasks</h3>
      <KButton variant="ghost" className="min-h-9 gap-1.5 rounded-lg px-2 text-xs text-muted-foreground" onClick={onSearch}><Search className="size-3.5" aria-hidden />Find a task</KButton>
    </div>
    {recent.length ? <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
      {recent.map(task => <button type="button" key={task.id} className="ka-recent-card min-h-24 min-w-0 rounded-xl border border-border p-3 text-left transition-colors" onClick={() => onSelect(task.id)} aria-label={"Open task: " + task.title}>
        <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
          {task.id === runningId ? <><span className="size-1.5 rounded-full bg-emerald-600" />Working</> : <><Clock3 className="size-3" aria-hidden />{new Date(task.updatedAt).toLocaleDateString()}</>}
        </span>
        <span className="mt-2 line-clamp-2 block text-sm font-medium leading-5">{task.title}</span>
        <span className="mt-1 block text-xs text-muted-foreground">{task.pinned ? "Pinned task" : "Open conversation"}</span>
      </button>)}
    </div> : <div className="rounded-xl border border-dashed border-border px-4 py-7 text-sm text-muted-foreground">Your tasks will appear here once you start working.</div>}
  </section>;
}
