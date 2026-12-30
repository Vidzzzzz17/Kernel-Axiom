# Releases and distribution

## Current status (2026-12-31)

| Channel | Status |
| --- | --- |
| Website | Live at https://kernel-axiom.vercel.app/ |
| Default branch | Web workspace and earlier Windows computer-use source |
| Windows 0.2.0 RC1 | Owner-only draft, unsigned; not a public stable release |
| Android/macOS | No stable release verified here |

RC1 source: [release/axiom-0.2.0-rc.1](https://github.com/Vidzzzzz17/Kernel-Axiom/tree/release/axiom-0.2.0-rc.1) at `b75374ae18ec3ea0bd484fcce95ca1764ad01e8f`. [Candidate notes](https://github.com/Vidzzzzz17/Kernel-Axiom/tree/release/axiom-0.2.0-rc.1/docs/RELEASE-CANDIDATE.md) and [exact Windows CI run](https://github.com/Vidzzzzz17/Kernel-Axiom/actions/runs/52838337560) document its verification. The exact run passed 207 app and 37 native tests, runner installation/launch/native interaction/uninstall checks, and real local text inference. Runner tests are not physical PC/microphone/camera validation. Dependency audit advisories have not been fully triaged.

## Preparing an installer

1. Select and record the exact intended source commit.
2. Install locked dependencies and run platform-specific tests, TypeScript checks and production build.
3. Package and smoke-test the same app; install, launch, exercise native tools, stop, and uninstall in a disposable Windows environment.
4. Record installer digest, build provenance, signing status, dependency reports and limitations.
5. Review the artifacts and release notes before creating or publishing a release.

The default branch's release-preparation workflow is manual and produces CI artifacts only. It does not publish a GitHub Release or distribute update metadata. For RC1, use its separate branch and its existing draft workflow. Never replace an already tested release artifact silently.

## Stable release gates

- [ ] Triage security and dependency advisories and resolve release-blocking findings.
- [ ] Trusted Windows signing and publisher verification.
- [ ] Physical Windows installation, upgrade, rollback and uninstall.
- [ ] Real microphone, optional vision provider and native PC interaction acceptance.
- [ ] Verified update distribution and recovery, or documented disabled updates.
- [ ] User-facing versioned release notes and confirmed hashes.
- [ ] Third-party notices and redistribution rights reviewed.
- [ ] Explicit decision to publish and update public download links.

Check [GitHub Releases](https://github.com/Vidzzzzz17/Kernel-Axiom/releases) for releases actually published. Do not disable Windows security protections to install an unsigned build. See [security policy](../SECURITY.md).
