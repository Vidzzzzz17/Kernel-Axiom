export type OrbState =
  | "idle"
  | "looking"
  | "reading"
  | "thinking"
  | "needs-approval"
  | "done"
  | "listening"
  | "speaking"
  | "searching"
  | "writing-code"
  | "saving-memory"
  | "confused"
  | "error"
  | "paused"
  | "sleeping"
  | "offline"
  | "celebrating"
  | "surprised";

export const ORB_STATES: OrbState[] = [
  "idle", "looking", "reading", "thinking", "needs-approval", "done", "listening", "speaking",
  "searching", "writing-code", "saving-memory", "confused", "error", "paused", "sleeping",
  "offline", "celebrating", "surprised",
];

export type StepStatus = "pending" | "running" | "done" | "failed";

export interface Step {
  id: string;
  title: string;
  detail?: string | undefined;
  status: StepStatus;
  startedAt?: number | undefined;
  endedAt?: number | undefined;
  attempts?: number | undefined;
}

export interface ApprovalRequest {
  id: string;
  kind: "write-file" | "run-code" | "send-data";
  title: string;
  preview: string;
}

export interface ApprovalRecord extends ApprovalRequest {
  decision: "allowed" | "denied";
}

export interface Task {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  pinned?: boolean;
}

export interface ChatMessage {
  id: string;
  taskId: string;
  role: "user" | "assistant";
  content: string;
  steps?: Step[];
  approvals?: ApprovalRecord[];
  failed?: boolean;
  createdAt: number;
}

export interface MemoryNote {
  id: string;
  path: string;
  content: string;
  updatedAt: number;
}

export interface AgentActionRecord {
  id: string;
  runId: string;
  toolName: string;
  status: "pending" | "completed" | "uncertain" | "declined";
  result?: string | undefined;
  createdAt: number;
  completedAt?: number | undefined;
}

export interface AgentTraceRecord {
  id: string;
  runId: string;
  taskId?: string | undefined;
  createdAt: number;
  kind: "run" | "status" | "step" | "approval";
  status?: "started" | "completed" | "failed" | "cancelled" | undefined;
  orb?: OrbState | undefined;
  label?: string | undefined;
  step?: Step | undefined;
  approval?: { id: string; kind: ApprovalRequest["kind"]; title: string; decision: ApprovalRecord["decision"] } | undefined;
}

export type ProviderKind = "opensource" | "openrouterfree" | "kernel" | "demo" | "openai" | "openrouter" | "together" | "ollama" | "embedded";

export interface Settings {
  id: "settings";
  onboarded: boolean;
  provider: ProviderKind;
  baseUrl: string;
  model: string;
}

export interface WorkspaceView {
  url: string;
  readingLine: number;
  code: string;
  status: string;
}

export type AgentEvent =
  | { type: "status"; orb: OrbState; label: string }
  | { type: "step"; step: Step }
  | { type: "text"; delta: string }
  | { type: "workspace"; patch: Partial<WorkspaceView> }
  | { type: "approval-result"; record: ApprovalRecord }
  | { type: "plan-created"; tasks: { id: string; title: string; dependsOn: string[] }[]; orderedIds: string[] }
  | { type: "task-state"; taskId: string; title: string; status: "pending" | "running" | "completed" | "failed" | "blocked" | "cancelled"; error?: string }
  | { type: "assessment"; result: import("./assessor").AssessmentResult };

