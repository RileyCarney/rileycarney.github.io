# Security Remediation Implementation Plan (`carn.si` / `rileycarney.github.io`)

## 1. Objective & Scope
This plan translates the architectural and attack-surface audit of `rileycarney.github.io` into a prioritized, phased remediation roadmap. The primary goals are to:
1. Eliminate immediate credential-leak and unmaintained-code exposure risks.
2. Break the flat single-origin blast radius currently shared across 25+ apps on `carn.si`.
3. Harden high-sensitivity client-side apps (`password-manager`, `har-analyzer`, `passkey-lab`, `local-sql-bench`, `c2pa-verifier`) and the shared application shell.
4. Establish automated CI/CD guardrails to prevent regressions.

---

## 2. Phase 1: Immediate Triage & Surface Reduction (Days 1–2)

### 2.1 Secret & History Scanning (P0)
* **Target:** `apps/rc-travel/maps/scripts/*.py` (especially `vision_road_pixelizer.py` and `generate_pixel_maps.py`) and full Git history.
* **Actions:**
  * Run `gitleaks detect --source . --verbose` across the entire repository history.
  * If any API keys, tokens, or private endpoints are found, immediately rotate/revoke them at the provider, then purge them from Git history (e.g., via `git filter-repo`).
  * Move all offline Python map-generation scripts out of `apps/rc-travel/maps/scripts/` into a top-level `tools/` directory excluded from web publishing.

### 2.2 Audit Unseen Root & CI Surface
* **Target:** The 214 truncated repository entries, specifically `.github/workflows/`, root `index.html`, `sw.js` (if present), `.nojekyll`, and `package.json`/lockfiles.
* **Actions:**
  * Inspect any Service Worker (`sw.js`) for overly broad fetch interception, cache poisoning, or cross-app caching of sensitive responses.
  * Audit `.github/workflows/` for script injection (`${{ github.event.* }}`), overly broad `GITHUB_TOKEN` permissions, and unpinned third-party actions.

### 2.3 Static Sink Discovery
* **Actions:** Run baseline static searches across `apps/` (excluding `test/`) to build an exact remediation backlog:
  ```bash
  # DOM XSS, dynamic execution, and postMessage sinks
  rg -n "(innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function|postMessage\()" apps/ --glob '!**/test/**'

  # Prototype pollution and dynamic script/URL loading
  rg -n "(__proto__|constructor\.prototype|Object\.assign\(|location\.href\s*=|createElement\(['\"]script['\"]\))" apps/ --glob '!**/test/**'
  ```

---

## 3. Phase 2: Infrastructure, Edge Headers & Origin Isolation (Days 3–5)

### 3.1 Isolate High-Sensitivity Apps by Origin
* **Risk:** A single DOM XSS bug in `apps/apps.js` (730 KB) or any utility app currently compromises `localStorage`, `IndexedDB`, OPFS, and active crypto state for `password-manager`, `har-analyzer`, and `passkey-lab`.
* **Actions:**
  * Move `apps/password-manager/` to a dedicated origin (e.g., `vault.carn.si`) hosted via a separate Cloudflare Pages project or isolated repository/deployment.
  * Optionally isolate `apps/har-analyzer/` (`har.carn.si`) and `apps/passkey-lab/` (`passkey.carn.si`) to prevent cross-app storage and WebAuthn RP ID collisions.

### 3.2 Enforce Cloudflare Response Header Transform Rules
* **Actions:** Configure Cloudflare Transform Rules for `carn.si` (and any new subdomains):
  * **Global Headers:**
    * `X-Content-Type-Options: nosniff`
    * `Referrer-Policy: no-referrer`
    * `Permissions-Policy: camera=(), microphone=(), geolocation=()`
    * `Content-Security-Policy: default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'self';` (tune `script-src` / `style-src` / `worker-src` as needed while avoiding `'unsafe-inline'` and `'unsafe-eval'`).
  * **Zero-Egress Lockdowns:** On `/apps/password-manager/*` and `/apps/har-analyzer/*` (or their dedicated subdomains), enforce `connect-src 'none'` and `img-src 'self' data: blob:` so compromised scripts cannot exfiltrate vault secrets or HAR cookies.

### 3.3 Artifact-Based GitHub Pages Publishing
* **Actions:**
  * Replace raw branch publishing with a GitHub Actions workflow using `actions/upload-pages-artifact` and `actions/deploy-pages`.
  * Explicitly exclude non-production paths from the build artifact:
    * `apps/.Archive/`
    * `apps/*/test/`
    * `tools/` (relocated Python scripts)
    * `.agents/`, `.github/`, and local dev configs
  * Pin all GitHub Actions to full 40-character commit SHAs and set `permissions: contents: read` at the workflow level.

---

## 4. Phase 3: P0 & P1 Code-Level Remediation (Weeks 1–2)

### 4.1 `apps/password-manager/` (`engine.js`, `app.js`)
* [ ] Verify KDF uses Argon2id or PBKDF2-SHA256 with high iteration count ($\ge 600{,}000$) and a unique random salt per vault.
* [ ] Verify AES-GCM uses a freshly generated, cryptographically random 96-bit IV on every encryption/re-encryption (no nonce reuse).
* [ ] Ensure plaintext secrets are cleared from DOM inputs, memory buffers where possible, and clipboard timers after copy.
* [ ] Audit export/import flows to ensure unencrypted exports require explicit user confirmation and sanitized filenames.

