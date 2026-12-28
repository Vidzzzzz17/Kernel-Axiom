import { describe, expect, it, vi } from "vitest";
import { createAgentTaskGrantStore } from "./agent-grants";
import { createAgentMemoryAdapter } from "./agent-memory-adapter";

describe("agent memory adapter", () => {
  it("loads only memory-prefixed notes into context", async () => {
    const adapter = createAgentMemoryAdapter({
      list: async () => [
        { path: "memory/name", content: "Example fact" },
        { path: "notes/draft", content: "Not memory" },
      ],
      write: vi.fn(),
      approve: vi.fn(async () => true),
      signal: new AbortController().signal,
      grants: createAgentTaskGrantStore("test", { createId: () => "grant" }),
      createId: () => "generated",
    });
    await expect(adapter.loadContext()).resolves.toBe("- Example fact");
  });

  it("requires approval before writing a memory note", async () => {
    const write = vi.fn(async () => undefined);
    const approve = vi.fn(async () => false);
    const adapter = createAgentMemoryAdapter({
      list: async () => [],
      write,
      approve,
      signal: new AbortController().signal,
      grants: createAgentTaskGrantStore("test", { createId: () => "grant" }),
      createId: () => "generated",
    });
    await expect(adapter.save("preference", "Keep it concise")).resolves.toBe("The user declined.");
    expect(write).not.toHaveBeenCalled();
    expect(approve).toHaveBeenCalledTimes(1);
  });

  it("sanitizes keys and saves only after approval", async () => {
    const write = vi.fn(async () => undefined);
    const onSaving = vi.fn();
    const adapter = createAgentMemoryAdapter({
      list: async () => [],
      write,
      approve: vi.fn(async () => true),
      signal: new AbortController().signal,
      grants: createAgentTaskGrantStore("test", { createId: () => "grant" }),
      createId: () => "generated",
      onSaving,
    });
    await expect(adapter.save("../unsafe key", "Useful fact")).resolves.toBe("Saved.");
    expect(write).toHaveBeenCalledWith("memory/unsafe-key", "Useful fact");
    expect(onSaving).toHaveBeenCalledOnce();
  });

  it("rejects empty facts and propagates cancellation", async () => {
    const controller = new AbortController();
    const write = vi.fn(async () => undefined);
    const adapter = createAgentMemoryAdapter({
      list: async () => [],
      write,
      approve: vi.fn(async () => true),
      signal: controller.signal,
      grants: createAgentTaskGrantStore("test", { createId: () => "grant" }),
      createId: () => "generated",
    });
    await expect(adapter.save("key", "  ")).resolves.toBe("A non-empty fact is required.");
    controller.abort();
    await expect(adapter.loadContext()).rejects.toMatchObject({ name: "AbortError" });
    expect(write).not.toHaveBeenCalled();
  });
});
