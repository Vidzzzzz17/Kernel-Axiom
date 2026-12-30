# Troubleshooting

| Symptom | What to check |
| --- | --- |
| Website opens the marketing homepage | Use `/app` for the browser workspace. |
| Model does not answer | Test the configured provider, network, key, quota and model compatibility. Do not post keys. |
| Free hosted model unavailable | Availability depends on the service. Use a configured provider or evaluate the separate RC local text implementation; text-only is not agent control. |
| PC features missing | They require Windows Electron, an explicitly enabled session, and a compatible provider. The web workspace cannot drive the operating system. |
| An app cannot be inspected | It may expose limited accessibility information. Use a safe manual alternative rather than forcing input. |
| Action continues or seems uncertain | Stop PC, use the tray Stop, or press Ctrl+Alt+Escape. Verify the target manually before retrying; input already delivered is not reversible. |
| Windows rejects the installer | Check the publisher and SHA-256, confirm the version on Releases, and use a trusted signed build when available. Do not turn off Windows protection. |
| Build fails | Check Node/Bun versions and the frozen lockfile; review the exact failing step. |

Include sanitized reproduction steps, version/commit, OS, provider category and relevant logs in a [support request](../SUPPORT.md). Security concerns go through [responsible disclosure](../SECURITY.md).
