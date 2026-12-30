# Kernel Axiom 0.2.0-rc.1 — Windows release candidate

**Distribution status:** unsigned prerelease for owner evaluation. A draft GitHub release is not a public stable launch. Do not publish or advertise it as production-ready until the release gates below are reviewed.

## What's new
- Faster warm Windows automation with a reusable, bounded native helper. Every side effect still requires approval and a fresh, one-use observation; the overlay Stop and Ctrl+Alt+Escape remain available.
- Approved selected-window accessibility inspection, click, type, key and scroll, with post-action evidence checks and durable run history. Optional visual capture requires a configured vision-capable provider; continuous vision is not shipped.
- Optional no-Ollama Qwen2.5-Coder 1.5B local text, with pinned model/runtime hashes, faster startup and no cloud fallback. It is not an autonomous agent model.
- Local offline Windows English voice recognition (explicit mic start, no idle listening, editable transcript, high-confidence Stop). The isolated worker detaches input after each utterance.
- File operations in a chosen workspace, approval-gated Windows AppContainer command execution with a disposable staged copy and no declared network access.
- More compact model context, persistent task recovery, responsive streaming, and no duplicate display when a reply is saved.

## Requirements and installation
- Target: Windows 10/11 x64. A current, supported Windows edition is recommended. Physical Windows 10/11 acceptance remains outstanding.
- Recommended evaluation system: 16 GB RAM, at least 3 GB free disk space for the installer, optional model/cache and runtime extraction; CPU-only inference works on supported x64 hardware but speed varies.
- Local text: Settings → Model → Built-in local text (no Ollama) → Download free model (~1.12 GB) → Test connection → Save. No API key required. Internet is needed once to fetch the verified files. For agent tasks, configure a reliable tool-capable model; provider availability and charges depend on the provider.
- Voice requires an installed English Windows speech recognizer and microphone permission.
- Download the exact `KernelAxiom-Setup-x64.exe` and `SHA256SUMS.txt` from the same verified release. Compare the digest before installing:

```powershell
Get-FileHash .\KernelAxiom-Setup-x64.exe -Algorithm SHA256
```

The installer is unsigned. Do not disable Windows security protections or ignore unexpected warnings. If your device requires signed software, wait for the signed release. Keep backups before upgrading; do not install over a critical work environment. Automatic updates are disabled in this candidate. Manual updates require a separately verified installer.

## Verification and release gates
- The draft workflow tests the exact source commit, builds the unpacked desktop app, tests native interactions, synthetic speech, agent approval/Stop and real local text, produces the NSIS installer, then performs an isolated runner install/launch/native smoke/uninstall check.
- Review the workflow logs, BUILD-PROVENANCE.json, SHA256SUMS.txt and dependency audit reports. A clean regression test suite is not a security audit. Audit advisories must be triaged before public stable release.
- Still required for stable distribution: trusted signing, independent Windows 10/11 physical installation and upgrade/rollback tests; physical microphone and vision-capable provider tests; independent security review including dependency advisories; verified update/rollback distribution.
- The experimental 4B local tool agent failed evidence validation and is not enabled. NOCA/Skydive-style capabilities are inspiration, not parity claims.
- Do not publish the draft automatically. The public download page must point only at a deliberately published, appropriate release.
