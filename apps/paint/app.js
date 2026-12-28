/* ==========================================================================
   apps/paint/app.js — Paint application bootstrap & interaction controller
   Zero external dependencies.
   ========================================================================== */
(function () {
  'use strict';

  const Engine = window.PaintEngine;
  const History = window.PaintHistory;
  const Tools = window.PaintTools;
  const FileIO = window.PaintFileIO;
  const UI = window.PaintUI;

  if (!Engine || !History || !Tools || !FileIO || !UI) {
    return;
  }

  // DOM References
  const viewportStage = document.getElementById('viewport-stage');
  const canvasTransform = document.getElementById('canvas-transform');
  const canvasFrame = document.getElementById('canvas-frame');
  const displayCanvas = document.getElementById('display-canvas');
  const displayCtx = displayCanvas.getContext('2d');
  const overlayCanvas = document.getElementById('overlay-canvas');
  const overlayCtx = overlayCanvas.getContext('2d');
  const dropOverlay = document.getElementById('drop-overlay');
  const inspectorPanel = document.getElementById('inspector-panel');
  const textEditorWrap = document.getElementById('text-editor-wrap');
  const textEditorInput = document.getElementById('text-editor-input');

  // Application State
  const doc = new Engine.PaintDocument();
  const history = new History.PaintHistory(200 * 1024 * 1024, {
    applyPixel: function (layerId, rect, imgData) {
      const layer = doc.getLayerById(layerId);
      if (!layer || !rect || !imgData) return;
      layer.ctx.putImageData(imgData, rect.x, rect.y);
      scheduleRender(true);
    }
  });

  const state = {
    tool: 'brush',
    color: '#c4a7e7',
    recentColors: ['#c4a7e7', '#ffffff', '#000000'],
    size: 8,
    opacity: 1,
    hardness: 0.9,
    usePressure: true,
    tolerance: 24,
    shapeMode: 'stroke',
    fontFamily: 'Inter, sans-serif',
    fontSize: 36,
    zoom: 1,
    panX: 0,
    panY: 0,
    dirty: false,
    docName: 'painting',
    spaceDown: false,
    selection: null,       // { x, y, w, h }
    floating: null,        // { canvas, x, y, w, h, originLayerId, beforeSnapshot }
    clipboardCanvas: null, // offscreen canvas for copy/paste
    textAnchor: null,      // { x, y }
    cursorPos: null,       // { x, y }
    activeStroke: null,
    activeShape: null,
    activeSelect: null,
    activeMove: null,
    activePan: null,
    pinchState: null,
    pointers: new Map(),
    renderPending: false,
    thumbPending: false,
    autosaveTimer: null,
    dragDepth: 0
  };

  // Scratch context with willReadFrequently for flood fill
  const scratchCanvas = document.createElement('canvas');
  const scratchCtx = scratchCanvas.getContext('2d', { willReadFrequently: true });

  /* ------------------------------------------------------------------------
     Rendering & Viewport
     ------------------------------------------------------------------------ */

  function syncCanvasDimensions() {
    if (displayCanvas.width !== doc.width || displayCanvas.height !== doc.height) {
      displayCanvas.width = doc.width;
      displayCanvas.height = doc.height;
      overlayCanvas.width = doc.width;
      overlayCanvas.height = doc.height;
    }
    const sizeEl = document.getElementById('status-size');
    if (sizeEl) sizeEl.textContent = doc.width + ' × ' + doc.height;
  }

  function applyViewportTransform() {
    canvasTransform.style.transform =
      'translate(' + Math.round(state.panX) + 'px, ' + Math.round(state.panY) + 'px) scale(' + state.zoom + ')';
    canvasFrame.classList.toggle('is-pixelated', state.zoom > 2);
    const pct = Math.round(state.zoom * 100) + '%';
    const readout = document.getElementById('zoom-readout');
    const statusZoom = document.getElementById('status-zoom');
    if (readout) readout.textContent = pct;
    if (statusZoom) statusZoom.textContent = pct;
  }

  function fitToViewport() {
    const rect = viewportStage.getBoundingClientRect();
    state.zoom = Engine.computeFitZoom(doc.width, doc.height, rect.width, rect.height, 28);
    state.panX = (rect.width - doc.width * state.zoom) / 2;
    state.panY = (rect.height - doc.height * state.zoom) / 2;
    applyViewportTransform();
    scheduleOverlay();
  }

  function zoomAt(factor, clientX, clientY) {
    const rect = viewportStage.getBoundingClientRect();
    const vx = (typeof clientX === 'number' ? clientX : rect.left + rect.width / 2) - rect.left;
    const vy = (typeof clientY === 'number' ? clientY : rect.top + rect.height / 2) - rect.top;
    const oldZoom = state.zoom;
    const newZoom = Engine.clampZoom(oldZoom * factor);
    if (newZoom === oldZoom) return;

    const docX = (vx - state.panX) / oldZoom;
    const docY = (vy - state.panY) / oldZoom;
    state.zoom = newZoom;
    state.panX = vx - docX * newZoom;
    state.panY = vy - docY * newZoom;
    applyViewportTransform();
    scheduleOverlay();
  }

  function scheduleRender(refreshThumbs) {
    if (refreshThumbs) state.thumbPending = true;
    if (state.renderPending) return;
    state.renderPending = true;
    window.requestAnimationFrame(function () {
      state.renderPending = false;
      syncCanvasDimensions();
      doc.compositeTo(displayCtx);
      // Composite floating selection preview onto display if present
      if (state.floating && state.floating.canvas) {
        displayCtx.save();
        displayCtx.drawImage(state.floating.canvas, state.floating.x, state.floating.y);
        displayCtx.restore();
      }
      if (state.thumbPending) {
        state.thumbPending = false;
        renderLayersUI();
      }
      updateHistoryUI();
      drawOverlay();
    });
  }

  function scheduleOverlay() {
    window.requestAnimationFrame(drawOverlay);
  }

  function drawOverlay() {
    overlayCtx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);

    // Shape rubber-band preview
    if (state.activeShape) {
      const s = state.activeShape;
      Tools.drawShape(overlayCtx, s.type, s.x0, s.y0, s.x1, s.y1, {
        lineWidth: state.size,
        opacity: state.opacity,
        strokeColor: state.color,
        fillColor: state.color,
        mode: state.shapeMode
      });
    }

    // Selection marquee
    const sel = state.activeSelect ? normalizeRect(state.activeSelect.x0, state.activeSelect.y0, state.activeSelect.x1, state.activeSelect.y1)
      : (state.floating ? { x: state.floating.x, y: state.floating.y, w: state.floating.w, h: state.floating.h } : state.selection);

    if (sel && sel.w > 0 && sel.h > 0) {
      const lw = Math.max(1 / state.zoom, 1);
      overlayCtx.save();
      overlayCtx.lineWidth = lw;
      overlayCtx.strokeStyle = '#000000';
      overlayCtx.setLineDash([6 / state.zoom, 4 / state.zoom]);
      overlayCtx.strokeRect(sel.x, sel.y, sel.w, sel.h);
      overlayCtx.strokeStyle = '#ffffff';
      overlayCtx.lineDashOffset = 5 / state.zoom;
      overlayCtx.strokeRect(sel.x, sel.y, sel.w, sel.h);
      overlayCtx.restore();
    }

    // Brush/eraser cursor ring
    if (state.cursorPos && (state.tool === 'brush' || state.tool === 'eraser') && !state.activePan) {
      const lw = Math.max(1 / state.zoom, 0.75);
      overlayCtx.save();
      overlayCtx.strokeStyle = 'rgba(255,255,255,0.85)';
      overlayCtx.lineWidth = lw;
      overlayCtx.beginPath();
      overlayCtx.arc(state.cursorPos.x, state.cursorPos.y, Math.max(0.5, state.size / 2), 0, Math.PI * 2);
      overlayCtx.stroke();
      overlayCtx.strokeStyle = 'rgba(0,0,0,0.6)';
      overlayCtx.beginPath();
      overlayCtx.arc(state.cursorPos.x, state.cursorPos.y, Math.max(0.5, state.size / 2) + lw, 0, Math.PI * 2);
      overlayCtx.stroke();
      overlayCtx.restore();
    }
  }

  function normalizeRect(x0, y0, x1, y1) {
    return {
      x: Math.round(Math.min(x0, x1)),
      y: Math.round(Math.min(y0, y1)),
      w: Math.round(Math.abs(x1 - x0)),
      h: Math.round(Math.abs(y1 - y0))
    };
  }

  /* ------------------------------------------------------------------------
     Dirty Flag, Memory & Autosave
     ------------------------------------------------------------------------ */

  function markDirty(isDirty) {
    state.dirty = Boolean(isDirty);
    const dot = document.getElementById('doc-dirty-dot');
    if (dot) dot.hidden = !state.dirty;
    if (state.dirty) {
      scheduleAutosave();
    } else if (state.autosaveTimer) {
      window.clearTimeout(state.autosaveTimer);
      state.autosaveTimer = null;
    }
  }

  function updateHistoryUI() {
    history.setLayerMemoryBytes(doc.estimateMemoryBytes());
    const stats = history.getStats();
    const btnUndo = document.getElementById('btn-undo');
    const btnRedo = document.getElementById('btn-redo');
    const menuUndo = document.getElementById('menu-undo');
    const menuRedo = document.getElementById('menu-redo');
    const menuCrop = document.getElementById('menu-crop');
    const memEl = document.getElementById('status-mem');

    if (btnUndo) btnUndo.disabled = !history.canUndo();
    if (btnRedo) btnRedo.disabled = !history.canRedo();
    if (menuUndo) menuUndo.disabled = !history.canUndo();
    if (menuRedo) menuRedo.disabled = !history.canRedo();
    if (menuCrop) menuCrop.disabled = !state.selection || state.selection.w < 1 || state.selection.h < 1;
    if (memEl) memEl.textContent = UI.formatBytesMB(stats.totalBytes);
  }

  function scheduleAutosave() {
    if (state.autosaveTimer) window.clearTimeout(state.autosaveTimer);
    state.autosaveTimer = window.setTimeout(function () {
      state.autosaveTimer = null;
      // Avoid blocking main thread on very large multi-layer 4K docs
      if (doc.estimateMemoryBytes() > 140 * 1024 * 1024) return;
      try {
        const json = FileIO.serializeProject(doc);
        FileIO.autosaveSave(json, state.docName);
      } catch (_ignore) {}
    }, 2500);
  }

  /* ------------------------------------------------------------------------
     Layers UI Wiring
     ------------------------------------------------------------------------ */

  function renderLayersUI() {
    UI.renderLayerList(doc, {
      onSelect: function (id) {
        commitFloating();
        doc.activeLayerId = id;
        renderLayersUI();
      },
      onToggleVisible: function (id) {
        const layer = doc.getLayerById(id);
        if (!layer) return;
        const prev = layer.visible;
        const next = !prev;
        doc.setLayerProps(id, { visible: next });
        pushStructural('Toggle visibility', function () {
          doc.setLayerProps(id, { visible: prev });
          scheduleRender(true);
        }, function () {
          doc.setLayerProps(id, { visible: next });
          scheduleRender(true);
        });
        markDirty(true);
        scheduleRender(true);
      },
      onToggleLock: function (id) {
        const layer = doc.getLayerById(id);
        if (!layer) return;
        if (state.floating && (state.floating.originLayerId === id || !layer.locked)) {
          commitFloating();
        }
        doc.setLayerProps(id, { locked: !layer.locked });
        renderLayersUI();
      },
      onRename: async function (id) {
        const layer = doc.getLayerById(id);
        if (!layer) return;
        const nextName = await window.RCDialog.prompt('Rename layer:', layer.name, { title: 'Rename Layer', okText: 'Rename' });
        if (nextName && nextName.trim() && nextName.trim() !== layer.name) {
          const prevName = layer.name;
          const clean = nextName.trim();
          doc.setLayerProps(id, { name: clean });
          pushStructural('Rename layer', function () {
            doc.setLayerProps(id, { name: prevName });
            renderLayersUI();
          }, function () {
            doc.setLayerProps(id, { name: clean });
            renderLayersUI();
          });
          markDirty(true);
          renderLayersUI();
        }
      },
      onReorder: function (fromIdx, toIdx) {
        commitFloating();
        if (!doc.reorderLayer(fromIdx, toIdx)) return;
        pushStructural('Reorder layer', function () {
          doc.reorderLayer(toIdx, fromIdx);
          scheduleRender(true);
        }, function () {
          doc.reorderLayer(fromIdx, toIdx);
          scheduleRender(true);
        });
        markDirty(true);
        scheduleRender(true);
      }
    });
  }

  function pushStructural(label, undoFn, redoFn, bytes) {
    history.push({
      type: 'structural',
      label: label,
      undo: undoFn,
      redo: redoFn,
      bytes: bytes || 0
    });
    updateHistoryUI();
  }

  function pushSnapshotCommand(label, beforeSnap, afterSnap) {
    const bytes = (
      beforeSnap.layers.length * beforeSnap.width * beforeSnap.height +
      afterSnap.layers.length * afterSnap.width * afterSnap.height
    ) * 4;
    pushStructural(label, function () {
      doc.restoreAllLayers(beforeSnap);
      state.selection = null;
      fitToViewport();
      scheduleRender(true);
    }, function () {
      doc.restoreAllLayers(afterSnap);
      state.selection = null;
      fitToViewport();
      scheduleRender(true);
    }, bytes);
  }

  /* ------------------------------------------------------------------------
     Color & Tool Selection
     ------------------------------------------------------------------------ */

  function setColor(hex) {
    if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return;
    const norm = hex.toLowerCase();
    state.color = norm;
    const picker = document.getElementById('color-picker');
    const input = document.getElementById('color-hex');
    if (picker) picker.value = norm;
    if (input) input.value = norm;

    state.recentColors = [norm].concat(state.recentColors.filter(function (c) { return c !== norm; })).slice(0, 8);
    UI.renderSwatchGrid(document.getElementById('recent-colors'), state.recentColors, setColor);
  }

  function setTool(tool) {
    if (state.tool === tool) return;
    commitTextEditor();
    if (tool !== 'move') commitFloating();
    state.tool = tool;
    const btns = document.querySelectorAll('.tool-btn[data-tool]');
    for (let i = 0; i < btns.length; i++) {
      const isMatch = btns[i].getAttribute('data-tool') === tool;
      btns[i].classList.toggle('is-active', isMatch);
      btns[i].setAttribute('aria-pressed', isMatch ? 'true' : 'false');
    }
    UI.updateToolOptionsVisibility(tool);
    updateViewportCursor();
    scheduleOverlay();
  }

  function updateViewportCursor() {
    viewportStage.classList.remove('is-hand', 'is-zoom', 'is-move', 'is-panning');
    if (state.activePan) viewportStage.classList.add('is-panning');
    else if (state.spaceDown || state.tool === 'hand') viewportStage.classList.add('is-hand');
    else if (state.tool === 'zoom') viewportStage.classList.add('is-zoom');
    else if (state.tool === 'move') viewportStage.classList.add('is-move');
  }

  /* ------------------------------------------------------------------------
     Floating Selection / Move Helpers
     ------------------------------------------------------------------------ */

  function liftSelectionToFloating() {
    const layer = doc.getActiveLayer();
    if (!layer || layer.locked || state.floating) return false;
    const sel = state.selection ? Tools.clampRect(state.selection, doc.width, doc.height) : null;
    if (!sel || sel.w < 1 || sel.h < 1) {
      // Lift entire active layer content
      const before = layer.ctx.getImageData(0, 0, doc.width, doc.height);
      const buf = document.createElement('canvas');
      buf.width = doc.width;
      buf.height = doc.height;
      buf.getContext('2d').drawImage(layer.canvas, 0, 0);
      layer.ctx.clearRect(0, 0, doc.width, doc.height);
      state.floating = {
        canvas: buf,
        x: 0,
        y: 0,
        w: doc.width,
        h: doc.height,
        originLayerId: layer.id,
        beforeRect: { x: 0, y: 0, w: doc.width, h: doc.height },
        beforeData: before
      };
      return true;
    }

    const before = layer.ctx.getImageData(0, 0, doc.width, doc.height);
    const buf = document.createElement('canvas');
    buf.width = sel.w;
    buf.height = sel.h;
    buf.getContext('2d').drawImage(layer.canvas, sel.x, sel.y, sel.w, sel.h, 0, 0, sel.w, sel.h);
    layer.ctx.clearRect(sel.x, sel.y, sel.w, sel.h);
    state.floating = {
      canvas: buf,
      x: sel.x,
      y: sel.y,
      w: sel.w,
      h: sel.h,
      originLayerId: layer.id,
      beforeRect: { x: 0, y: 0, w: doc.width, h: doc.height },
      beforeData: before
    };
    return true;
  }

  function commitFloating() {
    if (!state.floating) return;
    const f = state.floating;
    const layer = doc.getLayerById(f.originLayerId) || doc.getActiveLayer();
    if (!layer || layer.locked) return;
    state.floating = null;
    layer.ctx.drawImage(f.canvas, Math.round(f.x), Math.round(f.y));
    const after = layer.ctx.getImageData(0, 0, doc.width, doc.height);
    if (f.beforeData) {
      history.push({
        type: 'pixel',
        label: 'Move selection',
        layerId: layer.id,
        rect: f.beforeRect,
        before: f.beforeData,
        after: after
      });
    }
    if (state.selection) {
      state.selection = { x: Math.round(f.x), y: Math.round(f.y), w: f.w, h: f.h };
    }
    markDirty(true);
    scheduleRender(true);
  }

  /* ------------------------------------------------------------------------
     Text Tool Overlay
     ------------------------------------------------------------------------ */

  function openTextEditor(docX, docY, clientX, clientY) {
    const layer = doc.getActiveLayer();
    if (!layer || layer.locked) {
      UI.showAlert('Unlock or select a layer before adding text.', 'error');
      return;
    }
    state.textAnchor = { x: Math.round(docX), y: Math.round(docY) };
    const rect = viewportStage.getBoundingClientRect();
    textEditorWrap.style.left = Math.min(rect.width - 210, Math.max(8, clientX - rect.left)) + 'px';
    textEditorWrap.style.top = Math.min(rect.height - 96, Math.max(8, clientY - rect.top)) + 'px';
    textEditorInput.value = '';
    textEditorWrap.hidden = false;
    textEditorInput.focus();
  }

  function commitTextEditor() {
    if (textEditorWrap.hidden || !state.textAnchor) return;
    const text = textEditorInput.value;
    const anchor = state.textAnchor;
    textEditorWrap.hidden = true;
    state.textAnchor = null;
    if (!text.trim()) return;

    const layer = doc.getActiveLayer();
    if (!layer || layer.locked) return;

    const lines = text.split(/\r?\n/);
    const lineHeight = Math.round(state.fontSize * 1.25);

    const before = layer.ctx.getImageData(0, 0, doc.width, doc.height);
    layer.ctx.save();
    layer.ctx.globalAlpha = state.opacity;
    layer.ctx.fillStyle = state.color;
    layer.ctx.font = state.fontSize + 'px ' + state.fontFamily;
    layer.ctx.textBaseline = 'top';
    let maxLineW = 0;
    for (let i = 0; i < lines.length; i++) {
      layer.ctx.fillText(lines[i], anchor.x, anchor.y + i * lineHeight);
      const m = layer.ctx.measureText(lines[i]).width;
      if (m > maxLineW) maxLineW = m;
    }
    layer.ctx.restore();

    const dirty = Tools.clampRect({
      x: anchor.x - 4,
      y: anchor.y - 4,
      w: Math.ceil(maxLineW) + 8,
      h: lines.length * lineHeight + 8
    }, doc.width, doc.height);

    if (dirty) {
      const beforeCrop = extractSubImageData(before, doc.width, dirty);
      const afterCrop = layer.ctx.getImageData(dirty.x, dirty.y, dirty.w, dirty.h);
      history.push({
        type: 'pixel',
        label: 'Text',
        layerId: layer.id,
        rect: dirty,
        before: beforeCrop,
        after: afterCrop
      });
    }

    markDirty(true);
    scheduleRender(true);
  }

  function cancelTextEditor() {
    textEditorWrap.hidden = true;
    state.textAnchor = null;
  }

  function extractSubImageData(fullData, fullW, rect) {
    const out = new ImageData(rect.w, rect.h);
    const src = fullData.data;
    const dst = out.data;
    for (let y = 0; y < rect.h; y++) {
      const srcStart = ((rect.y + y) * fullW + rect.x) * 4;
      const dstStart = y * rect.w * 4;
      dst.set(src.subarray(srcStart, srcStart + rect.w * 4), dstStart);
    }
    return out;
  }

  /* ------------------------------------------------------------------------
     Pointer Handling (Mouse, Touch, Pen, Pinch Zoom)
     ------------------------------------------------------------------------ */

  function getDocPoint(e) {
    const rect = displayCanvas.getBoundingClientRect();
    return Engine.screenToCanvas(e.clientX, e.clientY, rect, doc.width, doc.height);
  }

  function ensureActiveWritableLayer() {
    const layer = doc.getActiveLayer();
    if (!layer) return null;
    if (layer.locked) {
      UI.showAlert('Active layer "' + layer.name + '" is locked.', 'error');
      return null;
    }
    return layer;
  }

  function cloneCanvasForBefore(srcCanvas) {
    const c = document.createElement('canvas');
    c.width = srcCanvas.width;
    c.height = srcCanvas.height;
    c.getContext('2d').drawImage(srcCanvas, 0, 0);
    return c;
  }

  function pickColorAt(docX, docY) {
    const px = Math.floor(docX);
    const py = Math.floor(docY);
    if (px < 0 || py < 0 || px >= doc.width || py >= doc.height) return;
    const data = displayCtx.getImageData(px, py, 1, 1).data;
    if (data[3] === 0) return;
    setColor(Engine.rgbaToHex(data[0], data[1], data[2]));
  }

  function runFloodFill(docX, docY) {
    const layer = ensureActiveWritableLayer();
    if (!layer) return;
    const sx = Math.floor(docX);
    const sy = Math.floor(docY);
    if (sx < 0 || sy < 0 || sx >= doc.width || sy >= doc.height) return;

    const imgData = layer.ctx.getImageData(0, 0, doc.width, doc.height);
    const fillRgba = Engine.hexToRgba(state.color, state.opacity);
    const res = Tools.floodFillImageData(imgData.data, doc.width, doc.height, sx, sy, fillRgba, state.tolerance);
    if (!res.changed || !res.dirtyRect) return;

    const r = res.dirtyRect;
    const before = layer.ctx.getImageData(r.x, r.y, r.w, r.h);
    layer.ctx.putImageData(imgData, 0, 0, r.x, r.y, r.w, r.h);
    const after = layer.ctx.getImageData(r.x, r.y, r.w, r.h);

    history.push({
      type: 'pixel',
      label: 'Fill',
      layerId: layer.id,
      rect: r,
      before: before,
      after: after
    });
    markDirty(true);
    scheduleRender(true);
  }

  viewportStage.addEventListener('pointerdown', function (e) {
    UI.closeAllMenus();
    if (UI.isModalOpen()) return;
    if (textEditorWrap.contains(e.target)) return;

    viewportStage.setPointerCapture(e.pointerId);
    state.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // Two-or-more-finger touch pinch/gesture guard
    if (state.pointers.size >= 2) {
      if (state.pointers.size === 2) {
        if (state.activeStroke && state.activeStroke.beforeCanvas) {
          const st = state.activeStroke;
          const activeLayer = doc.getLayerById(st.layerId);
          if (activeLayer) {
            activeLayer.ctx.clearRect(0, 0, doc.width, doc.height);
            activeLayer.ctx.drawImage(st.beforeCanvas, 0, 0);
            scheduleRender(false);
          }
        }
        state.activeStroke = null;
        state.activeShape = null;
        state.activeSelect = null;
        const pts = Array.from(state.pointers.values());
        state.pinchState = {
          dist: Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y),
          midX: (pts[0].x + pts[1].x) / 2,
          midY: (pts[0].y + pts[1].y) / 2,
          zoom: state.zoom,
          panX: state.panX,
          panY: state.panY
        };
      }
      return;
    }

    // Pan via Hand tool, Spacebar, or Middle mouse button
    if (state.tool === 'hand' || state.spaceDown || e.button === 1) {
      state.activePan = { startX: e.clientX, startY: e.clientY, origPanX: state.panX, origPanY: state.panY };
      updateViewportCursor();
      return;
    }

    if (e.button !== 0) return;

    const pt = getDocPoint(e);
    state.cursorPos = pt;

    // Eyedropper or Alt+click
    if (state.tool === 'eyedropper' || e.altKey) {
      if (state.tool === 'zoom') {
        zoomAt(0.8, e.clientX, e.clientY);
      } else {
        pickColorAt(pt.x, pt.y);
      }
      return;
    }

    if (state.tool === 'zoom') {
      zoomAt(1.25, e.clientX, e.clientY);
      return;
    }

    if (state.tool === 'fill') {
      runFloodFill(pt.x, pt.y);
      return;
    }

    if (state.tool === 'text') {
      commitTextEditor();
      openTextEditor(pt.x, pt.y, e.clientX, e.clientY);
      return;
    }

    if (state.tool === 'select') {
      commitFloating();
      state.activeSelect = { x0: pt.x, y0: pt.y, x1: pt.x, y1: pt.y };
      scheduleOverlay();
      return;
    }

    if (state.tool === 'move') {
      if (!state.floating && !liftSelectionToFloating()) return;
      state.activeMove = { startX: pt.x, startY: pt.y, origX: state.floating.x, origY: state.floating.y };
      scheduleRender(false);
      return;
    }

    if (state.tool === 'line' || state.tool === 'rect' || state.tool === 'ellipse') {
      if (!ensureActiveWritableLayer()) return;
      state.activeShape = { type: state.tool, x0: pt.x, y0: pt.y, x1: pt.x, y1: pt.y };
      scheduleOverlay();
      return;
    }

    if (state.tool === 'brush' || state.tool === 'eraser') {
      const layer = ensureActiveWritableLayer();
      if (!layer) return;
      const beforeCanvas = cloneCanvasForBefore(layer.canvas);
      const pressure = e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : 1;
      const dirty = Tools.stampPoint(layer.ctx, pt.x, pt.y, {
        size: state.size,
        hardness: state.hardness,
        color: state.color,
        opacity: state.opacity,
        pressure: pressure,
        usePressure: state.usePressure && e.pointerType === 'pen',
        isEraser: state.tool === 'eraser'
      });
      state.activeStroke = {
        layerId: layer.id,
        beforeCanvas: beforeCanvas,
        lastPt: { x: pt.x, y: pt.y, pressure: pressure },
        dirtyRect: Tools.clampRect(dirty, doc.width, doc.height),
        isEraser: state.tool === 'eraser',
        isPen: e.pointerType === 'pen'
      };
      scheduleRender(false);
    }
  });

  viewportStage.addEventListener('pointermove', function (e) {
    if (state.pointers.has(e.pointerId)) {
      state.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    const pt = getDocPoint(e);
    state.cursorPos = pt;
    const coordsEl = document.getElementById('status-coords');
    if (coordsEl) {
      coordsEl.textContent = Math.round(pt.x) + ', ' + Math.round(pt.y);
    }

    // Pinch zoom
    if (state.pinchState && state.pointers.size >= 2) {
      const pts = Array.from(state.pointers.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      if (state.pinchState.dist > 10) {
        const rect = viewportStage.getBoundingClientRect();
        const scaleRatio = dist / state.pinchState.dist;
        const newZoom = Engine.clampZoom(state.pinchState.zoom * scaleRatio);
        const docX = (state.pinchState.midX - rect.left - state.pinchState.panX) / state.pinchState.zoom;
        const docY = (state.pinchState.midY - rect.top - state.pinchState.panY) / state.pinchState.zoom;
        state.zoom = newZoom;
        state.panX = (midX - rect.left) - docX * newZoom;
        state.panY = (midY - rect.top) - docY * newZoom;
        applyViewportTransform();
      }
      return;
    }

    if (state.activePan) {
      state.panX = state.activePan.origPanX + (e.clientX - state.activePan.startX);
      state.panY = state.activePan.origPanY + (e.clientY - state.activePan.startY);
      applyViewportTransform();
      return;
    }

    if (state.activeMove && state.floating) {
      state.floating.x = Math.round(state.activeMove.origX + (pt.x - state.activeMove.startX));
      state.floating.y = Math.round(state.activeMove.origY + (pt.y - state.activeMove.startY));
      scheduleRender(false);
      return;
    }

    if (state.activeSelect) {
      let x1 = pt.x;
      let y1 = pt.y;
      if (e.shiftKey) {
        const c = Tools.constrainRect(state.activeSelect.x0, state.activeSelect.y0, x1, y1);
        x1 = c.x;
        y1 = c.y;
      }
      state.activeSelect.x1 = x1;
      state.activeSelect.y1 = y1;
      scheduleOverlay();
      return;
    }

    if (state.activeShape) {
      let x1 = pt.x;
      let y1 = pt.y;
      if (e.shiftKey) {
        const c = state.activeShape.type === 'line'
          ? Tools.constrainLine(state.activeShape.x0, state.activeShape.y0, x1, y1)
          : Tools.constrainRect(state.activeShape.x0, state.activeShape.y0, x1, y1);
        x1 = c.x;
        y1 = c.y;
      }
      state.activeShape.x1 = x1;
      state.activeShape.y1 = y1;
      scheduleOverlay();
      return;
    }

    if (state.activeStroke) {
      const layer = doc.getLayerById(state.activeStroke.layerId);
      if (!layer) return;
      const events = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [e];
      const list = events && events.length > 0 ? events : [e];
      const spacing = Math.max(1, state.size * 0.18);

      for (let i = 0; i < list.length; i++) {
        const ce = list[i];
        const cp = getDocPoint(ce);
        const pressure = state.activeStroke.isPen && ce.pressure > 0 ? ce.pressure : 1;
        const pts = Tools.interpolatePoints(state.activeStroke.lastPt, { x: cp.x, y: cp.y, pressure: pressure }, spacing);
        for (let j = 0; j < pts.length; j++) {
          const sp = pts[j];
          const rect = Tools.stampPoint(layer.ctx, sp.x, sp.y, {
            size: state.size,
            hardness: state.hardness,
            color: state.color,
            opacity: state.opacity,
            pressure: sp.pressure,
            usePressure: state.usePressure && state.activeStroke.isPen,
            isEraser: state.activeStroke.isEraser
          });
          state.activeStroke.dirtyRect = Tools.mergeDirtyRects(state.activeStroke.dirtyRect, rect, doc.width, doc.height);
        }
        state.activeStroke.lastPt = { x: cp.x, y: cp.y, pressure: pressure };
      }
      scheduleRender(false);
      return;
    }

    scheduleOverlay();
  });

  function finishPointer(e) {
    state.pointers.delete(e.pointerId);
    if (state.pointers.size < 2) {
      state.pinchState = null;
    }

    if (state.activePan) {
      state.activePan = null;
      updateViewportCursor();
    }

    if (state.activeMove) {
      state.activeMove = null;
      scheduleRender(true);
    }

    if (state.activeSelect) {
      const r = normalizeRect(state.activeSelect.x0, state.activeSelect.y0, state.activeSelect.x1, state.activeSelect.y1);
      state.activeSelect = null;
      const clamped = Tools.clampRect(r, doc.width, doc.height);
      state.selection = clamped && clamped.w >= 2 && clamped.h >= 2 ? clamped : null;
      updateHistoryUI();
      scheduleOverlay();
    }

    if (state.activeShape) {
      const s = state.activeShape;
      state.activeShape = null;
      const layer = doc.getActiveLayer();
      if (layer && !layer.locked) {
        const beforeCanvas = cloneCanvasForBefore(layer.canvas);
        const dirty = Tools.drawShape(layer.ctx, s.type, s.x0, s.y0, s.x1, s.y1, {
          lineWidth: state.size,
          opacity: state.opacity,
          strokeColor: state.color,
          fillColor: state.color,
          mode: state.shapeMode
        });
        const clamped = Tools.clampRect(dirty, doc.width, doc.height);
        if (clamped) {
          const bCtx = beforeCanvas.getContext('2d');
          history.push({
            type: 'pixel',
            label: s.type,
            layerId: layer.id,
            rect: clamped,
            before: bCtx.getImageData(clamped.x, clamped.y, clamped.w, clamped.h),
            after: layer.ctx.getImageData(clamped.x, clamped.y, clamped.w, clamped.h)
          });
          markDirty(true);
        }
      }
      scheduleRender(true);
    }

    if (state.activeStroke) {
      const st = state.activeStroke;
      state.activeStroke = null;
      const layer = doc.getLayerById(st.layerId);
      if (layer && st.dirtyRect) {
        const r = st.dirtyRect;
        const bCtx = st.beforeCanvas.getContext('2d');
        history.push({
          type: 'pixel',
          label: st.isEraser ? 'Eraser' : 'Brush',
          layerId: layer.id,
          rect: r,
          before: bCtx.getImageData(r.x, r.y, r.w, r.h),
          after: layer.ctx.getImageData(r.x, r.y, r.w, r.h)
        });
        markDirty(true);
      }
      scheduleRender(true);
    }
  }

  viewportStage.addEventListener('pointerup', finishPointer);
  viewportStage.addEventListener('pointercancel', finishPointer);
  viewportStage.addEventListener('pointerleave', function () {
    state.cursorPos = null;
    scheduleOverlay();
  });

  viewportStage.addEventListener('wheel', function (e) {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      zoomAt(e.deltaY < 0 ? 1.15 : 0.87, e.clientX, e.clientY);
    } else {
      e.preventDefault();
      state.panX -= e.deltaX;
      state.panY -= e.deltaY;
      applyViewportTransform();
    }
  }, { passive: false });

  /* ------------------------------------------------------------------------
     Selection & Clipboard Actions
     ------------------------------------------------------------------------ */

  function copySelection() {
    commitFloating();
    const sel = state.selection ? Tools.clampRect(state.selection, doc.width, doc.height)
      : { x: 0, y: 0, w: doc.width, h: doc.height };
    const layer = doc.getActiveLayer();
    if (!layer || !sel || sel.w < 1 || sel.h < 1) return;
    const c = document.createElement('canvas');
    c.width = sel.w;
    c.height = sel.h;
    c.getContext('2d').drawImage(layer.canvas, sel.x, sel.y, sel.w, sel.h, 0, 0, sel.w, sel.h);
    state.clipboardCanvas = c;
    UI.showAlert('Copied ' + sel.w + '×' + sel.h + ' px to clipboard.', 'ok', 2000);
  }

  function cutSelection() {
    const layer = ensureActiveWritableLayer();
    if (!layer) return;
    copySelection();
    deleteSelection();
  }

  function deleteSelection() {
    const layer = ensureActiveWritableLayer();
    if (!layer) return;
    if (state.floating) {
      const f = state.floating;
      state.floating = null;
      if (f.beforeData) {
        history.push({
          type: 'pixel',
          label: 'Delete selection',
          layerId: layer.id,
          rect: f.beforeRect,
          before: f.beforeData,
          after: layer.ctx.getImageData(0, 0, doc.width, doc.height)
        });
      }
      state.selection = null;
      markDirty(true);
      scheduleRender(true);
      return;
    }
    const sel = state.selection ? Tools.clampRect(state.selection, doc.width, doc.height) : null;
    if (!sel) return;
    const before = layer.ctx.getImageData(sel.x, sel.y, sel.w, sel.h);
    layer.ctx.clearRect(sel.x, sel.y, sel.w, sel.h);
    const after = layer.ctx.getImageData(sel.x, sel.y, sel.w, sel.h);
    history.push({
      type: 'pixel',
      label: 'Delete selection',
      layerId: layer.id,
      rect: sel,
      before: before,
      after: after
    });
    markDirty(true);
    scheduleRender(true);
  }

  function pasteInternal() {
    if (!state.clipboardCanvas) return;
    commitFloating();
    const layer = ensureActiveWritableLayer();
    if (!layer) return;
    const before = layer.ctx.getImageData(0, 0, doc.width, doc.height);
    const buf = document.createElement('canvas');
    buf.width = state.clipboardCanvas.width;
    buf.height = state.clipboardCanvas.height;
    buf.getContext('2d').drawImage(state.clipboardCanvas, 0, 0);
    const px = Math.max(0, Math.round((doc.width - buf.width) / 2));
    const py = Math.max(0, Math.round((doc.height - buf.height) / 2));
    state.floating = {
      canvas: buf,
      x: px,
      y: py,
      w: buf.width,
      h: buf.height,
      originLayerId: layer.id,
      beforeRect: { x: 0, y: 0, w: doc.width, h: doc.height },
      beforeData: before
    };
    state.selection = { x: px, y: py, w: buf.width, h: buf.height };
    setTool('move');
    scheduleRender(false);
  }

  /* ------------------------------------------------------------------------
     File Import / Open / Project Save & Export
     ------------------------------------------------------------------------ */

  async function confirmDiscardIfDirty() {
    if (!state.dirty) return true;
    const choice = await UI.confirmDialog({
      title: 'Unsaved Changes',
      message: 'You have unsaved changes in the current document. Discard them and continue?',
      buttons: [
        { label: 'Cancel', value: 'cancel', primary: false },
        { label: 'Discard Changes', value: 'discard', primary: true }
      ]
    });
    return choice === 'discard';
  }

  async function handleIncomingFile(file, forceMode) {
    if (!file) return;
    if (/\.paint\.json$/i.test(file.name) || (file.type === 'application/json' && /\.json$/i.test(file.name))) {
      await handleOpenProjectFile(file);
      return;
    }

    let opened;
    try {
      opened = await FileIO.openImageFile(file);
    } catch (err) {
      UI.showAlert(err && err.message ? err.message : 'Failed to open image.', 'error');
      return;
    }

    try {
      let targetW = opened.width;
      let targetH = opened.height;

      if (opened.needsScale) {
        const res = await UI.confirmDialog({
          title: 'Image Exceeds 4K Limit',
          message: 'This image is ' + opened.width + '×' + opened.height + ' px, exceeding the 4K pixel-area cap (3840×2160). Scale it down to ' + opened.scaledWidth + '×' + opened.scaledHeight + ' px (preserving aspect ratio)?',
          buttons: [
            { label: 'Cancel', value: 'cancel', primary: false },
            { label: 'Scale Down & Open', value: 'scale', primary: true }
          ]
        });
        if (res !== 'scale') return;
        targetW = opened.scaledWidth;
        targetH = opened.scaledHeight;
      }

      let mode = forceMode;
      if (!mode) {
        if (state.dirty) {
          const choice = await UI.confirmDialog({
            title: 'Open Image',
            message: 'Open "' + opened.name + '" as a new document or place it as a new layer?',
            buttons: [
              { label: 'Cancel', value: 'cancel', primary: false },
              { label: 'Place as Layer', value: 'place', primary: false },
              { label: 'New Document', value: 'new', primary: true }
            ]
          });
          if (choice === 'cancel' || !choice) return;
          mode = choice;
        } else {
          mode = 'new';
        }
      }

      if (mode === 'place') {
        if (!doc.canAddLayer()) {
          UI.showAlert('Maximum layer limit (' + doc.maxLayers + ') reached.', 'error');
          return;
        }
        const beforeSnap = doc.captureAllLayers();
        const layer = doc.addLayer({ name: opened.name.replace(/\.[^.]+$/, '') || 'Image' });
        const scale = Math.min(1, doc.width / targetW, doc.height / targetH);
        const dw = Math.round(targetW * scale);
        const dh = Math.round(targetH * scale);
        const dx = Math.round((doc.width - dw) / 2);
        const dy = Math.round((doc.height - dh) / 2);
        layer.ctx.imageSmoothingEnabled = true;
        layer.ctx.imageSmoothingQuality = 'high';
        layer.ctx.drawImage(opened.source, dx, dy, dw, dh);
        const afterSnap = doc.captureAllLayers();
        pushSnapshotCommand('Place image', beforeSnap, afterSnap);
        markDirty(true);
        scheduleRender(true);
        UI.showAlert('Placed "' + opened.name + '" as a new layer.', 'ok');
      } else {
        commitFloating();
        doc.init(targetW, targetH, 'transparent');
        const base = doc.getActiveLayer();
        base.name = opened.name.replace(/\.[^.]+$/, '') || 'Background';
        base.ctx.imageSmoothingEnabled = true;
        base.ctx.imageSmoothingQuality = 'high';
        base.ctx.drawImage(opened.source, 0, 0, targetW, targetH);
        state.docName = base.name;
        state.selection = null;
        history.clear();
        markDirty(false);
        syncCanvasDimensions();
        fitToViewport();
        scheduleRender(true);
        UI.showAlert('Opened "' + opened.name + '" (' + targetW + '×' + targetH + ').', 'ok');
      }
    } finally {
      opened.close();
    }
  }

  async function handleOpenProjectFile(file) {
    if (!file) return;
    if (!(await confirmDiscardIfDirty())) return;
    let project;
    try {
      project = await FileIO.loadProjectFile(file, doc.maxLayers);
    } catch (err) {
      UI.showAlert(err && err.message ? err.message : 'Failed to open project.', 'error');
      return;
    }

    try {
      applyLoadedProject(project, file.name.replace(/\.paint\.json$/i, ''));
      UI.showAlert('Loaded project "' + file.name + '" (' + project.layers.length + ' layers).', 'ok');
    } finally {
      for (let i = 0; i < project.layers.length; i++) {
        project.layers[i].decoded.close();
      }
    }
  }

  function applyLoadedProject(project, name) {
    commitFloating();
    doc.width = project.width;
    doc.height = project.height;
    doc.layers = project.layers.map(function (l) {
      const layer = doc.createLayer({
        id: l.id,
        name: l.name,
        visible: l.visible,
        opacity: l.opacity,
        blendMode: l.blendMode,
        locked: l.locked
      });
      layer.ctx.drawImage(l.decoded.source, 0, 0, doc.width, doc.height);
      return layer;
    });
    doc.activeLayerId = project.activeLayerId;
    state.docName = name || 'painting';
    state.selection = null;
    history.clear();
    markDirty(false);
    syncCanvasDimensions();
    fitToViewport();
    scheduleRender(true);
  }

  async function saveProject() {
    commitFloating();
    try {
      const json = FileIO.serializeProject(doc);
      const saved = await FileIO.saveProjectFile(json, state.docName);
      if (saved) {
        markDirty(false);
        FileIO.autosaveClear();
        UI.showAlert('Saved project as ' + state.docName + '.paint.json.', 'ok');
      }
    } catch (err) {
      UI.showAlert(err && err.message ? err.message : 'Failed to save project.', 'error');
    }
  }

  function openNewDocModal() {
    document.getElementById('new-error').hidden = true;
    UI.openModal('modal-new');
  }

  function openResizeModal() {
    document.getElementById('resize-width').value = String(doc.width);
    document.getElementById('resize-height').value = String(doc.height);
    document.getElementById('resize-error').hidden = true;
    UI.openModal('modal-resize');
  }

  function openExportModal() {
    document.getElementById('export-filename').value = state.docName || 'painting';
    syncExportFormatFields();
    UI.openModal('modal-export');
  }

  function syncExportFormatFields() {
    const fmt = document.getElementById('export-format').value;
    document.getElementById('export-quality-row').hidden = fmt === 'png';
    document.getElementById('export-bg-row').hidden = fmt !== 'jpeg';
  }

  /* ------------------------------------------------------------------------
     Menu & Button Actions
     ------------------------------------------------------------------------ */

  function performAction(action) {
    UI.closeAllMenus();
    switch (action) {
      case 'new-doc':
        openNewDocModal();
        break;
      case 'open-image':
        if (typeof window.showOpenFilePicker === 'function') {
          window.showOpenFilePicker({
            types: [{
              description: 'Images',
              accept: { 'image/*': ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.avif', '.svg', '.ico'] }
            }]
          }).then(function (handles) {
            if (handles && handles[0]) return handles[0].getFile().then(function (f) { return handleIncomingFile(f); });
          }).catch(function (err) {
            if (err && err.name !== 'AbortError') document.getElementById('input-open-image').click();
          });
        } else {
          document.getElementById('input-open-image').click();
        }
        break;
      case 'place-image':
        document.getElementById('input-place-image').click();
        break;
      case 'open-project':
        document.getElementById('input-open-project').click();
        break;
      case 'save-project':
        saveProject();
        break;
      case 'export-image':
        openExportModal();
        break;
      case 'undo':
        commitFloating();
        if (history.undo()) {
          markDirty(true);
          scheduleRender(true);
        }
        break;
      case 'redo':
        commitFloating();
        if (history.redo()) {
          markDirty(true);
          scheduleRender(true);
        }
        break;
      case 'cut':
        cutSelection();
        break;
      case 'copy':
        copySelection();
        break;
      case 'paste':
        pasteInternal();
        break;
      case 'select-all':
        commitFloating();
        state.selection = { x: 0, y: 0, w: doc.width, h: doc.height };
        updateHistoryUI();
        scheduleOverlay();
        break;
      case 'deselect':
        commitFloating();
        state.selection = null;
        updateHistoryUI();
        scheduleOverlay();
        break;
      case 'clear-layer': {
        commitFloating();
        const layer = ensureActiveWritableLayer();
        if (!layer) break;
        const before = layer.ctx.getImageData(0, 0, doc.width, doc.height);
        doc.clearLayer(layer.id);
        const after = layer.ctx.getImageData(0, 0, doc.width, doc.height);
        history.push({
          type: 'pixel',
          label: 'Clear layer',
          layerId: layer.id,
          rect: { x: 0, y: 0, w: doc.width, h: doc.height },
          before: before,
          after: after
        });
        markDirty(true);
        scheduleRender(true);
        break;
      }
      case 'resize-canvas':
        openResizeModal();
        break;
      case 'crop-selection': {
        commitFloating();
        const sel = state.selection ? Tools.clampRect(state.selection, doc.width, doc.height) : null;
        if (!sel || sel.w < 1 || sel.h < 1) {
          UI.showAlert('Make a selection before cropping.', 'error');
          break;
        }
        const beforeSnap = doc.captureAllLayers();
        doc.cropDocument(sel.x, sel.y, sel.w, sel.h);
        const afterSnap = doc.captureAllLayers();
        pushSnapshotCommand('Crop', beforeSnap, afterSnap);
        state.selection = null;
        markDirty(true);
        syncCanvasDimensions();
        fitToViewport();
        scheduleRender(true);
        break;
      }
      case 'flip-h': {
        commitFloating();
        const beforeSnap = doc.captureAllLayers();
        doc.flipDocument('h');
        pushSnapshotCommand('Flip horizontal', beforeSnap, doc.captureAllLayers());
        markDirty(true);
        scheduleRender(true);
        break;
      }
      case 'flip-v': {
        commitFloating();
        const beforeSnap = doc.captureAllLayers();
        doc.flipDocument('v');
        pushSnapshotCommand('Flip vertical', beforeSnap, doc.captureAllLayers());
        markDirty(true);
        scheduleRender(true);
        break;
      }
      case 'rotate-cw': {
        commitFloating();
        const beforeSnap = doc.captureAllLayers();
        doc.rotateDocument90('cw');
        pushSnapshotCommand('Rotate 90° CW', beforeSnap, doc.captureAllLayers());
        state.selection = null;
        markDirty(true);
        syncCanvasDimensions();
        fitToViewport();
        scheduleRender(true);
        break;
      }
      case 'rotate-ccw': {
        commitFloating();
        const beforeSnap = doc.captureAllLayers();
        doc.rotateDocument90('ccw');
        pushSnapshotCommand('Rotate 90° CCW', beforeSnap, doc.captureAllLayers());
        state.selection = null;
        markDirty(true);
        syncCanvasDimensions();
        fitToViewport();
        scheduleRender(true);
        break;
      }
    }
  }

  /* ------------------------------------------------------------------------
     Event Bindings
     ------------------------------------------------------------------------ */

  function bindEvents() {
    // Alert close
    document.getElementById('alert-close').addEventListener('click', UI.hideAlert);

    // Menus
    const menuBtns = document.querySelectorAll('.menu-btn[data-menu]');
    for (let i = 0; i < menuBtns.length; i++) {
      menuBtns[i].addEventListener('click', function (e) {
        e.stopPropagation();
        UI.toggleMenu(e.currentTarget.getAttribute('data-menu'));
      });
    }
    const menuItems = document.querySelectorAll('.menu-item[data-action]');
    for (let i = 0; i < menuItems.length; i++) {
      menuItems[i].addEventListener('click', function (e) {
        performAction(e.currentTarget.getAttribute('data-action'));
      });
    }
    document.addEventListener('click', function (e) {
      if (!e.target.closest('.menu-wrap')) UI.closeAllMenus();
    });

    // Quick undo / redo / zoom
    document.getElementById('btn-undo').addEventListener('click', function () { performAction('undo'); });
    document.getElementById('btn-redo').addEventListener('click', function () { performAction('redo'); });
    document.getElementById('btn-zoom-in').addEventListener('click', function () { zoomAt(1.25); });
    document.getElementById('btn-zoom-out').addEventListener('click', function () { zoomAt(0.8); });
    document.getElementById('btn-zoom-fit').addEventListener('click', fitToViewport);

    // Mobile inspector drawer
    document.getElementById('btn-toggle-inspector').addEventListener('click', function (e) {
      const open = inspectorPanel.classList.toggle('is-open');
      e.currentTarget.setAttribute('aria-expanded', open ? 'true' : 'false');
    });

    // Tool buttons
    const toolBtns = document.querySelectorAll('.tool-btn[data-tool]');
    for (let i = 0; i < toolBtns.length; i++) {
      toolBtns[i].addEventListener('click', function (e) {
        setTool(e.currentTarget.getAttribute('data-tool'));
      });
    }

    // Color controls
    document.getElementById('color-picker').addEventListener('input', function (e) {
      setColor(e.target.value);
    });
    document.getElementById('color-hex').addEventListener('change', function (e) {
      let v = e.target.value.trim();
      if (!v.startsWith('#')) v = '#' + v;
      if (/^#[0-9a-fA-F]{6}$/.test(v)) setColor(v);
      else e.target.value = state.color;
    });

    // Tool options
    document.getElementById('opt-size').addEventListener('input', function (e) {
      state.size = parseInt(e.target.value, 10) || 1;
      document.getElementById('opt-size-val').textContent = state.size + 'px';
      scheduleOverlay();
    });
    document.getElementById('opt-opacity').addEventListener('input', function (e) {
      state.opacity = (parseInt(e.target.value, 10) || 100) / 100;
      document.getElementById('opt-opacity-val').textContent = Math.round(state.opacity * 100) + '%';
    });
    document.getElementById('opt-hardness').addEventListener('input', function (e) {
      state.hardness = (parseInt(e.target.value, 10) || 0) / 100;
      document.getElementById('opt-hardness-val').textContent = Math.round(state.hardness * 100) + '%';
    });
    document.getElementById('opt-pressure').addEventListener('change', function (e) {
      state.usePressure = e.target.checked;
    });
    document.getElementById('opt-tolerance').addEventListener('input', function (e) {
      state.tolerance = parseInt(e.target.value, 10) || 0;
      document.getElementById('opt-tolerance-val').textContent = String(state.tolerance);
    });
    document.getElementById('opt-shape-mode').addEventListener('change', function (e) {
      state.shapeMode = e.target.value;
    });
    document.getElementById('opt-font-family').addEventListener('change', function (e) {
      state.fontFamily = e.target.value;
    });
    document.getElementById('opt-font-size').addEventListener('input', function (e) {
      state.fontSize = parseInt(e.target.value, 10) || 36;
      document.getElementById('opt-font-size-val').textContent = state.fontSize + 'px';
    });

    // Text editor buttons
    document.getElementById('text-commit-btn').addEventListener('click', commitTextEditor);
    document.getElementById('text-cancel-btn').addEventListener('click', cancelTextEditor);
    textEditorInput.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        cancelTextEditor();
      } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        commitTextEditor();
      }
    });

    // Layer controls
    document.getElementById('layer-blend').addEventListener('change', function (e) {
      const active = doc.getActiveLayer();
      if (!active) return;
      const prev = active.blendMode;
      const next = e.target.value;
      doc.setLayerProps(active.id, { blendMode: next });
      pushStructural('Change blend mode', function () {
        doc.setLayerProps(active.id, { blendMode: prev });
        scheduleRender(true);
      }, function () {
        doc.setLayerProps(active.id, { blendMode: next });
        scheduleRender(true);
      });
      markDirty(true);
      scheduleRender(true);
    });
    document.getElementById('layer-opacity').addEventListener('input', function (e) {
      const active = doc.getActiveLayer();
      if (!active) return;
      const pct = parseInt(e.target.value, 10);
      document.getElementById('layer-opacity-val').textContent = pct + '%';
      doc.setLayerProps(active.id, { opacity: pct / 100 });
      markDirty(true);
      scheduleRender(true);
    });
    document.getElementById('btn-layer-add').addEventListener('click', function () {
      commitFloating();
      try {
        const beforeSnap = doc.captureAllLayers();
        doc.addLayer({});
        pushSnapshotCommand('Add layer', beforeSnap, doc.captureAllLayers());
        markDirty(true);
        scheduleRender(true);
      } catch (err) {
        UI.showAlert(err.message, 'error');
      }
    });
    document.getElementById('btn-layer-dup').addEventListener('click', function () {
      commitFloating();
      const active = doc.getActiveLayer();
      if (!active) return;
      try {
        const beforeSnap = doc.captureAllLayers();
        doc.duplicateLayer(active.id);
        pushSnapshotCommand('Duplicate layer', beforeSnap, doc.captureAllLayers());
        markDirty(true);
        scheduleRender(true);
      } catch (err) {
        UI.showAlert(err.message, 'error');
      }
    });
    document.getElementById('btn-layer-merge').addEventListener('click', function () {
      commitFloating();
      const active = doc.getActiveLayer();
      if (!active) return;
      const beforeSnap = doc.captureAllLayers();
      if (doc.mergeDown(active.id)) {
        pushSnapshotCommand('Merge down', beforeSnap, doc.captureAllLayers());
        markDirty(true);
        scheduleRender(true);
      }
    });
    document.getElementById('btn-layer-up').addEventListener('click', function () {
      commitFloating();
      const idx = doc.getLayerIndex(doc.activeLayerId);
      if (idx >= 0 && doc.reorderLayer(idx, idx + 1)) {
        pushStructural('Move layer up', function () { doc.reorderLayer(idx + 1, idx); scheduleRender(true); },
          function () { doc.reorderLayer(idx, idx + 1); scheduleRender(true); });
        markDirty(true);
        scheduleRender(true);
      }
    });
    document.getElementById('btn-layer-down').addEventListener('click', function () {
      commitFloating();
      const idx = doc.getLayerIndex(doc.activeLayerId);
      if (idx > 0 && doc.reorderLayer(idx, idx - 1)) {
        pushStructural('Move layer down', function () { doc.reorderLayer(idx - 1, idx); scheduleRender(true); },
          function () { doc.reorderLayer(idx, idx - 1); scheduleRender(true); });
        markDirty(true);
        scheduleRender(true);
      }
    });
    document.getElementById('btn-layer-del').addEventListener('click', function () {
      commitFloating();
      const active = doc.getActiveLayer();
      if (!active || doc.layers.length <= 1) return;
      const beforeSnap = doc.captureAllLayers();
      if (doc.deleteLayer(active.id)) {
        pushSnapshotCommand('Delete layer', beforeSnap, doc.captureAllLayers());
        markDirty(true);
        scheduleRender(true);
      }
    });

    // Hidden file inputs
    document.getElementById('input-open-image').addEventListener('change', function (e) {
      const file = e.target.files && e.target.files[0];
      e.target.value = '';
      if (file) handleIncomingFile(file);
    });
    document.getElementById('input-place-image').addEventListener('change', function (e) {
      const file = e.target.files && e.target.files[0];
      e.target.value = '';
      if (file) handleIncomingFile(file, 'place');
    });
    document.getElementById('input-open-project').addEventListener('change', function (e) {
      const file = e.target.files && e.target.files[0];
      e.target.value = '';
      if (file) handleOpenProjectFile(file);
    });

    // Modal close buttons
    const closeBtns = document.querySelectorAll('[data-close-modal]');
    for (let i = 0; i < closeBtns.length; i++) {
      closeBtns[i].addEventListener('click', function () { UI.closeModal('cancel'); });
    }
    document.getElementById('modal-backdrop').addEventListener('click', function (e) {
      if (e.target.id === 'modal-backdrop') UI.closeModal('cancel');
    });

    // New doc modal
    const presetBtns = document.querySelectorAll('[data-preset]');
    for (let i = 0; i < presetBtns.length; i++) {
      presetBtns[i].addEventListener('click', function (e) {
        const parts = e.currentTarget.getAttribute('data-preset').split('x');
        document.getElementById('new-width').value = parts[0];
        document.getElementById('new-height').value = parts[1];
      });
    }
    document.getElementById('new-bg').addEventListener('change', function (e) {
      document.getElementById('new-bg-color').hidden = e.target.value !== 'custom';
    });
    document.getElementById('btn-confirm-new').addEventListener('click', async function () {
      const w = Number(document.getElementById('new-width').value);
      const h = Number(document.getElementById('new-height').value);
      const errEl = document.getElementById('new-error');
      const check = Engine.validateDimensions(w, h);
      if (!check.ok) {
        errEl.textContent = check.error;
        errEl.hidden = false;
        return;
      }
      const bgSel = document.getElementById('new-bg').value;
      const bg = bgSel === 'custom' ? document.getElementById('new-bg-color').value : bgSel;
      UI.closeModal();
      if (!(await confirmDiscardIfDirty())) return;
      commitFloating();
      doc.init(w, h, bg);
      state.docName = 'painting';
      state.selection = null;
      history.clear();
      markDirty(false);
      syncCanvasDimensions();
      fitToViewport();
      scheduleRender(true);
    });

    // Resize modal
    document.getElementById('resize-mode').addEventListener('change', function (e) {
      document.getElementById('resize-anchor-field').hidden = e.target.value !== 'canvas';
    });
    document.getElementById('btn-confirm-resize').addEventListener('click', function () {
      const w = Number(document.getElementById('resize-width').value);
      const h = Number(document.getElementById('resize-height').value);
      const errEl = document.getElementById('resize-error');
      const check = Engine.validateDimensions(w, h);
      if (!check.ok) {
        errEl.textContent = check.error;
        errEl.hidden = false;
        return;
      }
      const mode = document.getElementById('resize-mode').value;
      const anchor = document.getElementById('resize-anchor').value;
      commitFloating();
      const beforeSnap = doc.captureAllLayers();
      if (mode === 'scale') doc.scaleDocument(w, h);
      else doc.resizeDocument(w, h, anchor);
      pushSnapshotCommand(mode === 'scale' ? 'Scale image' : 'Resize canvas', beforeSnap, doc.captureAllLayers());
      state.selection = null;
      UI.closeModal();
      markDirty(true);
      syncCanvasDimensions();
      fitToViewport();
      scheduleRender(true);
    });

    // Export modal
    document.getElementById('export-format').addEventListener('change', syncExportFormatFields);
    document.getElementById('export-quality').addEventListener('input', function (e) {
      document.getElementById('export-quality-val').textContent = e.target.value + '%';
    });
    document.getElementById('btn-confirm-export').addEventListener('click', async function () {
      const filename = document.getElementById('export-filename').value.trim() || 'painting';
      const format = document.getElementById('export-format').value;
      const quality = (parseInt(document.getElementById('export-quality').value, 10) || 92) / 100;
      const bgColor = document.getElementById('export-bg-color').value || '#ffffff';
      UI.closeModal();
      commitFloating();
      try {
        const saved = await FileIO.exportCanvas(doc, { format: format, quality: quality, bgColor: bgColor, filename: filename });
        if (saved) {
          state.docName = filename;
          UI.showAlert('Exported ' + filename + '.' + (format === 'jpeg' ? 'jpg' : format), 'ok');
        }
      } catch (err) {
        UI.showAlert(err && err.message ? err.message : 'Export failed.', 'error');
      }
    });

    // Drag & Drop onto window
    window.addEventListener('dragenter', function (e) {
      if (!e.dataTransfer || !Array.from(e.dataTransfer.types).includes('Files')) return;
      e.preventDefault();
      state.dragDepth += 1;
      dropOverlay.hidden = false;
    });
    window.addEventListener('dragover', function (e) {
      if (!e.dataTransfer || !Array.from(e.dataTransfer.types).includes('Files')) return;
      e.preventDefault();
    });
    window.addEventListener('dragleave', function (e) {
      if (!e.dataTransfer || !Array.from(e.dataTransfer.types).includes('Files')) return;
      state.dragDepth = Math.max(0, state.dragDepth - 1);
      if (state.dragDepth === 0) dropOverlay.hidden = true;
    });
    window.addEventListener('drop', function (e) {
      if (!e.dataTransfer || !e.dataTransfer.files || e.dataTransfer.files.length === 0) return;
      e.preventDefault();
      state.dragDepth = 0;
      dropOverlay.hidden = true;
      handleIncomingFile(e.dataTransfer.files[0]);
    });

    // Clipboard Paste (images or internal buffer)
    window.addEventListener('paste', function (e) {
      const target = e.target;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      const items = e.clipboardData && e.clipboardData.items;
      if (items) {
        for (let i = 0; i < items.length; i++) {
          if (items[i].type && items[i].type.startsWith('image/')) {
            const file = items[i].getAsFile();
            if (file) {
              e.preventDefault();
              handleIncomingFile(file);
              return;
            }
          }
        }
      }
      if (state.clipboardCanvas) {
        e.preventDefault();
        pasteInternal();
      }
    });

    // Keyboard shortcuts
    window.addEventListener('keydown', function (e) {
      if (UI.isModalOpen()) {
        if (e.key === 'Escape') UI.closeModal('cancel');
        return;
      }
      const tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      const mod = e.ctrlKey || e.metaKey;
      const key = (e.key || '').toLowerCase();

      if (e.key === ' ' && !state.spaceDown) {
        e.preventDefault();
        state.spaceDown = true;
        updateViewportCursor();
        return;
      }

      if (mod) {
        if (key === 'z' && e.shiftKey) { e.preventDefault(); performAction('redo'); return; }
        if (key === 'z') { e.preventDefault(); performAction('undo'); return; }
        if (key === 'y') { e.preventDefault(); performAction('redo'); return; }
        if (key === 's') { e.preventDefault(); performAction('save-project'); return; }
        if (key === 'o') { e.preventDefault(); performAction('open-image'); return; }
        if (key === 'n') { e.preventDefault(); performAction('new-doc'); return; }
        if (key === 'e' && e.shiftKey) { e.preventDefault(); performAction('export-image'); return; }
        if (key === 'c') { e.preventDefault(); copySelection(); return; }
        if (key === 'x') { e.preventDefault(); cutSelection(); return; }
        if (key === 'a') { e.preventDefault(); performAction('select-all'); return; }
        if (key === 'd') { e.preventDefault(); performAction('deselect'); return; }
        if (key === '0') { e.preventDefault(); fitToViewport(); return; }
        if (key === '=' || key === '+') { e.preventDefault(); zoomAt(1.25); return; }
        if (key === '-') { e.preventDefault(); zoomAt(0.8); return; }
        return;
      }

      const toolKeys = {
        b: 'brush', e: 'eraser', l: 'line', r: 'rect', o: 'ellipse',
        g: 'fill', i: 'eyedropper', t: 'text', m: 'select', v: 'move',
        h: 'hand', z: 'zoom'
      };
      if (toolKeys[key]) {
        setTool(toolKeys[key]);
      } else if (key === '[') {
        state.size = Math.max(1, state.size - (state.size > 20 ? 5 : 1));
        document.getElementById('opt-size').value = String(state.size);
        document.getElementById('opt-size-val').textContent = state.size + 'px';
        scheduleOverlay();
      } else if (key === ']') {
        state.size = Math.min(200, state.size + (state.size >= 20 ? 5 : 1));
        document.getElementById('opt-size').value = String(state.size);
        document.getElementById('opt-size-val').textContent = state.size + 'px';
        scheduleOverlay();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (state.selection || state.floating) {
          e.preventDefault();
          deleteSelection();
        }
      } else if (e.key === 'Escape') {
        UI.closeAllMenus();
        commitFloating();
        state.selection = null;
        scheduleOverlay();
      } else if (e.key === 'Enter' && state.floating) {
        commitFloating();
      }
    });

    window.addEventListener('keyup', function (e) {
      if (e.key === ' ') {
        state.spaceDown = false;
        updateViewportCursor();
      }
    });

    let lastViewportWidth = window.innerWidth;
    window.addEventListener('resize', function () {
      if (!textEditorWrap.hidden) return;
      const widthChanged = window.innerWidth !== lastViewportWidth;
      lastViewportWidth = window.innerWidth;
      if (widthChanged) fitToViewport();
    });

    window.addEventListener('beforeunload', function (e) {
      if (state.dirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    });
  }

  /* ------------------------------------------------------------------------
     Bootstrap
     ------------------------------------------------------------------------ */

  async function init() {
    doc.init(1280, 720, '#ffffff');
    UI.renderSwatchGrid(document.getElementById('swatch-palette'), UI.DEFAULT_PALETTE, setColor);
    UI.renderSwatchGrid(document.getElementById('recent-colors'), state.recentColors, setColor);
    UI.updateToolOptionsVisibility(state.tool);
    bindEvents();
    syncCanvasDimensions();
    fitToViewport();
    scheduleRender(true);

    // Check for crash-recovery autosave
    const saved = await FileIO.autosaveLoad();
    if (saved && saved.json) {
      const choice = await UI.confirmDialog({
        title: 'Recover Unsaved Work?',
        message: 'A previous autosaved session ("' + (saved.title || 'Untitled') + '") was found in this browser. Restore it?',
        buttons: [
          { label: 'Discard', value: 'discard', primary: false },
          { label: 'Restore', value: 'restore', primary: true }
        ]
      });
      if (choice === 'restore') {
        try {
          const fakeFile = new File([saved.json], (saved.title || 'recovered') + '.paint.json', { type: 'application/json' });
          const project = await FileIO.loadProjectFile(fakeFile, doc.maxLayers);
          applyLoadedProject(project, saved.title || 'recovered');
          for (let i = 0; i < project.layers.length; i++) project.layers[i].decoded.close();
          markDirty(true);
        } catch (_err) {
          FileIO.autosaveClear();
        }
      } else {
        FileIO.autosaveClear();
      }
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }

  window.addEventListener('carnsi:auth-changed', function (ev) {
    const authed = Boolean(ev && ev.detail && ev.detail.authenticated);
    if (!authed && typeof window.location !== 'undefined' && typeof window.location.reload === 'function') {
      window.location.reload();
    }
  });
})();
