import type { ApprovalRequest } from "./types";
import type { KernelBridge } from "./bridge";
import type { AgentTaskGrantStore } from "./agent-grants";

export type ComputerToolName = "computer_inspect" | "computer_click" | "computer_type" | "computer_key" | "computer_scroll";
export type ComputerArgs = Record<string, unknown>;

export interface AgentComputerAdapterOptions {
  computer: NonNullable<KernelBridge["computer"]>;
  signal: AbortSignal;
  grants: AgentTaskGrantStore;
  approve: (request: Omit<ApprovalRequest, "id">) => Promise<boolean>;
  provider: string;
  model: string;
}

/**
 * Owns the model-facing computer action protocol. Native ComputerSession remains
 * authoritative for snapshot expiry/consumption and session-generation checks.
 * A snapshot observed by this adapter is single-use and scoped to this run.
 */
export function createAgentComputerAdapter(options: AgentComputerAdapterOptions) {
  let latestSnapshotId: string | null = null;
  let revoked = false;

  const assertSession = async () => {
    options.signal.throwIfAborted();
    if (revoked) throw new Error("PC control session was revoked. Enable it again before continuing.");
    const status = await options.computer.status();
    options.signal.throwIfAborted();
    if (!status.enabled) {
      revoked = true;
      latestSnapshotId = null;
      throw new Error("PC control is disabled or the session was revoked.");
    }
  };

  const revoke = () => {
    revoked = true;
    latestSnapshotId = null;
  };

  const execute = async (name: ComputerToolName, args: ComputerArgs): Promise<Record<string, unknown>> => {
    await assertSession();
    const actionName = name.slice("computer_".length);
    if (!["inspect", "click", "type", "key", "scroll"].includes(actionName)) {
      throw new Error("Unknown computer tool.");
    }

    if (actionName !== "inspect") {
      const requestedSnapshot = args["snapshotId"];
      const requestedSnapshotStr = typeof requestedSnapshot === "string" ? requestedSnapshot : "";
      if (!latestSnapshotId || requestedSnapshotStr !== latestSnapshotId) {
        throw new Error("Inspect the target app again immediately before acting. The snapshot is missing, stale, or already used.");
      }
    }

    if (actionName === "inspect") latestSnapshotId = null;

    const windowIdRaw = args["windowId"];
    const action = actionName === "inspect"
      ? { action: "inspect", ...(typeof windowIdRaw === "string" && windowIdRaw ? { windowId: windowIdRaw } : {}) }
      : { ...args, action: actionName };

    const preview = actionName === "inspect"
      ? `Read visible app names, labels and controls and send that text to ${options.provider}/${options.model}. Password fields are excluded. Other sensitive visible text may be included.`
      : JSON.stringify(action, null, 2);

    const allowed = await options.approve({
      kind: "send-data",
      title: actionName === "inspect" ? "Inspect Windows apps" : `PC control: ${actionName}`,
      preview,
    });
    options.signal.throwIfAborted();
    if (!allowed) {
      latestSnapshotId = null;
      throw new Error("The user denied this computer action.");
    }

    const grantResource = "computer:" + actionName;
    const grant = options.grants.issue(grantResource);
    if (!options.grants.consume(grant, grantResource)) throw new Error("The task grant expired or was revoked.");

    // Approval may take time. Recheck session revocation immediately before IPC.
    await assertSession();
    if (actionName !== "inspect") latestSnapshotId = null;

    const result = await options.computer.execute(action);
    options.signal.throwIfAborted();

    if (actionName === "inspect") {
      const snapshotIdRaw = result["snapshotId"];
      if (typeof snapshotIdRaw !== "string" || !/^[a-f0-9-]{36}$/.test(snapshotIdRaw)) {
        latestSnapshotId = null;
        throw new Error("Windows returned an invalid inspection snapshot.");
      }
      latestSnapshotId = snapshotIdRaw;
    } else {
      // Native code consumes the snapshot before executing the action.
      latestSnapshotId = null;
    }
    return result;
  };

  return { execute, revoke };
}
