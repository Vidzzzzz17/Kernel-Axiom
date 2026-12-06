/** Delete only packaged files; non-recursive directory removal preserves user files. */
export function uninstallManifest(files) {
  const directories = new Set();
  const commands = files.map((file) => {
    const path = file.replaceAll("/", "\\");
    const parts = path.split("\\");
    if (/[:"$\r\n]/.test(path) || parts.some((part) => !part || part === "." || part === "..")) {
      throw new Error("Unsafe installer manifest path");
    }
    for (let i = 1; i < parts.length; i++) directories.add(parts.slice(0, i).join("\\"));
    return `Delete "$INSTDIR\\${path}"`;
  });
  for (const dir of [...directories].sort((a, b) => b.length - a.length)) {
    commands.push(`RMDir "$INSTDIR\\${dir}"`);
  }
  return commands.join("\n") + "\n";
}
