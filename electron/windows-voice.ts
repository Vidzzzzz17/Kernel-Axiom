import { spawn } from "node:child_process";
import path from "node:path";

export function safeReadback(text: string) {
  const normalized = text.normalize("NFKC").toLowerCase().replace(/[^a-z]+/g, " ");
  // Never read the activation phrase to the very microphone that recognizes it.
  return /\baxiom skip this reply\b/.test(normalized) ? "The answer is on screen." : text;
}

// A cancelled recognizer still owns the microphone until its child closes.
export async function waitForMicrophone(worker: Promise<unknown>, signal: AbortSignal, limit = 900) {
  signal.throwIfAborted();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let abort = () => {};
  try {
    await Promise.race([
      worker.then(() => undefined, () => undefined),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("Windows is still releasing the microphone. Try again.")), limit);
        abort = () => reject(signal.reason);
        signal.addEventListener("abort", abort, { once: true });
      }),
    ]);
    signal.throwIfAborted();
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", abort);
  }
}

export async function windowsVoice(script: string, mode: "listen" | "speak" | "skip", text: string, signal: AbortSignal) {
  signal.throwIfAborted();
  const exe = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  return new Promise<string>((resolve, reject) => {
    const child = spawn(exe, ["-NoLogo", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", script, "-Mode", mode],
      { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
    let output = "";
    const stop = () => { child.kill(); };
    const timeout = setTimeout(stop, mode === "listen" ? 9500 : 30_000);
    signal.addEventListener("abort", stop, { once: true });
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
      output += chunk;
      if (output.length > 1200) stop();
    });
    child.stderr.resume();
    child.stdin.on("error", () => undefined);
    child.on("error", reject);
    child.on("close", code => {
      clearTimeout(timeout);
      signal.removeEventListener("abort", stop);
      if (signal.aborted) reject(new Error("Voice stopped."));
      else if (code !== 0) reject(new Error(mode !== "speak" ? "Microphone or local speech pack unavailable." : "Local Windows voice unavailable."));
      else resolve(output.trim());
    });
    child.stdin.end(text);
  });
}
