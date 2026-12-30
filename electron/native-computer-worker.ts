import { type ChildProcessWithoutNullStreams } from "node:child_process";
import { randomUUID } from "node:crypto";

type Response = Record<string, unknown>;
type Pending = { id: string; resolve: (result: Response) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> };

/**
 * A single sequential, fixed-script worker. No queued actions or automatic retries.
 * Stop, timeout, malformed responses and errors kill the process; a new process
 * cannot start until the old process closes. Idle workers release resources.
 */
export class NativeComputerWorker {
  private proc: ChildProcessWithoutNullStreams | null = null;
  private pending: Pending | null = null;
  private idle: ReturnType<typeof setTimeout> | null = null;
  private closing: Error | null = null;
  private output = "";
  private stderr = "";
  private readonly launch: () => ChildProcessWithoutNullStreams;
  private readonly timeoutMs: number;
  private readonly idleMs: number;
  constructor(launch: () => ChildProcessWithoutNullStreams, timeoutMs = 20000, idleMs = 30000) {
    this.launch = launch;
    this.timeoutMs = timeoutMs;
    this.idleMs = idleMs;
  }
  get busy() { return !!this.pending || !!this.closing; }
  private clearIdle() {
    if (this.idle) clearTimeout(this.idle);
    this.idle = null;
  }
  stop(message = "PC control stopped.") {
    this.clearIdle();
    if (this.proc && !this.closing) {
      this.closing = new Error(message);
      if (this.pending) clearTimeout(this.pending.timer);
      this.proc.kill();
    }
  }
  private start() {
    const proc = this.launch();
    this.proc = proc;
    this.output = "";
    this.stderr = "";
    proc.stdout.setEncoding("utf8").on("data", (data: string) => {
      if (this.proc !== proc || this.closing) return;
      this.output += data;
      if (!this.pending || this.output.length > 2000000) {
        this.stop("Invalid response from Windows automation.");
        return;
      }
      const newline = this.output.indexOf("\n");
      if (newline === -1) return;
      const line = this.output.slice(0, newline).trim();
      const rest = this.output.slice(newline + 1);
      const current = this.pending;
      try {
        const envelope = JSON.parse(line);
        if (rest.length || envelope?.id !== current.id) throw new Error("Invalid response from Windows automation.");
        if (typeof envelope.error === "string") throw new Error(envelope.error.slice(0, 4000));
        if (typeof envelope.payload !== "string" || envelope.payload.length > 1000000) throw new Error("Invalid response from Windows automation.");
        const result = JSON.parse(envelope.payload);
        if (!result || typeof result !== "object" || Array.isArray(result)) throw new Error("Invalid response from Windows automation.");
        clearTimeout(current.timer);
        this.pending = null;
        this.output = "";
        this.idle = setTimeout(() => this.stop("Native worker idle timeout."), this.idleMs);
        current.resolve(result);
      } catch (error) {
        this.stop(error instanceof Error ? error.message : "Invalid response from Windows automation.");
      }
    });
    proc.stderr.setEncoding("utf8").on("data", (data: string) => { this.stderr = (this.stderr + data).slice(-4000); });
    proc.on("error", (error) => { if (this.proc === proc) this.stop(error.message); });
    proc.stdin.on("error", () => { if (this.proc === proc) this.stop("Windows automation input failed."); });
    proc.on("close", () => {
      if (this.proc !== proc) return;
      this.clearIdle();
      const current = this.pending;
      const error = this.closing ?? new Error(this.stderr.trim() || "Windows automation process closed.");
      this.proc = null;
      this.pending = null;
      this.closing = null;
      this.output = "";
      this.stderr = "";
      if (current) { clearTimeout(current.timer); current.reject(error); }
    });
    return proc;
  }
  async execute(request: Response): Promise<Response> {
    if (this.busy) throw new Error("Another computer action is still running.");
    this.clearIdle();
    const proc = this.proc ?? this.start();
    const id = randomUUID();
    return new Promise<Response>((resolve, reject) => {
      const timer = setTimeout(() => this.stop("Computer action timed out."), this.timeoutMs);
      this.pending = { id, resolve, reject, timer };
      // JSON escapes newlines and control characters. No user data becomes script source.
      proc.stdin.write(JSON.stringify({id, request}) + "\n", "utf8", error => {
        if (error && this.proc === proc && this.pending?.id === id) this.stop("Windows automation input failed.");
      });
    });
  }
}
