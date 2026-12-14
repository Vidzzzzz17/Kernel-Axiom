import { expect, it, vi } from "vitest";
import { guideFromFrame, screenQuestion } from "./screen-guide";
const jpeg = "/9j/" + "A".repeat(32);
const response = (data: object) => new Response(JSON.stringify(data));

it("validates input and limits inline image data", () => {
  expect(screenQuestion("  What is this? ", jpeg)).toEqual({ question: "What is this?", jpeg });
  expect(() => screenQuestion("where?", "https://example.com/image.jpg")).toThrow();
  expect(() => screenQuestion(" ", jpeg)).toThrow();
  expect(() => screenQuestion("where?", "/9j/" + "A".repeat(800_000))).toThrow();
});

it("sends the image only to fixed loopback Ollama, with no tools or redirect", async () => {
  const request = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(response({ capabilities: ["vision"] }))
    .mockResolvedValueOnce(new Response('{"message":{"content":"A "}}\n{"message":{"content":"button"}}\n{"done":true}\n'));
  const emit = vi.fn();
  const signal = new AbortController().signal;
  await expect(guideFromFrame("where?", jpeg, signal, emit, request)).resolves.toBe("A button");
  expect(request.mock.calls.map(([url]) => url)).toEqual([
    "http://127.0.0.1:11434/api/show", "http://127.0.0.1:11434/api/chat",
  ]);
  expect(request.mock.calls.every(([, options]) => options?.redirect === "error" && options.signal === signal)).toBe(true);
  const sent = JSON.parse(String(request.mock.calls[1]?.[1]?.body));
  expect(sent).not.toHaveProperty("tools");
  expect(sent.messages.at(-1)).toEqual({ role: "user", content: "where?", images: [jpeg] });
  expect(emit.mock.calls.flat()).toEqual(["A ", "button"]);
});

it.each([{ capabilities: [] }, { capabilities: ["vision"], remote_host: "example.org" }])("does not send frames to nonlocal or nonvision models", async data => {
  const request = vi.fn<typeof fetch>().mockResolvedValueOnce(response(data));
  await expect(guideFromFrame("where?", jpeg, new AbortController().signal, vi.fn(), request)).rejects.toThrow("local vision");
  expect(request).toHaveBeenCalledOnce();
});

it("never sends the image after an in-flight stop", async () => {
  const task = new AbortController();
  const request = vi.fn<typeof fetch>().mockImplementationOnce(async () => {
    task.abort();
    return response({ capabilities: ["vision"] });
  });
  await expect(guideFromFrame("where?", jpeg, task.signal, vi.fn(), request)).rejects.toThrow();
  expect(request).toHaveBeenCalledOnce();
});
