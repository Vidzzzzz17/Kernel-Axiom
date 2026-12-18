// Axiom downloads come only from published GitHub release assets in our public repository.
// GitHub's API response is untrusted. Do not render arbitrary asset URLs or draft releases.
export const RELEASES_URL = "https://github.com/vidit5791/Kernel-Axiom/releases";
export const RELEASES_API = "https://api.github.com/repos/vidit5791/Kernel-Axiom/releases?per_page=20";
const ASSET_NAME = "KernelAxiom-Setup-x64.exe";

export interface WindowsRelease {
  version: string;
  size: number;
  url: string;
  sha256: string;
  prerelease: boolean;
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}
export function findWindowsRelease(response: unknown): WindowsRelease | null {
  if (!Array.isArray(response)) return null;
  for (const item of response) {
    const release = record(item);
    if (!release || release["draft"] !== false || typeof release["prerelease"] !== "boolean" || typeof release["tag_name"] !== "string" ||
       !/^v[0-9]+\.[0-9]+\.[0-9]+(?:[-.][a-zA-Z0-9.-]+)?$/.test(release["tag_name"]) || !Array.isArray(release["assets"])) continue;
    for (const candidate of release["assets"]) {
      const asset = record(candidate);
      const url = RELEASES_URL + "/download/" + encodeURIComponent(release["tag_name"]) + "/" + ASSET_NAME;
      if (!asset || asset["name"] !== ASSET_NAME || asset["state"] !== "uploaded" || asset["browser_download_url"] !== url ||
          typeof asset["size"] !== "number" || !Number.isSafeInteger(asset["size"]) || asset["size"] <= 0 ||
          typeof asset["digest"] !== "string" || !/^sha256:[0-9a-f]{64}$/i.test(asset["digest"])) continue;
      return { version: release["tag_name"], size: asset["size"], url, sha256: asset["digest"].slice(7).toLowerCase(), prerelease: release["prerelease"] };
    }
  }
  return null;
}
