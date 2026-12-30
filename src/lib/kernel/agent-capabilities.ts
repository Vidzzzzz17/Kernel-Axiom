export type AgentCapabilityRisk = "control" | "read" | "write" | "external" | "computer";
export type AgentCapabilityApproval = "none" | "user";

export interface AgentToolCapability {
  name: string;
  domain: "orchestration" | "workspace" | "web" | "device" | "memory" | "computer";
  risk: AgentCapabilityRisk;
  approval: AgentCapabilityApproval;
  description: string;
  requiresDesktop?: boolean;
  requiresComputerSession?: boolean;
  requiresCommandScope?: boolean;
}

const capability = (
  name: string,
  domain: AgentToolCapability["domain"],
  risk: AgentCapabilityRisk,
  approval: AgentCapabilityApproval,
  description: string,
  extra: Pick<AgentToolCapability, "requiresDesktop" | "requiresComputerSession" | "requiresCommandScope"> = {},
): AgentToolCapability => ({ name, domain, risk, approval, description, ...extra });

/**
 * Trusted runtime manifest for model-callable tools. Tool schemas describe
 * arguments; this manifest describes what each tool is allowed to do.
 * Model-authored plans never grant capabilities.
 */
export const AGENT_TOOL_CAPABILITIES: Readonly<Record<string, AgentToolCapability>> = Object.freeze({
  plan: capability("plan", "orchestration", "control", "none", "Create a bounded task plan."),
  complete_task: capability("complete_task", "orchestration", "control", "none", "Complete the scheduler-assigned subtask."),
  fail_task: capability("fail_task", "orchestration", "control", "none", "Fail the scheduler-assigned subtask and block dependents."),
  list_files: capability("list_files", "workspace", "read", "none", "List workspace or saved-note paths."),
  read_file: capability("read_file", "workspace", "read", "none", "Read a workspace or saved-note file."),
  write_file: capability("write_file", "workspace", "write", "user", "Write a workspace or saved-note file."),
  run_command: capability("run_command", "workspace", "write", "user", "Execute an approved command through the native task scope.", { requiresDesktop: true, requiresCommandScope: true }),
  web_search: capability("web_search", "web", "read", "none", "Search public web content."),
  fetch_url: capability("fetch_url", "web", "read", "none", "Fetch a public web page."),
  open_url: capability("open_url", "device", "external", "user", "Open a link or communication address on the user's device."),
  copy_to_clipboard: capability("copy_to_clipboard", "device", "write", "none", "Write text to the clipboard."),
  share: capability("share", "device", "external", "user", "Share text to another application."),
  notify: capability("notify", "device", "external", "none", "Display a local notification."),
  remember: capability("remember", "memory", "write", "user", "Save a user-approved memory note."),
  computer_inspect: capability("computer_inspect", "computer", "computer", "user", "Inspect exposed Windows accessibility information.", { requiresDesktop: true, requiresComputerSession: true }),
  computer_visual_inspect: capability("computer_visual_inspect", "computer", "computer", "user", "Inspect an approved fresh selected-window screenshot.", { requiresDesktop: true, requiresComputerSession: true }),
  computer_visual_click: capability("computer_visual_click", "computer", "computer", "user", "Click an explicitly grounded and approved screenshot target.", { requiresDesktop: true, requiresComputerSession: true }),
  computer_click: capability("computer_click", "computer", "computer", "user", "Click a control from a fresh inspection.", { requiresDesktop: true, requiresComputerSession: true }),
  computer_type: capability("computer_type", "computer", "computer", "user", "Type text into a focused control.", { requiresDesktop: true, requiresComputerSession: true }),
  computer_key: capability("computer_key", "computer", "computer", "user", "Send a keyboard shortcut.", { requiresDesktop: true, requiresComputerSession: true }),
  computer_scroll: capability("computer_scroll", "computer", "computer", "user", "Scroll a target application.", { requiresDesktop: true, requiresComputerSession: true }),
});

export interface AgentCapabilityEnvironment {
  desktop: boolean;
  computerSessionEnabled: boolean;
  commandScopeReady?: boolean;
}

export function getAgentToolCapability(name: string): AgentToolCapability | undefined {
  return Object.prototype.hasOwnProperty.call(AGENT_TOOL_CAPABILITIES, name) ? AGENT_TOOL_CAPABILITIES[name] : undefined;
}

export function isAgentToolAvailable(name: string, environment: AgentCapabilityEnvironment): boolean {
  const entry = getAgentToolCapability(name);
  if (!entry) return false;
  if (entry.requiresDesktop && !environment.desktop) return false;
  if (entry.requiresComputerSession && !environment.computerSessionEnabled) return false;
  if (entry.requiresCommandScope && !environment.commandScopeReady) return false;
  return true;
}

export function listAvailableAgentToolNames(environment: AgentCapabilityEnvironment): string[] {
  return Object.keys(AGENT_TOOL_CAPABILITIES).filter((name) => isAgentToolAvailable(name, environment));
}
