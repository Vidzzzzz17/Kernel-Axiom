import { describe, expect, it } from "vitest";
import {
  AGENT_TOOL_CAPABILITIES,
  getAgentToolCapability,
  isAgentToolAvailable,
  listAvailableAgentToolNames,
} from "./agent-capabilities";

describe("agent capability manifest", () => {
  it("declares every model-facing tool with an explicit domain, risk, and approval policy", () => {
    for (const entry of Object.values(AGENT_TOOL_CAPABILITIES)) {
      expect(entry.name).toBeTruthy();
      expect(entry.domain).toBeTruthy();
      expect(entry.risk).toBeTruthy();
      expect(["none", "user"]).toContain(entry.approval);
    }
  });

  it("fails closed for unknown tool names", () => {
    expect(getAgentToolCapability("run_shell")).toBeUndefined();
    expect(getAgentToolCapability("constructor")).toBeUndefined();
    expect(getAgentToolCapability("__proto__")).toBeUndefined();
    expect(getAgentToolCapability("start_plan_step")).toBeUndefined();
    expect(isAgentToolAvailable("run_shell", { desktop: true, computerSessionEnabled: true })).toBe(false);
  });

  it("keeps computer tools unavailable unless a desktop computer session is enabled", () => {
    expect(isAgentToolAvailable("computer_inspect", { desktop: false, computerSessionEnabled: false })).toBe(false);
    expect(isAgentToolAvailable("computer_inspect", { desktop: true, computerSessionEnabled: false })).toBe(false);
    expect(isAgentToolAvailable("computer_inspect", { desktop: true, computerSessionEnabled: true })).toBe(true);
  });

  it("keeps read-only research available in browser mode but not computer control", () => {
    const available = listAvailableAgentToolNames({ desktop: false, computerSessionEnabled: false });
    expect(available).toContain("web_search");
    expect(available).toContain("read_file");
    expect(available).not.toContain("computer_click");
    expect(available).not.toContain("computer_inspect");
  });

  it("marks consequential tools as requiring user approval", () => {
    expect(getAgentToolCapability("write_file")?.approval).toBe("user");
    expect(getAgentToolCapability("open_url")?.approval).toBe("user");
    expect(getAgentToolCapability("share")?.approval).toBe("user");
    expect(getAgentToolCapability("remember")?.approval).toBe("user");
  });
});

describe("current execution capabilities", () => {
  it("requires a native command scope before advertising shell execution", () => {
    expect(isAgentToolAvailable("run_command", {desktop:false,computerSessionEnabled:false,commandScopeReady:true})).toBe(false);
    expect(isAgentToolAvailable("run_command", {desktop:true,computerSessionEnabled:false})).toBe(false);
    expect(isAgentToolAvailable("run_command", {desktop:true,computerSessionEnabled:false,commandScopeReady:true})).toBe(true);
    expect(getAgentToolCapability("run_command")?.approval).toBe("user");
  });
  it("declares the current planner and visual tools", () => {
    expect(getAgentToolCapability("complete_task")?.risk).toBe("control");
    expect(getAgentToolCapability("fail_task")?.risk).toBe("control");
    expect(isAgentToolAvailable("computer_visual_click",{desktop:true,computerSessionEnabled:false})).toBe(false);
    expect(isAgentToolAvailable("computer_visual_click",{desktop:true,computerSessionEnabled:true})).toBe(true);
  });
});
