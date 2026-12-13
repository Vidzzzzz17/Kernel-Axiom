import type { OrbState, Step } from "./types";

export const phases = {
  ready: "Ready",
  working: "Thinking",
  reading: "Reading",
  writing: "Writing",
  saving: "Saving",
  approval: "Needs approval",
  done: "Done",
  error: "Needs attention",
  paused: "Stopped",
} as const;
export type Phase = keyof typeof phases;
export type Snapshot = { phase: Phase; done: number; total: number };
export type PeekAction = "brief" | "resume" | "voice" | "notes" | "prompts";
export const empty: Snapshot = { phase: "ready", done: 0, total: 0 };

export function phaseOf(orb: OrbState, awaiting: boolean): Phase {
  if (awaiting) return "approval";
  switch (orb) {
    case "error":
    case "offline":
    case "confused":
      return "error";
    case "paused":
      return "paused";
    case "done":
    case "celebrating":
      return "done";
    case "reading":
    case "searching":
      return "reading";
    case "speaking":
    case "writing-code":
      return "writing";
    case "saving-memory":
      return "saving";
    case "needs-approval":
      return "approval";
    case "idle":
    case "looking":
    case "sleeping":
      return "ready";
    default:
      return "working";
  }
}

// Never pass text, filenames or task identifiers to a system surface.
export function summarize(orb: OrbState, awaiting: boolean, steps: Step[]): Snapshot {
  return {
    phase: phaseOf(orb, awaiting),
    done: steps.filter((step) => step.status === "done").length,
    total: steps.length,
  };
}
export function sanitize(input: unknown): Snapshot {
  const v = input as Partial<Snapshot> | null;
  if (
    !v ||
    typeof v.phase !== "string" ||
    !Object.hasOwn(phases, v.phase) ||
    !Number.isSafeInteger(v.total) ||
    !Number.isSafeInteger(v.done)
  )
    return empty;
  const total = Math.min(999, Math.max(0, v.total!));
  return { phase: v.phase, total, done: Math.min(total, Math.max(0, v.done!)) };
}
export interface PeekWindow {
  subscribe: (cb: (state: Snapshot) => void) => () => void;
  command: (action: PeekAction | "expand" | "collapse" | "hide") => void;
}
declare global {
  interface Window {
    axiomPeek?: PeekWindow;
  }
}
