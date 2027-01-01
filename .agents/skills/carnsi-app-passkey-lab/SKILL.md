---
name: carnsi-app-passkey-lab
description: >-
  Develop, style, and extend the Passkey Lab app (apps/passkey-lab/) in carn.si. 100% client-side, strictly ephemeral debugger for WebAuthn Level 3 / Passkeys, JWT / JWK, and SAML / OIDC, hosted at `https://carn.si/apps/passkey-lab/`. Use this skill when editing its UI/CSS design tokens, JS modules, OpenAPI/WebMCP endpoints, tutorials, or unit tests.
---

# `Passkey Lab` (`apps/passkey-lab/`)

Passkey Lab (apps/passkey-lab/) is a 100% client-side, strictly ephemeral debugger for WebAuthn Level 3 / Passkeys, JWT / JWK, and SAML / OIDC assertions. With connect-src 'none', zero persistent storage, and one-click session wiping, engineers can test synthetic passkey ceremonies, decode CBOR/COSE structures byte-by-byte, verify JWT signatures with Web Crypto, and inspect SAML XML / HTTP-Redirect DEFLATE payloads without pasting secrets into third-party sites.

## File Map

| Path | Responsibility |
| :--- | :--- |
| `apps/passkey-lab/index.html` | App entry shell, CSP/referrer headers, DOM landmarks, and script load order |
| `apps/passkey-lab/style.css` | App stylesheet, layout grid/flex structure, and `--d-*` theme token bindings |
| `apps/passkey-lab/app.js` | Primary application controller & DOM wiring |
| `apps/passkey-lab/base64-util.js` | Pure-JS domain engine, parser, or logic module |
| `apps/passkey-lab/cbor-der.js` | Pure-JS domain engine, parser, or logic module |
| `apps/passkey-lab/jwt-crypto.js` | Pure-JS domain engine, parser, or logic module |
| `apps/passkey-lab/saml-parse.js` | Pure-JS domain engine, parser, or logic module |
| `apps/passkey-lab/webauthn-decode.js` | Pure-JS domain engine, parser, or logic module |
| `apps/passkey-lab/webauthn-live.js` | Pure-JS domain engine, parser, or logic module |
| `apps/passkey-lab/llms.txt` | AI-readable capability overview for agents |
| `apps/passkey-lab/openapi.json` | App-scoped OpenAPI 3.1.0 spec (synced via `build-specs.js`) |
| `apps/passkey-lab/tutorial.json` | Professor Ri interactive tutorial (`appSummary` + `pieces[]`) |
| `apps/passkey-lab/sitemap.xml` | App sitemap entry |
| `apps/passkey-lab/test/cbor-der.test.js` | Node test suite / test fixture (`node --test`) |
| `apps/passkey-lab/test/jwt-crypto.test.js` | Node test suite / test fixture (`node --test`) |
| `apps/passkey-lab/test/saml-parse.test.js` | Node test suite / test fixture (`node --test`) |
| `apps/passkey-lab/test/webauthn-decode.test.js` | Node test suite / test fixture (`node --test`) |

## Architectural Pieces (from `tutorial.json`)

- **Live Passkey Ceremony Lab**: webauthn-live.js probes PublicKeyCredential.getClientCapabilities(), builds WebAuthn Level 3 JSON options, runs synthetic in-memory create() / get() ceremonies on the current origin, and offers a standalone <a target="_top"> link when sandboxed inside an iframe.
- **Bounded CBOR, ASN.1 DER & WebAuthn Inspector**: cbor-der.js and webauthn-decode.js decode attestationObject and authenticatorData byte-by-byte — inspecting bitfields (UP, UV, BE, BS, AT, ED), AAGUID, Sign Count, RP ID Hash, COSE-to-JWK conversion, and ECDSA DER -> P1363 assertion verification while rejecting duplicate CBOR keys.
- **JWT / JWK Verifier & Security Linter**: jwt-crypto.js breaks down header.payload.signature, enforces explicit algorithm pinning, verifies RS/PS/ES/Ed25519 signatures via Web Crypto, and flags vulnerabilities including alg: "none", key confusion, untrusted jku/x5u headers, and exp/nbf clock skew.
- **Hardened SAML / OIDC Decoder & Ephemeral Wipe**: saml-parse.js, base64-util.js, and app.js decode raw XML, Base64 SAMLResponse, and HTTP-Redirect raw DEFLATE payloads (capped at 1 MB decompressed via incremental reader), reject DTD/XXE entities, flag SHA-1 signatures, and support one-click Wipe Session / auto-clear on tab hide.

