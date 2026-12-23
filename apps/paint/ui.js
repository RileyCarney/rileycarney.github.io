/* ==========================================================================
   apps/paint/ui.js — UI helpers, modals, palette, menus & layer panel
   Zero external dependencies. UMD: window.PaintUI / module.exports.
   Strict CSP safe: no inline style="..." attributes.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.PaintUI = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const DEFAULT_PALETTE = [
    '#000000', '#3f3f46', '#71717a', '#a1a1aa', '#d4d4d8', '#ffffff', '#ef4444', '#f97316',
    '#f59e0b', '#eab308', '#84cc16', '#22c55e', '#14b8a6', '#06b6d4', '#3b82f6', '#c4a7e7'
  ];

  const BLEND_LABELS = {
    'source-over': 'Normal',
    'multiply': 'Multiply',
    'screen': 'Screen',
    'overlay': 'Overlay',
    'darken': 'Darken',
    'lighten': 'Lighten',
    'difference': 'Diff'
  };

  let alertTimer = null;
  let activeModalId = null;
  let confirmResolver = null;

  function showAlert(message, type, timeoutMs) {
    const banner = document.getElementById('alert-banner');
    const text = document.getElementById('alert-text');
    if (!banner || !text) return;

    if (alertTimer) {
      window.clearTimeout(alertTimer);
      alertTimer = null;
    }

    text.textContent = message;
    banner.classList.remove('is-error', 'is-ok');
    if (type === 'error') banner.classList.add('is-error');
    else if (type === 'ok') banner.classList.add('is-ok');
    banner.hidden = false;

    const ms = typeof timeoutMs === 'number' ? timeoutMs : (type === 'error' ? 7000 : 3500);
    if (ms > 0) {
      alertTimer = window.setTimeout(function () {
        banner.hidden = true;
      }, ms);
    }
  }

  function hideAlert() {
    const banner = document.getElementById('alert-banner');
    if (banner) banner.hidden = true;
    if (alertTimer) {
      window.clearTimeout(alertTimer);
      alertTimer = null;
    }
  }

  function closeAllMenus() {
    const buttons = document.querySelectorAll('.menu-btn[aria-expanded="true"]');
    for (let i = 0; i < buttons.length; i++) {
      buttons[i].setAttribute('aria-expanded', 'false');
    }
    const drops = document.querySelectorAll('.menu-dropdown');
    for (let i = 0; i < drops.length; i++) {
      drops[i].hidden = true;
    }
  }

  function toggleMenu(menuName) {
    const target = document.getElementById('menu-' + menuName);
    const btn = document.querySelector('.menu-btn[data-menu="' + menuName + '"]');
    if (!target || !btn) return;
    const wasOpen = !target.hidden;
    closeAllMenus();
    if (!wasOpen) {
      target.hidden = false;
      btn.setAttribute('aria-expanded', 'true');
    }
  }

  function isModalOpen() {
    return Boolean(activeModalId);
  }

  function openModal(modalId) {
    closeAllMenus();
    const backdrop = document.getElementById('modal-backdrop');
    if (!backdrop) return;
    const dialogs = backdrop.querySelectorAll('.modal-dialog');
    for (let i = 0; i < dialogs.length; i++) {
      dialogs[i].hidden = true;
    }
    const target = document.getElementById(modalId);
    if (!target) return;
    target.hidden = false;
    backdrop.hidden = false;
    activeModalId = modalId;

    const firstInput = target.querySelector('input:not([hidden]), select:not([hidden]), button.btn-primary, button');
    if (firstInput && typeof firstInput.focus === 'function') {
      firstInput.focus();
    }
  }

  function closeModal(resolveValue) {
    const backdrop = document.getElementById('modal-backdrop');
    if (backdrop) {
      const dialogs = backdrop.querySelectorAll('.modal-dialog');
      for (let i = 0; i < dialogs.length; i++) {
        dialogs[i].hidden = true;
      }
      backdrop.hidden = true;
    }
    activeModalId = null;
    if (confirmResolver) {
      const fn = confirmResolver;
      confirmResolver = null;
      fn(resolveValue);
    }
  }

  function confirmDialog(opts) {
    const titleEl = document.getElementById('modal-confirm-title');
    const msgEl = document.getElementById('modal-confirm-message');
    const actionsEl = document.getElementById('modal-confirm-actions');
    if (!titleEl || !msgEl || !actionsEl) {
      return Promise.resolve(null);
    }

    titleEl.textContent = opts.title || 'Confirm';
    msgEl.textContent = opts.message || '';
    actionsEl.textContent = '';

    const buttons = opts.buttons || [
      { label: 'Cancel', value: 'cancel', primary: false },
      { label: 'OK', value: 'ok', primary: true }
    ];

    return new Promise(function (resolve) {
      confirmResolver = resolve;
      for (let i = 0; i < buttons.length; i++) {
        const bDef = buttons[i];
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn ' + (bDef.primary ? 'btn-primary' : 'btn-secondary');
        btn.textContent = bDef.label;
        btn.addEventListener('click', function () {
          closeModal(bDef.value);
        });
        actionsEl.appendChild(btn);
      }
      openModal('modal-confirm');
    });
  }

  function renderSwatchGrid(container, colors, onPick) {
    if (!container) return;
    container.textContent = '';
    for (let i = 0; i < colors.length; i++) {
      const hex = colors[i];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'swatch-btn';
      btn.style.backgroundColor = hex;
      btn.title = hex;
      btn.setAttribute('aria-label', 'Color ' + hex);
      btn.addEventListener('click', function () {
        onPick(hex);
      });
      container.appendChild(btn);
    }
  }

  function updateToolOptionsVisibility(tool) {
    const rows = document.querySelectorAll('.opt-row[data-opt]');
    const showMap = {
      brush:      ['size', 'opacity', 'hardness', 'pressure'],
      eraser:     ['size', 'opacity', 'hardness', 'pressure'],
      line:       ['size', 'opacity'],
      rect:       ['size', 'opacity', 'shape-mode'],
      ellipse:    ['size', 'opacity', 'shape-mode'],
      fill:       ['opacity', 'tolerance'],
      text:       ['opacity', 'font'],
      eyedropper: [],
      select:     [],
      move:       [],
      hand:       [],
      zoom:       []
    };
    const active = new Set(showMap[tool] || []);
    for (let i = 0; i < rows.length; i++) {
      const key = rows[i].getAttribute('data-opt');
      rows[i].hidden = !active.has(key);
    }
  }

  function renderLayerList(doc, callbacks) {
    const list = document.getElementById('layer-list');
    const badge = document.getElementById('layer-count-badge');
    const blendSel = document.getElementById('layer-blend');
    const opRange = document.getElementById('layer-opacity');
    const opVal = document.getElementById('layer-opacity-val');
    const statusLayer = document.getElementById('status-layer');
    if (!list) return;

    if (badge) {
      badge.textContent = doc.layers.length + ' / ' + doc.maxLayers;
    }

    const active = doc.getActiveLayer();
    if (active) {
      if (blendSel) blendSel.value = active.blendMode;
      if (opRange) opRange.value = String(Math.round(active.opacity * 100));
      if (opVal) opVal.textContent = Math.round(active.opacity * 100) + '%';
      if (statusLayer) statusLayer.textContent = 'Layer: ' + active.name + (active.locked ? ' (locked)' : '');
    }

    // Button enablement
    const activeIdx = active ? doc.getLayerIndex(active.id) : -1;
    const btnAdd = document.getElementById('btn-layer-add');
    const btnDup = document.getElementById('btn-layer-dup');
    const btnMerge = document.getElementById('btn-layer-merge');
    const btnUp = document.getElementById('btn-layer-up');
    const btnDown = document.getElementById('btn-layer-down');
    const btnDel = document.getElementById('btn-layer-del');

    if (btnAdd) btnAdd.disabled = !doc.canAddLayer();
    if (btnDup) btnDup.disabled = !doc.canAddLayer();
    if (btnMerge) btnMerge.disabled = activeIdx <= 0 || (activeIdx > 0 && doc.layers[activeIdx - 1].locked);
    if (btnUp) btnUp.disabled = activeIdx < 0 || activeIdx >= doc.layers.length - 1;
    if (btnDown) btnDown.disabled = activeIdx <= 0;
    if (btnDel) btnDel.disabled = doc.layers.length <= 1;

    list.textContent = '';

    // Render top-to-bottom visually
    for (let i = doc.layers.length - 1; i >= 0; i--) {
      const layer = doc.layers[i];
      const li = document.createElement('li');
      li.className = 'layer-item' + (layer.id === doc.activeLayerId ? ' is-active' : '');
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', layer.id === doc.activeLayerId ? 'true' : 'false');
      li.setAttribute('data-layer-id', layer.id);
      li.draggable = true;

      const visBtn = document.createElement('button');
      visBtn.type = 'button';
      visBtn.className = 'layer-vis-btn' + (layer.visible ? '' : ' is-off');
      visBtn.textContent = layer.visible ? '●' : '○';
      visBtn.title = layer.visible ? 'Hide layer' : 'Show layer';
      visBtn.setAttribute('aria-label', (layer.visible ? 'Hide ' : 'Show ') + layer.name);
      visBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        callbacks.onToggleVisible(layer.id);
      });

      const thumb = document.createElement('canvas');
      thumb.className = 'layer-thumb';
      thumb.width = 64;
      thumb.height = 48;
      thumb.setAttribute('aria-hidden', 'true');
      drawLayerThumbnail(thumb, layer.canvas, doc.width, doc.height);

      const meta = document.createElement('div');
      meta.className = 'layer-meta';
      const nameEl = document.createElement('span');
      nameEl.className = 'layer-name';
      nameEl.textContent = layer.name;
      const subEl = document.createElement('span');
      subEl.className = 'layer-sub';
      subEl.textContent = Math.round(layer.opacity * 100) + '% · ' + (BLEND_LABELS[layer.blendMode] || layer.blendMode);
      meta.appendChild(nameEl);
      meta.appendChild(subEl);

      const lockBtn = document.createElement('button');
      lockBtn.type = 'button';
      lockBtn.className = 'layer-lock-btn' + (layer.locked ? ' is-locked' : '');
      lockBtn.textContent = layer.locked ? '🔒' : '·';
      lockBtn.title = layer.locked ? 'Unlock layer' : 'Lock layer';
      lockBtn.setAttribute('aria-label', (layer.locked ? 'Unlock ' : 'Lock ') + layer.name);
      lockBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        callbacks.onToggleLock(layer.id);
      });

      li.addEventListener('click', function () {
        callbacks.onSelect(layer.id);
      });

      li.addEventListener('dblclick', function (e) {
        e.stopPropagation();
        callbacks.onRename(layer.id);
      });

      li.addEventListener('dragstart', function (e) {
        if (e.dataTransfer) {
          e.dataTransfer.setData('text/plain', String(i));
          e.dataTransfer.effectAllowed = 'move';
        }
      });

      li.addEventListener('dragover', function (e) {
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      });

      li.addEventListener('drop', function (e) {
        e.preventDefault();
        if (!e.dataTransfer) return;
        const fromIdx = parseInt(e.dataTransfer.getData('text/plain'), 10);
        if (Number.isFinite(fromIdx) && fromIdx !== i) {
          callbacks.onReorder(fromIdx, i);
        }
      });

      li.appendChild(visBtn);
      li.appendChild(thumb);
      li.appendChild(meta);
      li.appendChild(lockBtn);
      list.appendChild(li);
    }
  }

  function drawLayerThumbnail(thumbCanvas, srcCanvas, docW, docH) {
    const ctx = thumbCanvas.getContext('2d');
    ctx.clearRect(0, 0, thumbCanvas.width, thumbCanvas.height);
    if (!docW || !docH) return;
    const scale = Math.min(thumbCanvas.width / docW, thumbCanvas.height / docH);
    const dw = Math.max(1, docW * scale);
    const dh = Math.max(1, docH * scale);
    const dx = (thumbCanvas.width - dw) / 2;
    const dy = (thumbCanvas.height - dh) / 2;
    ctx.drawImage(srcCanvas, dx, dy, dw, dh);
  }

  function formatBytesMB(bytes) {
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  }

  return {
    DEFAULT_PALETTE: DEFAULT_PALETTE,
    showAlert: showAlert,
    hideAlert: hideAlert,
    closeAllMenus: closeAllMenus,
    toggleMenu: toggleMenu,
    isModalOpen: isModalOpen,
    openModal: openModal,
    closeModal: closeModal,
    confirmDialog: confirmDialog,
    renderSwatchGrid: renderSwatchGrid,
    updateToolOptionsVisibility: updateToolOptionsVisibility,
    renderLayerList: renderLayerList,
    formatBytesMB: formatBytesMB
  };
});
