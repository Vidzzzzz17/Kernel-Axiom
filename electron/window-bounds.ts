export type WorkArea = { x: number; y: number; width: number; height: number };
export type SavedBounds = WorkArea & { maximized: boolean };
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const validArea = (area: WorkArea) => [area.x, area.y, area.width, area.height].every(finite) && area.width > 0 && area.height > 0;
const clamp = (n: number, min: number, max: number) => Math.min(Math.max(Math.round(n), min), max);
const intersection = (a: WorkArea, b: WorkArea) => Math.max(0, Math.min(a.x+a.width,b.x+b.width)-Math.max(a.x,b.x)) *
  Math.max(0, Math.min(a.y+a.height,b.y+b.height)-Math.max(a.y,b.y));

/** Keep the main app on a connected display, even after docking changes or a corrupt profile. */
export function recoverWindowBounds(saved: unknown, primary: WorkArea, displays: WorkArea[]): SavedBounds {
  const fallback: WorkArea = validArea(primary) ? primary : { x: 0, y: 0, width: 1280, height: 820 };
  const areas = displays.filter(validArea);
  const data = saved !== null && typeof saved === "object" && !Array.isArray(saved) ? saved as Record<string, unknown> : {};
  const validSaved = finite(data["x"]) && finite(data["y"]) && finite(data["width"]) && finite(data["height"]) &&
    data["width"] > 0 && data["height"] > 0;
  const requested: WorkArea | null = validSaved ? {
    x: data["x"] as number, y: data["y"] as number, width: data["width"] as number, height: data["height"] as number
  } : null;
  const visible = requested ? areas.map(area => ({ area, overlap: intersection(requested, area) }))
    .filter(item => item.overlap >= 100 * 100).sort((a,b) => b.overlap-a.overlap)[0]?.area : undefined;
  const area = visible ?? fallback;
  const width = clamp(requested?.width ?? 1280, Math.min(960, area.width), area.width);
  const height = clamp(requested?.height ?? 820, Math.min(640, area.height), area.height);
  return {
    x: visible && requested ? clamp(requested.x, area.x, area.x+area.width-width) : Math.round(area.x+(area.width-width)/2),
    y: visible && requested ? clamp(requested.y, area.y, area.y+area.height-height) : Math.round(area.y+(area.height-height)/2),
    width, height, maximized: data["maximized"] === true,
  };
}
