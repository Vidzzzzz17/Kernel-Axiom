// Cross-platform helper for the desktop app.
//   node scripts/electron.mjs compile   -> bundle electron/*.ts into dist-electron/*.cjs
//   node scripts/electron.mjs dev       -> compile, then launch Electron against the running dev server
//   node scripts/electron.mjs build     -> SPA web build + compile + electron-builder (win x64)
import { build } from "esbuild";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, statSync } from "node:fs";

const mode = process.argv[2] ?? "compile";
const run = (cmd, args, env = {}) => {
  const r = spawnSync(cmd, args, { stdio: "inherit", shell: true, env: { ...process.env, ...env } });
  if (r.status !== 0) process.exit(r.status ?? 1);
};

const nativeBinary = "build/kernel-appcontainer.exe";
const nativeSource = "electron/native/appcontainer_launcher.cpp";
const nativeNeedsBuild = !existsSync(nativeBinary) || statSync(nativeSource).mtimeMs > statSync(nativeBinary).mtimeMs;
if (process.platform === "win32" && nativeNeedsBuild) {
  run("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "scripts/build-appcontainer.ps1"]);
}

await build({
  entryPoints: ["electron/main.ts", "electron/preload.ts", "electron/overlay-preload.ts"],
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node20",
  external: ["electron"],
  define: { "process.env.KERNEL_REMOTE_URL": JSON.stringify(process.env.VITE_KERNEL_REMOTE_URL || "https://kernel-axiom.vercel.app") },
  outdir: "dist-electron",
  outExtension: { ".js": ".cjs" },
});
mkdirSync("build", { recursive: true });
copyFileSync("src/assets/kernel-logo.png", "build/icon.png");
copyFileSync("src/assets/kernel-logo.png", "build/tray.png");
if (process.platform === "win32") {
  run("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "scripts/build-computer-helper.ps1"]);
  copyFileSync("build/AxiomInput.dll", "dist-electron/AxiomInput.dll");
}
copyFileSync("electron/computer.ps1", "dist-electron/computer.ps1");
copyFileSync("electron/voice-recognition.ps1", "dist-electron/voice-recognition.ps1");
if (existsSync("build/kernel-appcontainer.exe")) copyFileSync("build/kernel-appcontainer.exe", "dist-electron/kernel-appcontainer.exe");

if (mode === "dev") run("npx", ["electron", "."]);
if (mode === "build") {
  run("npx", ["vite", "build"], { KERNEL_ELECTRON: "1" });
  run("npx", ["electron-builder", "--win", "--x64", "--publish", process.env.CI ? "always" : "never"]);
}

