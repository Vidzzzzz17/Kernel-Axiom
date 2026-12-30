import { describe, expect, it } from "vitest";
import { createAgentTaskGrantStore } from "./agent-grants";

describe("agent task grants", () => {
  it("issues single-use grants scoped to one task and resource", () => {
    const store = createAgentTaskGrantStore("task-a", { createId: () => "token" });
    const token = store.issue("workspace:/project/read");
    expect(store.consume(token, "workspace:/project/write")).toBe(false);
    expect(store.consume(token, "workspace:/project/read")).toBe(false);
    expect(store.size()).toBe(0);
  });

  it("accepts a matching grant exactly once", () => {
    const store = createAgentTaskGrantStore("task-a", { createId: () => "token" });
    const token = store.issue("device:open-url");
    expect(store.consume(token, "device:open-url")).toBe(true);
    expect(store.consume(token, "device:open-url")).toBe(false);
  });

  it("expires grants and supports explicit revocation", () => {
    let time = 100;
    let sequence = 0;
    const store = createAgentTaskGrantStore("task-a", {
      ttlMs: 10,
      now: () => time,
      createId: () => String(++sequence),
    });
    const expired = store.issue("memory:write");
    time = 111;
    expect(store.consume(expired, "memory:write")).toBe(false);
    const revoked = store.issue("memory:write");
    expect(store.revoke(revoked)).toBe(true);
    expect(store.consume(revoked, "memory:write")).toBe(false);
  });

  it("rejects empty task and resource scopes", () => {
    expect(() => createAgentTaskGrantStore("")).toThrow("Invalid task grant scope");
    const store = createAgentTaskGrantStore("task-a");
    expect(() => store.issue("")).toThrow("Invalid task grant scope");
  });
});
