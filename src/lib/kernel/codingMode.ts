export type CodingMode = "agent" | "ask" | "plan";

export const CODING_MODES: { value: CodingMode; label: string; description: string }[] = [
  { value: "agent", label: "Agent", description: "Act on requests. Changes and commands require approval." },
  { value: "ask", label: "Ask", description: "Explain code. Read approved workspace files, but do not change them." },
  { value: "plan", label: "Plan", description: "Research the workspace and propose steps without applying changes." },
];

export function workspaceContextPath(raw: string, allowRoot = false): string | null {
  const relative = raw.replaceAll("\\", "/");
  if (allowRoot && relative === ".") return relative;
  const segments = relative.split("/");
  if (relative.length > 260 || /[:\x00-\x1f\x7f]/.test(relative) || segments.some(part =>
    !part || part === "." || part === ".." || /[ .]$/.test(part)
    || /^(?:\.git|\.env(?:\..*)?|node_modules|\.npmrc|\.netrc|id_(?:rsa|dsa|ed25519|ecdsa)(?:\..*)?)$/i.test(part)
    || /\.(?:pem|key|pfx|p12)$/i.test(part))) return null;
  return relative;
}
