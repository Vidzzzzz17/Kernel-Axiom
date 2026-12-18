import { describe, expect, it } from "vitest";
import { findWindowsRelease, RELEASES_URL } from "@/lib/kernel/windows-release";

const url = RELEASES_URL + "/download/v0.1.1-preview/KernelAxiom-Setup-x64.exe";
const asset = { name: "KernelAxiom-Setup-x64.exe", state: "uploaded", browser_download_url: url, size: 148_707_599, digest: "sha256:" + "a".repeat(64) };
const published = { tag_name: "v0.1.1-preview", draft: false, prerelease: true, assets: [asset] };

describe("public Windows download routing", () => {
  it("returns only a published direct installer, size, checksum and preview label", () => {
    expect(findWindowsRelease([published])).toEqual({ version: "v0.1.1-preview", size: asset.size, url, sha256: "a".repeat(64), prerelease: true });
  });
  it("skip assetless release, then return next usable one", () => {
    expect(findWindowsRelease([{ tag_name: "v0.1.0", draft: false, prerelease: false, assets: [] }, published])?.url).toBe(url);
  });
  it("never invents a download for a draft, assetless release or bad response", () => {
    for (const data of [[{ ...published, draft: true }], [{ ...published, assets: [] }], null, { assets: [asset] }])
      expect(findWindowsRelease(data)).toBeNull();
  });
  it("rejects foreign URL, missing hash, wrong file, incomplete upload and empty binary", () => {
    for (const changed of [{ browser_download_url: "https://example.com/setup.exe" }, { digest: null }, { name: "setup.zip" }, { state: "open" }, { size: 0 }])
      expect(findWindowsRelease([{ ...published, assets: [{ ...asset, ...changed }] }])).toBeNull();
  });
});
