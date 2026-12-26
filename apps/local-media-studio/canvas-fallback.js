/* ==========================================================================
   apps/local-media-studio/canvas-fallback.js
   Shared normalized redaction geometry, crop math, strict VideoFrame/AudioData
   leak tracker, and Canvas 2D FilterBackend (exact equivalent of WebGPU path).
   Zero external dependencies. UMD: window.MediaCanvasFallback / module.exports.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.MediaCanvasFallback = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const DEFAULT_REDACTION_MODE = 'solid'; // Solid Black guarantees irreversible PII removal
  const VALID_MODES = new Set(['solid', 'pixelate', 'blur']);

  function clamp01(v) {
    const n = Number(v);
    if (!Number.isFinite(n)) return 0;
    if (n < 0) return 0;
    if (n > 1) return 1;
    return n;
  }

  function normalizeBox(box) {
    const b = box || {};
    const x = clamp01(b.x);
    const y = clamp01(b.y);
    let w = clamp01(b.w);
    let h = clamp01(b.h);
    if (x + w > 1) w = Math.max(0, 1 - x);
    if (y + h > 1) h = Math.max(0, 1 - y);

    const startSec = Math.max(0, Number.isFinite(Number(b.startSec)) ? Number(b.startSec) : 0);
    const rawEnd = Number.isFinite(Number(b.endSec)) ? Number(b.endSec) : startSec + 3;
    const endSec = Math.max(startSec, rawEnd);

    const mode = VALID_MODES.has(b.mode) ? b.mode : DEFAULT_REDACTION_MODE;
    const strength = Math.max(4, Math.min(48, Math.round(Number(b.strength) || (mode === 'pixelate' ? 18 : 16))));

    return {
      id: typeof b.id === 'string' && b.id ? b.id : 'redact-' + Math.random().toString(36).slice(2, 8),
      label: typeof b.label === 'string' ? b.label.slice(0, 64) : 'Redaction',
      x,
      y,
      w,
      h,
      startSec,
      endSec,
      mode,
      strength
    };
  }

  function isBoxActiveAt(box, timeSec) {
    if (!box) return false;
    const t = Number(timeSec);
    if (!Number.isFinite(t)) return false;
    // Strict half-open interval [startSec, endSec)
    return t >= box.startSec && t < box.endSec;
  }

  function getActiveBoxes(boxes, timeSec) {
    if (!Array.isArray(boxes)) return [];
    const out = [];
    for (let i = 0; i < boxes.length; i++) {
      const nb = normalizeBox(boxes[i]);
      if (nb.w > 0 && nb.h > 0 && isBoxActiveAt(nb, timeSec)) {
        out.push(nb);
      }
    }
    return out;
  }

  function normalizeCrop(crop) {
    if (!crop) return { x: 0, y: 0, w: 1, h: 1 };
    const x = clamp01(crop.x);
    const y = clamp01(crop.y);
    let w = crop.w == null ? 1 : clamp01(crop.w);
    let h = crop.h == null ? 1 : clamp01(crop.h);
    if (x + w > 1) w = Math.max(0.05, 1 - x);
    if (y + h > 1) h = Math.max(0.05, 1 - y);
    if (w < 0.05) w = 0.05;
    if (h < 0.05) h = 0.05;
    return { x, y, w, h };
  }

  function computeCropRect(srcW, srcH, crop) {
    const sw = Math.max(1, Math.round(srcW));
    const sh = Math.max(1, Math.round(srcH));
    const c = normalizeCrop(crop);
    const x = Math.max(0, Math.min(sw - 1, Math.floor(c.x * sw)));
    const y = Math.max(0, Math.min(sh - 1, Math.floor(c.y * sh)));
    const w = Math.max(1, Math.min(sw - x, Math.round(c.w * sw)));
    const h = Math.max(1, Math.min(sh - y, Math.round(c.h * sh)));
    return { x, y, w, h };
  }

  function boxToPixelRect(box, cropRect, outW, outH, srcW, srcH) {
    const nb = normalizeBox(box);
    const baseW = srcW || cropRect.w;
    const baseH = srcH || cropRect.h;

    const absX1 = nb.x * baseW;
    const absY1 = nb.y * baseH;
    const absX2 = (nb.x + nb.w) * baseW;
    const absY2 = (nb.y + nb.h) * baseH;

    const cropX2 = cropRect.x + cropRect.w;
    const cropY2 = cropRect.y + cropRect.h;

    const ix1 = Math.max(cropRect.x, absX1);
    const iy1 = Math.max(cropRect.y, absY1);
    const ix2 = Math.min(cropX2, absX2);
    const iy2 = Math.min(cropY2, absY2);

    if (ix2 <= ix1 || iy2 <= iy1) return null;

    const scaleX = outW / cropRect.w;
    const scaleY = outH / cropRect.h;

    const ox = Math.max(0, Math.floor((ix1 - cropRect.x) * scaleX));
    const oy = Math.max(0, Math.floor((iy1 - cropRect.y) * scaleY));
    const ow = Math.max(1, Math.min(outW - ox, Math.ceil((ix2 - ix1) * scaleX)));
    const oh = Math.max(1, Math.min(outH - oy, Math.ceil((iy2 - iy1) * scaleY)));

    return { x: ox, y: oy, w: ow, h: oh, mode: nb.mode, strength: nb.strength };
  }

  function computeOutputDimensions(srcW, srcH, options) {
    const opts = options || {};
    const cropRect = computeCropRect(srcW, srcH, opts.crop);
    let w = cropRect.w;
    let h = cropRect.h;

    const maxWidth = opts.maxWidth ? Math.max(2, Number(opts.maxWidth)) : Infinity;
    const maxHeight = opts.maxHeight ? Math.max(2, Number(opts.maxHeight)) : Infinity;

    const scale = Math.min(1, maxWidth / w, maxHeight / h);
    if (scale < 1) {
      w = w * scale;
      h = h * scale;
    }

    // Ensure even dimensions required by H.264 / VP9 YUV420 encoders
    w = Math.max(2, Math.floor(w / 2) * 2);
    h = Math.max(2, Math.floor(h / 2) * 2);
    return { width: w, height: h, cropRect };
  }

  function createFrameTracker() {
    const openSet = new Set();
    let totalCreated = 0;
    let totalClosed = 0;

    return {
      track(frame) {
        if (!frame) return frame;
        openSet.add(frame);
        totalCreated++;
        return frame;
      },
      close(frame) {
        if (!frame) return;
        try {
          if (typeof frame.close === 'function') frame.close();
        } finally {
          if (openSet.delete(frame)) {
            totalClosed++;
          }
        }
      },
      get openCount() {
        return openSet.size;
      },
      get stats() {
        return {
          openFrames: openSet.size,
          totalCreated,
          totalClosed
        };
      },
      assertClean() {
        if (openSet.size !== 0) {
          throw new Error('Frame leak detected: ' + openSet.size + ' unclosed VideoFrame/AudioData object(s)');
        }
        return true;
      }
    };
  }

  function createCanvasElement(w, h) {
    if (typeof OffscreenCanvas !== 'undefined') {
      return new OffscreenCanvas(w, h);
    }
    if (typeof document !== 'undefined' && document.createElement) {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      return c;
    }
    throw new Error('No Canvas implementation available in this environment');
  }

  function createCanvasFilterBackend(options) {
    const opts = options || {};
    let mainCanvas = opts.canvas || null;
    let mainCtx = null;
    let tempCanvas = null;
    let tempCtx = null;
    let initialized = false;

    function ensureCanvases(w, h) {
      if (!mainCanvas) mainCanvas = createCanvasElement(w, h);
      if (mainCanvas.width !== w) mainCanvas.width = w;
      if (mainCanvas.height !== h) mainCanvas.height = h;
      if (!mainCtx) {
        mainCtx = mainCanvas.getContext('2d', { willReadFrequently: Boolean(opts.willReadFrequently) });
      }
      if (!tempCanvas) tempCanvas = createCanvasElement(64, 64);
      if (!tempCtx) tempCtx = tempCanvas.getContext('2d');
    }

    function applyPixelate(rect) {
      const block = Math.max(4, Math.min(48, rect.strength || 18));
      const tw = Math.max(1, Math.round(rect.w / block));
      const th = Math.max(1, Math.round(rect.h / block));
      if (tempCanvas.width !== tw) tempCanvas.width = tw;
      if (tempCanvas.height !== th) tempCanvas.height = th;
      tempCtx.imageSmoothingEnabled = false;
      tempCtx.clearRect(0, 0, tw, th);
      tempCtx.drawImage(mainCanvas, rect.x, rect.y, rect.w, rect.h, 0, 0, tw, th);

      mainCtx.save();
      mainCtx.imageSmoothingEnabled = false;
      mainCtx.drawImage(tempCanvas, 0, 0, tw, th, rect.x, rect.y, rect.w, rect.h);
      mainCtx.restore();
    }

    function applyBlur(rect) {
      const radius = Math.max(6, Math.min(40, rect.strength || 16));
      mainCtx.save();
      mainCtx.beginPath();
      mainCtx.rect(rect.x, rect.y, rect.w, rect.h);
      mainCtx.clip();
      const supportsFilter = 'filter' in mainCtx;
      if (supportsFilter) {
        mainCtx.filter = 'blur(' + radius + 'px)';
        // Draw onto clipped region from self
        if (tempCanvas.width !== rect.w) tempCanvas.width = rect.w;
        if (tempCanvas.height !== rect.h) tempCanvas.height = rect.h;
        tempCtx.clearRect(0, 0, rect.w, rect.h);
        tempCtx.drawImage(mainCanvas, rect.x, rect.y, rect.w, rect.h, 0, 0, rect.w, rect.h);
        mainCtx.drawImage(tempCanvas, rect.x, rect.y, rect.w, rect.h);
        mainCtx.filter = 'none';
      } else {
        // Portable fallback: heavy pixelate downsample/upsample
        mainCtx.restore();
        applyPixelate(Object.assign({}, rect, { strength: Math.max(14, radius) }));
        return;
      }
      mainCtx.restore();
    }

    return {
      name: 'canvas2d',
      isLost() {
        return false;
      },
      onDeviceLost() {
        // Canvas 2D does not trigger WebGPU device.lost
      },
      async init() {
        initialized = true;
        return { backend: 'canvas2d' };
      },
      renderFrame(source, outW, outH, filterSpec) {
        if (!initialized) initialized = true;
        const spec = filterSpec || {};
        const srcW = source.displayWidth || source.videoWidth || source.width || outW;
        const srcH = source.displayHeight || source.videoHeight || source.height || outH;
        const cropRect = computeCropRect(srcW, srcH, spec.crop);
        ensureCanvases(outW, outH);

        mainCtx.save();
        mainCtx.clearRect(0, 0, outW, outH);
        const brightness = Number.isFinite(Number(spec.brightness)) ? Number(spec.brightness) : 1;
        const contrast = Number.isFinite(Number(spec.contrast)) ? Number(spec.contrast) : 1;
        if ('filter' in mainCtx && (brightness !== 1 || contrast !== 1)) {
          mainCtx.filter = 'brightness(' + brightness + ') contrast(' + contrast + ')';
        }
        mainCtx.drawImage(
          source,
          cropRect.x, cropRect.y, cropRect.w, cropRect.h,
          0, 0, outW, outH
        );
        if ('filter' in mainCtx) mainCtx.filter = 'none';
        mainCtx.restore();

        const active = getActiveBoxes(spec.redactions || [], spec.timeSec || 0);
        for (let i = 0; i < active.length; i++) {
          const rect = boxToPixelRect(active[i], cropRect, outW, outH, srcW, srcH);
          if (!rect) continue;
          if (rect.mode === 'solid') {
            mainCtx.fillStyle = '#000000';
            mainCtx.fillRect(rect.x, rect.y, rect.w, rect.h);
          } else if (rect.mode === 'pixelate') {
            applyPixelate(rect);
          } else if (rect.mode === 'blur') {
            applyBlur(rect);
          }
        }

        return { canvas: mainCanvas, backend: 'canvas2d', lost: false, activeCount: active.length };
      },
      dispose() {
        if (tempCanvas) {
          tempCanvas.width = 0;
          tempCanvas.height = 0;
          tempCanvas = null;
          tempCtx = null;
        }
        initialized = false;
      }
    };
  }

  return {
    DEFAULT_REDACTION_MODE,
    clamp01,
    normalizeBox,
    isBoxActiveAt,
    getActiveBoxes,
    normalizeCrop,
    computeCropRect,
    boxToPixelRect,
    computeOutputDimensions,
    createFrameTracker,
    createCanvasFilterBackend
  };
});
