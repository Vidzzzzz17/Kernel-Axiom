/**
 * Independent semantic assessor.
 *
 * Evaluates whether a task's ACTUAL outcome is correct — not merely
 * whether the tools ran. A step whose status is "done" only proves
 * the tool was invoked; it says nothing about whether the result was
 * semantically correct, complete, or consistent.
 */

import type { Step } from "./types";

export type AssessmentConfidence = "high" | "medium" | "low";

export interface AssessmentResult {
  success: boolean;
  confidence: AssessmentConfidence;
  reason: string;
  /** Partial achievements when the outcome is incomplete. */
  partial?: string[] | undefined;
}

/* ------------------------------------------------------------------ */
/* Heuristic patterns                                                   */
/* ------------------------------------------------------------------ */

/** Signals that a tool call failed or was denied at the execution level. */
const FAILURE_PATTERNS = [
  /\bError:/i,
  /\bfailed\b/i,
  /\bdenied\b/i,
  /\bNo file at\b/i,
  /\bUnknown tool\b/i,
  /\bcould not\b/i,
  /\bunable to\b/i,
  /\bnot available\b/i,
  /\bnot found\b/i,
  /\btimed out\b/i,
];

/** Signals that a search returned nothing useful. */
const EMPTY_SEARCH_PATTERNS = [
  /\bNo results\b/i,
  /\b0 sources\b/i,
  /\bSearch failed\b/i,
];

/** Signals a confirmed write (e.g. "Wrote 123 characters to …"). */
const WRITE_CONFIRM_RE = /Wrote \d+ characters to /i;

/** Signals an empty / missing file read. */
const EMPTY_READ_RE = /\(no notes yet\)|\(empty\)|No file at/i;

/* ------------------------------------------------------------------ */
/* Public API                                                           */
/* ------------------------------------------------------------------ */

/**
 * Assess whether the task described by `intent` was actually completed.
 *
 * @param intent     The original user prompt / task goal.
 * @param steps      The Step objects emitted during the run.
 * @param toolResults The raw string returned by each tool call, in order.
 */
export function assessOutcome(
  intent: string,
  steps: Step[],
  toolResults: string[],
): AssessmentResult {
  const lowerIntent = intent.toLowerCase();
  const partial: string[] = [];

  // ---- 1. Hard failures: any tool result contains an execution error ----
  const failedResults = toolResults.filter((r) =>
    FAILURE_PATTERNS.some((p) => p.test(r)),
  );

  // ---- 4. Contradiction: write confirmed but subsequent read is empty ----
  // Check this BEFORE the generic failure path so we can give a more precise reason.
  const hasWriteConfirm = toolResults.some((r) => WRITE_CONFIRM_RE.test(r));
  const hasEmptyRead = toolResults.some((r) => EMPTY_READ_RE.test(r));
  if (hasWriteConfirm && hasEmptyRead) {
    return {
      success: false,
      confidence: "high",
      reason:
        "Contradictory outcome: a write was confirmed but a subsequent read returned empty content.",
    };
  }

  // ---- 1. Hard failures: any tool result contains an execution error ----
  if (failedResults.length > 0) {
    const isAllDenied = failedResults.every((r) => /denied/i.test(r));
    return {
      success: false,
      confidence: "high",
      reason: isAllDenied
        ? "User denied one or more required actions."
        : `Tool execution failed: ${(failedResults[0] ?? "").slice(0, 120)}`,
    };
  }

  // ---- 2. Search intent with empty results ----
  const isSearchIntent =
    /\bsearch\b|\bfind\b|\blook up\b|\bresearch\b/.test(lowerIntent);
  if (isSearchIntent) {
    const emptySearch = toolResults.find((r) =>
      EMPTY_SEARCH_PATTERNS.some((p) => p.test(r)),
    );
    if (emptySearch !== undefined) {
      return {
        success: false,
        confidence: "high",
        reason: "Search returned no results for the given query.",
      };
    }
  }

  // ---- 3. Write intent: check that a write was confirmed ----
  const isWriteIntent =
    /\bwrite\b|\bsave\b|\bcreate\b|\bgenerate\b/.test(lowerIntent);
  if (isWriteIntent) {
    const hasWriteConfirmInner = toolResults.some((r) => WRITE_CONFIRM_RE.test(r));
    if (!hasWriteConfirmInner) {
      partial.push("Write intent detected but no confirmed write found.");
      // Don't hard-fail — the write tool may not have been needed.
    }
  }

  // ---- 5. All steps done but no concrete output found ----
  const allDone = steps.length > 0 && steps.every((s) => s.status === "done");
  const hasConcreteOutput = toolResults.some(
    (r) =>
      r.length > 20 &&
      !FAILURE_PATTERNS.some((p) => p.test(r)) &&
      !/^Plan noted/.test(r),
  );

  if (allDone && !hasConcreteOutput && toolResults.length > 0) {
    return {
      success: true,
      confidence: "low",
      reason:
        "Steps completed but no concrete output was observed. Outcome is plausible but unverified.",
      partial,
    };
  }

  // ---- 6. Failed steps ----
  const failedSteps = steps.filter((s) => s.status === "failed");
  if (failedSteps.length > 0) {
    return {
      success: false,
      confidence: "high",
      reason: `${failedSteps.length} step(s) failed: ${failedSteps.map((s) => s.title).join(", ")}.`,
    };
  }

  // ---- 7. No steps at all (pure text reply) ----
  if (steps.length === 0) {
    return {
      success: true,
      confidence: "medium",
      reason: "No tool steps were run; response is a direct text answer.",
      partial,
    };
  }

  // ---- 8. Normal success ----
  const confidence: AssessmentConfidence =
    partial.length > 0 ? "medium" : "high";
  return {
    success: true,
    confidence,
    reason:
      partial.length > 0
        ? `Task completed with caveats: ${partial.join(" ")}`
        : "All steps completed with confirmed output.",
    ...(partial.length > 0 ? { partial } : {}),
  };
}
