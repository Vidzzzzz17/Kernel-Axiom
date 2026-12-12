# Kernel Axiom Android preview

The APK bundles Axiom's local web interface, notes and agent. It runs on Android 9+
with a current Android System WebView. History stays in the app's private storage.
The free online model receives conversation context and relevant saved memory.
Speech services may process audio or text online depending on device settings.
The app never needs a provider key or a Vercel session.

## Try it

Download the Kernel-Axiom-Android artifact from a successful Android preview
run while signed into GitHub. Extract the ZIP, check SHA256SUMS and open the APK.
Only allow installation from a trusted source for this installation. This debug
build uses an ephemeral signing key. Export data under Settings → Data before
uninstalling or changing builds. A different key requires a clean install,
which removes local data. Restore your backup from Settings → Data if needed.

Tap the microphone to dictate a draft, or share plain text into Kernel Axiom
and tap Add to draft. Tap a quick prompt to prepend instructions. Review the
draft and tap Send. Tap the speaker under a reply to start or stop reading.
Use Share reply to choose a destination. Saving notes and memories requires
approval. No browser search, desktop control or scheduled cloud work runs here.

## Rebuild

Use JDK 17, Gradle 8.11.1, Android SDK 35, Node 24 and Bun from the repository root.

```sh
bun install --frozen-lockfile
VITE_KERNEL_ANDROID=true VITE_KERNEL_FREE_ONLY=true bun run build
gradle -p android :app:assembleDebug
```

The APK is in android/app/build/outputs/apk/debug. Always rebuild the SPA
with these flags before assembling. The Android workflow checks the signature,
installs on a disposable emulator and checks the shared draft. Its optional
online math check reports a warning when the free provider is unavailable.
Physical-device speech, sharing and accessibility still need manual validation.
