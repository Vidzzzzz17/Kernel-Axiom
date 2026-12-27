import { afterEach, describe, expect, it, vi } from "vitest";
import { streamChat } from "./modelClient";
import type { Settings } from "./types";

describe("multimodal model messages", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("preserves approved image content in the OpenAI-compatible request", async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(
      `data: ${JSON.stringify({ choices: [{ delta: { content: "I can see the window." } }] })}\n\ndata: [DONE]\n\n`,
      { status: 200, headers: { "Content-Type": "text/event-stream" } },
    ));
    vi.stubGlobal("fetch", fetchMock);
    const settings: Settings = {
      id: "settings", onboarded: true, provider: "opensource",
      baseUrl: "https://example.test/v1", model: "vision-test",
    };
    const image = { type: "image_url" as const, image_url: { url: "data:image/jpeg;base64,ZmFrZQ==", detail: "high" as const } };
    const result = await streamChat({
      settings,
      messages: [
        { role: "system", content: "Inspect this approved screenshot." },
        { role: "user", content: [{ type: "text", text: "What is visible?" }, image] },
      ],
      onToken: () => undefined,
    });
    expect(result.text).toBe("I can see the window.");
    const body = JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string);
    expect(body.messages[1].content[1]).toEqual(image);
  });
});
