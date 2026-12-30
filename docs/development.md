# Development

## Prerequisites

Use Node.js 24, Bun, Git, and a Windows 10/11 x64 test environment for native computer tooling. On another platform, develop the web interface without claiming Windows-native test coverage.

```sh
bun install --frozen-lockfile
bun run dev
```

Open the displayed development URL, append `/app` for the web workspace, and use a separate terminal for `bun run electron:dev` on Windows. Never commit provider credentials. Hosted routes are configured using the existing server-side environment; use local fixtures for tests where possible.

## Source boundaries

- `src/routes/`: route modules, product-site pages, and server/API endpoints.
- `src/components/marketing/`: reusable website content, illustrations and visual styles.
- `src/lib/kernel/`: model protocol, agent orchestration, provider settings, Dexie data and desktop bridge.
- `electron/`: main process, preload and native computer/workspace boundaries.
- `scripts/`: build, packaging, smoke tests and documentation checks.
- `public/`: web icons, brand assets, static manifest and search metadata.

Keep feature tests alongside their source. Avoid moving platform boundaries or generated route code merely for cosmetic rearrangement. See [architecture](architecture.md) and [security model](security.md).

## Validation

Run `bun run test`, `bun run test:computer`, `bun run lint`, both TypeScript checks described in the [README](../README.md), and `bun run build`. Desktop changes also require `bun run electron:build` and a disposable Windows smoke test. Documentation changes can use `node scripts/check-docs.mjs`.

## Branches and distribution

Work on focused branches and open pull requests. The newer experimental Windows runtime is maintained separately from website changes; do not assume building main recreates RC1. Keep releases tied to exact commits and checksums. Read [release procedures](releases.md) before packaging.
