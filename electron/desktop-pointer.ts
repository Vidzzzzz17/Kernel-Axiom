import { execFile } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
export type Rect = { left: number; top: number; right: number; bottom: number };
export type Geometry = { pid: number; outer: Rect; visible: Rect; hit: boolean };
export type PhysicalPoint = { x: number; y: number };
export type PointerAnchor = { pid: number; rect: Rect; point: PhysicalPoint; size: { width: number; height: number } };
const same = (a: Rect, b: Rect) => a.left === b.left && a.top === b.top && a.right === b.right && a.bottom === b.bottom;

export function matchingFrame(geometry: Geometry, size: { width: number; height: number }) {
  if (!Number.isInteger(size.width) || !Number.isInteger(size.height) || size.width < 32 || size.height < 32 ||
      size.width > 16384 || size.height > 16384) return null;
  // On Windows the captured video can be even-sized while the native
  // window is one pixel larger on an odd axis. Accept only that narrow
  // difference; preserve the original rect for the later movement check.
  const fits = (native: number, captured: number) => native === captured ||
    (captured % 2 === 0 && native === captured + 1);
  const matches = [geometry.outer, geometry.visible].filter(r =>
    fits(r.right - r.left, size.width) && fits(r.bottom - r.top, size.height));
  return matches.length && (matches.length === 1 || same(matches[0]!, matches[1]!)) ? matches[0]! : null;
}
export function pinPoint(geometry: Geometry, size: { width: number; height: number }, uv: [number, number]): PointerAnchor | null {
  const rect = matchingFrame(geometry, size);
  if (!rect || uv.some(v => !Number.isFinite(v) || v < 0.015 || v > 0.985)) return null;
  return { pid: geometry.pid, rect, size, point: { x: Math.round(rect.left + size.width * uv[0]), y: Math.round(rect.top + size.height * uv[1]) } };
}
export function canShowPin(anchor: PointerAnchor, current: Geometry) {
  const bounds = matchingFrame(current, anchor.size);
  return current.hit && current.pid === anchor.pid && !!bounds && same(bounds, anchor.rect);
}
export async function getWindowGeometry(script: string, source: string, point?: PhysicalPoint): Promise<Geometry> {
  const match = /^window:([0-9]{1,15}):[0-9]{1,12}$/.exec(source);
  if (process.platform !== "win32" || !match) throw new Error("Only a shared Windows app window can be marked.");
  const exe = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  const args = ["-NoLogo", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", script, "-Handle", match[1]!];
  if (point) args.push("-TestPoint", "-X", String(point.x), "-Y", String(point.y));
  const { stdout } = await run(exe, args, { windowsHide: true, timeout: 4500, maxBuffer: 8192 });
  const g = JSON.parse(stdout) as Geometry;
  const valid = (r: Rect) => r && [r.left, r.top, r.right, r.bottom].every(v => Number.isSafeInteger(v) && Math.abs(v) < 200_000) &&
    r.right > r.left && r.bottom > r.top;
  if (!Number.isSafeInteger(g.pid) || g.pid <= 0 || !valid(g.outer) || !valid(g.visible) || typeof g.hit !== "boolean") {
    throw new Error("Window geometry is unavailable.");
  }
  return g;
}
