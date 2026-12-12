import test from "node:test";
import assert from "node:assert/strict";
import { uninstallManifest } from "../scripts/uninstall-manifest.mjs";

test("uninstaller removes only packaged files and empty directories", () => {
  const manifest = uninstallManifest(["Kernel Axiom.exe", "resources/app/package.json"]);
  assert.match(manifest, /Delete "\$INSTDIR\\resources\\app\\package.json"/);
  assert.doesNotMatch(manifest, /\/r|\*/);
  assert.ok(
    manifest.indexOf('RMDir "$INSTDIR\\resources\\app"') <
      manifest.indexOf('RMDir "$INSTDIR\\resources"'),
  );
});

test("uninstaller rejects traversal, absolute paths and NSIS interpolation", () => {
  for (const path of ["../outside", "C:/Users", "/root", "$TEMP/file", 'x"\nDelete y']) {
    assert.throws(() => uninstallManifest([path]), /Unsafe/);
  }
});