## Design System & Visual Architecture

- **Theme Sync (`theme-sync.js`)**: Mirrors parent desktop/mobile theme tokens (`--d-accent`, `--d-accent-ink`, `--d-accent2`, `--d-bg`, `--d-border`, `--d-border-w`, `--d-font-body`, `--d-font-head`, `--d-font-mono`, `--d-muted`, `--d-radius`, `--d-shadow`, `--d-surface`, `--d-surface2`, `--d-text`) and computes `--d-accent-ink` for readable button contrast. Never hardcode non-token colors for primary surfaces or text unless intentionally semantic (e.g., error/success/canvas accents).
- **Layout & Rendering**: CSS Grid, Flexbox; rendering surface: Semantic HTML DOM.
- **Typography**: `var(--d-font-body, system-ui, sans-serif)`, `var(--d-font-head, inherit)`, `var(--d-font-mono, ui-monospace, SFMono-Regular, Menlo, monospace)`.
- **Responsive Breakpoints**: `(max-width: 820px)`.
- **Key DOM Landmarks / IDs**: `#chk-autoclear-hidden`, `#btn-wipe-session`, `#main-content`, `#alert-banner`, `#alert-banner-text`, `#alert-banner-close`, `#tab-live`, `#tab-webauthn`, `#tab-jwt`, `#tab-saml`, `#panel-live`, `#live-env-banner`, `#live-env-reason`, `#standalone-link`, `#btn-copy-url`, `#live-user-name`, `#live-uv`, `#live-rk`.

## Script Load Order & System Integrations

Load order in `apps/passkey-lab/index.html` (preserve `storage-bridge.js` and `theme-sync.js` before app scripts):

1. `../system/auth/storage-bridge.js`
2. `../system/theme-sync.js?v=1`
3. `../system/no-zoom.js?v=1`
4. `../system/tooltips.js?v=1`
5. `base64-util.js`
6. `cbor-der.js`
7. `webauthn-decode.js`
8. `webauthn-live.js`
9. `jwt-crypto.js`
10. `saml-parse.js`
11. `app.js`
12. `../system/ai/api-keys.js?v=1`
13. `../system/ai/api-keys-ui.js?v=1`
14. `../system/ai/ai-bridge.js?v=1`
15. `../system/ai/app-adapters.js?v=1`

### Platform Integrations

- `RCSecureStore` (`storage-bridge.js`)
- `theme-sync.js` (`--d-*` live theme mirroring)
- `ai-bridge.js` & `app-adapters.js` (Hub AI / WebMCP)

- **Browser APIs**: WebAuthn, WebCrypto
- **Storage Keys / Persistence**: In-memory or via `window.RCSecureStore` / `storage-bridge.js`

### OpenAPI / WebMCP Endpoints

- `POST /api/v1/apps/passkey-lab/decodeJwt (passkeyDecodeJwt)`
- `POST /api/v1/apps/passkey-lab/decodeSaml (passkeyDecodeSaml)`

## Security & Editing Invariants

1. **Zero Backend**: Keep all execution 100% client-side; no telemetry or external network calls outside explicit user-configured connectors.
2. **CSP & Referrer**: Preserve `<meta http-equiv="Content-Security-Policy" ...>` (`default-src`) and `<meta name="referrer" content="no-referrer">` in `index.html`.
3. **Safe DOM Rendering**: Use `textContent` and `createElement` for user-supplied or parsed content; never inject untrusted strings via `innerHTML`.
4. **Module Architecture**: Keep pure domain logic (parsers, engines, crypto, math) decoupled from DOM wiring in `app.js` using UMD or ES module patterns so `node --test` can import and test them headless.
5. **Spec & Manifest Sync**: If you add/remove files, change OpenAPI operations, or update `tutorial.json`, run `py -3 .agent/scripts/dev_cycle.py sync-specs`.

## Verification

```powershell
node --test apps/passkey-lab/test/cbor-der.test.js apps/passkey-lab/test/jwt-crypto.test.js apps/passkey-lab/test/saml-parse.test.js apps/passkey-lab/test/webauthn-decode.test.js
py -3 .agent/scripts/dev_cycle.py audit-html
```
