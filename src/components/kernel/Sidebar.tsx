import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Brain, Download, FileText, Monitor, MoreHorizontal, Pencil, Pin, PinOff, Plus, Search, Settings as Cog, Sparkles, Trash2, Database, Workflow } from "lucide-react";
import type { Task } from "@/lib/kernel/types";
import { filterTasks } from "@/lib/kernel/library";
import { cn } from "@/lib/utils";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { IconButton, KButton } from "./ui";

export type SidebarAction = "notes" | "prompts" | "memory" | "voice" | "computer" | "data";
export function Sidebar({ tasks, activeId, onSelect, onNew, onSettings, onDelete, onPin, onRename, onAction, library, noteCount, runningId }: {
  tasks: Task[]; activeId: string | null; onSelect: (id: string) => void; onNew: () => void;
  onSettings: () => void; onDelete: (id: string) => void; onPin: (id: string, pinned: boolean) => void;
  onRename: (id: string, title: string) => void; onAction: (action: SidebarAction) => void;
  library: "notes" | "prompts" | null; noteCount: number; runningId?: string | undefined;
}) {
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<Task | null>(null);
  const [title, setTitle] = useState("");
  const filtered = filterTasks(tasks, query);
  const startOfDay = new Date().setHours(0, 0, 0, 0);
  const group = (label: string, list: Task[]) => list.length > 0 && (
    <section className="mt-5">
      <p className="label-mono px-2 text-muted-foreground">{label}</p>
      <ul className="mt-2 space-y-1">
        {list.map(t => <li key={t.id} className={cn("group flex items-center rounded-xl border border-transparent transition-colors hover:bg-foreground/[0.035]", t.id === activeId && !library && "border-border bg-background shadow-sm")}>
          <KButton variant="ghost" onClick={() => onSelect(t.id)} className="min-w-0 min-h-10 flex-1 justify-start gap-2 rounded-xl px-2.5 text-[13px]" aria-current={t.id === activeId && !library ? "page" : undefined}>
            {runningId === t.id && <span className="size-2 shrink-0 rounded-full bg-emerald-600" aria-label="Task running" />}{t.pinned && <Pin className="size-3 shrink-0 text-muted-foreground" aria-hidden />}<span className="truncate">{t.title}</span>
          </KButton>
          <DropdownMenu>
            <DropdownMenuTrigger asChild><IconButton label={`Options for ${t.title}`} className="mr-1 size-8 shrink-0 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"><MoreHorizontal className="size-4" /></IconButton></DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem className="min-h-11" onSelect={() => onPin(t.id, !t.pinned)}>{t.pinned ? <PinOff /> : <Pin />}{t.pinned ? "Unpin" : "Pin task"}</DropdownMenuItem>
              <DropdownMenuItem className="min-h-11" onSelect={() => { setEditing(t); setTitle(t.title); }}><Pencil />Rename</DropdownMenuItem>
              <DropdownMenuItem className="min-h-11" onSelect={() => { if (confirm(`Delete "${t.title}"? This can't be undone.`)) onDelete(t.id); }}><Trash2 />Delete</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </li>)}
      </ul>
    </section>
  );
  const navItem = (id: SidebarAction, label: string, Icon: typeof FileText, active = false, count?: number) => (
    <KButton key={id} variant="ghost" onClick={() => onAction(id)} aria-current={active ? "page" : undefined}
      className={cn("w-full min-h-10 justify-start gap-2.5 rounded-xl px-2.5 text-[13px] text-muted-foreground hover:text-foreground", active && "bg-foreground/[0.055] text-foreground")}>
      <Icon className="size-4" />{label}{count !== undefined && <span className="ml-auto font-mono text-[11px] text-muted-foreground">{count}</span>}
    </KButton>
  );
  return <aside className="ka-sidebar flex h-full w-[238px] shrink-0 flex-col rounded-xl border border-transparent bg-card/70 p-2">
    <div className="flex h-11 items-center gap-2.5 px-2">
      <div className="grid size-7 place-items-center rounded-lg bg-foreground text-background"><Workflow className="size-4" /></div>
      <div className="min-w-0"><p className="truncate text-[13px] font-medium tracking-tight">Kernel Axiom</p><p className="label-mono text-[9px] text-muted-foreground">Desktop agent</p></div>
    </div>
    <KButton variant="glass" onClick={onNew} className="mt-3 min-h-10 shrink-0 justify-start gap-2 rounded-lg text-[13px]"><Plus className="size-4" />New task</KButton>
    <div className="mt-4 flex min-h-10 shrink-0 items-center gap-2 rounded-xl border border-border bg-background px-3">
      <Search className="size-3.5 shrink-0 text-muted-foreground" aria-hidden /><input aria-label="Search tasks" placeholder="Search tasks" value={query} onChange={e => setQuery(e.target.value)} className="w-full min-w-0 bg-transparent text-[12px] outline-none placeholder:text-muted-foreground" />
    </div>
    <div className="min-h-0 flex-1 overflow-y-auto pr-0.5">
      <nav aria-label="Workspace" className="mt-5 space-y-1">
        <p className="label-mono mb-2 px-2 text-muted-foreground">Workspace</p>
        {navItem("computer", "Computer", Monitor)}
        {navItem("prompts", "Task templates", Sparkles, library === "prompts")}
        {navItem("notes", "Library", FileText, library === "notes", noteCount)}
      </nav>
      <nav aria-label="Personal" className="mt-4 space-y-1 border-t border-border pt-4">
        <p className="label-mono mb-2 px-2 text-muted-foreground">Personal</p>
        {navItem("memory", "Memory", Brain)}
      </nav>
      <nav aria-label="Task history" className="mt-4 border-t border-border pt-1 pb-3">
        {group("Pinned", filtered.filter(t => t.pinned))}
        {group("Today", filtered.filter(t => !t.pinned && t.updatedAt >= startOfDay))}
        {group("Earlier", filtered.filter(t => !t.pinned && t.updatedAt < startOfDay))}
        {!filtered.length && <p className="px-2 py-5 text-xs text-muted-foreground">{query ? "No tasks found." : "Your task history will appear here."}</p>}
      </nav>
    </div>
    <div className="shrink-0 space-y-1 border-t border-border pt-3">
      <KButton variant="ghost" onClick={() => onAction("data")} className="w-full min-h-10 justify-start gap-2.5 rounded-xl px-2.5 text-[13px] text-muted-foreground"><Database className="size-4" />Backup & restore</KButton>
      <Link to="/download" className="flex min-h-10 items-center gap-2.5 rounded-xl px-2.5 text-[13px] text-muted-foreground hover:bg-foreground/[0.04] hover:text-foreground"><Download className="size-4" />Download app</Link>
      <KButton variant="ghost" onClick={onSettings} className="w-full min-h-10 justify-start gap-2.5 rounded-xl px-2.5 text-[13px] text-muted-foreground"><Cog className="size-4" />Settings</KButton>
    </div>
    <Dialog open={!!editing} onOpenChange={open => { if (!open) setEditing(null); }}>
      <DialogContent aria-describedby={undefined} className="max-w-[min(28rem,calc(100vw-2rem))] rounded-2xl">
        <DialogTitle className="font-normal tracking-normal">Rename task</DialogTitle>
        <form onSubmit={e => { e.preventDefault(); if (!editing || !title.trim()) return; onRename(editing.id, title.trim()); setEditing(null); }} className="space-y-4">
          <input autoFocus aria-label="Task name" value={title} onChange={e => setTitle(e.target.value)} className="min-h-11 w-full rounded-lg border border-input bg-transparent px-3" />
          <KButton type="submit" variant="primary" disabled={!title.trim()}>Save</KButton>
        </form>
      </DialogContent>
    </Dialog>
  </aside>;
}
