# Paint — Implementation Plan

A browser-based paint application at `/apps/paint/` that lets users draw on a canvas and open, edit, and save image files (PNG, JPEG, and other formats). Fully client-side, no backend.

## 1. Goals & Non-Goals

**Goals**
- Freehand drawing with common tools (brush, eraser, shapes, fill, text, color picker).
- Open images via file picker, drag-and-drop, and clipboard paste: `.png`, `.jpg/.jpeg`, `.webp`, `.gif` (first frame), `.bmp`, `.avif`, `.svg` (rasterized); `.ico` where the browser supports it.
- Save/export as PNG, JPEG, WebP.
- Undo/redo, zoom/pan, layers (basic), mouse/touch/pen support (pressure).
- Zero external dependencies; matches site conventions.

**Non-Goals (v1)**
- Raw/RAW, PSD, TIFF, HEIC decoding (HEIC/TIFF are only possible via browser support; no bundled decoders).
- Animated GIF editing, filters pipeline, collaborative editing.

## 2. Site Conventions (from existing apps)

- Folder `apps/paint/` containing `index.html`, `app.js` (+ modules), `style.css`, `llms.txt`, `sitemap.xml`, `assets/favicon.svg`, `test/`.
- Strict CSP: `default-src 'none'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'none'; object-src 'none'; base-uri 'self'; form-action 'none'`. Note `blob:` in `img-src` is required for opened files. No inline scripts or styles.
- Include `../../css/loader.css`; add the app to the apps listing (`apps/apps.js` / `apps/index.html`) and root sitemap, following how `to-do-list` and `har-analyzer` are registered. Verify these files before editing.
- Dark theme default, consistent fonts (Inter, JetBrains Mono).

## 3. File Layout

```
apps/paint/
  index.html
  style.css
  app.js            # bootstrap, wiring, state
  canvas-engine.js  # layers, compositing, viewport transform, rendering
  tools.js          # brush, eraser, line, rect, ellipse, fill, text, eyedropper, select
  history.js        # undo/redo
  file-io.js        # open/import/export/paste/drag-drop
  ui.js             # toolbar, palette, panels, shortcuts
  llms.txt
  sitemap.xml
  assets/favicon.svg
  test/             # node tests for pure modules
```

Modules use the UMD pattern used by `app-store.js` (`window.X` and `module.exports`) so pure logic can be unit-tested in Node without a bundler.

## 4. Architecture

- **Document model**: `{ width, height, layers[], activeLayerId }`. Each layer is an `OffscreenCanvas`/`<canvas>` with `name`, `visible`, `opacity`, `blendMode`.
- **Display**: one visible `<canvas>` composites layers; a separate overlay canvas draws tool previews (shape rubber-band, selection marquee, brush cursor) so the pixel data is untouched.
- **Viewport**: CSS transform for zoom (10%–1600%) and pan; `image-rendering: pixelated` above 200%. Pointer coordinates are converted via the inverse transform.
- **Input**: Pointer Events (`pointerdown/move/up`, `getCoalescedEvents()` for smooth strokes, `pressure` for pen). `touch-action: none` on the canvas. Spacebar/middle-mouse pans; wheel + ctrl zooms; pinch zoom on touch.
- **Stroke rendering**: interpolate between points with quadratic midpoint smoothing; stamp round brush with size, hardness, opacity, flow.
- **HiDPI**: backing store sized to document pixels, independent of devicePixelRatio; the viewport canvas is scaled for DPR.

## 5. Features & Tools

| Tool | Notes | Shortcut |
|---|---|---|
| Brush | size, opacity, hardness, pressure | B |
| Eraser | alpha erase (`destination-out`) | E |
| Line / Rect / Ellipse | stroke/fill, shift = constrain | L / R / O |
| Fill bucket | scanline flood fill with tolerance, runs on active layer | G |
| Eyedropper | samples composite, alt-click from any tool | I |
| Text | inline input, font/size, commits to layer | T |
| Rect select / Move | move, copy, cut, paste, delete | M / V |
| Hand / Zoom | pan, zoom | H / Z |

Also: color picker + recent colors + swatch palette, canvas resize/crop, flip/rotate 90°, new document dialog (size, background transparent/white/color), clear layer.

## 6. File Handling

