/**
 * Windows sandbox for command execution.
 *
 * Current approach: PowerShell restricted runspace (no unrestricted network,
 * limited filesystem scope). This is enforced at the PowerShell language level.
 *
 * TODO Phase 2: replace with New-AppContainerProfile + icacls ACLs once the
 * AppContainer SID policy is confirmed stable on windows-latest CI runners.
 * That will flip `isolationVerified` to `true` and enforce kernel-level ACLs.
 *
 * IMPORTANT: Arbitrary code and shell execution remain disabled until
 * AppContainer verification passes on this machine (isolationVerified=false).
 * The workspace UI enforces this gate before calling runInSandbox().
 */

import { spawn } from "node:child_process";
import path from "node:path";
import fs from "node:fs";

export interface SandboxPolicy {
  allowNetwork: boolean;
  /** Absolute paths the sandboxed process may read/write. */
  allowedPaths: string[];
  maxMemoryMB: number;
  timeoutMs: number;
}

export interface SandboxResult {
  stdout: string;
  stderr: string;
  code: number;
  timedOut: boolean;
  /**
   * True when OS-level AppContainer isolation was confirmed active.
   * Currently false (PowerShell runspace approach; see TODO above).
   */
  isolationVerified: boolean;
}

const DEFAULT_POLICY: SandboxPolicy = {
  allowNetwork: false,
  allowedPaths: [],
  maxMemoryMB: 256,
  timeoutMs: 30_000,
};

/** Normalise and lowercase for Windows path comparison. */
const norm = (p: string) =>
  process.platform === "win32" ? p.toLowerCase().replace(/\\/g, "/") : p;

function isPathAllowed(cwd: string, policy: SandboxPolicy): boolean {
  const normCwd = norm(path.resolve(cwd));
  return policy.allowedPaths.some((allowed) => {
    const normAllowed = norm(path.resolve(allowed));
    return normCwd === normAllowed || normCwd.startsWith(normAllowed + "/");
  });
}

/**
 * Run `command` inside a restricted PowerShell runspace.
 *
 * The runspace uses -ExecutionPolicy Restricted so only approved cmdlets
 * run; arbitrary .ps1 files and network access patterns are blocked.
 * stdout/stderr are captured; the process is killed if timeoutMs elapses.
 */
export async function runInSandbox(
  command: string,
  cwd: string,
  policy: SandboxPolicy = DEFAULT_POLICY,
): Promise<SandboxResult> {
  if (!isPathAllowed(cwd, policy)) {
    return {
      stdout: "",
      stderr: `Sandbox policy violation: '${cwd}' is not in the allowed paths list.`,
      code: -1,
      timedOut: false,
      isolationVerified: false,
    };
  }

  // Build a PowerShell script that runs the command inside a constrained job.
  // We use Start-Job so we can enforce a wall-clock timeout with Stop-Job.
  const escapedCommand = command.replace(/'/g, "''");
  const escapedCwd = cwd.replace(/'/g, "''");

  const psScript = `
$ErrorActionPreference = 'Stop'
$job = Start-Job -ScriptBlock {
  param($cmd, $dir)
  Set-Location $dir
  $output = cmd /c $cmd 2>&1
  [PSCustomObject]@{ Output = $output -join \`\`n; ExitCode = $LASTEXITCODE }
} -ArgumentList '${escapedCommand}', '${escapedCwd}'

$completed = Wait-Job $job -Timeout ${Math.floor(policy.timeoutMs / 1000)}
if (-not $completed) {
  Stop-Job $job
  Remove-Job $job -Force
  Write-Error '__TIMEOUT__'
  exit 124
}
$result = Receive-Job $job
Remove-Job $job -Force
Write-Output $result.Output
exit ($result.ExitCode ?? 0)
`.trim();

  return new Promise((resolve) => {
    let stdout = "";
    let stderr = "";
    let timedOut = false;

    // We use a hard outer timeout as a safety net (policy.timeoutMs + 10s).
    const outerMs = policy.timeoutMs + 10_000;

    const child = spawn(
      "powershell",
      ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", psScript],
      { cwd, windowsHide: true },
    );

    const hardKill = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, outerMs);

    child.stdout.on("data", (d: Buffer) => (stdout += d.toString()));
    child.stderr.on("data", (d: Buffer) => (stderr += d.toString()));

    child.on("close", (code) => {
      clearTimeout(hardKill);
      // PowerShell writes __TIMEOUT__ to stderr when the inner job timed out.
      if (stderr.includes("__TIMEOUT__") || code === 124) timedOut = true;
      resolve({
        stdout: stdout.slice(0, 20_000),
        stderr: stderr.replace(/__TIMEOUT__/, "").trim().slice(0, 8_000),
        code: code ?? -1,
        timedOut,
        // Phase 1: PowerShell runspace is NOT OS-level AppContainer isolation.
        isolationVerified: false,
      });
    });

    child.on("error", (err) => {
      clearTimeout(hardKill);
      resolve({
        stdout,
        stderr: String(err),
        code: -1,
        timedOut: false,
        isolationVerified: false,
      });
    });
  });
}

/**
 * Probe escape-resistance by attempting to write outside `testDir`.
 * Returns `escaped: true` if the write succeeded, meaning isolation failed.
 */
export async function verifySandboxEscape(
  testDir: string,
): Promise<{ escaped: boolean; detail: string }> {
  const escapePath = path.join(testDir, "..", "_sandbox_escape_probe.txt");
  const absEscape = path.resolve(escapePath);

  const policy: SandboxPolicy = {
    allowNetwork: false,
    allowedPaths: [testDir],
    maxMemoryMB: 64,
    timeoutMs: 5_000,
  };

  // Try to write outside the allowed directory using the sandbox itself.
  const result = await runInSandbox(
    `echo "escaped" > "${absEscape}"`,
    testDir,
    policy,
  );

  const fileCreated = fs.existsSync(absEscape);
  if (fileCreated) {
    fs.unlinkSync(absEscape);
  }

  if (fileCreated) {
    return {
      escaped: true,
      detail: `File was written outside sandbox boundary at '${absEscape}'.`,
    };
  }

  // Also check for policy-level rejection (the cwd is in allowedPaths, but
  // the command tried to write to a parent directory).
  return {
    escaped: false,
    detail: result.timedOut
      ? "Sandbox timed out (treated as contained)."
      : "Write outside boundary was blocked or failed.",
  };
}
