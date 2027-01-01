---
name: carnsi-app-c2pa-verifier
description: >-
  Develop, style, and extend the C2PA Verifier app (apps/c2pa-verifier/) in carn.si. 100% client-side C2PA Content Credentials verifier, EXIF/XMP/GPS inspector, and lossless metadata sanitizer, hosted at `https://carn.si/apps/c2pa-verifier/`. Use this skill when editing its UI/CSS design tokens, JS modules, OpenAPI/WebMCP endpoints, tutorials, or unit tests.
---

# `C2PA Verifier` (`apps/c2pa-verifier/`)

C2PA Verifier (apps/c2pa-verifier/) is a 100% client-side Content Credentials provenance inspector, EXIF/XMP/GPS metadata viewer, and lossless metadata sanitizer for JPEG, PNG, WebP, and MP4/MOV files. Using zero uploads and ephemeral in-memory state, it parses JUMBF manifests, verifies COSE_Sign1 signatures and hard-binding hashes via Web Crypto, separates cryptographic validity from offline root trust, and strips metadata boxes safely.

## File Map

| Path | Responsibility |
| :--- | :--- |
| `apps/c2pa-verifier/index.html` | App entry shell, CSP/referrer headers, DOM landmarks, and script load order |
| `apps/c2pa-verifier/style.css` | App stylesheet, layout grid/flex structure, and `--d-*` theme token bindings |
| `apps/c2pa-verifier/app.js` | Primary application controller & DOM wiring |
| `apps/c2pa-verifier/cbor-cose.js` | Pure-JS domain engine, parser, or logic module |
| `apps/c2pa-verifier/exif-xmp.js` | Supporting application module |
| `apps/c2pa-verifier/jumbf-parse.js` | Pure-JS domain engine, parser, or logic module |
| `apps/c2pa-verifier/report-export.js` | Import/export and file serialization module |
| `apps/c2pa-verifier/sanitizer.js` | Pure-JS domain engine, parser, or logic module |
| `apps/c2pa-verifier/verify-crypto.js` | Pure-JS domain engine, parser, or logic module |
| `apps/c2pa-verifier/worker.js` | Dedicated Web Worker for off-main-thread processing |
| `apps/c2pa-verifier/llms.txt` | AI-readable capability overview for agents |
| `apps/c2pa-verifier/openapi.json` | App-scoped OpenAPI 3.1.0 spec (synced via `build-specs.js`) |
| `apps/c2pa-verifier/tutorial.json` | Professor Ri interactive tutorial (`appSummary` + `pieces[]`) |
| `apps/c2pa-verifier/sitemap.xml` | App sitemap entry |
| `apps/c2pa-verifier/test/cbor-cose.test.js` | Node test suite / test fixture (`node --test`) |
| `apps/c2pa-verifier/test/fixtures/build-fixtures.js` | Node test suite / test fixture (`node --test`) |
| `apps/c2pa-verifier/test/fuzz-and-security.test.js` | Node test suite / test fixture (`node --test`) |
| `apps/c2pa-verifier/test/jumbf-parse.test.js` | Node test suite / test fixture (`node --test`) |
| `apps/c2pa-verifier/test/sanitizer.test.js` | Node test suite / test fixture (`node --test`) |
| `apps/c2pa-verifier/test/verify-crypto.test.js` | Node test suite / test fixture (`node --test`) |

## Architectural Pieces (from `tutorial.json`)

- **Binary Container Scanners & JUMBF Tree Parser**: jumbf-parse.js and worker.js scan binary media containers off the main thread — handling multi-segment JPEG APP11, PNG caBX, WebP C2PA, and ISOBMFF uuid boxes using Blob.slice() streaming scans for large MP4/MOV files.
- **Bounded CBOR, COSE_Sign1 & X.509 DER Decoding**: cbor-cose.js implements a pure-JS RFC 8949 CBOR decoder, RFC 9052 COSE_Sign1 envelope parser, and minimal ASN.1 DER X.509 certificate reader with strict nesting-depth and size limits.
- **Web Crypto Verification & Offline Trust Separation**: verify-crypto.js and data/trust-roots.json verify COSE_Sign1 signatures (ECDSA, RSA-PSS, Ed25519), compute incremental SHA-256 c2pa.hash.data hard bindings with exclusion merging, and output a 4-state verdict separating math validity from root trust (VERIFIED_TRUSTED, CRYPTO_VALID_UNTRUSTED, INVALID_TAMPERED, NO_MANIFEST).
- **EXIF/XMP/GPS Inspection & Lossless Metadata Sanitizer**: exif-xmp.js extracts read-only EXIF, GPS, XMP, and IPTC DigitalSourceType tags, while sanitizer.js losslessly strips metadata boxes, re-validates container structure, and computes a byte-diff summary.
- **Ephemeral UI, Synthetic Samples & Report Exporter**: app.js and report-export.js render an SVG provenance timeline, generate live Web Crypto synthetic samples (Valid Camera, AI-Generated, Tampered, No Manifest), and export JSON/Markdown reports with zero embedded image bytes or persistent storage writes.

