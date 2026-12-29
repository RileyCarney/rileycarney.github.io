# Tutorial Implementation Plan — Local Media & Redaction Studio

## Application Summary

Local Media & Redaction Studio (`apps/local-media-studio/`) is a 100% client-side video/audio trimmer, PII redaction studio, and format converter powered by WebCodecs, WebGPU WGSL shaders (with automatic Canvas 2D fallback), ephemeral OPFS scratch storage, and pure-JS container demux/mux (WebM, MP4, WAV, Animated GIF89a). Zero uploads leave the browser.

## Mascot Presentation: Professor Ri

Whenever Local Media & Redaction Studio is focused on the desktop, Ri leaps onto the top windowpane with both gloved arms draped over the frame. Clicking Ri launches Professor Ri directly inside the application window wearing glasses and a mortarboard teacher cap with a swaying gold tassel. Professor Ri walks to each part of the app, points at it with a chalk pointer and highlight ring, explains what it does alongside optional blackboard diagrams and software company architecture examples, and provides `<` (previous), a numbered list icon button (full `1..N` app breakdown), and `>` (next) icon buttons right beneath the mascot.

## Application Pieces

### Piece 1: Capability Probing & Graceful Fallback

#### Summary

`capability-probe.js` checks `VideoEncoder.isConfigSupported()`, `AudioEncoder.isConfigSupported()`, WebGPU adapter availability, OPFS access, and iframe capture constraints before enabling export presets, falling back cleanly to `canvas-fallback.js` when WebGPU is unavailable or loses its device.

#### Professor Ri's Blackboard Lesson

Professor Ri adjusts his glasses and sketches a branching ladder on the blackboard: browser hardware varies wildly. Probing codecs and GPU adapters up front — and recovering from `device.lost` to Canvas 2D — guarantees exports never crash mid-render.

```text
[Probe WebCodecs + WebGPU + OPFS]
   |-- WebGPU Ready -> [webgpu-filters.js WGSL]
   +-- Fallback     -> [canvas-fallback.js 2D]
```

#### Software Company Infrastructure & Architecture Examples

- **Zoom**: Probes client hardware decode/encode capabilities dynamically at session start, falling back between GPU acceleration and CPU pipelines transparently.
- **Figma**: Uses WebGPU/WebGL hardware rendering with automatic context-loss recovery so complex documents remain editable after GPU resets.
- **YouTube (Google)**: Negotiates codec support profiles (AV1/VP9/H.264) per device before selecting playback and transcode paths.

#### Interactive Target

- **Selector**: `#dropzone, #btn-load-demo, #drop-section`
- **Anchor**: `46%, 36%`
- **Tour Spot**: `Media Dropzone & Capabilities`

### Piece 2: WebGPU Redaction Shaders & Irreversible PII Masking

#### Summary

`webgpu-filters.js` executes WGSL shader passes for crop, brightness/contrast, Solid Black (recommended irreversible PII removal), Pixelate, and Gaussian blur across time-ranged redaction boxes.

#### Professor Ri's Blackboard Lesson

Professor Ri underlines `SOLID BLACK` in yellow chalk: blur and pixelation can sometimes be partially reversed with modern AI models. Drawing opaque solid-black pixels over passwords, emails, and API keys before re-encoding physically destroys the original signal!

```text
[Decoded VideoFrame] -> [WGSL Redaction Shader] -> [Irreversible Pixels]
                        (Solid Black / Pixelate / Blur)
```

#### Software Company Infrastructure & Architecture Examples

- **Loom**: Provides timeline blur and frame redaction tools baked directly into exported video frames so sensitive customer credentials are never shipped as removable overlays.
- **Adobe Premiere / DaVinci Resolve**: Execute real-time GPU shader graphs for masks, blurs, and color grading before passing flattened textures to hardware encoders.
- **Linear / Zendesk**: Recommend opaque pixel-replacement redaction on support screen recordings containing API tokens or personal data.

#### Interactive Target

- **Selector**: `#preview-stage, #preview-canvas, #btn-record-screen, #btn-load-demo`
- **Anchor**: `48%, 44%`
- **Tour Spot**: `WebGPU Redaction Stage`

### Piece 3: Multi-Track Timeline & Audio Redaction Engine

#### Summary

`timeline-ui.js` and `audio-engine.js` coordinate trim In/Out handles with keyframe snapping, drag-to-draw normalized redaction regions, audio waveform display, mute/1 kHz bleep ranges, and loudness normalization.

#### Professor Ri's Blackboard Lesson

Professor Ri draws two stacked tracks in chalk: storing redaction boxes in normalized `[0..1]` coordinates makes overlays resolution-independent, while trimming on keyframes avoids expensive full re-encodes when cutting clip boundaries.

```text
[Video Track: Trim + Keyframes + Norm Boxes (0..1)]
[Audio Track: Waveform + Mute / 1kHz Bleep + Loudness]
```

#### Software Company Infrastructure & Architecture Examples

- **Descript**: Ties timeline edits, mute/bleep segments, and visual overlays to a unified normalized time-range model driving non-destructive previews.
- **CapCut / Frame.io**: Represent annotations and visual regions in normalized viewport coordinates so edits match across preview thumbnails and 4K exports.
- **Spotify**: Applies automated loudness normalization (LUFS targets) across heterogeneous audio tracks to maintain consistent playback levels.

#### Interactive Target

- **Selector**: `#timeline-container, #btn-play, #btn-browse-file`
- **Anchor**: `50%, 78%`
- **Tour Spot**: `Multi-Track Timeline`

### Piece 4: Pure-JS Demux/Mux, Backpressure & Ephemeral OPFS

#### Summary

`demux-mux.js`, `export-worker.js`, and `opfs-scratch.js` implement bounds-checked WebM (EBML) and MP4 (ISOBMFF) box parsing/muxing, 16-bit WAV PCM and GIF89a encoding, strict `try/finally` `.close()` frame cleanup, encoder backpressure (`encodeQueueSize > 8`), and OPFS scratch cleanup on unload/reset.

#### Professor Ri's Blackboard Lesson

Professor Ri circles `.close()` and `encodeQueueSize > 8` on the blackboard: uncompressed video frames are huge! Forgetting to close GPU-backed `VideoFrame` objects or pushing faster than the encoder drains will crash a browser tab with OOM in seconds.

```text
[Decode] -> [Shader] -> [Encode (wait if queue > 8)] -> [Mux] -> [OPFS Scratch]
   (try/finally frame.close() at every step)             (wiped on unload/reset)
```

#### Software Company Infrastructure & Architecture Examples

- **FFmpeg / Cloudflare Stream**: Enforce strict queue backpressure and deterministic buffer lifetimes across decode-filter-encode-mux stages to bound memory usage on long streams.
- **Riverside / StreamYard**: Buffer recorded media chunks into ephemeral OPFS/IndexedDB scratch storage during capture so long sessions survive memory pressure without losing data.
- **Discord**: Transcodes and muxes user clips under strict memory and box-bounds limits to ensure safe handling of untrusted container inputs.

#### Interactive Target

- **Selector**: `#btn-export-open, #btn-reset-session`
- **Anchor**: `84%, 12%`
- **Tour Spot**: `Mux Export & Ephemeral Reset`

## Interactive Tutorial Implementation Checklist

- [x] Create `apps/local-media-studio/tutorialimplementationplan.md`.
- [x] Connect Professor Ri perch & click-to-tutorial modal for `local-media-studio`.
- [x] Add optional highlights on the capability probe badge, timeline redaction track, and export preset drawer.
- [x] Verify all 4 pieces display cleanly in Professor Ri's blackboard modal.
