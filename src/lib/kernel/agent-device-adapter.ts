import type { ApprovalRequest } from "./types";
import type { AgentTaskGrantStore } from "./agent-grants";

export interface AgentDeviceAdapterOptions {
  signal: AbortSignal;
  grants: AgentTaskGrantStore;
  approve: (request: Omit<ApprovalRequest, "id">) => Promise<boolean>;
  open: (url: string) => void;
  clipboard?: { writeText(text: string): Promise<void> };
  share?: (data: { title: string; text: string }) => Promise<void>;
  notify?: (title: string, body: string) => Promise<boolean>;
}

export function createAgentDeviceAdapter(options: AgentDeviceAdapterOptions) {
  const check = () => options.signal.throwIfAborted();
  const openUrl = async (url: string, reason: string) => {
    check();
    if (!/^(https?:|tel:|mailto:|sms:|geo:)/i.test(url)) return "Only http(s), tel, mailto, sms and geo links can be opened.";
    if (!(await options.approve({ kind: "send-data", title: "Open on your device", preview: `${url}\n\n${reason}` }))) return "The user declined.";
    check();
    const grant = options.grants.issue("device:open-url");
    if (!options.grants.consume(grant, "device:open-url")) return "The task grant expired or was revoked.";
    options.open(url);
    return "Opened.";
  };
  const copy = async (text: string) => {
    check();
    if (!options.clipboard) return "Clipboard is not available here.";
    try { await options.clipboard.writeText(text); return "Copied."; }
    catch { return "Clipboard is not available here."; }
  };
  const share = async (title: string, text: string) => {
    check();
    if (!(await options.approve({ kind: "send-data", title: "Share to another app", preview: `${title}\n\n${text}` }))) return "The user declined.";
    check();
    const grant = options.grants.issue("device:share");
    if (!options.grants.consume(grant, "device:share")) return "The task grant expired or was revoked.";
    if (!options.share) {
      if (!options.clipboard) return "Share sheet and clipboard are unavailable on this device.";
      try {
        await options.clipboard.writeText(text);
        return "Share sheet unavailable on this device; copied the text to the clipboard instead.";
      } catch {
        return "Share sheet and clipboard are unavailable on this device.";
      }
    }
    try { await options.share({ title, text }); return "Shared."; }
    catch { return "The user cancelled sharing."; }
  };
  const notify = async (title: string, body: string) => {
    check();
    if (!options.notify) return "Notifications are not supported here.";
    const grant = options.grants.issue("device:notify");
    if (!options.grants.consume(grant, "device:notify")) return "The task grant expired or was revoked.";
    const shown = await options.notify(title, body);
    check();
    return shown ? "Notified." : "Notifications are blocked.";
  };
  return { openUrl, copy, share, notify };
}
