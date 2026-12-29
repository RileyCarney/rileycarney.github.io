# Tutorial Implementation Plan — Paint

## Application Summary

Paint (`apps/paint/`) is a zero-dependency client-side layered raster drawing and image editor supporting PNG, JPEG, WebP, GIF, BMP, AVIF, SVG, and ICO files plus a lossless `.paint.json` project format. It enforces strict CSP (`connect-src 'none'`), a 4K pixel-area cap (`3840×2160`), decompression-bomb protection, a 200 MB memory-budgeted undo/redo stack, and optional IndexedDB autosave recovery.

## Mascot Presentation: Professor Ri

Whenever Paint is focused, Ri leaps onto the windowpane with both arms draped over the frame. Clicking Ri opens Professor Ri wearing glasses and a mortarboard teacher cap beside a slate blackboard radiating chalk text explaining each subsystem of the raster editor.

## Application Pieces

### Piece 1: Document Model, Layers & Compositor

#### Summary

`canvas-engine.js` implements the document model, layer stack (add, duplicate, reorder, rename, hide/show, lock, opacity, blend modes, merge down), compositing pipeline, and pure geometry/color helpers.

#### Professor Ri's Blackboard Lesson

Professor Ri adjusts his glasses and stacks three chalk rectangles: non-destructive layers keep strokes separate until compositing time. By blending bottom-to-top using each layer's opacity and blend mode, you can hide or reorder artwork without erasing pixels underneath!

```text
[Layer 1 (Bottom)] --+
[Layer 2 (Middle)] --+--> [Composite Stack (opacity + blendMode)] -> [Viewport]
[Layer 3 (Top)]    --+
```

#### Software Company Infrastructure & Architecture Examples

- **Adobe Photoshop**: Built modern digital imaging around ordered raster layer stacks with per-layer opacity, locks, and Porter-Duff/blend compositing.
- **Figma / Canva**: Maintain scene-graph layer trees rendered into composited viewport tiles so reordering and visibility toggles stay instantaneous.
- **Procreate**: Isolates drawing layers in offscreen GPU textures and merges them during final display composition and export.

### Piece 2: Drawing Tools & Iterative Scanline Flood Fill

#### Summary

`tools.js` implements Brush (pressure & hardness), Eraser, Line, Rectangle, Ellipse, iterative scanline Fill bucket, Eyedropper, Text, Rectangular Select, Move, Hand, and Zoom previews/commits.

#### Professor Ri's Blackboard Lesson

Professor Ri writes `No Recursion = No Stack Overflow` in yellow chalk: a recursive flood fill crashes on a 4K canvas! An iterative scanline fill sweeps horizontal spans on a typed array stack so filling millions of pixels stays fast and safe.

```text
[Pointer Stroke] -> [Brush Stamp Interpolation] -> [Active Layer Canvas]
[Bucket Click]   -> [Iterative Scanline Queue]  -> [Contiguous Span Fill]
```

#### Software Company Infrastructure & Architecture Examples

- **Photopea**: Uses browser-native typed pixel buffers and iterative scanline algorithms to run desktop-class editing tools in pure client-side code.
- **Krita**: Interpolates dab spacing along pointer vectors with pressure curves so rapid mouse or stylus strokes stay smooth with no gaps.
- **Excalidraw / tldraw**: Separate live tool preview rendering from committed document mutations so dragging shapes feels crisp at 60+ fps.

### Piece 3: Dirty-Rect Undo/Redo & Memory-Budget Eviction

#### Summary

`history.js` tracks both dirty-rectangle pixel patches and structural layer operations, automatically evicting oldest entries when cumulative snapshots exceed the 200 MB memory budget.

#### Professor Ri's Blackboard Lesson

Professor Ri circles a tiny square inside a big frame: saving the entire 4K canvas after a single pencil dot wastes ~33 MB! Recording only the changed bounding box (`dirtyRect`) lets you store dozens of undo steps inside the same 200 MB RAM budget.

```text
[Stroke End] -> [Compute Dirty Rect (x,y,w,h)] -> [Store Before/After Patch]
                                                        |
                  [Evict Oldest if totalBytes > 200MB] <+
```

#### Software Company Infrastructure & Architecture Examples

- **GIMP / Krita**: Use tiled or dirty-rectangle undo snapshots so small brush edits consume kilobytes rather than full-canvas megabytes.
- **Adobe Photoshop**: Caps history states and swaps older snapshots under explicit memory budgets to keep long editing sessions stable.
- **Blender**: Combines compact structural diffs with bounded undo memory limits to balance history depth against RAM usage.

### Piece 4: Hardened File I/O, Magic-Byte Checks & `.paint.json`

#### Summary

`file-io.js`, `ui.js`, and `app.js` validate incoming files via magic bytes (not extensions alone), enforce the 4K area cap (`8,294,400 px`) and decompression-bomb guards, export PNG/JPEG/WebP, serialize layered `.paint.json` projects, and manage optional IndexedDB autosave recovery.

#### Professor Ri's Blackboard Lesson

Professor Ri taps his chalk stick on the security guard box: renaming a malicious file to `.png` doesn't change its bytes! Checking magic-byte headers and capping pixel area before decoding stops decompression bombs from exhausting browser memory.

```text
[Open / Drop / Paste] -> [Magic-Byte Check] -> [4K Area Cap Guard] -> [Decode]
[Save Project]        -> [Layered .paint.json] / [PNG | JPEG | WebP Export]
```

#### Software Company Infrastructure & Architecture Examples

- **Cloudflare Images**: Validates container magic bytes and maximum pixel dimensions before invoking image decoders at edge workers.
- **GitHub / Discord**: Enforce decompression-bomb dimension limits across user-uploaded avatars and attachments to defend backend and client decoders.
- **Figma**: Uses a structured versioned project format alongside raster export pipelines so editable layers survive round-trips losslessly.

## Interactive Tutorial Implementation Checklist

- [x] Create `apps/paint/tutorialimplementationplan.md`.
- [x] Connect Professor Ri perch & click-to-tutorial modal for `paint`.
- [ ] Add optional highlights on the tool rail, layer stack panel, and `.paint.json` export menu.
- [ ] Verify all 4 pieces display cleanly in Professor Ri's blackboard modal.
