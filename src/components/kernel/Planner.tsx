import { useState, useDeferredValue, useEffect } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  ArrowUpRight,
  Bookmark,
  CalendarDays,
  CheckCircle2,
  Circle,
  ListChecks,
  Pencil,
  Plus,
  Search,
  Star,
  Trash2,
} from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { db, bookmark, uid } from "@/lib/kernel/db";
import type { Task } from "@/lib/kernel/types";
import {
  calendarDay,
  parseTasks,
  snippet,
  taskView,
  type PlannerStart,
  type TaskView,
  type Todo,
} from "@/lib/kernel/planner";
import { cn } from "@/lib/utils";
import { IconButton, KButton } from "./ui";

const pages = [
  ["Tasks", ListChecks],
  ["Saved", Bookmark],
  ["Find", Search],
] as const;
const field =
  "w-full min-w-0 rounded-xl border bg-background px-3 py-2 text-base focus-visible:outline-primary";
const small = "text-xs text-muted-foreground";
const formatDay = (date: string) =>
  new Date(date + "T12:00").toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    ...(date.slice(0, 4) !== calendarDay().slice(0, 4) ? { year: "numeric" } : {}),
  });

export function Planner({
  initial,
  tasks,
  onJump,
  onClose,
}: {
  initial: PlannerStart;
  tasks: Task[];
  onJump: (taskId: string, id: string) => void;
  onClose: () => void;
}) {
  const [page, setPage] = useState(initial.page);
  const [view, setView] = useState<TaskView>("Today");
  const [today, setToday] = useState(() => calendarDay());
  useEffect(() => {
    const tick = () => setToday(calendarDay());
    const timer = setInterval(tick, 30000);
    window.addEventListener("focus", tick);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", tick);
    };
  }, []);
  const [query, setQuery] = useState(initial.query ?? "");
  const needle = useDeferredValue(query.trim().toLowerCase());
  const [edit, setEdit] = useState<Todo | null>(() =>
    initial.draft !== undefined
      ? {
          text: initial.draft,
          id: "",
          due: calendarDay(),
          important: false,
          finished: false,
          createdAt: 0,
          ...(initial.source
            ? { source: { id: initial.source.id, taskId: initial.source.taskId } }
            : {}),
        }
      : null,
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [remove, setRemove] = useState("");
  const todos = useLiveQuery(() => db.todos.toArray(), []) ?? [];
  const hits = useLiveQuery(async () => {
    if (page === "Saved") return db.messages.orderBy("savedAt").reverse().toArray();
    if (page !== "Find" || !needle) return [];
    return db.messages
      .orderBy("createdAt")
      .reverse()
      .filter((m) => m.content.toLowerCase().includes(needle))
      .limit(60)
      .toArray();
  }, [page, needle]);
  const list = taskView(todos, view, today);
  const due = todos.filter((t) => (t.finished ? t.completedOn === today : t.due <= today));
  const done = due.filter((t) => t.finished).length;
  const overdue = due.filter((t) => !t.finished && t.due < today).length;
  const titles = new Map(tasks.map((t) => [t.id, t.title]));
  const run = async (action: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save changes.");
    } finally {
      setBusy(false);
    }
  };
  const save = async () => {
    if (!edit) return;
    const entries = parseTasks(edit.text);
    if (!edit.due || edit.due.length !== 10) throw new Error("Choose a date.");
    if (edit.id) {
      if (entries.length !== 1) throw new Error("Keep this task on one line.");
      await db.todos.update(edit.id, {
        text: entries[0]!,
        due: edit.due,
        important: edit.important,
      });
    } else {
      const now = Date.now();
      await db.todos.bulkAdd(
        entries.map((text, i) => ({ ...edit, text, id: uid(), createdAt: now + i })),
      );
    }
    setView(edit.finished ? "Done" : edit.due > today ? "Later" : "Today");
    setEdit(null);
  };
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
    >
      <DialogContent
        className="flex max-h-[90dvh] w-[calc(100%_-_1.5rem)] max-w-xl flex-col gap-0 overflow-hidden rounded-3xl p-0 sm:rounded-3xl"
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <header className="shrink-0 px-5 pt-5 pb-3">
          <DialogTitle className="flex items-center gap-2 text-xl">
            <CalendarDays className="size-5" /> My Day
          </DialogTitle>
          <DialogDescription className="mt-1 text-xs">
            {new Date(today + "T12:00").toLocaleDateString(undefined, {
              weekday: "long",
              month: "long",
              day: "numeric",
            })}{" "}
            · On this device
          </DialogDescription>
          <div className="mt-4 flex gap-1 rounded-2xl bg-foreground/5 p-1">
            {pages.map(([name, Icon]) => (
              <button
                key={name}
                aria-pressed={page === name}
                className={cn(
                  "flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl text-sm",
                  page === name ? "bg-background font-medium shadow-sm" : "text-muted-foreground",
                )}
                onClick={() => {
                  setPage(name);
                  setError("");
                  setRemove("");
                }}
              >
                <Icon className="size-4" aria-hidden />
                {name}
              </button>
            ))}
          </div>
        </header>
        <div className="min-h-0 space-y-3 overflow-y-auto overscroll-contain px-5 pb-5">
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          {page === "Tasks" ? (
            edit ? (
              <form
                className="space-y-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  void run(save);
                }}
              >
                <label className="block text-sm font-medium" htmlFor="day-text">
                  {edit.id
                    ? "Edit task"
                    : edit.source
                      ? "Review tasks from this reply"
                      : "Add to My Day"}
                </label>
                <textarea
                  id="day-text"
                  className={field}
                  rows={edit.id ? 2 : 4}
                  value={edit.text}
                  placeholder="One task per line"
                  onChange={(e) => setEdit({ ...edit, text: e.target.value })}
                />
                {!edit.id && (
                  <p className={small}>Each line becomes a task. Duplicate lines are skipped.</p>
                )}
                <div className="flex flex-wrap items-center gap-1">
                  {[0, 1].map((n) => (
                    <KButton
                      key={n}
                      variant={edit.due === calendarDay(n) ? "primary" : "ghost"}
                      className="px-3 text-xs"
                      type="button"
                      onClick={() => setEdit({ ...edit, due: calendarDay(n) })}
                    >
                      {n ? "Tomorrow" : "Today"}
                    </KButton>
                  ))}
                  <IconButton
                    label="Important"
                    type="button"
                    aria-pressed={edit.important}
                    onClick={() => setEdit({ ...edit, important: !edit.important })}
                  >
                    <Star
                      className={cn("size-5", edit.important && "fill-amber-400 text-amber-500")}
                    />
                  </IconButton>
                </div>
                <input
                  aria-label="Due date"
                  type="date"
                  className={field}
                  value={edit.due}
                  max="9999-12-31"
                  required
                  onChange={(e) => setEdit({ ...edit, due: e.target.value })}
                />
                <div className="flex justify-end gap-2">
                  <KButton
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      setEdit(null);
                      setError("");
                    }}
                  >
                    Cancel
                  </KButton>
                  <KButton variant="primary" disabled={!edit.text.trim() || busy}>
                    {edit.id ? "Save changes" : "Add tasks"}
                  </KButton>
                </div>
              </form>
            ) : (
              <>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex-1">
                    <p className="text-sm font-medium">
                      {done} of {due.length} done today
                    </p>
                    {overdue > 0 && (
                      <p className="text-xs text-amber-700 dark:text-amber-400">
                        {overdue} overdue
                      </p>
                    )}
                  </div>
                  <KButton
                    className="px-3"
                    variant="primary"
                    onClick={() => {
                      setRemove("");
                      setEdit({
                        id: "",
                        text: "",
                        due: calendarDay(view === "Later" ? 1 : 0),
                        finished: false,
                        important: false,
                        createdAt: 0,
                      });
                    }}
                  >
                    <Plus className="size-4" />
                    Add task
                  </KButton>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-foreground/10">
                  <div
                    className="h-full rounded-full bg-primary transition-all"
                    style={{ width: (100 * done) / (due.length || 1) + "%" }}
                  />
                </div>
                <div className="flex">
                  {(["Today", "Later", "All", "Done"] as const).map((v) => (
                    <button
                      className={cn(
                        "min-h-11 flex-1 border-b text-sm",
                        view === v ? "border-primary font-medium" : "text-muted-foreground",
                      )}
                      key={v}
                      aria-pressed={view === v}
                      onClick={() => {
                        setView(v);
                        setRemove("");
                      }}
                    >
                      {v}
                    </button>
                  ))}
                </div>
                {!list.length && (
                  <div className="space-y-2 py-5 text-center">
                    <ListChecks className="mx-auto size-7 text-muted-foreground" />
                    <p className="text-sm">
                      {view === "Today"
                        ? "Nothing due today"
                        : view === "Done"
                          ? "Completed tasks appear here"
                          : "No open tasks here"}
                    </p>
                    <p className={small}>Type /todo in chat or turn a reply into tasks.</p>
                  </div>
                )}
                <ul className="divide-y">
                  {list.map((t) => (
                    <li key={t.id} className="py-2">
                      <div className="flex items-start">
                        <IconButton
                          label={(t.finished ? "Reopen " : "Complete ") + t.text}
                          onClick={() =>
                            void run(() =>
                              db.todos
                                .where("id")
                                .equals(t.id)
                                .modify((task) => {
                                  task.finished = !task.finished;
                                  if (task.finished) task.completedOn = calendarDay();
                                  else delete task.completedOn;
                                }),
                            )
                          }
                        >
                          {t.finished ? (
                            <CheckCircle2 className="size-5" />
                          ) : (
                            <Circle className="size-5" />
                          )}
                        </IconButton>
                        <div className="min-w-0 flex-1 pt-3">
                          <p
                            className={cn(
                              "text-sm break-words",
                              t.finished && "text-muted-foreground line-through",
                            )}
                          >
                            {t.important && (
                              <Star
                                aria-label="Important"
                                className="mr-1 inline size-4 fill-amber-400 text-amber-500"
                              />
                            )}
                            {t.text}
                          </p>
                          <div className="mt-1 flex flex-wrap items-center gap-2">
                            <span className={small}>
                              {t.due < today && !t.finished ? "Overdue · " : ""}
                              {formatDay(t.due)}
                            </span>
                            {t.source && (
                              <button
                                className="inline-flex min-h-10 items-center text-xs underline"
                                onClick={() => {
                                  if (t.source) onJump(t.source.taskId, t.source.id);
                                }}
                              >
                                View reply
                                <ArrowUpRight className="size-3" />
                              </button>
                            )}
                          </div>
                        </div>
                        <IconButton
                          label={"Edit " + t.text}
                          onClick={() => {
                            setEdit(t);
                            setRemove("");
                          }}
                        >
                          <Pencil className="size-4" />
                        </IconButton>
                        <IconButton label={"Delete " + t.text} onClick={() => setRemove(t.id)}>
                          <Trash2 className="size-4" />
                        </IconButton>
                      </div>
                      {remove === t.id && (
                        <div className="flex justify-end gap-1">
                          <KButton variant="ghost" onClick={() => setRemove("")}>
                            Keep
                          </KButton>
                          <KButton
                            className="text-destructive"
                            onClick={() => void run(() => db.todos.delete(t.id))}
                          >
                            Delete task
                          </KButton>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              </>
            )
          ) : (
            <>
              {page === "Find" ? (
                <input
                  type="search"
                  aria-label="Search all messages"
                  placeholder="Search all messages"
                  value={query}
                  className={field}
                  onChange={(e) => setQuery(e.target.value)}
                />
              ) : (
                <p className={small}>Deleting a chat also removes its saved replies.</p>
              )}
              {page === "Find" && !needle ? (
                <p className={small}>
                  Search across chats here or type /find followed by a phrase in chat.
                </p>
              ) : !hits ? (
                <p className={small}>Searching…</p>
              ) : !hits.length ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  {page === "Saved"
                    ? "Use the bookmark on a reply to save it here."
                    : "No matching messages."}
                </p>
              ) : (
                <>
                  {hits.length === 60 && page === "Find" && (
                    <p className={small}>Showing the latest 60 matches.</p>
                  )}
                  <ul className="divide-y">
                    {hits.map((m) => {
                      const term = page === "Find" ? needle : "";
                      const { prefix, body, suffix } = snippet(m.content, term);
                      const i = body.toLowerCase().indexOf(term);
                      return (
                        <li className="flex items-center gap-2" key={m.id}>
                          <button
                            className="min-w-0 flex-1 rounded-xl p-2 text-left hover:bg-foreground/5"
                            onClick={() => onJump(m.taskId, m.id)}
                          >
                            <span className="block truncate text-xs text-muted-foreground">
                              {m.role === "user" ? "You" : "Axiom"} · {titles.get(m.taskId)}{" "}
                              <ArrowUpRight className="inline size-3" />
                            </span>
                            <span className="mt-1 block text-sm break-words">
                              {prefix}
                              {term && i >= 0 ? (
                                <>
                                  {body.slice(0, i)}
                                  <mark className="rounded bg-amber-300/50 text-inherit">
                                    {body.slice(i, i + term.length)}
                                  </mark>
                                  {body.slice(i + term.length)}
                                </>
                              ) : (
                                body
                              )}
                              {suffix}
                            </span>
                          </button>
                          {page === "Saved" && (
                            <IconButton
                              label="Unsave reply"
                              onClick={() => void run(() => bookmark(m.id))}
                            >
                              <Bookmark className="size-4 fill-current" />
                            </IconButton>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
