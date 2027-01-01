---
name: carnsi-app-local-media-studio
description: >-
  Develop, style, and extend the Media Studio app (apps/local-media-studio/) in carn.si. 100% client-side video/audio trimmer, PII redaction studio, and converter powered by WebCodecs, WebGPU (with Canvas 2D fallback), OPFS ephemeral scratch storage, and pure-JS demux/mux, hosted at... Use this skill when editing its UI/CSS design tokens, JS modules, OpenAPI/WebMCP endpoints, tutorials, or unit tests.
---

# `Media Studio` (`apps/local-media-studio/`)

Local Media & Redaction Studio (apps/local-media-studio/) is a 100% client-side video/audio trimmer, PII redaction studio, and format converter powered by WebCodecs, WebGPU WGSL shaders (with automatic Canvas 2D fallback), ephemeral OPFS scratch storage, and pure-JS container demux/mux (WebM, MP4, WAV, Animated GIF89a). Zero uploads leave the browser.

## File Map

| Path | Responsibility |
| :--- | :--- |
| `apps/local-media-studio/index.html` | App entry shell, CSP/referrer headers, DOM landmarks, and script load order |
| `apps/local-media-studio/style.css` | App stylesheet, layout grid/flex structure, and `--d-*` theme token bindings |
| `apps/local-media-studio/app.js` | Primary application controller & DOM wiring |
| `apps/local-media-studio/audio-engine.js` | Pure-JS domain engine, parser, or logic module |
| `apps/local-media-studio/canvas-fallback.js` | Rendering, canvas, input, or interactive UI module |
| `apps/local-media-studio/capability-probe.js` | Pure-JS domain engine, parser, or logic module |
| `apps/local-media-studio/demux-mux.js` | Pure-JS domain engine, parser, or logic module |
| `apps/local-media-studio/export-worker.js` | Dedicated Web Worker for off-main-thread processing |
| `apps/local-media-studio/opfs-scratch.js` | Pure-JS domain engine, parser, or logic module |
| `apps/local-media-studio/timeline-ui.js` | Rendering, canvas, input, or interactive UI module |
| `apps/local-media-studio/webgpu-filters.js` | Pure-JS domain engine, parser, or logic module |
| `apps/local-media-studio/llms.txt` | AI-readable capability overview for agents |
| `apps/local-media-studio/openapi.json` | App-scoped OpenAPI 3.1.0 spec (synced via `build-specs.js`) |
| `apps/local-media-studio/tutorial.json` | Professor Ri interactive tutorial (`appSummary` + `pieces[]`) |
| `apps/local-media-studio/sitemap.xml` | App sitemap entry |
| `apps/local-media-studio/test/audio-engine.test.js` | Node test suite / test fixture (`node --test`) |
| `apps/local-media-studio/test/capability-probe.test.js` | Node test suite / test fixture (`node --test`) |
| `apps/local-media-studio/test/demux-mux.test.js` | Node test suite / test fixture (`node --test`) |
| `apps/local-media-studio/test/fixtures/make-fixtures.js` | Node test suite / test fixture (`node --test`) |
| `apps/local-media-studio/test/redaction-math.test.js` | Node test suite / test fixture (`node --test`) |

## Architectural Pieces (from `tutorial.json`)

- **Capability Probing & Graceful Fallback**: capability-probe.js checks VideoEncoder.isConfigSupported(), AudioEncoder.isConfigSupported(), WebGPU adapter availability, OPFS access, and iframe capture constraints before enabling export presets, falling back cleanly to canvas-fallback.js when WebGPU is unavailable or loses its device.
- **WebGPU Redaction Shaders & Irreversible PII Masking**: webgpu-filters.js executes WGSL shader passes for crop, brightness/contrast, Solid Black (recommended irreversible PII removal), Pixelate, and Gaussian blur across time-ranged redaction boxes.
- **Multi-Track Timeline & Audio Redaction Engine**: timeline-ui.js and audio-engine.js coordinate trim In/Out handles with keyframe snapping, drag-to-draw normalized redaction regions, audio waveform display, mute/1 kHz bleep ranges, and loudness normalization.
- **Pure-JS Demux/Mux, Backpressure & Ephemeral OPFS**: demux-mux.js, export-worker.js, and opfs-scratch.js implement bounds-checked WebM (EBML) and MP4 (ISOBMFF) box parsing/muxing, 16-bit WAV PCM and GIF89a encoding, strict try/finally .close() frame cleanup, encoder backpressure (encodeQueueSize > 8), and OPFS scratch cleanup on unload/reset.

