import { describe, expect, it, vi } from "vitest";
import { createAgentWorkspaceAdapter } from "./agent-workspace-adapter";

function dependencies(desktop = false) {
  return {
    desktop,
    ensureWorkspace: vi.fn(async () => true),
    listWorkspaceFiles: vi.fn(async () => [{ name: "src", dir: true }, { name: "README.md", dir: false }]),
    readWorkspaceFile: vi.fn(async () => "workspace text"),
    writeWorkspaceFile: vi.fn(async () => undefined),
    listNotePaths: vi.fn(async () => ["notes/a.md"]),
    readNote: vi.fn(async () => "saved note"),
    writeNote: vi.fn(async () => undefined),
  };
}

describe("agent workspace adapter", () => {
  it("uses the selected desktop workspace when available", async () => {
    const deps = dependencies(true);
    const adapter = createAgentWorkspaceAdapter(deps);

    await expect(adapter.listFiles(".")).resolves.toBe("src/\nREADME.md");
    await expect(adapter.readFile("README.md")).resolves.toBe("workspace text");
    expect(deps.listNotePaths).not.toHaveBeenCalled();
  });

  it("falls back to saved notes in browser mode", async () => {
    const deps = dependencies(false);
    const adapter = createAgentWorkspaceAdapter(deps);

    await expect(adapter.listFiles(".")).resolves.toBe("notes/a.md");
    await expect(adapter.readFile("notes/a.md")).resolves.toBe("saved note");
    expect(deps.ensureWorkspace).not.toHaveBeenCalled();
  });

  it("writes to the desktop workspace and notes using injected trusted APIs", async () => {
    const deps = dependencies(true);
    const adapter = createAgentWorkspaceAdapter(deps);

    await adapter.writeFile("notes/new.md", "content");

    expect(deps.writeWorkspaceFile).toHaveBeenCalledWith("notes/new.md", "content");
    expect(deps.writeNote).toHaveBeenCalledWith("notes/new.md", "content");
  });

  it("does not write to the desktop workspace if workspace selection is unavailable", async () => {
    const deps = { ...dependencies(true), ensureWorkspace: vi.fn(async () => false) };
    const adapter = createAgentWorkspaceAdapter(deps);

    await adapter.writeFile("notes/new.md", "content");

    expect(deps.writeWorkspaceFile).not.toHaveBeenCalled();
    expect(deps.writeNote).toHaveBeenCalledWith("notes/new.md", "content");
  });
});