### 4.2 `apps/har-analyzer/` (`sanitize.js`, `app.js`, `analyze.js`)
* [ ] Verify `sanitize.js` redacts `Authorization`, `Cookie`, `Set-Cookie`, `X-API-Key`, OAuth query parameters (`code`, `access_token`, `id_token`), and sensitive POST/GraphQL bodies.
* [ ] Audit all regexes in `sanitize.js` and `analyze.js` for ReDoS / catastrophic backtracking on multi-MB HAR inputs.
* [ ] Replace any `innerHTML` rendering of HAR headers, URLs, or payloads with `textContent` or a strict DOM builder.
* [ ] Confirm zero outbound network requests or telemetry calls.

### 4.3 Core Shell (`apps/apps.js`, `app-loader.js`, `app-telemetry.js`)
* [ ] Audit `app-loader.js` for URL hash/query-controlled script paths, open redirects, and `postMessage` handlers missing strict `event.origin` validation.
* [ ] Eliminate unsafe `innerHTML` / `insertAdjacentHTML` sinks in `apps.js`.
* [ ] Verify `app-telemetry.js` never captures URL fragments, query strings, or events from sensitive apps.

### 4.4 `apps/passkey-lab/` (`jwt-crypto.js`, `saml-parse.js`, `cbor-der.js`, `webauthn-live.js`)
* [ ] Enforce an explicit algorithm allowlist in `jwt-crypto.js` (reject `alg: none` and prevent RS256-to-HS256 key confusion).
* [ ] Confirm `saml-parse.js` uses safe XML parsing without external entity resolution and never injects decoded attributes via `innerHTML`.
* [ ] Add strict recursion depth and byte-length bounds to `cbor-der.js`.

### 4.5 `apps/local-sql-bench/` (`sql-engine.js`, `stream-ingest.js`, `exporters.js`)
* [ ] Confirm `sql-engine.js` does not use `eval()` or `new Function()` for expression evaluation.
* [ ] Guard `stream-ingest.js` against `__proto__`, `constructor`, and `prototype` key pollution when flattening `nested.jsonl`.
* [ ] Neutralize CSV formula injection (`=`, `+`, `-`, `@`, `\t`, `\r`) in `exporters.js`.

### 4.6 `apps/c2pa-verifier/` (`verify-crypto.js`, `jumbf-parse.js`, `exif-xmp.js`, `data/trust-roots.json`)
* [ ] Audit `data/trust-roots.json` (381 bytes) and `verify-crypto.js` to ensure trust validation fails closed and does not silently accept untrusted or demo certificates.
* [ ] Verify strict bounds checking on JUMBF box lengths (uint64 overflow and zero-length infinite loop protection).
* [ ] Confirm EXIF/XMP metadata fields are strictly escaped before DOM rendering.

---

## 5. Phase 4: P2 Hardening & Continuous Security Gates (Week 3+)

### 5.1 P2 Application Hardening
* **`apps/agent-context-studio/`:** Audit `frontmatter-parse.js` for prototype pollution, sanitize Markdown/`SKILL.md` previews, and restrict `webmcp-sim.js` `postMessage` bridges.
* **`apps/local-media-studio/`:** Verify MP4/WebM box-size loop guards in `demux-mux.js`, ensure `webgpu-filters.js` never interpolates untrusted strings into WGSL shaders, and confirm `opfs-scratch.js` wipes unredacted source frames/audio after export.
* **`apps/amazon-returns/`:** Escape imported order descriptions in `assets/io.js` and neutralize CSV formula injection on export.
* **AI Discovery Manifests:** Review `.well-known/ai-manifest.json`, `llms.txt`, and `openapi.json` files to ensure no internal paths or unintended endpoints are exposed.

### 5.2 Automated CI Security Gates
Add a GitHub Actions security workflow that runs on every PR and push to `main`:
1. **Secret Scanning:** `gitleaks` action (SHA-pinned).
2. **Static Analysis:** Automated check flagging new `innerHTML`, `eval(`, `new Function`, or unvalidated `postMessage` sinks.
3. **Test Suite Execution:** Run existing unit and security/fuzz test suites (`apps/c2pa-verifier/test/fuzz-and-security.test.js`, `apps/passkey-lab/test/`, `apps/password-manager/test/`, `apps/har-analyzer/test/`, `apps/local-sql-bench/test/`).

---

## 6. Verification & Sign-Off Checklist
- [ ] `gitleaks` reports 0 secrets in HEAD and Git history.
- [ ] `apps/.Archive/`, `apps/*/test/`, and Python scripts are absent from the live deployed site.
- [ ] Cloudflare headers (`CSP`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`) verified via `curl -I https://carn.si`.
- [ ] `password-manager` isolated on its own origin with `connect-src 'none'`.
- [ ] All P0/P1 code-level items verified and covered by automated tests in CI.