## Design System & Visual Architecture

- **Theme Sync (`theme-sync.js`)**: Mirrors parent desktop/mobile theme tokens (`--d-accent`, `--d-accent-ink`, `--d-bg`, `--d-border`, `--d-border-w`, `--d-font-body`, `--d-font-head`, `--d-font-mono`, `--d-muted`, `--d-radius`, `--d-shadow`, `--d-surface`, `--d-surface2`, `--d-text`) and computes `--d-accent-ink` for readable button contrast. Never hardcode non-token colors for primary surfaces or text unless intentionally semantic (e.g., error/success/canvas accents).
- **Layout & Rendering**: CSS Grid, Flexbox; rendering surface: HTML5 `<canvas>`.
- **Typography**: `var(--d-font-body, system-ui, sans-serif)`, `var(--d-font-head, inherit)`, `var(--d-font-mono, ui-monospace, SFMono-Regular, Menlo, monospace)`, `var(--d-font-mono, ui-monospace, monospace)`.
- **Responsive Breakpoints**: `(max-width: 820px)`.
- **Key DOM Landmarks / IDs**: `#media-meta-text`, `#pill-privacy`, `#btn-undo`, `#btn-redo`, `#btn-reset-session`, `#btn-export-open`, `#alert-banner`, `#alert-banner-text`, `#alert-banner-close`, `#main-content`, `#drop-section`, `#landing-heading`, `#dropzone`, `#media-file-input`, `#btn-browse-file`, `#btn-load-demo`, `#btn-record-screen`, `#iframe-capture-hint`.

## Script Load Order & System Integrations

Load order in `apps/local-media-studio/index.html` (preserve `storage-bridge.js` and `theme-sync.js` before app scripts):

1. `../system/auth/storage-bridge.js?v=1`
2. `../system/theme-sync.js?v=1`
3. `../system/no-zoom.js?v=1`
4. `../system/tooltips.js?v=1`
5. `demux-mux.js`
6. `capability-probe.js`
7. `canvas-fallback.js`
8. `webgpu-filters.js`
9. `audio-engine.js`
10. `opfs-scratch.js`
11. `timeline-ui.js`
12. `app.js`
13. `../app-telemetry.js`
14. `../system/ai/api-keys.js?v=1`
15. `../system/ai/api-keys-ui.js?v=1`
16. `../system/ai/ai-bridge.js?v=1`
17. `../system/ai/app-adapters.js?v=1`

### Platform Integrations

- `RCSecureStore` (`storage-bridge.js`)
- `theme-sync.js` (`--d-*` live theme mirroring)
- `ai-bridge.js` & `app-adapters.js` (Hub AI / WebMCP)
- `app-telemetry.js` (Local telemetry hooks)

- **Browser APIs**: Web Workers, OPFS, WebGPU, WebCodecs, WebAudio, Canvas2D, BroadcastChannel/postMessage
- **Storage Keys / Persistence**: In-memory or via `window.RCSecureStore` / `storage-bridge.js`

### OpenAPI / WebMCP Endpoints

- `GET /api/v1/apps/local-media-studio/probeCapabilities (mediaProbeCapabilities)`
- `POST /api/v1/apps/local-media-studio/addRedactionRegion (mediaAddRedactionRegion)`

## Security & Editing Invariants

1. **Zero Backend**: Keep all execution 100% client-side; no telemetry or external network calls outside explicit user-configured connectors.
2. **CSP & Referrer**: Preserve `<meta http-equiv="Content-Security-Policy" ...>` (`default-src`) and `<meta name="referrer" content="no-referrer">` in `index.html`.
3. **Safe DOM Rendering**: Use `textContent` and `createElement` for user-supplied or parsed content; never inject untrusted strings via `innerHTML`.
4. **Module Architecture**: Keep pure domain logic (parsers, engines, crypto, math) decoupled from DOM wiring in `app.js` using UMD or ES module patterns so `node --test` can import and test them headless.
5. **Spec & Manifest Sync**: If you add/remove files, change OpenAPI operations, or update `tutorial.json`, run `py -3 .agent/scripts/dev_cycle.py sync-specs`.

## Verification

```powershell
node --test apps/local-media-studio/test/audio-engine.test.js apps/local-media-studio/test/capability-probe.test.js apps/local-media-studio/test/demux-mux.test.js apps/local-media-studio/test/redaction-math.test.js
py -3 .agent/scripts/dev_cycle.py audit-html
```