**Open**
1. `<input type="file" accept="image/*,.png,.jpg,.jpeg,.webp,.gif,.bmp,.avif,.svg,.ico">` plus the File System Access API (`showOpenFilePicker`) when available.
2. Drag-and-drop onto the window; clipboard paste (`paste` event, `image/*` items).
3. Validate by MIME *and* magic bytes (PNG `89 50 4E 47`, JPEG `FF D8 FF`, GIF `GIF8`, WebP `RIFF....WEBP`, BMP `BM`) — don't trust extensions. Enforce a size cap (e.g. 50 MB) and a max dimension (e.g. 16384 px / pixel-area limit) with a clear error message.
4. Decode with `createImageBitmap(blob, { imageOrientation: 'from-image' })` (fallback `Image` + `URL.createObjectURL`, revoking the URL afterwards). EXIF orientation is honored.
5. Choose behavior: *Open as new document* (default) or *Place as new layer* (when a document is already dirty, prompt).
6. SVG: rasterize through `Image` at a chosen size; never inject SVG into the DOM (security).

**Save / Export**
- `canvas.toBlob(type, quality)` for PNG / JPEG / WebP; JPEG flattens onto a chosen background (no alpha) and shows a quality slider.
- Save via `showSaveFilePicker` when available, else an `<a download>` with a revoked blob URL.
- Native project format (`.paint.json` with layers as PNG data URLs) for lossless layer round-tripping — optional, phase 4.
- Warn on unsaved changes via `beforeunload`.
- Autosave of the working document to IndexedDB for crash recovery (optional).

## 7. Undo / Redo

- Per-action history capturing a dirty-rect snapshot (`getImageData` of the affected region before/after) to bound memory; layer operations (add/delete/reorder/resize) stored as commands.
- Cap by memory budget (~200 MB) rather than count; oldest entries dropped first.
- `Ctrl/Cmd+Z`, `Ctrl+Shift+Z` / `Ctrl+Y`.

## 8. UI Layout

- Top bar: file menu (New, Open, Save As, Export), edit menu (Undo, Redo, Copy, Paste), zoom controls.
- Left toolbar: tools. Right panel: color, tool options, layers.
- Status bar: cursor position, document size, zoom.
- Responsive: toolbar collapses to a bottom bar on narrow screens; ARIA labels, keyboard-accessible controls, visible focus, high contrast.

## 9. Security & Performance

- All processing is local; no uploads (`connect-src 'none'`).
- Revoke object URLs, close `ImageBitmap`s after use.
- Guard against decompression bombs (dimension/area check before drawing).
- Use `requestAnimationFrame` for rendering; throttle overlay redraws; use `willReadFrequently` only on the scratch context for flood fill.
- Flood fill uses an iterative scanline algorithm (no recursion).

## 10. Testing

- **Unit (Node)**: flood fill, magic-byte detection, color conversions, history memory accounting, coordinate transforms.
- **Manual/browser matrix**: Chrome, Firefox, Safari (no File System Access fallback), mobile Safari/Chrome touch & pen.
- **File cases**: PNG with alpha, progressive JPEG, EXIF-rotated JPEG, animated GIF, WebP, SVG, corrupt file, renamed non-image, oversized image.
- **A11y**: keyboard-only walkthrough, screen-reader labels (see `a11y-debugging` workflow).

## 11. Milestones

1. **Scaffold** — folder, HTML shell, CSP, styling, registration in apps list. Blank canvas + brush + eraser + color/size.
2. **File I/O** — open via picker/drag-drop/paste with validation; export PNG/JPEG/WebP; unsaved-changes guard.
3. **Core tools** — shapes, fill, eyedropper, text, zoom/pan, undo/redo.
4. **Layers & selection** — layer panel, opacity/blend, rect select/move, crop/resize/rotate, optional project format.
5. **Polish** — touch/pen pressure, shortcuts, responsive UI, a11y pass, autosave, `llms.txt`/sitemap, tests.

## 12. Acceptance Criteria

- User can draw with mouse, touch, and pen, and undo/redo every action.
- Opening a valid PNG/JPEG/WebP/GIF/BMP/SVG displays it correctly (orientation, transparency) and it can be edited and re-exported.
- Invalid or oversized files produce a clear error and never crash the app.
- Exported PNG preserves transparency; JPEG export flattens correctly.
- No CSP violations or console errors; no network requests made.

## 13. Open Questions

- Should layers be in v1, or ship single-layer first?
- Is a project file format (`.paint.json`) wanted, or only flat image export?
- Any maximum canvas size preference for low-memory mobile devices?
