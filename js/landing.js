/* ============================================================
   carn.si — Landing Page Controller
   1. All-white monochrome rendering of assets/LogoReduced.jpg
   2. Two-stage 1D -> 2D Hilbert Curve animation:
      Stage 1: Draw the entire 1D straight line left-to-right
      Stage 2: Continuously fold the entire line through Hilbert
               orders H_0 -> H_1 -> ... -> H_10 into "carn.si"
               (exact vertex morphing for H_0..H_7 + exact
               self-similar fractal doubling for H_7..H_10,
               2,097,152 vertices at 60 fps)
   3. Interactive scrubbing dot, live transformation equation,
      and clickable 1D / 2D endpoint controls
   ============================================================ */

(function () {
  'use strict';

  const WORDMARK = 'carn.si';
  const TILE_ORDER = 10;                 // Final order: each tile is 2^10 = 1024 x 1024
  const POLY_ORDER = 7;                  // Exact vertex table order for H_0..H_7 (128 x 128 per tile)
  const POLY_N = 1 << POLY_ORDER;        // 128
  const TILES_X = 2;                     // 2 chained tiles => 2:1 continuous Hilbert curve
  const GRID_W = POLY_N * TILES_X;       // 256 (H_7 exact polyline grid)
  const GRID_H = POLY_N;                 // 128
  const TILE_CELLS = POLY_N * POLY_N;    // 16384
  const TOTAL_POINTS = GRID_W * GRID_H;  // 32768

  // Fractal doubling seed for H_7..H_10 (exact self-similarity of M_k(alpha))
  const FRACTAL_BASE_ORDER = 5;          // Seed morphs H_5 -> H_6 (4,096 verts)
  const FRACTAL_TILE_SIZE = 1024;        // Exact power-of-2 tile buffer (zero moire)

  // Timing constants (ms)
  const DRAW_DURATION_MS = 636;
  const HOLD_DURATION_MS = 134;
  const MORPH_DURATION_MS = 2182;
  const TRANSITION_FULL_MS = 1000;
  const MIN_TRANSITION_MS = 194;
  const SLOW_2D_TRANSITION_SCALE = 4.0;

  const logoSource = document.getElementById('logo-source');
  const logoCanvas = document.getElementById('logo-bg-canvas');
  const hilbertCanvas = document.getElementById('hilbert-canvas');
  const brandLink = document.getElementById('brand-link');
  const landingNav = document.getElementById('primary-nav');
  const telemetry = document.getElementById('hilbert-telemetry');
  const telemetryTrack = document.getElementById('telemetry-track');
  const telemetryFill = document.getElementById('telemetry-fill');
  const telemetryHead = document.getElementById('telemetry-head');
  const telemetryCoords = document.getElementById('telemetry-coords');
  const btn1D = document.getElementById('btn-1d');
  const btn2D = document.getElementById('btn-2d');
  const enterAppsBtn = document.getElementById('enter-apps-btn');
  const discordLink = document.getElementById('discord-link');

  if (!hilbertCanvas) return;

  const prefersReducedMotion = window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isFileProtocol = window.location.protocol === 'file:';
  const mobileMediaQuery = window.matchMedia ? window.matchMedia('(max-width: 640px)') : null;

  function isMobileView() {
    if (mobileMediaQuery) return mobileMediaQuery.matches;
    return window.innerWidth <= 640;
  }

  function getEnterHref() {
    if (isMobileView()) {
      return isFileProtocol ? 'apps/index.html' : 'apps/';
    }
    return isFileProtocol ? 'start-up/index.html' : 'start-up/';
  }

  function syncEnterLink() {
    if (enterAppsBtn) {
      enterAppsBtn.setAttribute('href', getEnterHref());
    }
  }

  function clamp01(v) {
    return v < 0 ? 0 : (v > 1 ? 1 : v);
  }

  function smoothstep(edge0, edge1, x) {
    const t = clamp01((x - edge0) / (edge1 - edge0));
    return t * t * (3 - 2 * t);
  }

  function easeOutCubic(t) {
    const inv = 1 - clamp01(t);
    return 1 - inv * inv * inv;
  }

  function easeInOutCubic(t) {
    const x = clamp01(t);
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  }

  function easeInOutSine(t) {
    return 0.5 * (1 - Math.cos(Math.PI * clamp01(t)));
  }

  /* ------------------------------------------------------------
     1. ALL-WHITE MONOCHROME BACKGROUND FROM LogoReduced.jpg
     ------------------------------------------------------------ */
  let processedLogoCanvas = null;

  function buildWhiteLogoOffscreen(img) {
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    if (!w || !h) return null;
    const off = document.createElement('canvas');

    off.width = w;
    off.height = h;

    const ctx = off.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, w, h);

    let imgData;
    try { imgData = ctx.getImageData(0, 0, w, h); } 
    catch (err) { return null; }

    const data = imgData.data;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const radius = Math.min(w, h) * 0.493;
    const bgR = 251;
    const bgG = 245;
    const bgB = 249;

    for (let y = 0; y < h; y++) {

      const dy = y - cy;

      for (let x = 0; x < w; x++) {
        const dx = x - cx;
        const rNorm = Math.hypot(dx, dy) / radius;
        const idx = (y * w + x) * 4;

        if (rNorm > 1.0) {
          data[idx] = 255;
          data[idx + 1] = 255;
          data[idx + 2] = 255;
          data[idx + 3] = 0;
          continue;
        }

        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        const dr = r - bgR;
        const dg = g - bgG;
        const db = b - bgB;
        const colorDist = Math.sqrt(dr * dr + dg * dg + db * db);
        const sat = Math.max(r, g, b) - Math.min(r, g, b);
        const fromDist = smoothstep(9, 78, colorDist);
        const fromSat = smoothstep(9, 44, sat) * 0.92;

        let alpha = Math.max(fromDist, fromSat);

        const outerFade = 1 - smoothstep(0.90, 0.95, rNorm);
        alpha = alpha * outerFade;

        data[idx] = 255;
        data[idx + 1] = 255;
        data[idx + 2] = 255;
        data[idx + 3] = Math.round(clamp01(alpha) * 255);
      }
    }

    ctx.putImageData(imgData, 0, 0);
    return off;
  }

  function renderLogoBackground() {
    if (!logoCanvas || !processedLogoCanvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    logoCanvas.width = Math.round(vw * dpr);
    logoCanvas.height = Math.round(vh * dpr);

    const ctx = logoCanvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, vw, vh);

    const size = Math.min(vw * 0.76, vh * 0.76, 660);
    const drawX = (vw - size) * 0.5;
    const drawY = (vh - size) * 0.5;

    ctx.save();
    ctx.globalAlpha = 0.2;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(processedLogoCanvas, drawX, drawY, size, size);
    ctx.restore();
  }

  function initLogoBackground() {
    if (!logoSource || !logoCanvas) return;

    function onReady() {
      const processed = buildWhiteLogoOffscreen(logoSource);
      if (processed) {
        processedLogoCanvas = processed;
        renderLogoBackground();
        logoSource.classList.add('is-replaced');
      }
    }

    if (logoSource.complete && logoSource.naturalWidth > 0) {
      onReady();
    } else {
      logoSource.addEventListener('load', onReady, { once: true });
    }
  }

  /* ------------------------------------------------------------
     2. MULTI-ORDER HILBERT CURVE TABLES
     - Exact 32,768-pt polyline tables for H_0..H_7 (for tracking
       "carn.si" ink segments traveling along the folding 1D line)
     - Compact native-vertex background morph tables for H_0..H_6
     - Normalized 4,096-pt fractal seed (H_5 -> H_6) doubled via
       exact Hilbert self-similarity up to H_10 (2,097,152 pts)
     ------------------------------------------------------------ */
  function d2xy(n, d) {
    let x = 0;
    let y = 0;
    let t = d;
    for (let s = 1; s < n; s <<= 1) {
      const rx = 1 & (t >> 1);
      const ry = 1 & (t ^ rx);
      if (ry === 0) {
        if (rx === 1) {
          x = s - 1 - x;
          y = s - 1 - y;
        }
        const tmp = x;
        x = y;
        y = tmp;
      }
      x += s * rx;
      y += s * ry;
      t >>= 2;
    }
    return [x, y];
  }

  // orderX[k], orderY[k] store continuous grid coordinates in [0, 256] x [0, 128] for k = 0..7
  const orderX = new Array(POLY_ORDER + 1);
  const orderY = new Array(POLY_ORDER + 1);

  // Order 0: pure 1D straight horizontal line centered vertically on the stage
  orderX[0] = new Float32Array(TOTAL_POINTS);
  orderY[0] = new Float32Array(TOTAL_POINTS);
  for (let d = 0; d < TOTAL_POINTS; d++) {
    orderX[0][d] = 0.5 + (d / (TOTAL_POINTS - 1)) * (GRID_W - 1);
    orderY[0][d] = GRID_H * 0.5;
  }

  // Keep per-order single-tile vertex arrays for compact Pass 1 & fractal seed
  const singleTileX = new Array(POLY_ORDER + 1);
  const singleTileY = new Array(POLY_ORDER + 1);

  for (let k = 1; k <= POLY_ORDER; k++) {
    const n = 1 << k;
    const verts = n * n;
    const scale = POLY_N / n;

    const vx = new Float32Array(verts);
    const vy = new Float32Array(verts);
    for (let v = 0; v < verts; v++) {
      const [lx, ly] = d2xy(n, v);
      vx[v] = (lx + 0.5) * scale;
      vy[v] = (ly + 0.5) * scale;
    }
    singleTileX[k] = vx;
    singleTileY[k] = vy;

    const xs = new Float32Array(TOTAL_POINTS);
    const ys = new Float32Array(TOTAL_POINTS);

    for (let tileIdx = 0; tileIdx < TILES_X; tileIdx++) {
      const xOffset = tileIdx * POLY_N;
      const baseD = tileIdx * TILE_CELLS;

      if (verts === TILE_CELLS) {
        for (let localD = 0; localD < TILE_CELLS; localD++) {
          xs[baseD + localD] = xOffset + vx[localD];
          ys[baseD + localD] = vy[localD];
        }
      } else {
        const denom = TILE_CELLS - 1;
        const maxVert = verts - 1;
        for (let localD = 0; localD < TILE_CELLS; localD++) {
          const u = (localD / denom) * maxVert;
          const v0 = Math.floor(u);
          const v1 = v0 < maxVert ? v0 + 1 : maxVert;
          const frac = u - v0;
          xs[baseD + localD] = xOffset + vx[v0] + (vx[v1] - vx[v0]) * frac;
          ys[baseD + localD] = vy[v0] + (vy[v1] - vy[v0]) * frac;
        }
      }
    }

    orderX[k] = xs;
    orderY[k] = ys;
  }

  // Compact native-vertex pairs for fast Pass 1 stroking on k = 0..5 (8..8192 pts instead of 32k)
  const bgMorphA_X = new Array(POLY_ORDER - 1);
  const bgMorphA_Y = new Array(POLY_ORDER - 1);
  const bgMorphB_X = new Array(POLY_ORDER - 1);
  const bgMorphB_Y = new Array(POLY_ORDER - 1);

  for (let k = 0; k < POLY_ORDER - 1; k++) {
    const nNext = 1 << (k + 1);
    const tileVerts = nNext * nNext;
    const totalVerts = tileVerts * TILES_X;
    const ax = new Float32Array(totalVerts);
    const ay = new Float32Array(totalVerts);
    const bx = new Float32Array(totalVerts);
    const by = new Float32Array(totalVerts);

    const vxNext = singleTileX[k + 1];
    const vyNext = singleTileY[k + 1];

    if (k === 0) {
      for (let tileIdx = 0; tileIdx < TILES_X; tileIdx++) {
        const xOff = tileIdx * POLY_N;
        const base = tileIdx * tileVerts;
        for (let v = 0; v < tileVerts; v++) {
          const globalV = base + v;
          ax[globalV] = 0.5 + (globalV / (totalVerts - 1)) * (GRID_W - 1);
          ay[globalV] = GRID_H * 0.5;
          bx[globalV] = xOff + vxNext[v];
          by[globalV] = vyNext[v];
        }
      }
    } else {
      const vxPrev = singleTileX[k];
      const vyPrev = singleTileY[k];
      const maxPrev = vxPrev.length - 1;
      const denomNext = tileVerts - 1;
      for (let tileIdx = 0; tileIdx < TILES_X; tileIdx++) {
        const xOff = tileIdx * POLY_N;
        const base = tileIdx * tileVerts;
        for (let v = 0; v < tileVerts; v++) {
          const u = (v / denomNext) * maxPrev;
          const p0 = Math.floor(u);
          const p1 = p0 < maxPrev ? p0 + 1 : maxPrev;
          const frac = u - p0;
          ax[base + v] = xOff + vxPrev[p0] + (vxPrev[p1] - vxPrev[p0]) * frac;
          ay[base + v] = vyPrev[p0] + (vyPrev[p1] - vyPrev[p0]) * frac;
          bx[base + v] = xOff + vxNext[v];
          by[base + v] = vyNext[v];
        }
      }
    }

    bgMorphA_X[k] = ax;
    bgMorphA_Y[k] = ay;
    bgMorphB_X[k] = bx;
    bgMorphB_Y[k] = by;
  }

  // Normalized [0, 1]^2 fractal seed for M_5(alpha) = (1 - alpha) * H_5 + alpha * H_6 (4,096 pts)
  const SEED_N0 = 1 << FRACTAL_BASE_ORDER;       // 32
  const SEED_N1 = 1 << (FRACTAL_BASE_ORDER + 1); // 64
  const SEED_VERTS = SEED_N1 * SEED_N1;          // 4096
  const seedX0 = new Float32Array(SEED_VERTS);
  const seedY0 = new Float32Array(SEED_VERTS);
  const seedX1 = new Float32Array(SEED_VERTS);
  const seedY1 = new Float32Array(SEED_VERTS);

  {
    const vx5 = singleTileX[FRACTAL_BASE_ORDER];
    const vy5 = singleTileY[FRACTAL_BASE_ORDER];
    const vx6 = singleTileX[FRACTAL_BASE_ORDER + 1];
    const vy6 = singleTileY[FRACTAL_BASE_ORDER + 1];
    const invN = 1 / POLY_N;
    const max5 = vx5.length - 1;
    const denom6 = SEED_VERTS - 1;

    for (let v = 0; v < SEED_VERTS; v++) {
      const u = (v / denom6) * max5;
      const p0 = Math.floor(u);
      const p1 = p0 < max5 ? p0 + 1 : max5;
      const frac = u - p0;
      seedX0[v] = (vx5[p0] + (vx5[p1] - vx5[p0]) * frac) * invN;
      seedY0[v] = (vy5[p0] + (vy5[p1] - vy5[p0]) * frac) * invN;
      seedX1[v] = vx6[v] * invN;
      seedY1[v] = vy6[v] * invN;
    }
  }

  // Order-7 integer cell indices for H_0..H_7 text mask lookup
  const hilbertX = new Uint16Array(TOTAL_POINTS);
  const hilbertY = new Uint16Array(TOTAL_POINTS);
  for (let d = 0; d < TOTAL_POINTS; d++) {
    hilbertX[d] = Math.floor(orderX[POLY_ORDER][d]);
    hilbertY[d] = Math.floor(orderY[POLY_ORDER][d]);
  }

  /* ------------------------------------------------------------
     3. RASTERIZE "carn.si" TEXT MASKS (H_7 GRID + HI-RES VECTOR)
     Text stays anchored to #brand-link while the Hilbert curve
     expands to cover the full viewport with square cells.
     ------------------------------------------------------------ */
  const WORDMARK_FONT_FAMILY = '"JetBrains Mono", ui-monospace, Menlo, Consolas, monospace';

  let textMask = null;
  let wordmarkClipPath = null; // Path2D clip mask in CSS space for H_7..H_10 handoff
  let wordmarkClipRects = [];  // Fallback rect list if Path2D is unavailable
  let inkRuns = [];            // Contiguous [startPointIdx, endPointIdx] runs inside "carn.si"

  function measureWordmarkFontSize(targetCtx, width, height) {
    let fontSize = 34 * (width / 128);
    const targetWidth = width * 0.87;
    targetCtx.font = `700 ${fontSize.toFixed(2)}px ${WORDMARK_FONT_FAMILY}`;
    const measured = targetCtx.measureText(WORDMARK).width;
    if (measured > 0) {
      fontSize = fontSize * (targetWidth / measured);
      fontSize = Math.min(fontSize, height * 0.72);
    }
    return fontSize;
  }

  function buildTextMask() {
    if (!cellSize || !textFontSize) return null;

    const maskCanvas = document.createElement('canvas');
    maskCanvas.width = GRID_W;
    maskCanvas.height = GRID_H;
    const mctx = maskCanvas.getContext('2d', { willReadFrequently: true });

    mctx.setTransform(1, 0, 0, 1, 0, 0);
    mctx.clearRect(0, 0, GRID_W, GRID_H);

    // Map viewport CSS coordinates into curve-grid coordinates [0, GRID_W] x [0, GRID_H]
    const invCell = 1 / cellSize;
    if (!isPortrait) {
      mctx.setTransform(invCell, 0, 0, invCell, -curveX * invCell, -curveY * invCell);
    } else {
      // Inverse of: px = curveX + (GRID_H - gy) * cellSize, py = curveY + gx * cellSize
      mctx.setTransform(0, -invCell, invCell, 0, -curveY * invCell, GRID_H + curveX * invCell);
    }

    mctx.fillStyle = '#ffffff';
    mctx.textAlign = 'center';
    mctx.textBaseline = 'middle';
    mctx.font = `700 ${textFontSize.toFixed(2)}px ${WORDMARK_FONT_FAMILY}`;
    mctx.fillText(WORDMARK, textCenterX, textCenterY);

    mctx.setTransform(1, 0, 0, 1, 0, 0);
    const imgData = mctx.getImageData(0, 0, GRID_W, GRID_H);
    const pixels = imgData.data;
    const mask = new Uint8Array(TOTAL_POINTS);

    // Build exact binary cell mask and merged horizontal clip rects for H_7..H_10
    const clipRects = [];
    const clipPath = typeof Path2D !== 'undefined' ? new Path2D() : null;

    for (let gy = 0; gy < GRID_H; gy++) {
      let runStartX = -1;
      for (let gx = 0; gx <= GRID_W; gx++) {
        const active = gx < GRID_W && pixels[(gy * GRID_W + gx) * 4 + 3] >= 92;
        if (active && runStartX === -1) {
          runStartX = gx;
        } else if (!active && runStartX !== -1) {
          const rx = !isPortrait
            ? curveX + runStartX * cellSize
            : curveX + (GRID_H - gy - 1) * cellSize;
          const ry = !isPortrait
            ? curveY + gy * cellSize
            : curveY + runStartX * cellSize;
          const rw = !isPortrait ? (gx - runStartX) * cellSize : cellSize;
          const rh = !isPortrait ? cellSize : (gx - runStartX) * cellSize;
          clipRects.push([rx, ry, rw, rh]);
          if (clipPath) clipPath.rect(rx, ry, rw, rh);
          runStartX = -1;
        }
      }
    }
    wordmarkClipRects = clipRects;
    wordmarkClipPath = clipPath;

    for (let d = 0; d < TOTAL_POINTS; d++) {
      const gx = hilbertX[d];
      const gy = hilbertY[d];
      mask[d] = pixels[(gy * GRID_W + gx) * 4 + 3] >= 92 ? 1 : 0;
    }

    // Group contiguous masked cells into runs so boundary stubs can retract smoothly into H_7
    const runs = [];
    let runStart = -1;
    for (let i = 0; i < TOTAL_POINTS; i++) {
      if (mask[i] === 1 && runStart === -1) {
        runStart = i;
      } else if (mask[i] === 0 && runStart !== -1) {
        runs.push([runStart, i - 1]);
        runStart = -1;
      }
    }
    if (runStart !== -1) {
      runs.push([runStart, TOTAL_POINTS - 1]);
    }
    inkRuns = runs;

    return mask;
  }

  /* ------------------------------------------------------------
     4. FRACTAL DOUBLING ENGINE (H_6..H_10 UP TO 2,097,152 PTS)
     Uses exact Hilbert self-similarity:
       M_{m+1}(alpha) = Q0(M_m) U Q1(M_m) U Q2(M_m) U Q3(M_m) + 3 connectors
     Power-of-2 buffers (128 -> 256 -> 512 -> 1024) eliminate moire.
     ------------------------------------------------------------ */
  const fractalBufs = {}; // Lazy map size -> { canvas, ctx }

  function getFractalBuf(key, size) {
    let entry = fractalBufs[key];
    if (!entry) {
      const c = document.createElement('canvas');
      c.width = size;
      c.height = size;
      entry = { canvas: c, ctx: c.getContext('2d') };
      fractalBufs[key] = entry;
    }
    return entry;
  }

  function stampQuadDoubling(srcCanvas, dstEntry, srcSize, dstSize, srcInset, lineWidthPx) {
    const dctx = dstEntry.ctx;
    const Q = dstSize * 0.5;
    const scale = Q / srcSize;
    const qInset = srcInset * scale;

    dctx.setTransform(1, 0, 0, 1, 0, 0);
    dctx.clearRect(0, 0, dstSize, dstSize);
    dctx.imageSmoothingEnabled = scale !== 1;
    if (scale !== 1) dctx.imageSmoothingQuality = 'low';

    // Q0 (top-left): transpose (x, y) -> (y, x)
    dctx.setTransform(0, scale, scale, 0, 0, 0);
    dctx.drawImage(srcCanvas, 0, 0);

    // Q1 (bottom-left): translate (0, Q)
    dctx.setTransform(scale, 0, 0, scale, 0, Q);
    dctx.drawImage(srcCanvas, 0, 0);

    // Q2 (bottom-right): translate (Q, Q)
    dctx.setTransform(scale, 0, 0, scale, Q, Q);
    dctx.drawImage(srcCanvas, 0, 0);

    // Q3 (top-right): (x, y) -> (2Q - y, Q - x)
    dctx.setTransform(0, -scale, -scale, 0, dstSize, Q);
    dctx.drawImage(srcCanvas, 0, 0);

    // 3 exact inter-quadrant connectors
    dctx.setTransform(1, 0, 0, 1, 0, 0);
    dctx.strokeStyle = '#ffffff';
    dctx.lineWidth = lineWidthPx;
    dctx.lineCap = 'square';
    dctx.beginPath();
    // Q0 end -> Q1 start
    dctx.moveTo(qInset, Q - qInset);
    dctx.lineTo(qInset, Q + qInset);
    // Q1 end -> Q2 start
    dctx.moveTo(Q - qInset, Q + qInset);
    dctx.lineTo(Q + qInset, Q + qInset);
    // Q2 end -> Q3 start
    dctx.moveTo(dstSize - qInset, Q + qInset);
    dctx.lineTo(dstSize - qInset, Q - qInset);
    dctx.stroke();

    return qInset;
  }

  /**
   * Renders one tile of M_k(alpha) = (1 - alpha) * H_k + alpha * H_{k+1}
   * onto a FRACTAL_TILE_SIZE x FRACTAL_TILE_SIZE (1024x1024) canvas.
   * Supports k in {6, 7, 8, 9}.
   */
  function renderFractalTile(k, alpha, tileLineWidthPx) {
    const depth = k - FRACTAL_BASE_ORDER; // 1 for k=6, 2 for k=7, 3 for k=8, 4 for k=9
    const downsampleFinal = depth > 3;    // k=9 starts at 128 (2 px/cell) and downsamples 2:1 on final step
    const upSteps = downsampleFinal ? 3 : depth;
    const seedSize = FRACTAL_TILE_SIZE >> upSteps; // 512 (k=6), 256 (k=7), 128 (k=8, k=9)
    const drawLineW = downsampleFinal ? tileLineWidthPx * 2 : tileLineWidthPx;

    const seedEntry = getFractalBuf(`s${seedSize}`, seedSize);
    const sctx = seedEntry.ctx;
    sctx.setTransform(1, 0, 0, 1, 0, 0);
    sctx.clearRect(0, 0, seedSize, seedSize);
    sctx.strokeStyle = '#ffffff';
    sctx.lineWidth = drawLineW;
    sctx.lineCap = 'square';
    sctx.lineJoin = 'miter';
    sctx.miterLimit = 2;

    sctx.beginPath();
    if (alpha <= 0) {
      sctx.moveTo(seedX0[0] * seedSize, seedY0[0] * seedSize);
      for (let i = 1; i < SEED_VERTS; i++) {
        sctx.lineTo(seedX0[i] * seedSize, seedY0[i] * seedSize);
      }
    } else if (alpha >= 1) {
      sctx.moveTo(seedX1[0] * seedSize, seedY1[0] * seedSize);
      for (let i = 1; i < SEED_VERTS; i++) {
        sctx.lineTo(seedX1[i] * seedSize, seedY1[i] * seedSize);
      }
    } else {
      sctx.moveTo(
        (seedX0[0] + (seedX1[0] - seedX0[0]) * alpha) * seedSize,
        (seedY0[0] + (seedY1[0] - seedY0[0]) * alpha) * seedSize
      );
      for (let i = 1; i < SEED_VERTS; i++) {
        sctx.lineTo(
          (seedX0[i] + (seedX1[i] - seedX0[i]) * alpha) * seedSize,
          (seedY0[i] + (seedY1[i] - seedY0[i]) * alpha) * seedSize
        );
      }
    }
    sctx.stroke();

    // Exact start-point inset in seed pixels: (1 - alpha) * (seedSize / 64) + alpha * (seedSize / 128)
    let curInset = (seedSize / (SEED_N0 * 2)) * (1 - 0.5 * alpha);
    let curSize = seedSize;
    let curCanvas = seedEntry.canvas;

    // 1:1 exact doubling steps up to FRACTAL_TILE_SIZE (1024)
    for (let step = 0; step < upSteps; step++) {
      const nextSize = curSize * 2;
      const dstEntry = getFractalBuf(`s${nextSize}`, nextSize);
      curInset = stampQuadDoubling(curCanvas, dstEntry, curSize, nextSize, curInset, drawLineW);
      curSize = nextSize;
      curCanvas = dstEntry.canvas;
    }

    // Final exact 2:1 box-filtered doubling step for k=9 (H_9 -> H_10, 1024x1024 cells)
    if (downsampleFinal) {
      const finalEntry = getFractalBuf('final1024', FRACTAL_TILE_SIZE);
      curInset = stampQuadDoubling(
        curCanvas,
        finalEntry,
        FRACTAL_TILE_SIZE,
        FRACTAL_TILE_SIZE,
        curInset,
        tileLineWidthPx
      );
      curCanvas = finalEntry.canvas;
    }

    return { canvas: curCanvas, inset: curInset };
  }

  /* ------------------------------------------------------------
     5. INTERACTIVE 1D -> 2D HILBERT MORPH RENDERER & STATE
     Full-viewport square-cell Hilbert curve with wordmark anchored
     to #brand-link's exact bounding rect on the page.
     ------------------------------------------------------------ */
  let canvasCssW = 0;
  let canvasCssH = 0;
  let dpr = 1;

  // Full-viewport square-cell cover geometry for the 2-tile Hilbert curve
  let isPortrait = false;
  let tileCss = 0;
  let curveX = 0;
  let curveY = 0;
  let curveW = 0;
  let curveH = 0;
  let cellSize = 0;

  // Stage 1 (1D straight line) geometry spanning the visible page width
  let line1DStartX = 0;
  let line1DWidth = 0;

  // Wordmark anchor geometry (matches #brand-link exactly)
  let textCenterX = 0;
  let textCenterY = 0;
  let textFontSize = 0;

  // Constant line style across the entire animation (no mid-animation adjustments)
  const BG_LINE_ALPHA = 0.11;
  let bgLineWidth = 1.15;
  let inkLineWidth = 2.6;

  // Preallocated coordinate buffers for 60fps zero-GC morphing (H_0..H_7)
  const pxBuf = new Float32Array(TOTAL_POINTS);
  const pyBuf = new Float32Array(TOTAL_POINTS);

  // Animation & interaction state
  let lineProgress = 0; // 0 -> 1: draws the entire 1D line first
  let morphT = 0;       // 0 -> 1: morphs 1D line (H_0) into 2D Hilbert curve (H_10)
  let mode = 'idle';    // 'intro-draw' | 'intro-hold' | 'intro-morph' | 'transition' | 'idle'
  let phaseStart = 0;
  let transFrom = 0;
  let transTo = 0;
  let transDuration = 0;
  let rafId = null;
  let hasRevealedNav = false;
  let introHoldRendered = false;

  // Drag state
  let isDragging = false;
  let activePointerId = null;
  let dragOffsetPx = 0;

  // Equation cache key so we avoid redundant DOM writes
  let lastEquationKey = '';

  const ctx = hilbertCanvas.getContext('2d');

  function resizeHilbertCanvas() {
    const rect = hilbertCanvas.getBoundingClientRect();
    canvasCssW = Math.max(280, Math.round(rect.width || window.innerWidth));
    canvasCssH = Math.max(240, Math.round(rect.height || window.innerHeight));
    dpr = Math.min(window.devicePixelRatio || 1, 2);

    hilbertCanvas.width = Math.round(canvasCssW * dpr);
    hilbertCanvas.height = Math.round(canvasCssH * dpr);

    // Full-viewport cover box with perfectly square Hilbert cells
    isPortrait = canvasCssH > canvasCssW;
    if (!isPortrait) {
      tileCss = Math.max(canvasCssW * 0.5, canvasCssH);
      curveW = tileCss * 2;
      curveH = tileCss;
    } else {
      tileCss = Math.max(canvasCssW, canvasCssH * 0.5);
      curveW = tileCss;
      curveH = tileCss * 2;
    }
    curveX = (canvasCssW - curveW) * 0.5;
    curveY = (canvasCssH - curveH) * 0.5;
    cellSize = tileCss / POLY_N;
    bgLineWidth = Math.max(0.45, Math.min(1.15, cellSize * 0.16));
    inkLineWidth = Math.max(0.65, Math.min(2.6, cellSize * 0.40));

    // Anchor "carn.si" to #brand-link's exact position and size on the page
    const anchorRect = brandLink
      ? brandLink.getBoundingClientRect()
      : {
          left: (canvasCssW - Math.min(canvasCssW * 0.92, 880)) * 0.5,
          top: canvasCssH * 0.2,
          width: Math.min(canvasCssW * 0.92, 880),
          height: Math.min(canvasCssW * 0.92, 880) * 0.5
        };

    const textPadX = anchorRect.width * 0.03;
    const textPadY = anchorRect.height * 0.06;
    const textDrawW = Math.max(1, anchorRect.width - textPadX * 2);
    const textDrawH = Math.max(1, anchorRect.height - textPadY * 2);

    textCenterX = anchorRect.left + textPadX + textDrawW * 0.5;
    textCenterY = anchorRect.top + textPadY + textDrawH * 0.52;
    textFontSize = measureWordmarkFontSize(ctx, textDrawW, textDrawH);

    // Stage 1 straight line spans the full visible page width through the wordmark's vertical center
    const pad1D = Math.max(12, canvasCssW * 0.015);
    line1DStartX = pad1D;
    line1DWidth = Math.max(100, canvasCssW - pad1D * 2);

    textMask = buildTextMask();

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    renderFrame();
  }

  function computeInterpolatedPoints(maxIdx, scaled) {
    const denom = TOTAL_POINTS - 1;

    if (scaled <= 0) {
      for (let i = 0; i <= maxIdx; i++) {
        pxBuf[i] = line1DStartX + (i / denom) * line1DWidth;
        pyBuf[i] = textCenterY;
      }
      return;
    }

    if (scaled >= POLY_ORDER) {
      const xs = orderX[POLY_ORDER];
      const ys = orderY[POLY_ORDER];
      if (!isPortrait) {
        for (let i = 0; i <= maxIdx; i++) {
          pxBuf[i] = curveX + xs[i] * cellSize;
          pyBuf[i] = curveY + ys[i] * cellSize;
        }
      } else {
        for (let i = 0; i <= maxIdx; i++) {
          pxBuf[i] = curveX + (GRID_H - ys[i]) * cellSize;
          pyBuf[i] = curveY + xs[i] * cellSize;
        }
      }
      return;
    }

    const k = Math.min(POLY_ORDER - 1, Math.floor(scaled));
    const alpha = scaled - k;

    if (k === 0) {
      const xB = orderX[1];
      const yB = orderY[1];
      if (!isPortrait) {
        for (let i = 0; i <= maxIdx; i++) {
          const x0 = line1DStartX + (i / denom) * line1DWidth;
          const x1 = curveX + xB[i] * cellSize;
          const y1 = curveY + yB[i] * cellSize;
          pxBuf[i] = x0 + (x1 - x0) * alpha;
          pyBuf[i] = textCenterY + (y1 - textCenterY) * alpha;
        }
      } else {
        for (let i = 0; i <= maxIdx; i++) {
          const x0 = line1DStartX + (i / denom) * line1DWidth;
          const x1 = curveX + (GRID_H - yB[i]) * cellSize;
          const y1 = curveY + xB[i] * cellSize;
          pxBuf[i] = x0 + (x1 - x0) * alpha;
          pyBuf[i] = textCenterY + (y1 - textCenterY) * alpha;
        }
      }
      return;
    }

    const xA = orderX[k];
    const yA = orderY[k];
    const xB = orderX[k + 1];
    const yB = orderY[k + 1];

    if (!isPortrait) {
      for (let i = 0; i <= maxIdx; i++) {
        const gx = xA[i] + (xB[i] - xA[i]) * alpha;
        const gy = yA[i] + (yB[i] - yA[i]) * alpha;
        pxBuf[i] = curveX + gx * cellSize;
        pyBuf[i] = curveY + gy * cellSize;
      }
    } else {
      for (let i = 0; i <= maxIdx; i++) {
        const gx = xA[i] + (xB[i] - xA[i]) * alpha;
        const gy = yA[i] + (yB[i] - yA[i]) * alpha;
        pxBuf[i] = curveX + (GRID_H - gy) * cellSize;
        pyBuf[i] = curveY + gx * cellSize;
      }
    }
  }

  function buildInkPath(maxIdx, scaled) {
    ctx.beginPath();
    let hasAny = false;
    const retract = scaled > POLY_ORDER - 1 ? clamp01(scaled - (POLY_ORDER - 1)) : 0;
    const f = retract > 0 ? retract * Math.min(0.95, 0.5 + 0.5 * (inkLineWidth / cellSize)) : 0;

    for (let r = 0; r < inkRuns.length; r++) {
      const s = inkRuns[r][0];
      const e = inkRuns[r][1];
      const enterIdx = s > 0 ? s - 1 : 0;
      if (enterIdx >= maxIdx) break;

      const end = Math.min(e, maxIdx);
      if (s > 0) {
        if (f > 0) {
          const sx = pxBuf[s - 1] + (pxBuf[s] - pxBuf[s - 1]) * f;
          const sy = pyBuf[s - 1] + (pyBuf[s] - pyBuf[s - 1]) * f;
          ctx.moveTo(sx, sy);
        } else {
          ctx.moveTo(pxBuf[s - 1], pyBuf[s - 1]);
        }
        ctx.lineTo(pxBuf[s], pyBuf[s]);
      } else {
        ctx.moveTo(pxBuf[0], pyBuf[0]);
      }

      for (let i = s + 1; i <= end; i++) {
        ctx.lineTo(pxBuf[i], pyBuf[i]);
      }

      if (end === e && e + 1 <= maxIdx) {
        if (f > 0) {
          const ex = pxBuf[e + 1] + (pxBuf[e] - pxBuf[e + 1]) * f;
          const ey = pyBuf[e + 1] + (pyBuf[e] - pyBuf[e + 1]) * f;
          ctx.lineTo(ex, ey);
        } else {
          ctx.lineTo(pxBuf[e + 1], pyBuf[e + 1]);
        }
      }
      hasAny = true;
    }
    return hasAny;
  }

  function drawChainedFractalTiles(targetCtx, tileResult, lineWidthCss) {
    targetCtx.save();
    targetCtx.imageSmoothingEnabled = true;
    targetCtx.imageSmoothingQuality = 'low';

    if (!isPortrait) {
      targetCtx.translate(curveX, curveY);
    } else {
      targetCtx.translate(curveX + curveW, curveY);
      targetCtx.rotate(Math.PI * 0.5);
    }

    targetCtx.drawImage(tileResult.canvas, 0, 0, tileCss, tileCss);
    targetCtx.drawImage(tileResult.canvas, tileCss, 0, tileCss, tileCss);

    // Exact top-center horizontal connector between Tile 0 and Tile 1
    const insetCss = (tileResult.inset / FRACTAL_TILE_SIZE) * tileCss;
    targetCtx.strokeStyle = '#ffffff';
    targetCtx.lineWidth = lineWidthCss;
    targetCtx.lineCap = 'square';
    targetCtx.beginPath();
    targetCtx.moveTo(tileCss - insetCss, insetCss);
    targetCtx.lineTo(tileCss + insetCss, insetCss);
    targetCtx.stroke();

    targetCtx.restore();
  }

  function renderHighOrderFrame(scaled) {
    // scaled is in (7, 10] -> k in {7, 8, 9}
    const k = scaled >= TILE_ORDER ? TILE_ORDER - 1 : Math.floor(scaled);
    const alpha = scaled >= TILE_ORDER ? 1 : (scaled - k);
    const cssPerTilePx = tileCss / FRACTAL_TILE_SIZE;

    // 1. Pass 1: Continuous full-viewport background Hilbert curve mesh (constant style)
    const bgTileW = bgLineWidth / cssPerTilePx;
    const bgTile = renderFractalTile(k, alpha, bgTileW);
    ctx.save();
    ctx.globalAlpha = BG_LINE_ALPHA;
    drawChainedFractalTiles(ctx, bgTile, bgLineWidth);
    ctx.restore();

    // 2. Pass 2: Luminous "carn.si" anchored at #brand-link (direct clip avoids offscreen compositing quirks)
    if (wordmarkClipPath || wordmarkClipRects.length > 0) {
      const inkTileW = inkLineWidth / cssPerTilePx;
      const inkTile = renderFractalTile(k, alpha, inkTileW);

      ctx.save();
      if (wordmarkClipPath) {
        ctx.clip(wordmarkClipPath);
      } else {
        ctx.beginPath();
        for (let r = 0; r < wordmarkClipRects.length; r++) {
          const rect = wordmarkClipRects[r];
          ctx.rect(rect[0], rect[1], rect[2], rect[3]);
        }
        ctx.clip();
      }
      drawChainedFractalTiles(ctx, inkTile, inkLineWidth);
      ctx.restore();
    }
  }

  function renderFrame() {
    if (!canvasCssW || !canvasCssH) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, canvasCssW, canvasCssH);

    if (!textMask) return;

    const lp = clamp01(lineProgress);
    const m = clamp01(morphT);
    const scaled = m * TILE_ORDER;

    // High-order exact fractal doubling regime: H_7 -> H_8 -> H_9 -> H_10 (up to 2,097,152 pts)
    if (lp >= 0.999 && scaled > POLY_ORDER) {
      renderHighOrderFrame(scaled);
      return;
    }

    // Polyline regime: Stage 1 (1D draw) and Stage 2a (H_0 -> H_7)
    const maxIdx = Math.min(TOTAL_POINTS - 1, Math.floor(lp * (TOTAL_POINTS - 1)));
    computeInterpolatedPoints(maxIdx, scaled);

    if (maxIdx < 1) return;

    // Pass 1: Continuous full-viewport 1D -> 2D Hilbert curve path (constant style)
    ctx.lineCap = 'square';
    ctx.lineJoin = 'miter';
    ctx.miterLimit = 2;

    if (scaled <= 0) {
      ctx.beginPath();
      ctx.moveTo(pxBuf[0], pyBuf[0]);
      ctx.lineTo(pxBuf[maxIdx], pyBuf[maxIdx]);
      ctx.strokeStyle = `rgba(255, 255, 255, ${BG_LINE_ALPHA})`;
      ctx.lineWidth = bgLineWidth;
      ctx.stroke();
    } else if (lp >= 0.999 && scaled >= POLY_ORDER - 1) {
      // H_6 -> H_7 background via fast fractal doubling (~1ms instead of 32k lineTo)
      const alpha6 = clamp01(scaled - (POLY_ORDER - 1));
      const cssPerTilePx = tileCss / FRACTAL_TILE_SIZE;
      const bgTileW = bgLineWidth / cssPerTilePx;
      const bgTile = renderFractalTile(POLY_ORDER - 1, alpha6, bgTileW);
      ctx.save();
      ctx.globalAlpha = BG_LINE_ALPHA;
      drawChainedFractalTiles(ctx, bgTile, bgLineWidth);
      ctx.restore();
    } else if (lp >= 0.999) {
      // H_0 -> H_6 background using compact native vertex arrays (8..8,192 verts)
      const k = Math.min(POLY_ORDER - 2, Math.floor(scaled));
      const alpha = scaled - k;
      const bx = bgMorphB_X[k];
      const by = bgMorphB_Y[k];
      const len = bx.length;

      ctx.beginPath();
      if (k === 0) {
        // Match orderX[1]'s per-tile parameterization so Pass 1 aligns with Pass 2
        const tileVerts = len / TILES_X;
        const step = (TILE_CELLS - 1) / (tileVerts - 1);
        const denom = TOTAL_POINTS - 1;
        for (let i = 0; i < len; i++) {
          const tileIdx = i < tileVerts ? 0 : 1;
          const d = tileIdx * TILE_CELLS + (i - tileIdx * tileVerts) * step;
          const x0 = line1DStartX + (d / denom) * line1DWidth;
          const x1 = !isPortrait ? (curveX + bx[i] * cellSize) : (curveX + (GRID_H - by[i]) * cellSize);
          const y1 = !isPortrait ? (curveY + by[i] * cellSize) : (curveY + bx[i] * cellSize);
          const px = x0 + (x1 - x0) * alpha;
          const py = textCenterY + (y1 - textCenterY) * alpha;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
      } else {
        const ax = bgMorphA_X[k];
        const ay = bgMorphA_Y[k];
        if (!isPortrait) {
          for (let i = 0; i < len; i++) {
            const px = curveX + (ax[i] + (bx[i] - ax[i]) * alpha) * cellSize;
            const py = curveY + (ay[i] + (by[i] - ay[i]) * alpha) * cellSize;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
        } else {
          for (let i = 0; i < len; i++) {
            const gx = ax[i] + (bx[i] - ax[i]) * alpha;
            const gy = ay[i] + (by[i] - ay[i]) * alpha;
            const px = curveX + (GRID_H - gy) * cellSize;
            const py = curveY + gx * cellSize;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
        }
      }
      ctx.strokeStyle = `rgba(255, 255, 255, ${BG_LINE_ALPHA})`;
      ctx.lineWidth = bgLineWidth;
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(pxBuf[0], pyBuf[0]);
      for (let i = 1; i <= maxIdx; i++) {
        ctx.lineTo(pxBuf[i], pyBuf[i]);
      }
      ctx.strokeStyle = `rgba(255, 255, 255, ${BG_LINE_ALPHA})`;
      ctx.lineWidth = bgLineWidth;
      ctx.stroke();
    }

    // Pass 2: Luminous white "carn.si" segments along the transforming curve (constant style)
    if (buildInkPath(maxIdx, scaled)) {
      ctx.lineCap = 'square';
      ctx.lineJoin = 'miter';
      ctx.miterLimit = 2;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = inkLineWidth;
      ctx.stroke();
    }
  }

  /* ------------------------------------------------------------
     6. TELEMETRY BAR, LIVE EQUATION & ACCESSIBLE SLIDER SYNC
     ------------------------------------------------------------ */
  function createSub(text) {
    const el = document.createElement('sub');
    el.textContent = text;
    return el;
  }

  function createSup(text) {
    const el = document.createElement('sup');
    el.textContent = text;
    return el;
  }

  function updateEquation() {
    if (!telemetryCoords) return;

    const lp = clamp01(lineProgress);
    const t = clamp01(morphT);

    // Stage 1: drawing out the 1D straight line
    if (lp < 0.999 && t <= 0.0005) {
      const drawPct = Math.round(lp * 100);
      const key = `draw:${drawPct}`;
      if (key === lastEquationKey) return;
      lastEquationKey = key;

      telemetryCoords.replaceChildren(
        document.createTextNode('H'),
        createSub('0'),
        document.createTextNode(`(s) = (s, 0) \u00b7 ${drawPct}%`)
      );
      return;
    }

    // Endpoint: pure 1D straight line
    if (t <= 0.0005) {
      const key = '1d';
      if (key === lastEquationKey) return;
      lastEquationKey = key;

      telemetryCoords.replaceChildren(
        document.createTextNode('H'),
        createSub('0'),
        document.createTextNode('(s) = (s, 0)')
      );
      return;
    }

    // Endpoint: finalized 2D order-10 Hilbert curve
    if (t >= 0.9995) {
      const key = '2d';
      if (key === lastEquationKey) return;
      lastEquationKey = key;

      telemetryCoords.replaceChildren(
        document.createTextNode('H'),
        createSub(String(TILE_ORDER)),
        document.createTextNode('(s) : [0,1] \u2192 R'),
        createSup('2')
      );
      return;
    }

    // Intermediate continuous transformation: (1 - alpha) * H_k + alpha * H_{k+1}
    const scaled = t * TILE_ORDER;
    const k = Math.min(TILE_ORDER - 1, Math.floor(scaled));
    const alpha = scaled - k;
    const wA = (1 - alpha).toFixed(2);
    const wB = alpha.toFixed(2);

    const key = `morph:${k}:${wA}:${wB}`;
    if (key === lastEquationKey) return;
    lastEquationKey = key;

    telemetryCoords.replaceChildren(
      document.createTextNode(`${wA}\u00b7H`),
      createSub(String(k)),
      document.createTextNode(` + ${wB}\u00b7H`),
      createSub(String(k + 1))
    );
  }

  function updateTelemetryUI() {
    const t = clamp01(morphT);
    const pct = t * 100;

    if (telemetryFill) telemetryFill.style.width = `${pct.toFixed(2)}%`;
    if (telemetryHead) {
      telemetryHead.style.left = `${pct.toFixed(2)}%`;
      const roundedPct = Math.round(pct);
      telemetryHead.setAttribute('aria-valuenow', String(roundedPct));

      let desc;
      if (lineProgress < 0.999 && t <= 0.0005) {
        desc = `Drawing 1D line (${Math.round(lineProgress * 100)}%)`;
      } else if (t <= 0.0005) {
        desc = '0% — 1D straight line';
      } else if (t >= 0.9995) {
        desc = '100% — Finalized 2D Hilbert curve logo';
      } else {
        const orderVal = (t * TILE_ORDER).toFixed(2);
        desc = `${roundedPct}% — Hilbert order ${orderVal} of ${TILE_ORDER}`;
      }
      telemetryHead.setAttribute('aria-valuetext', desc);
    }

    const at1D = t <= 0.005 && lineProgress >= 0.999;
    const at2D = t >= 0.995 && lineProgress >= 0.999;

    if (btn1D) {
      btn1D.classList.toggle('is-current', at1D);
      btn1D.setAttribute('aria-pressed', at1D ? 'true' : 'false');
    }
    if (btn2D) {
      btn2D.classList.toggle('is-current', at2D);
      btn2D.setAttribute('aria-pressed', at2D ? 'true' : 'false');
    }

    if (brandLink) {
      brandLink.classList.toggle('is-complete', at2D);
    }

    updateEquation();
  }

  function ensureNavRevealed() {
    if (hasRevealedNav) return;
    hasRevealedNav = true;
    if (landingNav) landingNav.classList.add('is-visible');
    if (telemetry) {
      telemetry.classList.add('is-active');
      telemetry.classList.add('is-settled');
    }
  }

  /* ------------------------------------------------------------
     7. ANIMATION LOOP & TRANSITION CONTROLLERS
     ------------------------------------------------------------ */
  function stopAnimationLoop() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function tick(now) {
    rafId = null;

    if (mode === 'intro-draw') {
      const elapsed = now - phaseStart;
      const raw = clamp01(elapsed / DRAW_DURATION_MS);
      lineProgress = easeOutCubic(raw);
      morphT = 0;

      if (raw >= 1) {
        lineProgress = 1;
        mode = 'intro-hold';
        phaseStart = now;
        introHoldRendered = true;
      }

      renderFrame();
      updateTelemetryUI();

      rafId = requestAnimationFrame(tick);
      return;
    }

    if (mode === 'intro-hold') {
      lineProgress = 1;
      morphT = 0;
      if (!introHoldRendered) {
        renderFrame();
        updateTelemetryUI();
        introHoldRendered = true;
      }

      if (now - phaseStart >= HOLD_DURATION_MS) {
        mode = 'intro-morph';
        phaseStart = now;
      }
      rafId = requestAnimationFrame(tick);
      return;
    }

    if (mode === 'intro-morph') {
      const elapsed = now - phaseStart;
      const raw = clamp01(elapsed / MORPH_DURATION_MS);
      lineProgress = 1;

      if (raw >= 1) {
        morphT = 1;
        mode = 'idle';
        ensureNavRevealed();
        renderFrame();
        updateTelemetryUI();
        return;
      }

      morphT = easeInOutSine(raw);
      renderFrame();
      updateTelemetryUI();
      rafId = requestAnimationFrame(tick);
      return;
    }

    if (mode === 'transition') {
      const elapsed = now - phaseStart;
      const raw = transDuration > 0 ? clamp01(elapsed / transDuration) : 1;
      lineProgress = 1;

      if (raw >= 1) {
        morphT = transTo;
        mode = 'idle';
        renderFrame();
        updateTelemetryUI();
        return;
      }

      const eased = easeInOutCubic(raw);
      morphT = transFrom + (transTo - transFrom) * eased;
      renderFrame();
      updateTelemetryUI();
      rafId = requestAnimationFrame(tick);
      return;
    }
  }

  function finishImmediately() {
    stopAnimationLoop();
    mode = 'idle';
    lineProgress = 1;
    morphT = 1;
    ensureNavRevealed();
    renderFrame();
    updateTelemetryUI();
  }

  function areEnterAndDiscordVisible() {
    if (!enterAppsBtn || !discordLink) return false;
    if (
      document.body.classList.contains('js-animating') &&
      landingNav &&
      !landingNav.classList.contains('is-visible') &&
      !prefersReducedMotion
    ) {
      return false;
    }

    const enterStyle = window.getComputedStyle(enterAppsBtn);
    const discordStyle = window.getComputedStyle(discordLink);
    return (
      enterStyle.display !== 'none' &&
      enterStyle.visibility !== 'hidden' &&
      parseFloat(enterStyle.opacity) > 0 &&
      discordStyle.display !== 'none' &&
      discordStyle.visibility !== 'hidden' &&
      parseFloat(discordStyle.opacity) > 0
    );
  }

  function transitionTo(targetT, durationScale = 1) {
    const clampedTarget = clamp01(targetT);
    stopAnimationLoop();
    lineProgress = 1;
    ensureNavRevealed();

    const dist = Math.abs(clampedTarget - morphT);
    if (prefersReducedMotion || dist < 0.001) {
      morphT = clampedTarget;
      mode = 'idle';
      renderFrame();
      updateTelemetryUI();
      return;
    }

    mode = 'transition';
    transFrom = morphT;
    transTo = clampedTarget;
    transDuration = Math.max(MIN_TRANSITION_MS, dist * TRANSITION_FULL_MS) * durationScale;
    phaseStart = performance.now();
    rafId = requestAnimationFrame(tick);
  }

  function setManualTransform(nextT) {
    stopAnimationLoop();
    mode = 'idle';
    lineProgress = 1;
    morphT = clamp01(nextT);
    ensureNavRevealed();
    renderFrame();
    updateTelemetryUI();
  }

  function startAnimation() {
    stopAnimationLoop();

    lineProgress = 0;
    morphT = 0;
    hasRevealedNav = false;
    introHoldRendered = false;
    lastEquationKey = '';

    if (brandLink) brandLink.classList.remove('is-complete');
    if (landingNav) landingNav.classList.remove('is-visible');
    if (telemetry) {
      telemetry.classList.add('is-active');
      telemetry.classList.remove('is-settled');
    }

    if (prefersReducedMotion) {
      finishImmediately();
      return;
    }

    mode = 'intro-draw';
    phaseStart = performance.now();
    renderFrame();
    updateTelemetryUI();
    rafId = requestAnimationFrame(tick);
  }

  /* ------------------------------------------------------------
     8. INTERACTIVE CONTROLS (DOT SCRUBBING + 1D / 2D + KEYBOARD)
     ------------------------------------------------------------ */
  function initInteractions() {
    // Click 1D -> straight line; click 2D -> finalized Hilbert logo
    if (btn1D) {
      btn1D.addEventListener('click', () => {
        transitionTo(0);
      });
    }

    if (btn2D) {
      btn2D.addEventListener('click', () => {
        const durationScale = areEnterAndDiscordVisible() ? SLOW_2D_TRANSITION_SCALE : 1;
        transitionTo(1, durationScale);
      });
    }

    // Select & drag the dot (or click anywhere along the line) at any point in the transformation
    if (telemetryTrack && telemetryHead) {
      telemetryTrack.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;

        const rect = telemetryTrack.getBoundingClientRect();
        if (rect.width <= 0) return;

        // Capture current transformation point before interrupting animation
        const currentDotX = rect.left + clamp01(morphT) * rect.width;
        const selectedDot = e.target === telemetryHead || Math.abs(e.clientX - currentDotX) <= 14;

        stopAnimationLoop();
        mode = 'idle';
        lineProgress = 1;
        ensureNavRevealed();

        isDragging = true;
        activePointerId = e.pointerId;
        if (telemetry) telemetry.classList.add('is-dragging');

        try {
          telemetryTrack.setPointerCapture(e.pointerId);
        } catch (err) {
          // Ignore if pointer capture is unavailable in synthetic events
        }

        telemetryHead.focus({ preventScroll: true });

        if (selectedDot) {
          // Preserve the exact transformation point when grabbing the dot directly
          dragOffsetPx = e.clientX - currentDotX;
          renderFrame();
          updateTelemetryUI();
        } else {
          // Jump straight to the clicked point along the transformation line
          dragOffsetPx = 0;
          morphT = clamp01((e.clientX - rect.left) / rect.width);
          renderFrame();
          updateTelemetryUI();
        }
      });

      telemetryTrack.addEventListener('pointermove', (e) => {
        if (!isDragging || e.pointerId !== activePointerId) return;

        const rect = telemetryTrack.getBoundingClientRect();
        if (rect.width <= 0) return;

        morphT = clamp01((e.clientX - dragOffsetPx - rect.left) / rect.width);
        renderFrame();
        updateTelemetryUI();
      });

      function endDrag(e) {
        if (!isDragging || e.pointerId !== activePointerId) return;
        isDragging = false;
        activePointerId = null;
        dragOffsetPx = 0;
        if (telemetry) telemetry.classList.remove('is-dragging');

        try {
          if (telemetryTrack.hasPointerCapture && telemetryTrack.hasPointerCapture(e.pointerId)) {
            telemetryTrack.releasePointerCapture(e.pointerId);
          }
        } catch (err) {
          // Ignore release errors
        }
        renderFrame();
        updateTelemetryUI();
      }

      telemetryTrack.addEventListener('pointerup', endDrag);
      telemetryTrack.addEventListener('pointercancel', endDrag);

      // Accessible keyboard scrubbing when the dot is focused
      telemetryHead.addEventListener('keydown', (e) => {
        const fineStep = e.shiftKey ? (1 / TILE_ORDER) : 0.02;
        const orderStep = 1 / TILE_ORDER;

        switch (e.key) {
          case 'ArrowRight':
          case 'ArrowUp':
            e.preventDefault();
            setManualTransform(morphT + fineStep);
            break;
          case 'ArrowLeft':
          case 'ArrowDown':
            e.preventDefault();
            setManualTransform(morphT - fineStep);
            break;
          case 'PageUp':
            e.preventDefault();
            setManualTransform(Math.min(1, (Math.floor(morphT * TILE_ORDER + 0.001) + 1) * orderStep));
            break;
          case 'PageDown':
            e.preventDefault();
            setManualTransform(Math.max(0, (Math.ceil(morphT * TILE_ORDER - 0.001) - 1) * orderStep));
            break;
          case 'Home':
            e.preventDefault();
            transitionTo(0);
            break;
          case 'End':
            e.preventDefault();
            transitionTo(1);
            break;
          default:
            break;
        }
      });
    }

    // Keep Enter link target synced: mobile bypasses /start-up/ and goes directly to /apps/
    if (enterAppsBtn) {
      syncEnterLink();
      if (mobileMediaQuery) {
        if (typeof mobileMediaQuery.addEventListener === 'function') {
          mobileMediaQuery.addEventListener('change', syncEnterLink);
        } else if (typeof mobileMediaQuery.addListener === 'function') {
          mobileMediaQuery.addListener(syncEnterLink);
        }
      }

      // Signal /start-up/ (desktop) or /apps/ (mobile one-time Ri intro) when opened from landing
      enterAppsBtn.addEventListener('click', (e) => {
        syncEnterLink();
        if (
          e.defaultPrevented ||
          e.button !== 0 ||
          e.metaKey ||
          e.ctrlKey ||
          e.shiftKey ||
          e.altKey
        ) {
          return;
        }
        const ts = String(Date.now());
        if (isMobileView()) {
          let introSeen = false;
          try {
            introSeen = localStorage.getItem('carnsi_ri_intro_seen_v1') === '1';
          } catch (_err) {
            // Ignore storage errors
          }
          if (!introSeen) {
            try {
              sessionStorage.setItem('carnsi_ri_intro_pending', ts);
            } catch (_err) {
              // Ignore storage errors
            }
            try {
              window.name = 'carnsi_ri_intro_pending:' + ts;
            } catch (_err) {
              // Ignore window.name errors
            }
          }
          return;
        }
        try {
          sessionStorage.setItem('carnsi_bios_boot', ts);
        } catch (_err) {
          // Ignore storage errors
        }
        try {
          window.name = 'carnsi_bios_boot:' + ts;
        } catch (_err) {
          // Ignore window.name errors
        }
      });
    }

    // Ensure skip-link and keyboard focus into #primary-nav reveal navigation immediately
    const skipLink = document.querySelector('.skip-link');
    if (skipLink) {
      skipLink.addEventListener('click', () => {
        if (!hasRevealedNav) finishImmediately();
      });
    }
    if (landingNav) {
      landingNav.addEventListener('focusin', () => {
        if (!hasRevealedNav) finishImmediately();
      });
    }

    // Allow keyboard skip with Escape or Space during the opening intro animation
    document.addEventListener('keydown', (e) => {
      const inIntro = mode === 'intro-draw' || mode === 'intro-hold' || mode === 'intro-morph';
      if (!inIntro) return;

      const tag = e.target && e.target.tagName;
      const isInteractiveTarget = tag === 'BUTTON' || tag === 'A' || e.target === telemetryHead;

      if (e.key === 'Escape' || (e.key === ' ' && !isInteractiveTarget)) {
        e.preventDefault();
        finishImmediately();
      }
    });
  }

  /* ------------------------------------------------------------
     9. BOOTSTRAP
     ------------------------------------------------------------ */
  function syncLandingPointerStyle() {
    const dst = document.documentElement;
    if (!dst) return;
    try {
      const raw = window.localStorage.getItem('carnsi_apps_custom_palette_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        const defCur = parsed && typeof parsed['--d-cursor-default'] === 'string'
          ? parsed['--d-cursor-default'].trim()
          : '';
        const ptrStyle = parsed && typeof parsed.pointerStyle === 'string'
          ? parsed.pointerStyle.trim()
          : '';
        if (ptrStyle && ptrStyle !== 'default' && defCur.indexOf('url("data:image/svg+xml,') === 0) {
          const ptrKey = (parsed.pointer && typeof parsed.pointer.key === 'string' && parsed.pointer.key.trim())
            ? parsed.pointer.key.trim()
            : ptrStyle;
          dst.setAttribute('data-pointer-style', ptrKey);
          dst.style.setProperty('--d-cursor-default', defCur);
          if (typeof parsed['--d-cursor-pointer'] === 'string' && parsed['--d-cursor-pointer'].trim().indexOf('url("data:image/svg+xml,') === 0) {
            dst.style.setProperty('--d-cursor-pointer', parsed['--d-cursor-pointer'].trim());
          } else {
            dst.style.removeProperty('--d-cursor-pointer');
          }
          return;
        }
      }
    } catch (_err) {
      // Ignore storage errors
    }
    dst.removeAttribute('data-pointer-style');
    dst.style.removeProperty('--d-cursor-default');
    dst.style.removeProperty('--d-cursor-pointer');
  }

  syncLandingPointerStyle();
  window.addEventListener('storage', (ev) => {
    if (ev.key === 'carnsi_apps_custom_palette_v1' || ev.key === null) {
      syncLandingPointerStyle();
    }
  });

  document.body.classList.add('js-animating');
  initLogoBackground();
  initInteractions();

  let fontsLoaded = false;
  const fontsReadyPromise = (document.fonts && document.fonts.ready)
    ? document.fonts.ready.then(() => { fontsLoaded = true; })
    : Promise.resolve();

  const fontReady = (document.fonts && document.fonts.ready)
    ? Promise.race([
        fontsReadyPromise,
        new Promise((resolve) => setTimeout(resolve, 700))
      ])
    : Promise.resolve();

  fontReady.then(() => {
    const loadedBeforeStart = fontsLoaded;
    resizeHilbertCanvas();
    startAnimation();
    if (!loadedBeforeStart && document.fonts && document.fonts.ready) {
      fontsReadyPromise.then(() => resizeHilbertCanvas());
    }
  });

  let resizeTimer = null;
  window.addEventListener('resize', () => {
    syncEnterLink();
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      renderLogoBackground();
      resizeHilbertCanvas();
    }, 90);
  });
})();
