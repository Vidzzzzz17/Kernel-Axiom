# Kernel Axiom Android preview

The APK bundles Axiom's local web interface, notes and agent. It runs on Android 9+
with a current Android System WebView. History stays in the app's private storage.
The free online model receives conversation context and relevant saved memory.
Speech services may process audio or text online depending on device settings.
The app never needs a provider key or a Vercel session.

## Routines

Open Companion → Routines or type /routine followed by a prompt. Review the
schedule and approve the exact recurring prompt plus the local calendar date.
Only that message goes to the free model. A routine cannot invoke tools.
Each routine keeps its seven most recent replies and failures locally.
Axiom checks due work while visible. If Android suspends or stops Axiom,
one missed run per routine can catch up on return. Three consecutive failures
pause that routine. The existing daily reminder remains a separate alarm.

This preview installs alongside Companion. To transfer local data, export
from the previous app and restore in an empty Axiom Routines installation.
Imports replace local records and require fresh approval for schedules.

## Companion

Tap the orb or daily brief, or type /brief. Use /follow in an existing chat
to attach one repeating goal. Choose a planner, coach or reviewer. Check-ins
stay due until completed or snoozed. A weekly check-in returns seven local
calendar days after completion. Weekday check-ins skip Saturday and Sunday.
Draft preparation runs on-device. Sending it uses the configured chat provider.

The optional Android reminder posts one generic daily notification at an
approximate local time. Reboot and time changes reschedule it. It does not
run an agent, read chats, or perform network requests. Android can delay
alarms or block delivery. This preference stays on the device. The separate
Companion preview can import Daily or Peek backups into an empty installation.

## My Day

Open the calendar for editable checklists, saved replies and message search.
Use /todo followed by one task per line, /find followed by a phrase, or /saved.
Review before adding. Due dates organize tasks locally and do not schedule alerts.
This Daily preview installs alongside Peek. Back up the old app before switching.

## Axiom Peek

The widget preview uses a separate Android application ID so it can sit beside
the original debug build. Chats are separate. To migrate, export in the old app
and import into an empty new app under Settings → Data. Import replaces local data.

Tap the black Axiom pill to expand it. Choose **+ Square** or **+ Wide**, then
confirm placement with the launcher. You can also long-press the home screen and
choose Widgets → Axiom Routines. Tap a widget to resume the latest chat.
Lock screen status is off by default. Switching it on permits generic progress
notifications that Android may show on the lock screen, depending on system settings.
No prompts, replies, titles or step names are included. Widgets reflect local runs
while the app is alive. They do not keep a worker running after Android stops it.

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
installs on a disposable emulator and checks the shared draft. Its online\nmath check requires a real provider response for the workflow to pass.
Physical-device speech, sharing and accessibility still need manual validation.

## Widget preview (0.6)

Installs separately as Axiom Widget Preview (app.kernel.axiom.routines.widgets). The wide widget has a Brief button that opens the local Companion daily brief; the rest of the widget resumes the app. No prompt, routine, or remote action is triggered by either widget. Widget state remains generic. Use the existing export/restore flow for migration and retain backups before removing a prior build.

The owner-only draft APK workflow checks local onboarding, draft review, launcher placement of square and wide widgets, and the wide widget Brief button. It intentionally does not send requests to the configured free online provider or establish that provider's availability. Internet chat is not local model inference; explicit Send may contact Pollinations. Windows screen, camera and PC control do not run on Android. Physical device compatibility/speech not verified; debug signature is not a public release signing configuration.

## Local Ask (0.7 separate companion preview)

Axiom's Local Ask button opens a native prompt dialog, separate from the existing online Send. Install the Substrate Local Model Android preview and explicitly import its verified model before using the local path. Only the typed prompt (up to 1,000 characters) is sent to the explicit local Activity; no conversation memory, tool calls or online fallback. Review/generate in the runtime and explicitly return the answer; Axiom shows a selectable plain-text dialog. No chat history or PC operations are added automatically. This build uses a separate app ID app.kernel.axiom.routines.localask. Back up previous data first. CI uses a separately built **SIMULATED** runtime fixture solely for contract verification, never bundled into the Axiom APK. Actual native model inference requires separate runtime verification.