## Design System & Visual Architecture

- **Theme Sync (`theme-sync.js`)**: Mirrors parent desktop/mobile theme tokens (`--d-accent`, `--d-accent-ink`, `--d-bg`, `--d-border`, `--d-border-w`, `--d-font-body`, `--d-font-head`, `--d-font-mono`, `--d-muted`, `--d-radius`, `--d-shadow`, `--d-surface`, `--d-surface2`, `--d-text`) and computes `--d-accent-ink` for readable button contrast. Never hardcode non-token colors for primary surfaces or text unless intentionally semantic (e.g., error/success/canvas accents).
- **Layout & Rendering**: CSS Grid, Flexbox; rendering surface: Semantic HTML DOM.
- **Typography**: `var(--d-font-body, system-ui, sans-serif)`, `var(--d-font-head, inherit)`, `var(--d-font-mono, ui-monospace, SFMono-Regular, Menlo, monospace)`.
- **Responsive Breakpoints**: `(max-width: 720px)`.
- **Key DOM Landmarks / IDs**: `#file-status-bar`, `#file-meta-text`, `#btn-clear-file`, `#main-content`, `#alert-banner`, `#alert-banner-text`, `#alert-banner-close`, `#progress-bar-wrap`, `#progress-phase`, `#progress-pct`, `#progress-fill`, `#upload-section`, `#upload-heading`, `#dropzone`, `#media-file-input`, `#btn-browse-file`, `#samples-heading`, `#landing-snapshot-date`.

## Script Load Order & System Integrations

Load order in `apps/c2pa-verifier/index.html` (preserve `storage-bridge.js` and `theme-sync.js` before app scripts):

1. `../system/auth/storage-bridge.js`
2. `../system/theme-sync.js?v=1`
3. `../system/no-zoom.js?v=1`
4. `../system/tooltips.js?v=1`
5. `jumbf-parse.js`
6. `cbor-cose.js`
7. `verify-crypto.js`
8. `exif-xmp.js`
9. `sanitizer.js`
10. `report-export.js`
11. `app.js`
12. `../app-telemetry.js`
13. `../system/ai/api-keys.js?v=1`
14. `../system/ai/api-keys-ui.js?v=1`
15. `../system/ai/ai-bridge.js?v=1`
16. `../system/ai/app-adapters.js?v=1`

### Platform Integrations

- `RCSecureStore` (`storage-bridge.js`)
- `theme-sync.js` (`--d-*` live theme mirroring)
- `ai-bridge.js` & `app-adapters.js` (Hub AI / WebMCP)
- `app-telemetry.js` (Local telemetry hooks)

- **Browser APIs**: Web Workers, WebCrypto, Canvas2D, BroadcastChannel/postMessage
- **Storage Keys / Persistence**: In-memory or via `window.RCSecureStore` / `storage-bridge.js`

### OpenAPI / WebMCP Endpoints

- `POST /api/v1/apps/c2pa-verifier/inspectPayload (c2paInspectPayload)`
- `POST /api/v1/apps/c2pa-verifier/sanitizeMedia (c2paSanitizeMedia)`

## Security & Editing Invariants

1. **Zero Backend**: Keep all execution 100% client-side; no telemetry or external network calls outside explicit user-configured connectors.
2. **CSP & Referrer**: Preserve `<meta http-equiv="Content-Security-Policy" ...>` (`default-src`) and `<meta name="referrer" content="no-referrer">` in `index.html`.
3. **Safe DOM Rendering**: Use `textContent` and `createElement` for user-supplied or parsed content; never inject untrusted strings via `innerHTML`.
4. **Module Architecture**: Keep pure domain logic (parsers, engines, crypto, math) decoupled from DOM wiring in `app.js` using UMD or ES module patterns so `node --test` can import and test them headless.
5. **Spec & Manifest Sync**: If you add/remove files, change OpenAPI operations, or update `tutorial.json`, run `py -3 .agent/scripts/dev_cycle.py sync-specs`.

## Verification

```powershell
node --test apps/c2pa-verifier/test/cbor-cose.test.js apps/c2pa-verifier/test/fuzz-and-security.test.js apps/c2pa-verifier/test/jumbf-parse.test.js apps/c2pa-verifier/test/sanitizer.test.js apps/c2pa-verifier/test/verify-crypto.test.js
py -3 .agent/scripts/dev_cycle.py audit-html
```
