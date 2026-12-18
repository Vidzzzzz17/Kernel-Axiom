import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RELEASES_URL } from "@/lib/kernel/windows-release";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, ...props }: { children: React.ReactNode; to: string }) => <a href={to} {...props}>{children}</a>,
  createFileRoute: () => (options: unknown) => options,
}));
vi.mock("@/components/kernel/Backdrop", () => ({ Backdrop: () => null }));
import { DownloadPage } from "@/routes/download";

const url = RELEASES_URL + "/download/v0.1.1-preview.1/KernelAxiom-Setup-x64.exe";
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("Windows download entry point", () => {
  it("renders the actual direct preview URL and checksum for a published asset", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({
      ok: true,
      json: async () => [{ draft: false, prerelease: true, tag_name: "v0.1.1-preview.1", assets: [{
        name: "KernelAxiom-Setup-x64.exe", state: "uploaded", browser_download_url: url, size: 148707599,
        digest: "sha256:" + "a".repeat(64),
      }] }],
    })));
    render(<DownloadPage />);
    expect(await screen.findByRole("link", { name: /Download Windows preview/ })).toHaveAttribute("href", url);
    expect(screen.getByText("a".repeat(64))).toBeInTheDocument();
  });
  it("shows honest fallback rather than a dead executable link for an assetless release", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({
      ok: true, json: async () => [{ draft: false, prerelease: false, tag_name: "v0.1.0", assets: [] }],
    })));
    render(<DownloadPage />);
    expect(await screen.findByText(/No verified public Windows installer/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Download Windows preview|Download for Windows/ })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View GitHub releases" })).toHaveAttribute("href", RELEASES_URL);
  });
  it("keeps release navigation available when GitHub cannot be queried", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));
    render(<DownloadPage />);
    await waitFor(() => expect(screen.getByText(/Could not check release availability/)).toBeInTheDocument());
    expect(screen.getByRole("link", { name: "View GitHub releases" })).toHaveAttribute("href", RELEASES_URL);
  });
});
