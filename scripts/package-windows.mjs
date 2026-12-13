import { packager } from "@electron/packager";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { spawnSync } from "node:child_process";
import { uninstallManifest } from "./uninstall-manifest.mjs";

if (process.platform !== "win32") throw new Error("Windows packaging requires a Windows host.");
const mode = process.argv[2];
const root = process.cwd();
const icon = resolve("src/assets/kernel-icon.ico");
if (!existsSync(icon)) throw new Error("Missing Windows icon; run scripts/build-icons.ps1.");
if (mode === "package") {
  const stage = resolve(root, ".desktop-stage");
  if (existsSync(stage))
    throw new Error("Use a clean checkout for packaging; .desktop-stage already exists.");
  mkdirSync(stage, { recursive: true });
  const pkg = JSON.parse(readFileSync("package.json", "utf8"));
  writeFileSync(
    join(stage, "package.json"),
    JSON.stringify({
      name: pkg.name,
      productName: pkg.productName,
      version: pkg.version,
      main: pkg.main,
      description: pkg.description,
      author: pkg.author,
    }),
  );
  for (const [source, target] of [
    [".output/public", "dist/client"],
    ["dist-electron", "dist-electron"],
    ["build", "build"],
  ]) {
    if (!existsSync(source)) throw new Error(`Build output missing: ${source}`);
    cpSync(source, join(stage, target), { recursive: true });
  }
  const paths = await packager({
    dir: stage,
    out: "release/packaged",
    name: "Kernel Axiom",
    icon,
    platform: "win32",
    arch: "x64",
    electronVersion: JSON.parse(readFileSync("node_modules/electron/package.json", "utf8")).version,
    asar: false,
    prune: false,
  });
  cpSync(paths[0], "release/win-unpacked", { recursive: true });
} else if (mode === "installer") {
  const app = resolve("release/win-unpacked");
  if (!existsSync(join(app, "Kernel Axiom.exe")))
    throw new Error("Package and smoke-test the app before creating the installer.");
  const candidates = [
    process.env.NSIS_HOME && join(process.env.NSIS_HOME, "makensis.exe"),
    join(process.env["ProgramFiles(x86)"] || "C:/Program Files (x86)", "NSIS", "makensis.exe"),
  ].filter(Boolean);
  const nsis = candidates.find(existsSync);
  if (!nsis) throw new Error("Install NSIS or set NSIS_HOME.");
  const collect = (dir = "") =>
    readdirSync(join(app, dir), { withFileTypes: true }).flatMap((entry) => {
      const relative = join(dir, entry.name);
      return entry.isDirectory() ? collect(relative) : [relative];
    });
  const manifest = resolve("release/uninstall-files.nsh");
  writeFileSync(manifest, uninstallManifest(collect()));
  const version = JSON.parse(readFileSync("package.json", "utf8")).version;
  const result = spawnSync(
    nsis,
    [
      `/DAPP_DIR=${app}`,
      `/DOUTPUT=${resolve("release/KernelAxiom-Setup-x64.exe")}`,
      `/DUNINSTALL_MANIFEST=${manifest}`,
      `/DAPP_VERSION=${version}`,
      `/DAPP_ICON=${icon}`,
      "scripts/windows-installer.nsi",
    ],
    { stdio: "inherit", shell: false, windowsHide: true },
  );
  if (result.status !== 0) throw new Error("NSIS installer build failed.");
} else throw new Error("Choose package or installer.");
