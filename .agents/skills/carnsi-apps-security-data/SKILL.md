---
name: carnsi-apps-security-data
description: >-
  Develop and test the 7 client-side security, forensics, media, and SQL apps
  under apps/: agent-context-studio, c2pa-verifier, har-analyzer,
  local-sql-bench, local-media-studio, passkey-lab, and password-manager.
  Use this skill when modifying parsers, Web Crypto verification, sanitizers,
  OPFS scratch storage, Web Workers, or unit tests for these apps.
---

# `carn.si` Security, Media & Data Apps

All 7 apps operate **100% client-side with zero uploads**. Heavy parsing runs in Web Workers or pure-JS engines, and sensitive scratch data uses ephemeral OPFS purged on lock/sign-out/reset.

## App Inventory

| App | Key Modules | Test Files |
| :--- | :--- | :--- |
| `apps/agent-context-studio/` | `app.js`, `builtin-ai-adapter.js`, `exporters.js`, `frontmatter-parse.js`, `repo-scanner.js`, `schema-lint.js`, `templates.js`, `token-estimate.js`, `webmcp-sim.js` | `test/{app-contract,builtin-ai,exporters,frontmatter,repo-scanner,schema-lint,webmcp-sim}.test.js` (7) |
| `apps/c2pa-verifier/` | `app.js`, `cbor-cose.js`, `exif-xmp.js`, `jumbf-parse.js`, `report-export.js`, `sanitizer.js`, `verify-crypto.js`, `worker.js`, `data/trust-roots.json` | `test/{cbor-cose,fuzz-and-security,jumbf-parse,sanitizer,verify-crypto}.test.js` (5) |
| `apps/har-analyzer/` | `app.js`, `analyze.js`, `export.js`, `har-parse.js`, `sanitize.js`, `worker.js`, `style.css` | `test/har-analyzer.test.js` (1) |
| `apps/local-media-studio/` | `app.js`, `audio-engine.js`, `canvas-fallback.js`, `capability-probe.js`, `demux-mux.js`, `export-worker.js`, `opfs-scratch.js`, `timeline-ui.js`, `webgpu-filters.js` | `test/{audio-engine,capability-probe,demux-mux,redaction-math}.test.js` (4) |
| `apps/local-sql-bench/` | `app.js`, pure-JS SQL engine, profiler, stream ingest, exporters, NL-SQL adapter, charts | `test/{chart-and-security,exporters,nl-sql-adapter,profiler,sql-engine,stream-ingest}.test.js` (6) |
| `apps/passkey-lab/` | `app.js`, `base64-util.js`, `cbor-der.js`, `jwt-crypto.js`, `saml-parse.js`, `webauthn-decode.js`, `webauthn-live.js` | `test/{cbor-der,jwt-crypto,saml-parse,webauthn-decode}.test.js` (4) |
| `apps/password-manager/` | `app.js`, `engine.js`, `style.css` | `test/password-manager.test.js` (1) |

## App-Specific Invariants

- **`agent-context-studio`**: Protected workspace persistence uses `rc_agent_studio_v1` via encrypted storage when signed in. Keep fixtures in `test/fixtures/` intact.
- **`c2pa-verifier`**: Zero persistent storage; run untrusted bytes defensively (`fuzz-and-security.test.js`). Preserve `data/trust-roots.json` structure.
- **`har-analyzer`**: Keep back-button behavior returning to the app landing screen when viewing a demo or loaded `.har` (`40-COT.md`).
- **`local-media-studio` & `local-sql-bench`**: OPFS scratch files must be wiped on unload/reset/sign-out. Exports must remain formula-safe (CSV injection prevention).
- **`passkey-lab`**: Strictly ephemeral — never persist private keys, JWTs, or SAML assertions. Guard XML parsing against XXE (`test/fixtures/xxe-saml.xml`).
- **`password-manager`**: Use CSPRNG (`crypto.getRandomValues`) and shared `apps/system/crypto/` primitives.

## Verification

```powershell
# Run one app's tests via dev_cycle CLI
py -3 .agent/scripts/dev_cycle.py test-app c2pa-verifier

# Or run all 7 security/data app suites directly
node --test apps/agent-context-studio/test/*.test.js apps/c2pa-verifier/test/*.test.js apps/har-analyzer/test/*.test.js apps/local-media-studio/test/*.test.js apps/local-sql-bench/test/*.test.js apps/passkey-lab/test/*.test.js apps/password-manager/test/*.test.js
```
