import { afterEach, describe, expect, it, vi } from "vitest";
import { createAgentWebAdapter } from "./agent-web-adapter";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("agent web adapter", () => {
  it("fetches a page through the same-origin kernel endpoint", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      expect(String(input)).toBe("/api/kernel/fetch");
      return new Response(JSON.stringify({ title: "Example", text: "Readable page text." }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);
    const adapter = createAgentWebAdapter(new AbortController().signal);

    await expect(adapter.fetchPage("https://example.com")).resolves.toBe("Title: Example\n\nReadable page text.");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("returns service errors without pretending a search succeeded", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "Provider unavailable" }), { status: 200 })));
    const adapter = createAgentWebAdapter(new AbortController().signal);

    await expect(adapter.search("test query")).resolves.toBe("Error: Provider unavailable");
  });

  it("fails closed on non-success HTTP responses", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("unavailable", { status: 503 })));
    const adapter = createAgentWebAdapter(new AbortController().signal);

    await expect(adapter.search("test query")).rejects.toThrow("HTTP 503");
  });

  it("passes cancellation through to fetch", async () => {
    const controller = new AbortController();
    controller.abort();
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      expect(init?.signal?.aborted).toBe(true);
      throw new DOMException("Aborted", "AbortError");
    });
    vi.stubGlobal("fetch", fetchMock);
    const adapter = createAgentWebAdapter(controller.signal);

    await expect(adapter.fetchPage("https://example.com")).rejects.toMatchObject({ name: "AbortError" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
