import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  Bell,
  Check,
  ChevronRight,
  Clock3,
  Pause,
  Pencil,
  Play,
  Plus,
  Repeat2,
  SendHorizontal,
  Star,
  Trash2,
} from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { android, nativeAction } from "@/lib/kernel/android";
import {
  cadences,
  roles,
  nextReview,
  prepareFollowUp,
  type Tracked,
  type Brief,
  type FollowUp,
} from "@/lib/kernel/companion";
import { db, uid } from "@/lib/kernel/db";
import { calendarDay, type Todo } from "@/lib/kernel/planner";
import type { Task } from "@/lib/kernel/types";
import { cn } from "@/lib/utils";
import { KButton, IconButton } from "./ui";
import { ReplyTools } from "./ReplyTools";
import { Orb } from "./Orb";

const muted = "text-xs leading-5 text-muted-foreground";
const field = "mt-1.5 block w-full rounded-xl border bg-background px-3 py-2.5 text-base";
function Reminder() {
  const [saved, setSaved] = useState("");
  const [time, setTime] = useState("09:00");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    void nativeAction("brief", "get")
      .then((v) => {
        setSaved(v);
        if (v) setTime(v);
      })
      .catch(() => setError("Can't read the reminder."))
      .finally(() => setBusy(false));
  }, []);
  async function update(value: string) {
    setBusy(true);
    setError("");
    try {
      setSaved(await nativeAction("brief", value));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-2 rounded-2xl border p-4">
      <p className="flex items-center gap-2 text-sm font-medium">
        <Bell className="size-4" />
        Daily reminder {saved ? "· " + saved : "· Off"}
      </p>
      <p className={muted}>
        Android can remind you to open your brief even when Axiom is closed. Timing may vary.
        Notifications hide chat and task details.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <input
          aria-label="Reminder time"
          type="time"
          className="min-h-11 rounded-xl border bg-background px-2"
          value={time}
          onChange={(e) => setTime(e.target.value)}
        />
        <KButton
          className="px-3 text-xs"
          disabled={busy || !time || saved === time}
          variant="primary"
          onClick={() => void update(time)}
        >
          {saved ? "Change time" : "Enable reminder"}
        </KButton>
        {saved && (
          <KButton
            variant="ghost"
            className="px-3 text-xs"
            disabled={busy}
            onClick={() => void update("off")}
          >
            Turn off
          </KButton>
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
export function Companion({
  brief,
  tasks,
  todos,
  activeId,
  running,
  onClose,
  onDay,
  onRoutines,
  unread,
  onChat,
  onDraft,
  create = false,
}: {
  brief: Brief;
  tasks: Task[];
  todos: Todo[];
  activeId: string | null;
  running: boolean;
  onClose: () => void;
  onDay: () => void;
  onRoutines: () => void;
  unread: number;
  onChat: (id: string) => void;
  onDraft: (text: string, id: string | null) => void;
  create?: boolean;
}) {
  const [editing, setEditing] = useState(create);
  const [id, setId] = useState(tasks.find((t) => t.id === activeId && !t.follow)?.id ?? "");
  const [goal, setGoal] = useState("");
  const [cadence, setCadence] = useState<FollowUp["cadence"]>("Daily");
  const [role, setRole] = useState<FollowUp["role"]>("Planner");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [remove, setRemove] = useState("");
  const [preview, setPreview] = useState<{ text: string; id: string | null } | null>(null);
  const existing = brief.tracked.find((t) => t.id === id);
  const edit = (task?: Tracked) => {
    setId(task?.id ?? tasks.find((t) => t.id === activeId && !t.follow)?.id ?? "");
    setGoal(task?.follow.goal ?? "");
    setRole(task?.follow.role ?? "Planner");
    setCadence(task?.follow.cadence ?? "Daily");
    setEditing(true);
    setRemove("");
    setError("");
  };
  async function perform(action: () => Promise<unknown>) {
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      await action();
      setEditing(false);
      setRemove("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    const follow: FollowUp = {
      goal: goal.trim(),
      role,
      cadence,
      paused: existing?.follow.paused ?? false,
      next:
        existing?.follow.cadence === cadence
          ? existing.follow.next
          : nextReview(cadence, new Date()),
    };
    if (id) {
      if (!(await db.tasks.update(id, { follow })))
        throw new Error("This chat is no longer available.");
    } else {
      const ts = Date.now();
      await db.tasks.add({
        id: uid(),
        title: follow.goal.slice(0, 48),
        createdAt: ts,
        updatedAt: ts,
        follow,
      });
    }
  }
  const update = (task: Tracked, patch: Partial<FollowUp>) =>
    perform(() => db.tasks.update(task.id, { follow: { ...task.follow, ...patch } }));
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
    >
      <DialogContent className="flex max-h-[90dvh] w-[calc(100%_-_1.5rem)] max-w-xl flex-col gap-0 overflow-hidden rounded-3xl p-0 sm:rounded-3xl">
        <header className="flex items-center gap-3 px-5 pt-5 pb-4">
          <Orb size={44} state={brief.due.length ? "looking" : "idle"} follow />
          <div>
            <DialogTitle className="text-lg">Axiom Companion</DialogTitle>
            <DialogDescription className={muted}>
              {new Date(brief.today + "T12:00").toLocaleDateString(undefined, {
                weekday: "long",
                day: "numeric",
                month: "long",
              })}{" "}
              · On this device
            </DialogDescription>
          </div>
        </header>
        <div
          key={preview ? "preview" : editing ? "edit" : "brief"}
          className="min-h-0 space-y-4 overflow-y-auto overscroll-contain px-5 pb-5"
        >
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          {preview ? (
            <div className="space-y-3">
              <label className="text-sm font-medium" htmlFor="review-draft">
                Review your draft
              </label>
              <textarea
                id="review-draft"
                className={field}
                rows={8}
                value={preview.text}
                onChange={(e) => setPreview({ ...preview, text: e.target.value })}
              />
              <p className={muted}>
                This stays on your device until you send it in chat. The selected provider will
                receive the conversation and this draft.
              </p>
              <div className="flex justify-end gap-2">
                <KButton variant="ghost" onClick={() => setPreview(null)}>
                  Back
                </KButton>
                <KButton
                  disabled={
                    running ||
                    !preview.text.trim() ||
                    !!(preview.id && !tasks.some((t) => t.id === preview.id))
                  }
                  variant="primary"
                  onClick={() => onDraft(preview.text, preview.id)}
                >
                  Open in chat <ArrowUpRight className="size-4" />
                </KButton>
              </div>
            </div>
          ) : editing ? (
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                void perform(save);
              }}
            >
              <label className="block text-sm">
                What should I follow up on?
                <textarea
                  value={goal}
                  className={field}
                  maxLength={300}
                  rows={3}
                  required
                  placeholder="Help me stay on track with my launch"
                  onChange={(e) => setGoal(e.target.value)}
                />
              </label>
              <label className="block text-sm">
                Conversation
                <select
                  className={field}
                  disabled={!!existing}
                  value={id}
                  onChange={(e) => setId(e.target.value)}
                >
                  <option value="">Start a dedicated chat</option>
                  {tasks
                    .filter((t) => !t.follow || t.id === id)
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="min-w-0 text-sm">
                  Repeat
                  <select
                    className={field}
                    value={cadence}
                    onChange={(e) => setCadence(e.target.value as FollowUp["cadence"])}
                  >
                    {cadences.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </label>
                <label className="min-w-0 text-sm">
                  Approach
                  <select
                    className={field}
                    value={role}
                    onChange={(e) => setRole(e.target.value as FollowUp["role"])}
                  >
                    {roles.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </label>
              </div>
              <p className={muted}>
                Check-ins appear in your brief until you mark them done. Axiom prepares a draft
                using the goal and open tasks from this chat. You decide when to send it.
              </p>
              <div className="flex justify-end gap-2">
                <KButton
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setEditing(false);
                    setError("");
                  }}
                >
                  Cancel
                </KButton>
                <KButton disabled={busy || !goal.trim()} variant="primary">
                  Save check-in
                </KButton>
              </div>
            </form>
          ) : (
            <>
              <section className="rounded-2xl bg-gradient-to-br from-sky-400/15 via-foreground/[0.04] to-foreground/[0.02] p-4">
                <div className="flex items-center justify-between gap-1">
                  <div>
                    <h3 className="text-lg font-medium">{brief.greeting}</h3>
                    <p className={muted}>{brief.summary}</p>
                  </div>
                  <div className="flex">
                    <ReplyTools text={brief.spoken} />
                  </div>
                </div>
                {brief.open.slice(0, 3).map((t) => (
                  <button
                    key={t.id}
                    className="flex min-h-11 w-full items-center gap-2 text-left text-sm"
                    onClick={onDay}
                  >
                    {t.important ? (
                      <Star className="size-4 shrink-0 fill-amber-400 text-amber-500" />
                    ) : (
                      <Clock3 className="size-4 shrink-0" />
                    )}
                    <span className="min-w-0 flex-1 truncate">{t.text}</span>
                    {t.due < brief.today && <span className="text-xs">Overdue</span>}
                    <ChevronRight className="size-4" />
                  </button>
                ))}
                <div className="mt-3 flex flex-wrap gap-1">
                  {(brief.open.length > 0 || brief.due.length > 0) && (
                    <KButton
                      variant="primary"
                      className="px-4 text-xs"
                      onClick={() => setPreview({ text: brief.draft, id: null })}
                    >
                      Plan my day
                    </KButton>
                  )}
                  <KButton variant="ghost" className="px-3 text-xs" onClick={onDay}>
                    My Day <ArrowUpRight className="size-3" />
                  </KButton>
                  <KButton
                    variant="ghost"
                    className="px-3 text-xs"
                    aria-label="Open routines"
                    onClick={onRoutines}
                  >
                    <Repeat2 className="size-3.5" />
                    Routines{unread > 0 ? " · " + unread : ""}
                  </KButton>
                </div>
              </section>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-medium">Check-ins</h3>
                <KButton className="px-3 text-xs" onClick={() => edit()}>
                  <Plus className="size-4" />
                  New check-in
                </KButton>
              </div>
              {!brief.tracked.length && (
                <p className={muted}>
                  Choose an ongoing goal. I’ll keep its chat, open tasks and next check-in together
                  here.
                </p>
              )}
              {brief.tracked.map((t) => {
                const f = t.follow,
                  due = !f.paused && f.next <= brief.today;
                const linked = todos.filter(
                  (item) => !item.finished && item.source?.taskId === t.id,
                ).length;
                return (
                  <article
                    key={t.id}
                    className={cn("rounded-2xl border p-3", due && "border-sky-500/40")}
                  >
                    <div className="flex items-center gap-1 text-xs text-muted-foreground">
                      <Repeat2 className="size-3.5" />
                      {f.cadence} · {f.role}
                      <span className={cn("ml-auto", due && "font-medium text-foreground")}>
                        {f.paused
                          ? "Paused"
                          : due
                            ? "Due now"
                            : new Date(f.next + "T12:00").toLocaleDateString(undefined, {
                                month: "short",
                                day: "numeric",
                              })}
                      </span>
                    </div>
                    <h4 className="mt-2 font-medium break-words">{f.goal}</h4>
                    <button
                      className="flex min-h-11 w-full items-center gap-1 text-xs text-muted-foreground"
                      onClick={() => onChat(t.id)}
                    >
                      <span className="truncate">{t.title}</span>
                      {linked > 0 && <span className="shrink-0">· {linked} open</span>}
                      <ArrowUpRight className="size-3.5 shrink-0" />
                    </button>
                    <div className="flex flex-wrap items-center gap-1">
                      <KButton
                        variant="primary"
                        className="px-3 text-xs"
                        onClick={() => setPreview({ text: prepareFollowUp(t, todos), id: t.id })}
                      >
                        <SendHorizontal className="size-3.5" />
                        Prepare draft
                      </KButton>
                      {due && (
                        <KButton
                          className="px-3 text-xs"
                          onClick={() =>
                            void update(t, { next: nextReview(f.cadence, new Date(), true) })
                          }
                        >
                          <Check className="size-4" />
                          Done today
                        </KButton>
                      )}
                    </div>
                    <div className="mt-1 flex items-center">
                      {due && (
                        <KButton
                          variant="ghost"
                          className="px-2 text-xs"
                          onClick={() =>
                            void update(t, {
                              next: nextReview(
                                f.cadence === "Weekdays" ? "Weekdays" : "Daily",
                                new Date(),
                                true,
                              ),
                            })
                          }
                        >
                          Snooze a day
                        </KButton>
                      )}
                      <div className="ml-auto flex">
                        <IconButton
                          label={f.paused ? "Resume check-in" : "Pause check-in"}
                          onClick={() => void update(t, { paused: !f.paused })}
                        >
                          {f.paused ? <Play className="size-4" /> : <Pause className="size-4" />}
                        </IconButton>
                        <IconButton label="Edit check-in" onClick={() => edit(t)}>
                          <Pencil className="size-4" />
                        </IconButton>
                        <IconButton label="Remove check-in" onClick={() => setRemove(t.id)}>
                          <Trash2 className="size-4" />
                        </IconButton>
                      </div>
                    </div>
                    {remove === t.id && (
                      <div className="flex flex-wrap items-center gap-1">
                        <KButton variant="ghost" onClick={() => setRemove("")}>
                          Keep
                        </KButton>
                        <KButton
                          className="text-xs text-destructive"
                          onClick={() =>
                            void perform(() =>
                              db.tasks
                                .where("id")
                                .equals(t.id)
                                .modify((item) => {
                                  delete item.follow;
                                }),
                            )
                          }
                        >
                          Remove and keep chat
                        </KButton>
                      </div>
                    )}
                  </article>
                );
              })}
              {android && <Reminder />}
              {tasks[0] && (
                <button
                  className="flex min-h-12 w-full items-center gap-2 rounded-xl border px-3 text-left text-sm"
                  onClick={() => onChat(tasks[0]!.id)}
                >
                  <span className="shrink-0 text-muted-foreground">Resume</span>
                  <span className="truncate">{tasks[0].title}</span>
                  <ArrowUpRight className="ml-auto size-4 shrink-0" />
                </button>
              )}
              <p className={muted}>
                Briefs update locally. No background model calls. Read aloud uses your device’s
                speech service.
              </p>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
