/* ==========================================================================
   apps/paint/canvas-engine.js — Document model, layers, compositing & helpers
   Zero external dependencies. UMD: window.PaintEngine / module.exports.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.PaintEngine = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const MAX_PIXEL_AREA = 3840 * 2160; // 8,294,400 px (4K UHD area cap)
  const MAX_DIMENSION = 8192;
  const MIN_ZOOM = 0.1;
  const MAX_ZOOM = 16;

  const BLEND_MODES = [
    'source-over',
    'multiply',
    'screen',
    'overlay',
    'darken',
    'lighten',
    'difference'
  ];

  const BLEND_MODE_SET = new Set(BLEND_MODES);

  function validateDimensions(w, h) {
    if (typeof w !== 'number' || typeof h !== 'number' || !Number.isFinite(w) || !Number.isFinite(h)) {
      return { ok: false, error: 'Dimensions must be valid numbers.' };
    }
    const iw = Math.floor(w);
    const ih = Math.floor(h);
    if (w !== iw || h !== ih) {
      return { ok: false, error: 'Dimensions must be whole integers.' };
    }
    if (iw < 1 || ih < 1) {
      return { ok: false, error: 'Width and height must be at least 1 pixel.' };
    }
    if (iw > MAX_DIMENSION || ih > MAX_DIMENSION) {
      return { ok: false, error: 'Maximum single dimension is ' + MAX_DIMENSION + ' px.' };
    }
    if (iw * ih > MAX_PIXEL_AREA) {
      return {
        ok: false,
        error: 'Canvas exceeds 4K pixel-area limit (' + MAX_PIXEL_AREA.toLocaleString('en-US') + ' px, e.g. 3840×2160).'
      };
    }
    return { ok: true };
  }

  function fitDimensionsTo4K(w, h) {
    if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
      return { width: 1, height: 1, scaled: true };
    }
    let rw = Math.round(w);
    let rh = Math.round(h);
    let scaled = false;

    if (rw > MAX_DIMENSION || rh > MAX_DIMENSION) {
      const dimScale = MAX_DIMENSION / Math.max(rw, rh);
      rw = Math.max(1, Math.floor(rw * dimScale));
      rh = Math.max(1, Math.floor(rh * dimScale));
      scaled = true;
    }

    if (rw * rh > MAX_PIXEL_AREA) {
      const areaScale = Math.sqrt(MAX_PIXEL_AREA / (rw * rh));
      rw = Math.max(1, Math.floor(rw * areaScale));
      rh = Math.max(1, Math.floor(rh * areaScale));
      scaled = true;
    }

    // Final safety loop for rounding edge cases
    while (rw * rh > MAX_PIXEL_AREA && (rw > 1 || rh > 1)) {
      if (rw >= rh && rw > 1) rw -= 1;
      else if (rh > 1) rh -= 1;
      scaled = true;
    }

    return { width: rw, height: rh, scaled: scaled };
  }

  function getMaxLayers(deviceMemory) {
    if (typeof deviceMemory === 'number' && Number.isFinite(deviceMemory)) {
      if (deviceMemory <= 2) return 4;
      if (deviceMemory <= 4) return 8;
    }
    return 16;
  }

  function clampZoom(z) {
    if (typeof z !== 'number' || !Number.isFinite(z)) return 1;
    return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));
  }

  function computeFitZoom(docW, docH, viewW, viewH, padding) {
    const pad = typeof padding === 'number' && Number.isFinite(padding) ? padding : 32;
    const availW = Math.max(16, viewW - pad * 2);
    const availH = Math.max(16, viewH - pad * 2);
    if (!docW || !docH) return 1;
    const z = Math.min(availW / docW, availH / docH, 1);
    return clampZoom(z);
  }

  function screenToCanvas(clientX, clientY, canvasRect, docW, docH) {
    if (!canvasRect || !canvasRect.width || !canvasRect.height) {
      return { x: 0, y: 0 };
    }
    const x = ((clientX - canvasRect.left) / canvasRect.width) * docW;
    const y = ((clientY - canvasRect.top) / canvasRect.height) * docH;
    return { x: x, y: y };
  }

  function clampByte(n) {
    if (!Number.isFinite(n)) return 0;
    return Math.min(255, Math.max(0, Math.round(n)));
  }

  function hexToRgba(hex, alpha) {
    const a = typeof alpha === 'number' && Number.isFinite(alpha)
      ? Math.min(1, Math.max(0, alpha))
      : 1;
    if (typeof hex !== 'string') {
      return { r: 0, g: 0, b: 0, a: clampByte(a * 255) };
    }
    let clean = hex.trim().replace(/^#/, '');
    if (clean.length === 3 || clean.length === 4) {
      clean = clean.split('').map(function (c) { return c + c; }).join('');
    }
    if (!/^[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(clean)) {
      return { r: 0, g: 0, b: 0, a: clampByte(a * 255) };
    }
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    const hexAlpha = clean.length === 8 ? parseInt(clean.slice(6, 8), 16) : 255;
    const finalA = typeof alpha === 'number' && Number.isFinite(alpha)
      ? clampByte(a * 255)
      : hexAlpha;
    return { r: r, g: g, b: b, a: finalA };
  }

  function rgbaToHex(r, g, b) {
    const toHex = function (v) {
      return clampByte(v).toString(16).padStart(2, '0');
    };
    return '#' + toHex(r) + toHex(g) + toHex(b);
  }

  function rgbaToCss(r, g, b, a) {
    const alpha = typeof a === 'number' && Number.isFinite(a)
      ? (a > 1 ? Math.min(1, Math.max(0, a / 255)) : Math.min(1, Math.max(0, a)))
      : 1;
    return 'rgba(' + clampByte(r) + ', ' + clampByte(g) + ', ' + clampByte(b) + ', ' + Number(alpha.toFixed(3)) + ')';
  }

  function colorDistance(r1, g1, b1, a1, r2, g2, b2, a2) {
    const dr = r1 - r2;
    const dg = g1 - g2;
    const db = b1 - b2;
    const da = a1 - a2;
    return Math.sqrt(dr * dr + dg * dg + db * db + da * da);
  }

  function makeId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return 'layer-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 9);
  }

  function createCanvas(w, h) {
    if (typeof document === 'undefined') {
      throw new Error('Canvas creation requires a browser DOM environment.');
    }
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  function cloneCanvasPixels(srcCanvas, w, h) {
    const c = createCanvas(w, h);
    const ctx = c.getContext('2d');
    ctx.drawImage(srcCanvas, 0, 0);
    return { canvas: c, ctx: ctx };
  }

  function computeAnchorOffset(oldW, oldH, newW, newH, anchor) {
    const dx = newW - oldW;
    const dy = newH - oldH;
    let ox = 0;
    let oy = 0;
    switch (anchor) {
      case 't':  ox = Math.round(dx / 2); oy = 0; break;
      case 'tr': ox = dx; oy = 0; break;
      case 'l':  ox = 0; oy = Math.round(dy / 2); break;
      case 'c':  ox = Math.round(dx / 2); oy = Math.round(dy / 2); break;
      case 'r':  ox = dx; oy = Math.round(dy / 2); break;
      case 'bl': ox = 0; oy = dy; break;
      case 'b':  ox = Math.round(dx / 2); oy = dy; break;
      case 'br': ox = dx; oy = dy; break;
      case 'tl':
      default:   ox = 0; oy = 0; break;
    }
    return { ox: ox, oy: oy };
  }

  class PaintDocument {
    constructor(maxLayers) {
      this.width = 1280;
      this.height = 720;
      this.layers = [];
      this.activeLayerId = null;
      this.maxLayers = typeof maxLayers === 'number' && maxLayers >= 1
        ? maxLayers
        : getMaxLayers(typeof navigator !== 'undefined' ? navigator.deviceMemory : undefined);
      this._layerCounter = 0;
    }

    init(w, h, bg) {
      const check = validateDimensions(w, h);
      if (!check.ok) throw new Error(check.error);
      this.width = w;
      this.height = h;
      this.layers = [];
      this._layerCounter = 0;
      const base = this.createLayer({ name: 'Background', visible: true, opacity: 1, blendMode: 'source-over', locked: false });
      if (bg && bg !== 'transparent') {
        base.ctx.fillStyle = bg === 'white' ? '#ffffff' : bg;
        base.ctx.fillRect(0, 0, w, h);
      }
      this.layers.push(base);
      this.activeLayerId = base.id;
      return this;
    }

    createLayer(opts) {
      const o = opts || {};
      this._layerCounter += 1;
      const canvas = createCanvas(this.width, this.height);
      const ctx = canvas.getContext('2d');
      const blendMode = BLEND_MODE_SET.has(o.blendMode) ? o.blendMode : 'source-over';
      const opacity = typeof o.opacity === 'number' && Number.isFinite(o.opacity)
        ? Math.min(1, Math.max(0, o.opacity))
        : 1;
      return {
        id: typeof o.id === 'string' && o.id ? o.id : makeId(),
        name: typeof o.name === 'string' && o.name.trim() ? o.name.trim() : ('Layer ' + this._layerCounter),
        visible: typeof o.visible === 'boolean' ? o.visible : true,
        opacity: opacity,
        blendMode: blendMode,
        locked: Boolean(o.locked),
        canvas: canvas,
        ctx: ctx
      };
    }

    canAddLayer() {
      return this.layers.length < this.maxLayers;
    }

    addLayer(opts, insertIndex) {
      if (!this.canAddLayer()) {
        throw new Error('Maximum layer limit (' + this.maxLayers + ') reached for this device.');
      }
      const layer = this.createLayer(opts);
      let idx = typeof insertIndex === 'number' ? insertIndex : this.getLayerIndex(this.activeLayerId) + 1;
      if (idx < 0) idx = 0;
      if (idx > this.layers.length) idx = this.layers.length;
      this.layers.splice(idx, 0, layer);
      this.activeLayerId = layer.id;
      return layer;
    }

    deleteLayer(id) {
      if (this.layers.length <= 1) {
        return false;
      }
      const idx = this.getLayerIndex(id);
      if (idx === -1) return false;
      this.layers.splice(idx, 1);
      if (this.activeLayerId === id) {
        const nextIdx = Math.min(idx, this.layers.length - 1);
        this.activeLayerId = this.layers[nextIdx].id;
      }
      return true;
    }

    duplicateLayer(id) {
      if (!this.canAddLayer()) {
        throw new Error('Maximum layer limit (' + this.maxLayers + ') reached for this device.');
      }
      const idx = this.getLayerIndex(id);
      if (idx === -1) return null;
      const src = this.layers[idx];
      const dup = this.createLayer({
        name: src.name + ' Copy',
        visible: src.visible,
        opacity: src.opacity,
        blendMode: src.blendMode,
        locked: false
      });
      dup.ctx.drawImage(src.canvas, 0, 0);
      this.layers.splice(idx + 1, 0, dup);
      this.activeLayerId = dup.id;
      return dup;
    }

    reorderLayer(fromIdx, toIdx) {
      if (fromIdx < 0 || fromIdx >= this.layers.length) return false;
      if (toIdx < 0 || toIdx >= this.layers.length) return false;
      if (fromIdx === toIdx) return false;
      const moved = this.layers.splice(fromIdx, 1)[0];
      this.layers.splice(toIdx, 0, moved);
      return true;
    }

    mergeDown(id) {
      const idx = this.getLayerIndex(id);
      if (idx <= 0) return false;
      const upper = this.layers[idx];
      const lower = this.layers[idx - 1];
      if (lower.locked) return false;
      lower.ctx.save();
      lower.ctx.globalAlpha = upper.opacity;
      lower.ctx.globalCompositeOperation = BLEND_MODE_SET.has(upper.blendMode) ? upper.blendMode : 'source-over';
      lower.ctx.drawImage(upper.canvas, 0, 0);
      lower.ctx.restore();
      this.layers.splice(idx, 1);
      this.activeLayerId = lower.id;
      return true;
    }

    clearLayer(id) {
      const layer = this.getLayerById(id);
      if (!layer || layer.locked) return false;
      layer.ctx.clearRect(0, 0, this.width, this.height);
      return true;
    }

    setLayerProps(id, props) {
      const layer = this.getLayerById(id);
      if (!layer || !props) return null;
      if (typeof props.name === 'string' && props.name.trim()) {
        layer.name = props.name.trim().slice(0, 80);
      }
      if (typeof props.visible === 'boolean') {
        layer.visible = props.visible;
      }
      if (typeof props.opacity === 'number' && Number.isFinite(props.opacity)) {
        layer.opacity = Math.min(1, Math.max(0, props.opacity));
      }
      if (typeof props.blendMode === 'string' && BLEND_MODE_SET.has(props.blendMode)) {
        layer.blendMode = props.blendMode;
      }
      if (typeof props.locked === 'boolean') {
        layer.locked = props.locked;
      }
      return layer;
    }

    getLayerIndex(id) {
      for (let i = 0; i < this.layers.length; i++) {
        if (this.layers[i].id === id) return i;
      }
      return -1;
    }

    getLayerById(id) {
      const idx = this.getLayerIndex(id);
      return idx >= 0 ? this.layers[idx] : null;
    }

    getActiveLayer() {
      return this.getLayerById(this.activeLayerId) || this.layers[this.layers.length - 1] || null;
    }

    compositeTo(targetCtx) {
      targetCtx.save();
      targetCtx.setTransform(1, 0, 0, 1, 0, 0);
      targetCtx.clearRect(0, 0, this.width, this.height);
      for (let i = 0; i < this.layers.length; i++) {
        const layer = this.layers[i];
        if (!layer.visible || layer.opacity <= 0) continue;
        targetCtx.globalAlpha = layer.opacity;
        targetCtx.globalCompositeOperation = BLEND_MODE_SET.has(layer.blendMode) ? layer.blendMode : 'source-over';
        targetCtx.drawImage(layer.canvas, 0, 0);
      }
      targetCtx.restore();
    }

    exportFlattenedCanvas(bgColor) {
      const out = createCanvas(this.width, this.height);
      const ctx = out.getContext('2d');
      if (bgColor && bgColor !== 'transparent') {
        ctx.fillStyle = bgColor;
        ctx.fillRect(0, 0, this.width, this.height);
      }
      for (let i = 0; i < this.layers.length; i++) {
        const layer = this.layers[i];
        if (!layer.visible || layer.opacity <= 0) continue;
        ctx.save();
        ctx.globalAlpha = layer.opacity;
        ctx.globalCompositeOperation = BLEND_MODE_SET.has(layer.blendMode) ? layer.blendMode : 'source-over';
        ctx.drawImage(layer.canvas, 0, 0);
        ctx.restore();
      }
      return out;
    }

    resizeDocument(newW, newH, anchor) {
      const check = validateDimensions(newW, newH);
      if (!check.ok) throw new Error(check.error);
      const offset = computeAnchorOffset(this.width, this.height, newW, newH, anchor || 'c');
      for (let i = 0; i < this.layers.length; i++) {
        const layer = this.layers[i];
        const nextCanvas = createCanvas(newW, newH);
        const nextCtx = nextCanvas.getContext('2d');
        nextCtx.drawImage(layer.canvas, offset.ox, offset.oy);
        layer.canvas = nextCanvas;
        layer.ctx = nextCtx;
      }
      this.width = newW;
      this.height = newH;
    }

    scaleDocument(newW, newH) {
      const check = validateDimensions(newW, newH);
      if (!check.ok) throw new Error(check.error);
      for (let i = 0; i < this.layers.length; i++) {
        const layer = this.layers[i];
        const nextCanvas = createCanvas(newW, newH);
        const nextCtx = nextCanvas.getContext('2d');
        nextCtx.imageSmoothingEnabled = true;
        nextCtx.imageSmoothingQuality = 'high';
        nextCtx.drawImage(layer.canvas, 0, 0, newW, newH);
        layer.canvas = nextCanvas;
        layer.ctx = nextCtx;
      }
      this.width = newW;
      this.height = newH;
    }

    cropDocument(x, y, w, h) {
      const ix = Math.round(x);
      const iy = Math.round(y);
      const iw = Math.round(w);
      const ih = Math.round(h);
      const check = validateDimensions(iw, ih);
      if (!check.ok) throw new Error(check.error);
      for (let i = 0; i < this.layers.length; i++) {
        const layer = this.layers[i];
        const nextCanvas = createCanvas(iw, ih);
        const nextCtx = nextCanvas.getContext('2d');
        nextCtx.drawImage(layer.canvas, ix, iy, iw, ih, 0, 0, iw, ih);
        layer.canvas = nextCanvas;
        layer.ctx = nextCtx;
      }
      this.width = iw;
      this.height = ih;
    }

    flipDocument(axis) {
      const isH = axis === 'h';
      for (let i = 0; i < this.layers.length; i++) {
        const layer = this.layers[i];
        const nextCanvas = createCanvas(this.width, this.height);
        const nextCtx = nextCanvas.getContext('2d');
        nextCtx.save();
        if (isH) {
          nextCtx.translate(this.width, 0);
          nextCtx.scale(-1, 1);
        } else {
          nextCtx.translate(0, this.height);
          nextCtx.scale(1, -1);
        }
        nextCtx.drawImage(layer.canvas, 0, 0);
        nextCtx.restore();
        layer.canvas = nextCanvas;
        layer.ctx = nextCtx;
      }
    }

    rotateDocument90(dir) {
      const newW = this.height;
      const newH = this.width;
      const check = validateDimensions(newW, newH);
      if (!check.ok) throw new Error(check.error);
      const cw = dir !== 'ccw';
      for (let i = 0; i < this.layers.length; i++) {
        const layer = this.layers[i];
        const nextCanvas = createCanvas(newW, newH);
        const nextCtx = nextCanvas.getContext('2d');
        nextCtx.save();
        if (cw) {
          nextCtx.translate(newW, 0);
          nextCtx.rotate(Math.PI / 2);
        } else {
          nextCtx.translate(0, newH);
          nextCtx.rotate(-Math.PI / 2);
        }
        nextCtx.drawImage(layer.canvas, 0, 0);
        nextCtx.restore();
        layer.canvas = nextCanvas;
        layer.ctx = nextCtx;
      }
      this.width = newW;
      this.height = newH;
    }

    captureAllLayers() {
      return {
        width: this.width,
        height: this.height,
        activeLayerId: this.activeLayerId,
        layers: this.layers.map(function (layer) {
          const cloned = cloneCanvasPixels(layer.canvas, layer.canvas.width, layer.canvas.height);
          return {
            id: layer.id,
            name: layer.name,
            visible: layer.visible,
            opacity: layer.opacity,
            blendMode: layer.blendMode,
            locked: layer.locked,
            canvas: cloned.canvas,
            ctx: cloned.ctx
          };
        })
      };
    }

    restoreAllLayers(snapshot) {
      this.width = snapshot.width;
      this.height = snapshot.height;
      this.activeLayerId = snapshot.activeLayerId;
      this.layers = snapshot.layers.map(function (layer) {
        const cloned = cloneCanvasPixels(layer.canvas, snapshot.width, snapshot.height);
        return {
          id: layer.id,
          name: layer.name,
          visible: layer.visible,
          opacity: layer.opacity,
          blendMode: layer.blendMode,
          locked: layer.locked,
          canvas: cloned.canvas,
          ctx: cloned.ctx
        };
      });
    }

    estimateMemoryBytes() {
      return this.layers.length * this.width * this.height * 4;
    }
  }

  return {
    MAX_PIXEL_AREA: MAX_PIXEL_AREA,
    MAX_DIMENSION: MAX_DIMENSION,
    MIN_ZOOM: MIN_ZOOM,
    MAX_ZOOM: MAX_ZOOM,
    BLEND_MODES: BLEND_MODES,
    validateDimensions: validateDimensions,
    fitDimensionsTo4K: fitDimensionsTo4K,
    getMaxLayers: getMaxLayers,
    clampZoom: clampZoom,
    computeFitZoom: computeFitZoom,
    screenToCanvas: screenToCanvas,
    hexToRgba: hexToRgba,
    rgbaToHex: rgbaToHex,
    rgbaToCss: rgbaToCss,
    colorDistance: colorDistance,
    computeAnchorOffset: computeAnchorOffset,
    makeId: makeId,
    PaintDocument: PaintDocument
  };
});
