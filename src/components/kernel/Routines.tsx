import { useState } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  Clock3,
  Inbox,
  ListChecks,
  Pause,
  Pencil,
  Play,
  Plus,
  Repeat2,
  Trash2,
} from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { db, uid } from "@/lib/kernel/db";
import { examples, nextTime, repeats, type Routine, type Repeat } from "@/lib/kernel/routines";
import { pauseRoutine, saveRoutine, cancelLocalRun } from "@/lib/kernel/routineRunner";
import { android } from "@/lib/kernel/android";
import { cn } from "@/lib/utils";
import { IconButton, KButton } from "./ui";
import { ReplyTools } from "./ReplyTools";

const note = "text-xs leading-5 text-muted-foreground";
const field = "mt-1 block w-full min-w-0 rounded-xl border bg-background px-3 py-2.5 text-base";
const stamp = (ms: number) =>
  new Date(ms).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
function blank(prompt = ""): Routine {
  return {
    id: "",
    title: "",
    prompt,
    time: "09:00",
    repeat: "Daily",
    weekday: new Date().getDay(),
    next: 0,
    enabled: false,
    token: "",
    started: 0,
    failures: 0,
    results: [],
  };
}
export function Routines({
  rows,
  initial,
  onClose,
  onTasks,
  onDraft,
}: {
  rows: Routine[];
  initial: string;
  onClose: () => void;
  onTasks: (text: string) => void;
  onDraft: (text: string) => void;
}) {
  const [editing, setEditing] = useState<Routine | null>(initial ? blank(initial) : null);
  const [now, setNow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [remove, setRemove] = useState("");
  const [active, setActive] = useState("");
  const results = rows
    .flatMap((r) => r.results.map((v) => ({ row: r, result: v, key: r.id + "-" + v.at })))
    .sort((a, b) => b.result.at - a.result.at);
  const [tab, setTab] = useState<"Inbox" | "Schedules">(
    results.some((x) => x.result.unread) ? "Inbox" : "Schedules",
  );
  const current = results.find((v) => v.key === active);
  const unread = results.filter((x) => x.result.unread).length;
  function start(row = blank(), instant = false) {
    setEditing(row);
    setNow(instant);
    setRemove("");
    setErr("");
  }
  async function change(action: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true);
    setErr("");
    try {
      await action();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Couldn't save changes.");
    } finally {
      setBusy(false);
    }
  }
  async function approve() {
    if (!editing) return;
    const schedule: Routine = {
      ...editing,
      id: editing.id || uid(),
      title: editing.title.trim(),
      prompt: editing.prompt.trim(),
      enabled: true,
      started: 0,
      token: "",
      failures: 0,
      next: now ? Date.now() : nextTime(editing, new Date()),
    };
    await saveRoutine(schedule, !!editing.id);
    setEditing(null);
    setTab(now ? "Inbox" : "Schedules");
  }
  function back() {
    setEditing(null);
    setActive("");
    setErr("");
    setRemove("");
  }
  const running = rows.some((r) => r.token);
  const queued = rows.some((r) => r.enabled && r.next <= Date.now());
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        className="flex max-h-[92dvh] w-[calc(100%_-_1.5rem)] max-w-xl flex-col gap-0 overflow-hidden rounded-3xl p-0 sm:rounded-3xl"
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <header className="flex shrink-0 items-center gap-2 px-5 pt-5 pb-3">
          {editing || current ? (
            <IconButton label="Back to routines" onClick={back}>
              <ArrowLeft className="size-5" />
            </IconButton>
          ) : (
            <span className="flex size-11 items-center justify-center rounded-2xl bg-sky-400/15">
              <Repeat2 className="size-5" />
            </span>
          )}
          <div>
            <DialogTitle>Routines</DialogTitle>
            <DialogDescription className={note}>
              {editing
                ? "Review before enabling"
                : current
                  ? "Saved on this device"
                  : rows.filter((r) => r.enabled).length + " active · " + unread + " unread"}
            </DialogDescription>
          </div>
        </header>
        <div
          className="min-h-0 space-y-3 overflow-y-auto overscroll-contain px-5 pb-5"
          key={editing ? "editing" : active || tab}
        >
          {err && (
            <p role="alert" className="text-sm text-destructive">
              {err}
            </p>
          )}
          {editing ? (
            <form
              className="space-y-3"
              onSubmit={(event) => {
                event.preventDefault();
                void change(approve);
              }}
            >
              <label className="block text-sm">
                Routine name
                <input
                  className={field}
                  value={editing.title}
                  maxLength={70}
                  required
                  placeholder="Morning coding practice"
                  onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                />
              </label>
              <label className="block text-sm">
                Prompt
                <textarea
                  className={field}
                  rows={4}
                  value={editing.prompt}
                  maxLength={2000}
                  required
                  placeholder="Give me one coding problem, two test cases and a hint."
                  onChange={(e) => setEditing({ ...editing, prompt: e.target.value })}
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="min-w-0 text-sm">
                  Repeat
                  <select
                    className={field}
                    value={editing.repeat}
                    onChange={(e) => setEditing({ ...editing, repeat: e.target.value as Repeat })}
                  >
                    {repeats.map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </label>
                <label className="min-w-0 text-sm">
                  Local time
                  <input
                    type="time"
                    required
                    className={field}
                    value={editing.time}
                    disabled={now && editing.repeat === "Once"}
                    onChange={(e) => setEditing({ ...editing, time: e.target.value })}
                  />
                </label>
              </div>
              {editing.repeat === "Weekly" && (
                <label className="block text-sm">
                  Weekday
                  <select
                    className={field}
                    value={editing.weekday}
                    onChange={(e) => setEditing({ ...editing, weekday: Number(e.target.value) })}
                  >
                    {[
                      "Sunday",
                      "Monday",
                      "Tuesday",
                      "Wednesday",
                      "Thursday",
                      "Friday",
                      "Saturday",
                    ].map((day, i) => (
                      <option key={day} value={i}>
                        {day}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className="flex min-h-10 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={now}
                  onChange={(e) => setNow(e.target.checked)}
                  className="size-4"
                />
                Run immediately
              </label>
              <section className="space-y-1 rounded-2xl bg-sky-400/10 p-3">
                <p className="text-sm font-medium">
                  {now
                    ? "First run now"
                    : editing.time
                      ? "First run · " + stamp(nextTime(editing, new Date()))
                      : "Choose a time"}
                </p>
                <p className={note}>
                  Allow Axiom to send this prompt and the local date to Pollinations Classic{" "}
                  {editing.repeat === "Once" ? "once" : "on this schedule until paused"}. No chat
                  history, tools, memory or files. Avoid secrets.
                </p>
                <p className={note}>
                  {android ? "Keep Axiom in the foreground." : "Keep Axiom running."} Missed runs
                  catch up once on return. Free provider limits apply.
                </p>
              </section>
              <div className="flex justify-end gap-1">
                <KButton variant="ghost" type="button" onClick={back}>
                  Cancel
                </KButton>
                <KButton
                  variant="primary"
                  disabled={
                    busy ||
                    !editing.title.trim() ||
                    !editing.prompt.trim() ||
                    editing.prompt.length > 2000 ||
                    !editing.time
                  }
                >
                  {now ? "Approve and run" : "Approve schedule"}
                </KButton>
              </div>
            </form>
          ) : current ? (
            <article className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="font-medium break-words">{current.row.title}</h3>
                  <p className={note}>
                    {stamp(current.result.at)} ·{" "}
                    {current.result.failed ? "Unsuccessful" : "Pollinations Classic"}
                  </p>
                </div>
                {!current.result.failed && (
                  <div className="flex">
                    <ReplyTools text={current.result.text} />
                  </div>
                )}
              </div>
              <p className="rounded-2xl bg-foreground/[0.04] p-4 text-sm leading-6 whitespace-pre-wrap break-words">
                {current.result.text}
              </p>
              {!current.result.failed ? (
                <div className="flex flex-wrap gap-2">
                  <KButton
                    className="px-3 text-xs"
                    variant="primary"
                    onClick={() => onTasks(current.result.text)}
                  >
                    <ListChecks className="size-4" />
                    Turn into tasks
                  </KButton>
                  <KButton className="px-3 text-xs" onClick={() => onDraft(current.result.text)}>
                    Use in chat
                    <ArrowUpRight className="size-4" />
                  </KButton>
                </div>
              ) : (
                <KButton
                  variant="primary"
                  onClick={() => {
                    setActive("");
                    start(current.row, true);
                  }}
                >
                  Review and retry
                </KButton>
              )}
            </article>
          ) : (
            <>
              <div className="flex gap-1 rounded-2xl bg-foreground/5 p-1">
                {(["Inbox", "Schedules"] as const).map((t) => (
                  <button
                    key={t}
                    className={cn(
                      "flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl text-sm",
                      tab === t && "bg-background shadow-sm",
                    )}
                    aria-pressed={tab === t}
                    onClick={() => {
                      setTab(t);
                      setRemove("");
                    }}
                  >
                    {t === "Inbox" ? <Inbox className="size-4" /> : <Clock3 className="size-4" />}
                    {t}
                  </button>
                ))}
              </div>
              {(running || queued) && (
                <div
                  className="flex items-center justify-between gap-1 rounded-xl bg-sky-400/10 px-3 text-sm"
                  role="status"
                >
                  <span>{running ? "Preparing a reply…" : "Waiting to run…"}</span>
                  <KButton
                    variant="ghost"
                    className="px-2 text-xs"
                    onClick={() =>
                      void change(async () => {
                        for (const r of rows)
                          if (r.enabled && (r.token || r.next <= Date.now()))
                            await pauseRoutine(r.id);
                      })
                    }
                  >
                    Pause due runs
                  </KButton>
                </div>
              )}
              {tab === "Inbox" ? (
                <>
                  {!results.length && !running && !queued && (
                    <div className="space-y-3 py-5 text-center">
                      <Inbox className="mx-auto size-8 text-muted-foreground" />
                      <p className="text-sm">Your routine replies will appear here.</p>
                      <KButton onClick={() => setTab("Schedules")}>View schedules</KButton>
                    </div>
                  )}
                  {results.map(({ row, result, key }) => (
                    <button
                      key={key}
                      aria-label={
                        (result.failed ? "Open failure for " : "Open result for ") + row.title
                      }
                      className="block w-full space-y-1 rounded-2xl border p-4 text-left hover:bg-foreground/5"
                      onClick={() => {
                        setActive(key);
                        void change(() =>
                          db.routines
                            .where("id")
                            .equals(row.id)
                            .modify((r) => {
                              const v = r.results.find((x) => x.at === result.at);
                              if (v) v.unread = false;
                            }),
                        );
                      }}
                    >
                      <span className="flex items-center gap-2">
                        {result.unread ? (
                          <span
                            aria-label="Unread"
                            className="size-2 shrink-0 rounded-full bg-sky-500"
                          />
                        ) : (
                          <Check className="size-3 shrink-0" />
                        )}
                        <span className="truncate text-sm font-medium">{row.title}</span>
                        <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                          {stamp(result.at)}
                        </span>
                      </span>
                      <span className="line-clamp-2 text-sm break-words text-muted-foreground">
                        {result.text}
                      </span>
                    </button>
                  ))}
                  {!!results.length && (
                    <p className={note}>
                      The latest seven results for each routine stay on this device.
                    </p>
                  )}
                </>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className={note}>Local time · Free model</span>
                    <KButton variant="primary" className="px-3 text-xs" onClick={() => start()}>
                      <Plus className="size-4" />
                      New routine
                    </KButton>
                  </div>
                  {rows.map((r) => (
                    <article key={r.id} className="rounded-2xl border p-3">
                      <h3 className="text-sm font-medium break-words">{r.title}</h3>
                      <p className={note}>
                        {r.repeat} ·{" "}
                        {r.token
                          ? "Running"
                          : r.enabled
                            ? "Next " + stamp(r.next)
                            : r.failures >= 3
                              ? "Paused after three failures"
                              : r.repeat === "Once" && r.results.length
                                ? "Finished"
                                : "Paused"}
                      </p>
                      <p className="my-1 line-clamp-2 text-sm break-words text-muted-foreground">
                        {r.prompt}
                      </p>
                      <div className="flex flex-wrap items-center gap-1">
                        <KButton
                          className="px-3 text-xs"
                          disabled={!!r.token}
                          onClick={() => start(r, true)}
                        >
                          <Play className="size-3" />
                          Run now
                        </KButton>
                        {r.enabled ? (
                          <IconButton
                            label="Pause routine"
                            onClick={() => void change(() => pauseRoutine(r.id))}
                          >
                            <Pause className="size-4" />
                          </IconButton>
                        ) : (
                          <KButton
                            className="px-2 text-xs"
                            variant="ghost"
                            onClick={() => start(r)}
                          >
                            Schedule
                          </KButton>
                        )}
                        <IconButton
                          label="Edit routine"
                          disabled={!!r.token}
                          onClick={() => start(r)}
                        >
                          <Pencil className="size-4" />
                        </IconButton>
                        <IconButton
                          label="Remove routine"
                          className="ml-auto"
                          onClick={() => setRemove(r.id)}
                        >
                          <Trash2 className="size-4" />
                        </IconButton>
                      </div>
                      {remove === r.id && (
                        <div className="flex flex-wrap justify-end gap-1">
                          <KButton variant="ghost" onClick={() => setRemove("")}>
                            Keep
                          </KButton>
                          <KButton
                            className="px-3 text-xs text-destructive"
                            onClick={() =>
                              void change(async () => {
                                await db.routines.delete(r.id);
                                cancelLocalRun(r.id);
                                setRemove("");
                              })
                            }
                          >
                            Delete with results
                          </KButton>
                        </div>
                      )}
                    </article>
                  ))}
                  <div className="rounded-2xl bg-gradient-to-br from-sky-400/15 to-foreground/[0.03] p-4">
                    <h3 className="mb-2 text-sm font-medium">Try a routine</h3>
                    {examples.map((item) => (
                      <button
                        key={item.title}
                        className="flex min-h-12 w-full items-center gap-2 border-t text-left text-sm"
                        onClick={() => start({ ...blank(), ...item })}
                      >
                        {item.title}
                        <ArrowUpRight className="ml-auto size-4" />
                      </button>
                    ))}
                  </div>
                  <p className={note}>
                    Text generation only. No live feeds or web access.{" "}
                    {android
                      ? "Keep Axiom visible to run routines."
                      : "Axiom checks for due runs while open."}{" "}
                    On return, only one missed run per routine is processed.
                  </p>
                </>
              )}
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
