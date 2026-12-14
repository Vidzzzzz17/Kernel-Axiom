export const WATCH_MS = 120_000;
export const WATCH_INTERVAL = 10_000;
export const WATCH_LIMIT = 8;

export class ScreenWatch {
  private grant?: { source: string; question: string; expires: number; after: number; frames: number };
  constructor(private now: () => number = Date.now) {}
  start(source: string, question: string) {
    if (!source || typeof question !== "string" || !question.trim() || question.length > 1200) {
      throw new Error("Choose a window and enter something specific to watch for.");
    }
    if (this.active) throw new Error("Stop the current Watch first.");
    const now = this.now();
    this.grant = { source, question: question.trim(), expires: now + WATCH_MS, after: now, frames: 0 };
    return { duration: WATCH_MS, interval: WATCH_INTERVAL };
  }
  get active() {
    return !!this.grant && this.now() < this.grant.expires;
  }
  get remaining() {
    return Math.max(0, (this.grant?.expires ?? 0) - this.now());
  }
  take(source: string, question: string) {
    const grant = this.grant;
    const now = this.now();
    if (!grant || now >= grant.expires || source !== grant.source || question !== grant.question ||
        now < grant.after || grant.frames >= WATCH_LIMIT) throw new Error("Watch expired, stopped, or reached its limit.");
    grant.frames++;
    grant.after = now + WATCH_INTERVAL;
  }
  stop() { this.grant = undefined; }
}

export function parsePointer(answer: string) {
  const object: unknown = JSON.parse(answer);
  if (!object || typeof object !== "object" || !("text" in object) || typeof object.text !== "string" ||
      !object.text.trim() || object.text.length > 1000) throw new Error("The model did not return usable visual guidance.");
  const point = "point" in object ? object.point : null;
  const finite = (n: unknown) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 1000;
  return {
    text: object.text,
    point: Array.isArray(point) && point.length === 2 && point.every(finite)
      ? [point[0] / 1000, point[1] / 1000] as [number, number] : null,
  };
}
