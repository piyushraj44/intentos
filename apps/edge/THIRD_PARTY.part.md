## apps/edge

| Package | Version | License | Purpose | How verified |
|---|---|---|---|---|
| wrangler | 4.176.0 (dev) | MIT OR Apache-2.0 | Local dev, types, dry-run, deploy; `getPlatformProxy` for the anchor and eval scripts | `package.json` of the installed copy; `npx wrangler --version` |
| @cloudflare/vitest-plugin | 1.13.0 (dev) | MIT | Worker integration tests with isolated Durable Object storage. Replaces the deprecated `@cloudflare/vitest-pool-workers` 0.23.0, which only supports vitest 4; this one supports the root vitest 5.1.2 and uses miniflare 5.20261216.0, matching wrangler 4.176.0 | npm registry metadata and installed `package.json`; deprecation notice printed by npm |
| playwright-core | 1.66.1 (dev) | Apache-2.0 | Drives system Chrome (`channel: "chrome"`) for the browser journey; downloads no browsers | installed `package.json` |
| qrcode-generator | 2.0.4 | MIT (Kazuhiko Arase) | Encodes the join link as a QR code locally in the host page; drawn as SVG paths, no network | installed `package.json` and the license header in `dist/qrcode.mjs` |

Model: `@cf/baai/bge-m3` on Workers AI, called through the `AI` binding. Model weights are not redistributed. The anchor vectors in `src/shared/anchors.v1.json` and the recorded vectors in `fixtures/recorded-embeddings.v1.json` are outputs of that model for text written by this project.
