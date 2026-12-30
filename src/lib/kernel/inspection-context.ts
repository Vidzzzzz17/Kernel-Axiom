import type { WireMessage } from "./modelClient";

type Dict = Record<string, unknown>;
const isRecord = (value: unknown): value is Dict => !!value && typeof value === "object" && !Array.isArray(value);

// UIA controls and window entries are flat objects. Normalize key order for exact
// comparison, but retain every changed record and preserve its original fields.
function key(value: unknown): string {
  return JSON.stringify(isRecord(value) ? Object.entries(value).sort(([a], [b]) => a.localeCompare(b)) : value) ?? "undefined";
}
function counts(values: unknown[]): Map<string, number> {
  const result = new Map<string, number>();
  for (const value of values) { const k = key(value); result.set(k, (result.get(k) ?? 0) + 1); }
  return result;
}
function distinctFrom(values: unknown[], newer: Map<string, number>): unknown[] {
  const remaining = new Map(newer);
  return values.filter(value => {
    const k = key(value), n = remaining.get(k) ?? 0;
    if (!n) return true;
    remaining.set(k, n - 1); return false;
  });
}
function sameTarget(value: Dict): string | null {
  const target = value["target"];
  if (!isRecord(target) || typeof target["windowId"] !== "string" ||
      typeof target["processId"] !== "number" || !Number.isInteger(target["processId"]) ||
      typeof value["snapshotId"] !== "string" || !Array.isArray(value["controls"]) || !Array.isArray(value["windows"])) return null;
  return JSON.stringify([target["windowId"], target["processId"]]);
}

/** Bound repeated native inspection context without touching the true observation
 * ledger. Every latest successful observation is sent verbatim. Historical
 * changed labels and coordinates remain available for comparisons; only entries
 * exactly present in the newer snapshot of the same window are omitted.
 * Never compact file, web, or arbitrary JSON tool results.
 */
export function compactInspectionContext(messages: readonly WireMessage[]): WireMessage[] {
  // Compatible providers may reuse call IDs on later turns. Associate each
  // result with its own immediately preceding assistant tool batch.
  const names = new Map<number, string>();
  let calls = new Map<string, string>();
  for (let i = 0; i < messages.length; i++) {
    const message = messages[i]!;
    if (message.role === "assistant") calls = new Map((message.tool_calls ?? []).map(call => [call.id, call.function.name]));
    else if (message.role === "tool") { const name = calls.get(message.tool_call_id); if (name) names.set(i, name); }
  }
  const latest = new Map<string, { controls: Map<string, number>; windows: Map<string, number> }>();
  const output = messages.slice();
  for (let i = output.length - 1; i >= 0; i--) {
    const message = output[i]!;
    if (message.role !== "tool" || !["computer_inspect", "computer_visual_inspect"].includes(names.get(i) ?? "")) continue;
    let value: unknown;
    try { value = JSON.parse(message.content); } catch { continue; }
    if (!isRecord(value)) continue;
    const target = sameTarget(value);
    if (!target) continue;
    const controls = value["controls"] as unknown[], windows = value["windows"] as unknown[];
    const next = latest.get(target);
    if (!next) {
      latest.set(target, { controls: counts(controls), windows: counts(windows) });
      continue;
    }
    const previousControls = distinctFrom(controls, next.controls);
    const previousWindows = distinctFrom(windows, next.windows);
    const { snapshotId: _snapshotId, controls: _controls, windows: _windows, ...metadata } = value;
    const compact = JSON.stringify({
      ...metadata, controls: previousControls, windows: previousWindows,
      historicalInspection: true,
      unchangedControlsOmitted: controls.length - previousControls.length,
      unchangedWindowsOmitted: windows.length - previousWindows.length,
      contextNote: "Historical observation: identical entries are present in the newest observation for this window. Changed or removed entries remain here for comparison. This snapshot cannot authorize input; use only the latest fresh observation.",
    });
    // Keep original data if the historical marker would make a tiny payload larger.
    if (compact.length < message.content.length) output[i] = { ...message, content: compact };
  }
  return output;
}
