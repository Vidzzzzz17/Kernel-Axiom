import { useEffect, type MutableRefObject } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { runAgent } from "./agent";
import { db, uid, DEFAULT_SETTINGS } from "./db";
import { messageFor, settle, type Routine } from "./routines";
import { android } from "./android";

let executing: { id: string; token: string; control: AbortController } | null = null;
export function cancelLocalRun(id?: string) {
  if (executing && (!id || executing.id === id)) executing.control.abort();
}

export async function pauseRoutine(id: string) {
  await db.routines.update(id, { enabled: false, started: 0, token: "", next: 0 });
  cancelLocalRun(id);
}

export async function saveRoutine(r: Routine, existing: boolean) {
  await db.transaction("rw", db.routines, async () => {
    if (existing) {
      const prior = await db.routines.get(r.id);
      if (!prior || prior.token) throw new Error("This routine changed. Open it again.");
      await db.routines.put({ ...r, results: prior.results });
    } else {
      if ((await db.routines.count()) >= 10)
        throw new Error("Remove a routine to add another. You can keep ten.");
      await db.routines.add(r);
    }
  });
}

// Dexie serializes claims across tabs. An abandoned claim becomes a visible
// interruption rather than silently resending a possibly delivered prompt.
async function claim(now: number) {
  return db.transaction("rw", db.routines, async () => {
    const all = await db.routines.orderBy("next").toArray();
    for (const r of all) {
      if (!r.token) continue;
      if (now - r.started < 120000 && r.started <= now + 60000) return null;
      await db.routines.put(
        settle(r, {
          at: now,
          unread: true,
          failed: true,
          text: "Interrupted before a response was saved. Review before running again.",
        }),
      );
      return null;
    }
    const row = all.find((r) => r.enabled && r.next > 0 && r.next <= now);
    if (!row) return null;
    const current = { ...row, started: now, token: uid() };
    await db.routines.put(current);
    return current;
  });
}
let pumping = false;
export async function checkRoutines(blocked: () => boolean) {
  if (pumping || blocked() || !navigator.onLine) return;
  pumping = true;
  try {
    const row = await claim(Date.now());
    if (!row) return;
    const control = new AbortController();
    executing = { id: row.id, token: row.token, control };
    const timer = setTimeout(() => control.abort(), 90000);
    let text = "",
      failed = false;
    try {
      const prompt = messageFor(row, new Date(row.started));
      await runAgent({
        routine: true,
        settings: DEFAULT_SETTINGS,
        history: [],
        prompt,
        signal: control.signal,
        takeSteer: () => [],
        requestApproval: async (req) => {
          const current = await db.routines.get(row.id);
          return (
            !!current?.enabled &&
            current.token === row.token &&
            current.prompt === row.prompt &&
            req.kind === "send-data" &&
            req.preview === prompt &&
            !blocked()
          );
        },
        emit: (event) => {
          if (event.type === "text") text += event.delta;
        },
      });
    } catch {
      failed = true;
      text = control.signal.aborted
        ? "Run interrupted. You can run it again."
        : "Free model unavailable or no usable answer. Try again later.";
    } finally {
      clearTimeout(timer);
    }
    await db.transaction("rw", db.routines, async () => {
      const current = await db.routines.get(row.id);
      if (current?.token !== row.token || !current.enabled) return;
      await db.routines.put(settle(current, { at: Date.now(), text, failed, unread: true }));
    });
  } finally {
    executing = null;
    pumping = false;
  }
}

export function useRoutines(ready: boolean, chat: MutableRefObject<boolean>) {
  const rows = useLiveQuery(() => db.routines.toArray(), [], []);
  const active = rows.some((r) => r.enabled);
  const next = rows.reduce(
    (min, r) => (r.enabled && !r.token ? Math.min(min, r.next) : min),
    Infinity,
  );
  useEffect(() => {
    const run = executing;
    if (
      run &&
      !rows.some((r) => r.id === run.id && r.token === run.token) &&
      rows.every((r) => r.id !== run.id || !r.enabled)
    )
      run.control.abort();
  }, [rows]);
  useEffect(() => {
    if (!ready || !active) return;
    let disposed = false;
    const tick = () => {
      if (disposed) return;
      void checkRoutines(() => chat.current || (android && document.hidden)).catch(() =>
        console.warn("Routine storage unavailable."),
      );
    };
    const soon = setTimeout(tick, Math.min(15000, Math.max(0, next - Date.now())));
    const timer = setInterval(tick, 15000);
    window.addEventListener("online", tick);
    window.addEventListener("focus", tick);
    document.addEventListener("visibilitychange", tick);
    return () => {
      disposed = true;
      clearTimeout(soon);
      clearInterval(timer);
      window.removeEventListener("online", tick);
      window.removeEventListener("focus", tick);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [ready, active, chat, next]);
  return rows;
}
