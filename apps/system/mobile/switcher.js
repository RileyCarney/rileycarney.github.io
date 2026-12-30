/* ==========================================================================
   Mobile App Switcher (Auto-Close + Screenshot Capture + Swipe-Up Carousel)
   Shared by #mobile-app-screen (real mobile viewport) and .phone-sim-screen
   ========================================================================== */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.RCMobileSwitcher = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : window, function () {
  'use strict';

  const AUTO_CLOSE_MS = 5000;
  const SWIPE_MIN_DISTANCE = 48;
  const SWIPE_EDGE_ZONE_PX = 72;
  const CAPTURE_WIDTH = 270;
  const CAPTURE_HEIGHT = 480;
  const CAPTURE_TIMEOUT_MS = 900;

  function shouldTriggerSwipeUp(input) {
    if (!input) return false;
    const startY = Number(input.startY);
    const endY = Number(input.endY);
    const startX = Number(input.startX || 0);
    const endX = Number(input.endX || 0);
    const containerHeight = Number(input.containerHeight || 0);
    if (!Number.isFinite(startY) || !Number.isFinite(endY)) return false;

    const dy = endY - startY;
    const dx = endX - startX;
    if (dy > -SWIPE_MIN_DISTANCE) return false;
    if (Math.abs(dy) <= Math.abs(dx) * 1.2) return false;

    if (input.fromHandle || input.isHomeScreen) return true;
    if (containerHeight > 0 && startY >= containerHeight - SWIPE_EDGE_ZONE_PX) return true;
    return false;
  }

  function escapeXml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function readThemeColors(el) {
    const defaults = {
      bg: '#c0c0c0',
      surface: '#ece9d8',
      surface2: '#d4d0c8',
      accent: '#000080',
      border: '#404040',
      text: '#111111'
    };
    if (typeof window === 'undefined' || typeof window.getComputedStyle !== 'function') {
      return defaults;
    }
    try {
      const target = el || document.documentElement;
      const cs = window.getComputedStyle(target);
      const pick = function (name, fallback) {
        const v = cs && cs.getPropertyValue ? cs.getPropertyValue(name).trim() : '';
        return v || fallback;
      };
      return {
        bg: pick('--d-bg', defaults.bg),
        surface: pick('--d-surface', defaults.surface),
        surface2: pick('--d-surface2', defaults.surface2),
        accent: pick('--d-accent', defaults.accent),
        border: pick('--d-border', defaults.border),
        text: pick('--d-text', defaults.text)
      };
    } catch (_err) {
      return defaults;
    }
  }

  function formatTimestamp(ts) {
    const d = new Date(typeof ts === 'number' ? ts : Date.now());
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return hh + ':' + mm;
  }

  function createSvgFallback(title, colors, timeLabel) {
    const safeTitle = escapeXml(title || 'App');
    const safeTime = escapeXml(timeLabel || '');
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="' + CAPTURE_WIDTH + '" height="' + CAPTURE_HEIGHT + '" viewBox="0 0 ' + CAPTURE_WIDTH + ' ' + CAPTURE_HEIGHT + '">' +
      '<rect width="100%" height="100%" fill="' + escapeXml(colors.bg) + '"/>' +
      '<rect x="0" y="0" width="100%" height="36" fill="' + escapeXml(colors.accent) + '"/>' +
      '<text x="12" y="23" font-family="monospace, sans-serif" font-size="14" font-weight="700" fill="#ffffff">' + safeTitle + '</text>' +
      '<text x="' + (CAPTURE_WIDTH - 12) + '" y="22" text-anchor="end" font-family="monospace, sans-serif" font-size="11" fill="#ffffff">' + safeTime + '</text>' +
      '<rect x="14" y="54" width="' + (CAPTURE_WIDTH - 28) + '" height="' + (CAPTURE_HEIGHT - 74) + '" fill="' + escapeXml(colors.surface) + '" stroke="' + escapeXml(colors.border) + '" stroke-width="2"/>' +
      '<rect x="28" y="76" width="' + (CAPTURE_WIDTH - 56) + '" height="18" fill="' + escapeXml(colors.accent) + '" opacity="0.22"/>' +
      '<rect x="28" y="110" width="' + (CAPTURE_WIDTH - 80) + '" height="12" fill="' + escapeXml(colors.border) + '" opacity="0.25"/>' +
      '<rect x="28" y="132" width="' + (CAPTURE_WIDTH - 56) + '" height="12" fill="' + escapeXml(colors.border) + '" opacity="0.2"/>' +
      '<rect x="28" y="154" width="' + (CAPTURE_WIDTH - 96) + '" height="12" fill="' + escapeXml(colors.border) + '" opacity="0.18"/>' +
      '<rect x="28" y="188" width="' + (CAPTURE_WIDTH - 56) + '" height="110" fill="' + escapeXml(colors.surface2) + '" stroke="' + escapeXml(colors.border) + '" stroke-width="1"/>' +
      '<text x="' + (CAPTURE_WIDTH / 2) + '" y="248" text-anchor="middle" font-family="monospace, sans-serif" font-size="13" font-weight="700" fill="' + escapeXml(colors.text) + '" opacity="0.85">' + safeTitle + '</text>' +
      '<rect x="28" y="318" width="' + (CAPTURE_WIDTH - 56) + '" height="10" fill="' + escapeXml(colors.border) + '" opacity="0.18"/>' +
      '<rect x="28" y="338" width="' + (CAPTURE_WIDTH - 76) + '" height="10" fill="' + escapeXml(colors.border) + '" opacity="0.14"/>' +
      '<rect x="28" y="358" width="' + (CAPTURE_WIDTH - 104) + '" height="10" fill="' + escapeXml(colors.border) + '" opacity="0.12"/>' +
      '</svg>';
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  function createFallbackScreenshot(opts) {
    const title = (opts && opts.title) ? String(opts.title) : 'App';
    const colors = readThemeColors(opts && opts.themeEl);
    const timeLabel = formatTimestamp(opts && opts.timestamp);

    if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
      return createSvgFallback(title, colors, timeLabel);
    }

    try {
      const canvas = document.createElement('canvas');
      canvas.width = CAPTURE_WIDTH;
      canvas.height = CAPTURE_HEIGHT;
      const ctx = canvas.getContext && canvas.getContext('2d');
      if (!ctx) {
        return createSvgFallback(title, colors, timeLabel);
      }

      // Outer background
      ctx.fillStyle = colors.bg;
      ctx.fillRect(0, 0, CAPTURE_WIDTH, CAPTURE_HEIGHT);

      // Header bar
      ctx.fillStyle = colors.accent;
      ctx.fillRect(0, 0, CAPTURE_WIDTH, 36);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 14px monospace, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText(title.length > 20 ? title.slice(0, 19) + '…' : title, 12, 18);

      ctx.font = '11px monospace, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(timeLabel, CAPTURE_WIDTH - 12, 18);
      ctx.textAlign = 'left';

      // Inner card
      ctx.fillStyle = colors.surface;
      ctx.fillRect(14, 52, CAPTURE_WIDTH - 28, CAPTURE_HEIGHT - 68);
      ctx.strokeStyle = colors.border;
      ctx.lineWidth = 2;
      ctx.strokeRect(14, 52, CAPTURE_WIDTH - 28, CAPTURE_HEIGHT - 68);

      // Wireframe content preview
      ctx.fillStyle = colors.surface2;
      ctx.fillRect(26, 70, CAPTURE_WIDTH - 52, 24);
      ctx.fillStyle = colors.accent;
      ctx.fillRect(26, 70, Math.round((CAPTURE_WIDTH - 52) * 0.45), 24);

      ctx.fillStyle = colors.border;
      ctx.globalAlpha = 0.25;
      ctx.fillRect(26, 110, CAPTURE_WIDTH - 72, 10);
      ctx.fillRect(26, 128, CAPTURE_WIDTH - 52, 10);
      ctx.fillRect(26, 146, CAPTURE_WIDTH - 96, 10);
      ctx.globalAlpha = 1;

      // Center app title block
      ctx.fillStyle = colors.surface2;
      ctx.fillRect(26, 178, CAPTURE_WIDTH - 52, 126);
      ctx.strokeStyle = colors.border;
      ctx.lineWidth = 1;
      ctx.strokeRect(26, 178, CAPTURE_WIDTH - 52, 126);

      ctx.fillStyle = colors.text;
      ctx.font = 'bold 15px monospace, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(title.length > 22 ? title.slice(0, 21) + '…' : title, CAPTURE_WIDTH / 2, 232);
      ctx.font = '11px monospace, sans-serif';
      ctx.globalAlpha = 0.72;
      ctx.fillText('Saved snapshot', CAPTURE_WIDTH / 2, 256);
      ctx.globalAlpha = 1;
      ctx.textAlign = 'left';

      // Bottom skeleton lines
      ctx.fillStyle = colors.border;
      ctx.globalAlpha = 0.18;
      ctx.fillRect(26, 326, CAPTURE_WIDTH - 52, 10);
      ctx.fillRect(26, 344, CAPTURE_WIDTH - 80, 10);
      ctx.fillRect(26, 362, CAPTURE_WIDTH - 104, 10);
      ctx.fillRect(26, 392, CAPTURE_WIDTH - 52, 42);
      ctx.globalAlpha = 1;

      return canvas.toDataURL('image/png');
    } catch (_err) {
      return createSvgFallback(title, colors, timeLabel);
    }
  }

  function drawCoverToCanvas(source, srcW, srcH, bgColor) {
    const out = document.createElement('canvas');
    out.width = CAPTURE_WIDTH;
    out.height = CAPTURE_HEIGHT;
    const ctx = out.getContext && out.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = bgColor || '#ffffff';
    ctx.fillRect(0, 0, CAPTURE_WIDTH, CAPTURE_HEIGHT);
    if (srcW > 0 && srcH > 0) {
      const scale = Math.max(CAPTURE_WIDTH / srcW, CAPTURE_HEIGHT / srcH);
      const drawW = srcW * scale;
      const drawH = srcH * scale;
      const dx = (CAPTURE_WIDTH - drawW) / 2;
      const dy = 0; // anchor top-center
      ctx.drawImage(source, dx, dy, drawW, drawH);
    } else {
      ctx.drawImage(source, 0, 0, CAPTURE_WIDTH, CAPTURE_HEIGHT);
    }
    return out;
  }

  function collectAccessibleCssText(doc) {
    if (!doc || !doc.styleSheets) return '';
    const chunks = [];
    for (let i = 0; i < doc.styleSheets.length; i++) {
      const sheet = doc.styleSheets[i];
      try {
        const rules = sheet.cssRules || sheet.rules;
        if (!rules) continue;
        for (let j = 0; j < rules.length; j++) {
          if (rules[j] && rules[j].cssText) {
            chunks.push(rules[j].cssText);
          }
        }
      } catch (_err) {
        // Cross-origin stylesheet — skip safely
      }
    }
    return chunks.join('\n');
  }

  function syncFormValuesAndCanvases(origRoot, cloneRoot, ownerDoc) {
    if (!origRoot || !cloneRoot || !ownerDoc) return;
    try {
      const origInputs = origRoot.querySelectorAll('input, textarea, select');
      const cloneInputs = cloneRoot.querySelectorAll('input, textarea, select');
      for (let i = 0; i < origInputs.length && i < cloneInputs.length; i++) {
        const src = origInputs[i];
        const dst = cloneInputs[i];
        const tag = (src.tagName || '').toUpperCase();
        if (tag === 'INPUT') {
          const type = (src.type || '').toLowerCase();
          if (type === 'checkbox' || type === 'radio') {
            if (src.checked) dst.setAttribute('checked', 'checked');
            else dst.removeAttribute('checked');
          } else {
            dst.setAttribute('value', src.value || '');
          }
        } else if (tag === 'TEXTAREA') {
          dst.textContent = src.value || '';
        } else if (tag === 'SELECT') {
          const opts = dst.querySelectorAll('option');
          for (let k = 0; k < opts.length; k++) {
            if (k === src.selectedIndex) opts[k].setAttribute('selected', 'selected');
            else opts[k].removeAttribute('selected');
          }
        }
      }
    } catch (_err) {
      // Ignore form sync issues
    }

    try {
      const origCanvases = origRoot.querySelectorAll('canvas');
      const cloneCanvases = cloneRoot.querySelectorAll('canvas');
      for (let i = 0; i < origCanvases.length && i < cloneCanvases.length; i++) {
        const c = origCanvases[i];
        const dst = cloneCanvases[i];
        try {
          const img = ownerDoc.createElement('img');
          img.src = c.toDataURL('image/png');
          img.setAttribute('style', (dst.getAttribute('style') || '') + ';object-fit:contain;');
          if (c.clientWidth) img.setAttribute('width', String(c.clientWidth));
          if (c.clientHeight) img.setAttribute('height', String(c.clientHeight));
          if (dst.parentNode) dst.parentNode.replaceChild(img, dst);
        } catch (_taintErr) {
          // Tainted canvas — leave blank
        }
      }
    } catch (_err) {
      // Ignore canvas sync issues
    }

    try {
      const dangerous = cloneRoot.querySelectorAll('script, iframe, object, embed');
      for (let i = 0; i < dangerous.length; i++) {
        if (dangerous[i].parentNode) dangerous[i].parentNode.removeChild(dangerous[i]);
      }
    } catch (_err) {
      // Ignore strip issues
    }
  }

  function rasterizeDomToDataUrl(origNode, ownerDoc, opts) {
    return new Promise(function (resolve) {
      if (
        !origNode ||
        !ownerDoc ||
        typeof XMLSerializer !== 'function' ||
        typeof Image !== 'function' ||
        typeof document === 'undefined'
      ) {
        resolve(null);
        return;
      }

      const rect = origNode.getBoundingClientRect ? origNode.getBoundingClientRect() : null;
      const width = Math.max(120, Math.round((rect && rect.width) || (opts && opts.width) || 360));
      const height = Math.max(160, Math.round((rect && rect.height) || (opts && opts.height) || 640));
      const colors = readThemeColors(opts && opts.themeEl);

      let serialized = '';
      try {
        const clone = origNode.cloneNode(true);
        syncFormValuesAndCanvases(origNode, clone, ownerDoc);

        const cssText = collectAccessibleCssText(opts && opts.styleDoc ? opts.styleDoc : ownerDoc);
        const wrapper = ownerDoc.createElement('div');
        wrapper.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
        wrapper.setAttribute(
          'style',
          'width:' + width + 'px;height:' + height + 'px;overflow:hidden;margin:0;padding:0;background:' + colors.bg + ';box-sizing:border-box;'
        );
        if (cssText) {
          const styleEl = ownerDoc.createElement('style');
          styleEl.textContent = cssText;
          wrapper.appendChild(styleEl);
        }
        wrapper.appendChild(clone);
        serialized = new XMLSerializer().serializeToString(wrapper);
      } catch (_err) {
        resolve(null);
        return;
      }

      const svgMarkup =
        '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + height + '">' +
        '<foreignObject width="100%" height="100%">' +
        serialized +
        '</foreignObject></svg>';

      const dataUrl = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgMarkup);
      let settled = false;
      const finish = function (val) {
        if (settled) return;
        settled = true;
        resolve(val);
      };

      const timer = setTimeout(function () {
        finish(null);
      }, CAPTURE_TIMEOUT_MS);

      const img = new Image();
      img.onload = function () {
        clearTimeout(timer);
        try {
          const out = drawCoverToCanvas(img, width, height, colors.bg);
          if (!out) {
            finish(null);
            return;
          }
          finish(out.toDataURL('image/jpeg', 0.82));
        } catch (_err) {
          finish(null);
        }
      };
      img.onerror = function () {
        clearTimeout(timer);
        finish(null);
      };
      img.src = dataUrl;
    });
  }

  function tryFindProminentCanvas(doc) {
    if (!doc || !doc.querySelectorAll) return null;
    const viewW = (doc.documentElement && doc.documentElement.clientWidth) || 360;
    const viewH = (doc.documentElement && doc.documentElement.clientHeight) || 640;
    const canvases = doc.querySelectorAll('canvas');
    let best = null;
    let bestArea = 0;
    for (let i = 0; i < canvases.length; i++) {
      const c = canvases[i];
      const rect = c.getBoundingClientRect ? c.getBoundingClientRect() : null;
      const w = (rect && rect.width) || c.width || 0;
      const h = (rect && rect.height) || c.height || 0;
      if (w >= viewW * 0.6 && h >= viewH * 0.4) {
        const area = w * h;
        if (area > bestArea) {
          best = { canvas: c, width: w, height: h };
          bestArea = area;
        }
      }
    }
    return best;
  }

  function captureAppScreenshot(slotEl, opts) {
    const title = (opts && opts.title) ? String(opts.title) : 'App';
    const immediateUrl = createFallbackScreenshot({
      title: title,
      themeEl: (opts && opts.themeEl) || slotEl,
      timestamp: Date.now()
    });

    if (!slotEl || typeof document === 'undefined') {
      return { immediateUrl: immediateUrl, promise: Promise.resolve(immediateUrl) };
    }

    const colors = readThemeColors((opts && opts.themeEl) || slotEl);
    const iframe = slotEl.querySelector ? slotEl.querySelector('iframe') : null;

    if (iframe) {
      let frameDoc = null;
      try {
        frameDoc = iframe.contentDocument || (iframe.contentWindow && iframe.contentWindow.document) || null;
      } catch (_err) {
        frameDoc = null;
      }

      if (!frameDoc || !frameDoc.documentElement) {
        return { immediateUrl: immediateUrl, promise: Promise.resolve(immediateUrl) };
      }

      // Fast path for prominent game/drawing canvases (e.g., Pinball, Paint)
      const prominent = tryFindProminentCanvas(frameDoc);
      if (prominent && prominent.canvas) {
        try {
          const out = drawCoverToCanvas(prominent.canvas, prominent.canvas.width || prominent.width, prominent.canvas.height || prominent.height, colors.bg);
          if (out) {
            const url = out.toDataURL('image/png');
            return { immediateUrl: url, promise: Promise.resolve(url) };
          }
        } catch (_err) {
          // Tainted canvas — fall through
        }
      }

      const rect = iframe.getBoundingClientRect ? iframe.getBoundingClientRect() : null;
      const promise = rasterizeDomToDataUrl(frameDoc.documentElement, frameDoc, {
        styleDoc: frameDoc,
        themeEl: (opts && opts.themeEl) || slotEl,
        width: rect ? rect.width : 360,
        height: rect ? rect.height : 600
      }).then(function (captured) {
        return captured || immediateUrl;
      });

      return { immediateUrl: immediateUrl, promise: promise };
    }

    // In-page DOM view (Statistics, Log, Manager, Marketplace)
    const targetNode = (slotEl.querySelector && slotEl.querySelector('.mobile-app-slot-body')) || slotEl;
    const rect = targetNode.getBoundingClientRect ? targetNode.getBoundingClientRect() : null;
    const promise = rasterizeDomToDataUrl(targetNode, document, {
      styleDoc: document,
      themeEl: (opts && opts.themeEl) || slotEl,
      width: rect ? rect.width : 360,
      height: rect ? rect.height : 600
    }).then(function (captured) {
      return captured || immediateUrl;
    });

    return { immediateUrl: immediateUrl, promise: promise };
  }

  function create(config) {
    const cfg = config || {};
    const screenEl = cfg.screenEl;
    if (!screenEl) {
      throw new Error('RCMobileSwitcher.create requires screenEl');
    }

    const isSimulator = Boolean(cfg.isSimulator);
    const autoCloseMs = typeof cfg.autoCloseMs === 'number' && cfg.autoCloseMs >= 0 ? cfg.autoCloseMs : AUTO_CLOSE_MS;
    const setTimeoutFn = typeof cfg.setTimeoutFn === 'function' ? cfg.setTimeoutFn : setTimeout;
    const clearTimeoutFn = typeof cfg.clearTimeoutFn === 'function' ? cfg.clearTimeoutFn : clearTimeout;
    const onActiveChange = typeof cfg.onActiveChange === 'function' ? cfg.onActiveChange : null;
    const onHome = typeof cfg.onHome === 'function' ? cfg.onHome : null;
    const createHeader = typeof cfg.createHeader === 'function' ? cfg.createHeader : null;
    const createIconEl = typeof cfg.createIconEl === 'function' ? cfg.createIconEl : null;

    let currentSlug = null;
    let switcherOpen = false;
    let destroyed = false;
    const activeSlots = new Map();
    const recents = [];
    const iframeListeners = [];

    // Build DOM skeleton
    const stageEl = document.createElement('div');
    stageEl.className = 'mobile-app-stage' + (isSimulator ? ' is-simulator' : '');
    stageEl.setAttribute('data-mobile-switcher-stage', 'true');

    const handleZone = document.createElement('div');
    handleZone.className = 'mobile-switcher-handle-zone' + (isSimulator ? ' is-simulator' : '');

    const handleBtn = document.createElement('button');
    handleBtn.type = 'button';
    handleBtn.className = 'mobile-switcher-handle-btn';
    handleBtn.title = 'Recent Apps (swipe up)';
    handleBtn.setAttribute('aria-label', 'Open recent apps switcher');

    const handlePill = document.createElement('span');
    handlePill.className = 'mobile-switcher-handle-pill';
    handlePill.setAttribute('aria-hidden', 'true');
    handleBtn.appendChild(handlePill);
    handleZone.appendChild(handleBtn);

    const switcherEl = document.createElement('div');
    switcherEl.className = 'mobile-app-switcher' + (isSimulator ? ' is-simulator' : '');
    switcherEl.setAttribute('role', 'dialog');
    switcherEl.setAttribute('aria-modal', 'true');
    switcherEl.setAttribute('aria-label', 'Recent Apps');
    switcherEl.hidden = true;

    const switcherHeader = document.createElement('header');
    switcherHeader.className = 'mobile-status-bar mobile-switcher-header';

    const switcherTitleWrap = document.createElement('div');
    switcherTitleWrap.className = 'mobile-status-left';
    const switcherTitle = document.createElement('span');
    switcherTitle.className = 'mobile-status-title';
    switcherTitle.textContent = 'Recent Apps';
    const switcherCount = document.createElement('span');
    switcherCount.className = 'mobile-switcher-count mono';
    switcherTitleWrap.appendChild(switcherTitle);
    switcherTitleWrap.appendChild(switcherCount);

    const switcherActions = document.createElement('div');
    switcherActions.className = 'mobile-switcher-header-actions';

    const clearAllBtn = document.createElement('button');
    clearAllBtn.type = 'button';
    clearAllBtn.className = 'mobile-dock-btn mobile-switcher-action-btn';
    clearAllBtn.textContent = 'Clear';
    clearAllBtn.title = 'Close and clear all recent apps';

    const closeSwitcherBtn = document.createElement('button');
    closeSwitcherBtn.type = 'button';
    closeSwitcherBtn.className = 'mobile-dock-btn mobile-switcher-action-btn';
    closeSwitcherBtn.textContent = 'Close';
    closeSwitcherBtn.title = 'Close app switcher';

    switcherActions.appendChild(clearAllBtn);
    switcherActions.appendChild(closeSwitcherBtn);
    switcherHeader.appendChild(switcherTitleWrap);
    switcherHeader.appendChild(switcherActions);

    const trackEl = document.createElement('div');
    trackEl.className = 'mobile-switcher-track';
    trackEl.setAttribute('role', 'list');
    trackEl.setAttribute('aria-label', 'Open and recent applications');

    switcherEl.appendChild(switcherHeader);
    switcherEl.appendChild(trackEl);

    screenEl.appendChild(stageEl);
    screenEl.appendChild(handleZone);
    screenEl.appendChild(switcherEl);

    function findRecentIndex(slug) {
      for (let i = 0; i < recents.length; i++) {
        if (recents[i].slug === slug) return i;
      }
      return -1;
    }

    function upsertRecent(descriptor, screenshotUrl, isRunning) {
      const idx = findRecentIndex(descriptor.slug);
      const existing = idx !== -1 ? recents[idx] : null;
      const entry = {
        slug: descriptor.slug,
        title: descriptor.title || descriptor.slug,
        screenshot: screenshotUrl || (existing ? existing.screenshot : ''),
        updatedAt: Date.now(),
        isRunning: Boolean(isRunning),
        descriptor: descriptor
      };
      if (idx !== -1) recents.splice(idx, 1);
      recents.unshift(entry);
      return entry;
    }

    function updateCardScreenshotInPlace(slug, url) {
      if (!switcherOpen || !url) return;
      const cards = trackEl.querySelectorAll ? trackEl.querySelectorAll('.mobile-switcher-card') : [];
      for (let i = 0; i < cards.length; i++) {
        const card = cards[i];
        if (card.getAttribute && card.getAttribute('data-switcher-slug') === slug) {
          const img = card.querySelector ? card.querySelector('.mobile-switcher-shot-img') : null;
          if (img) img.src = url;
        }
      }
    }

    function updateCardStatusInPlace(slug, isRunning) {
      if (!switcherOpen) return;
      const cards = trackEl.querySelectorAll ? trackEl.querySelectorAll('.mobile-switcher-card') : [];
      for (let i = 0; i < cards.length; i++) {
        const card = cards[i];
        if (card.getAttribute && card.getAttribute('data-switcher-slug') === slug) {
          const badge = card.querySelector ? card.querySelector('.mobile-switcher-badge') : null;
          if (badge) {
            badge.textContent = isRunning ? 'Active' : 'Saved';
            badge.classList.toggle('is-active', Boolean(isRunning));
          }
        }
      }
    }

    function attachIframeSwipeBridge(iframe) {
      if (!iframe || typeof iframe.addEventListener !== 'function') return;
      const bindDoc = function () {
        if (destroyed) return;
        let doc = null;
        try {
          doc = iframe.contentDocument || (iframe.contentWindow && iframe.contentWindow.document) || null;
        } catch (_err) {
          return;
        }
        if (!doc || !doc.addEventListener || doc.__rcMobileSwipeBound) return;
        doc.__rcMobileSwipeBound = true;

        let start = null;
        const onStart = function (e) {
          const pt = e.touches && e.touches[0] ? e.touches[0] : e;
          if (!pt || typeof pt.clientY !== 'number') return;
          start = { x: pt.clientX || 0, y: pt.clientY };
        };
        const onEnd = function (e) {
          if (!start) return;
          const pt = e.changedTouches && e.changedTouches[0] ? e.changedTouches[0] : e;
          if (!pt || typeof pt.clientY !== 'number') {
            start = null;
            return;
          }
          const h = (doc.documentElement && doc.documentElement.clientHeight) || iframe.clientHeight || 0;
          const trigger = shouldTriggerSwipeUp({
            startX: start.x,
            startY: start.y,
            endX: pt.clientX || 0,
            endY: pt.clientY,
            containerHeight: h,
            fromHandle: false,
            isHomeScreen: false
          });
          start = null;
          if (trigger && !destroyed) {
            openSwitcher();
          }
        };
        doc.addEventListener('pointerdown', onStart, { passive: true });
        doc.addEventListener('pointerup', onEnd, { passive: true });
        doc.addEventListener('touchstart', onStart, { passive: true });
        doc.addEventListener('touchend', onEnd, { passive: true });
        iframeListeners.push(function () {
          try {
            doc.removeEventListener('pointerdown', onStart);
            doc.removeEventListener('pointerup', onEnd);
            doc.removeEventListener('touchstart', onStart);
            doc.removeEventListener('touchend', onEnd);
            doc.__rcMobileSwipeBound = false;
          } catch (_err) {
            // Ignore detached iframe
          }
        });
      };

      iframe.addEventListener('load', bindDoc);
      iframeListeners.push(function () {
        try {
          iframe.removeEventListener('load', bindDoc);
        } catch (_err) {
          // Ignore
        }
      });
      bindDoc();
    }

    function captureSlotScreenshot(slot) {
      if (!slot) return;
      const result = captureAppScreenshot(slot.slotEl, {
        title: (slot.descriptor && slot.descriptor.title) || slot.slug,
        themeEl: screenEl
      });
      const entry = upsertRecent(slot.descriptor, result.immediateUrl, activeSlots.has(slot.slug));
      if (result.promise && typeof result.promise.then === 'function') {
        result.promise.then(function (finalUrl) {
          if (destroyed || !finalUrl) return;
          const idx = findRecentIndex(slot.slug);
          if (idx !== -1) {
            recents[idx].screenshot = finalUrl;
            updateCardScreenshotInPlace(slot.slug, finalUrl);
          }
        }).catch(function () {
          // Keep immediate fallback screenshot
        });
      }
      return entry;
    }

    function clearSlotTimer(slot) {
      if (slot && slot.timerId != null) {
        clearTimeoutFn(slot.timerId);
        slot.timerId = null;
      }
    }

    function destroySlot(slot) {
      if (!slot) return;
      clearSlotTimer(slot);
      if (typeof slot.destroy === 'function') {
        try {
          slot.destroy();
        } catch (_err) {
          // Best-effort cleanup
        }
        slot.destroy = null;
      }
      if (slot.iframe) {
        try {
          slot.iframe.src = 'about:blank';
        } catch (_err) {
          // Ignore
        }
        slot.iframe = null;
      }
      if (slot.slotEl && slot.slotEl.parentNode) {
        slot.slotEl.parentNode.removeChild(slot.slotEl);
      }
    }

    function closeBackgroundApp(slug) {
      if (destroyed) return;
      if (currentSlug === slug) return;
      const slot = activeSlots.get(slug);
      if (!slot) return;
      activeSlots.delete(slug);
      destroySlot(slot);

      const idx = findRecentIndex(slug);
      if (idx !== -1) {
        recents[idx].isRunning = false;
        updateCardStatusInPlace(slug, false);
      }
    }

    function backgroundApp(slug) {
      const slot = activeSlots.get(slug);
      if (!slot) return;
      captureSlotScreenshot(slot);
      slot.slotEl.hidden = true;
      clearSlotTimer(slot);
      slot.timerId = setTimeoutFn(function () {
        slot.timerId = null;
        closeBackgroundApp(slug);
      }, autoCloseMs);
    }

    function hideSwitcherEl() {
      switcherOpen = false;
      switcherEl.hidden = true;
      screenEl.classList.remove('is-switcher-open');
    }

    function openApp(descriptor) {
      if (destroyed || !descriptor || !descriptor.slug) return;
      const slug = descriptor.slug;

      if (switcherOpen) {
        hideSwitcherEl();
      }

      if (currentSlug && currentSlug !== slug) {
        backgroundApp(currentSlug);
      }

      const existing = activeSlots.get(slug);
      if (existing) {
        clearSlotTimer(existing);
        existing.descriptor = descriptor;
        existing.slotEl.hidden = false;
        currentSlug = slug;
        const idx = findRecentIndex(slug);
        if (idx !== -1) {
          recents[idx].isRunning = true;
          recents[idx].descriptor = descriptor;
          recents[idx].title = descriptor.title || slug;
          recents[idx].updatedAt = Date.now();
          const item = recents.splice(idx, 1)[0];
          recents.unshift(item);
        } else {
          upsertRecent(descriptor, createFallbackScreenshot({ title: descriptor.title || slug, themeEl: screenEl }), true);
        }
        if (onActiveChange) onActiveChange(slug, descriptor);
        return;
      }

      const slotEl = document.createElement('div');
      slotEl.className = 'mobile-app-slot' + (isSimulator ? ' is-simulator' : '');
      slotEl.setAttribute('role', 'dialog');
      slotEl.setAttribute('aria-label', descriptor.title || slug);
      slotEl.setAttribute('data-app-slot-slug', slug);

      if (createHeader) {
        const headerEl = createHeader(descriptor, {
          goHome: goHome,
          openSwitcher: openSwitcher
        });
        if (headerEl) slotEl.appendChild(headerEl);
      }

      const bodyEl = document.createElement('div');
      bodyEl.className = 'mobile-app-slot-body';
      slotEl.appendChild(bodyEl);
      stageEl.appendChild(slotEl);

      const slot = {
        slug: slug,
        descriptor: descriptor,
        slotEl: slotEl,
        bodyEl: bodyEl,
        destroy: null,
        timerId: null,
        iframe: null
      };
      activeSlots.set(slug, slot);
      currentSlug = slug;

      const initialShot = createFallbackScreenshot({
        title: descriptor.title || slug,
        themeEl: screenEl,
        timestamp: Date.now()
      });
      upsertRecent(descriptor, initialShot, true);

      const applyMountResult = function (res) {
        if (!activeSlots.has(slug) || activeSlots.get(slug) !== slot) {
          if (res && typeof res.destroy === 'function') {
            try { res.destroy(); } catch (_err) { /* ignore */ }
          }
          return;
        }
        if (res && typeof res.destroy === 'function') {
          slot.destroy = res.destroy;
        }
        const iframe = (res && res.iframe) || (bodyEl.querySelector ? bodyEl.querySelector('iframe') : null);
        if (iframe) {
          slot.iframe = iframe;
          attachIframeSwipeBridge(iframe);
        }
      };

      if (typeof descriptor.mount === 'function') {
        const mountResult = descriptor.mount(bodyEl);
        if (mountResult && typeof mountResult.then === 'function') {
          mountResult.then(applyMountResult).catch(function () {
            // Keep slot showing any error message rendered by mount
          });
        } else {
          applyMountResult(mountResult);
        }
      }

      if (onActiveChange) onActiveChange(slug, descriptor);
    }

    function goHome() {
      if (destroyed) return;
      if (currentSlug) {
        const prevSlug = currentSlug;
        currentSlug = null;
        backgroundApp(prevSlug);
      }
      if (switcherOpen) {
        hideSwitcherEl();
      }
      if (onHome) onHome();
      if (onActiveChange) onActiveChange(null, null);
    }

    function dismissRecent(slug) {
      const idx = findRecentIndex(slug);
      if (idx !== -1) recents.splice(idx, 1);
      if (activeSlots.has(slug)) {
        const slot = activeSlots.get(slug);
        activeSlots.delete(slug);
        if (currentSlug === slug) currentSlug = null;
        destroySlot(slot);
      }
      renderSwitcherCards();
    }

    function renderSwitcherCards() {
      trackEl.textContent = '';
      switcherCount.textContent = recents.length > 0 ? '(' + recents.length + ')' : '';
      clearAllBtn.disabled = recents.length === 0;

      if (recents.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'mobile-switcher-empty mono';
        empty.textContent = 'No recent apps yet. Open an app to see its snapshot here.';
        trackEl.appendChild(empty);
        return;
      }

      recents.forEach(function (entry) {
        const card = document.createElement('div');
        card.className = 'mobile-switcher-card';
        card.setAttribute('role', 'listitem');
        card.setAttribute('tabindex', '0');
        card.setAttribute('data-switcher-slug', entry.slug);
        card.setAttribute('aria-label', 'Open ' + entry.title);

        const head = document.createElement('div');
        head.className = 'mobile-switcher-card-head';

        const headLeft = document.createElement('div');
        headLeft.className = 'mobile-switcher-card-meta';

        if (createIconEl) {
          const iconWrap = document.createElement('span');
          iconWrap.className = 'mobile-switcher-card-icon';
          const iconNode = createIconEl(entry.descriptor);
          if (iconNode) iconWrap.appendChild(iconNode);
          headLeft.appendChild(iconWrap);
        }

        const titleEl = document.createElement('span');
        titleEl.className = 'mobile-switcher-card-title';
        titleEl.textContent = entry.title;
        headLeft.appendChild(titleEl);

        const badge = document.createElement('span');
        badge.className = 'mobile-switcher-badge mono' + (entry.isRunning ? ' is-active' : '');
        badge.textContent = entry.isRunning ? 'Active' : 'Saved';

        const dismissBtn = document.createElement('button');
        dismissBtn.type = 'button';
        dismissBtn.className = 'mobile-switcher-dismiss';
        dismissBtn.textContent = '×';
        dismissBtn.title = 'Remove ' + entry.title;
        dismissBtn.setAttribute('aria-label', 'Remove ' + entry.title);
        dismissBtn.addEventListener('click', function (e) {
          e.stopPropagation();
          dismissRecent(entry.slug);
        });

        head.appendChild(headLeft);
        head.appendChild(badge);
        head.appendChild(dismissBtn);

        const shotWrap = document.createElement('div');
        shotWrap.className = 'mobile-switcher-shot';
        const img = document.createElement('img');
        img.className = 'mobile-switcher-shot-img';
        img.alt = entry.title + ' screenshot';
        img.draggable = false;
        img.src = entry.screenshot || createFallbackScreenshot({ title: entry.title, themeEl: screenEl });
        shotWrap.appendChild(img);

        card.appendChild(head);
        card.appendChild(shotWrap);

        card.addEventListener('click', function () {
          if (dragMoved) return;
          openApp(entry.descriptor);
        });
        card.addEventListener('keydown', function (e) {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            openApp(entry.descriptor);
          }
        });

        trackEl.appendChild(card);
      });
    }

    function openSwitcher() {
      if (destroyed) return;
      if (currentSlug) {
        const prevSlug = currentSlug;
        currentSlug = null;
        backgroundApp(prevSlug);
      }
      switcherOpen = true;
      screenEl.classList.add('is-switcher-open');
      renderSwitcherCards();
      switcherEl.hidden = false;
      if (typeof trackEl.scrollLeft === 'number') {
        trackEl.scrollLeft = 0;
      }
      if (onActiveChange) onActiveChange(null, null);
    }

    function closeSwitcher() {
      if (!switcherOpen) return;
      hideSwitcherEl();
      if (onHome) onHome();
      if (onActiveChange) onActiveChange(null, null);
    }

    function closeAll(opts) {
      const options = opts || {};
      const predicate = typeof options.predicate === 'function' ? options.predicate : null;
      const clearScreenshots = Boolean(options.clearScreenshots);

      const slugsToClose = [];
      activeSlots.forEach(function (slot, slug) {
        if (!predicate || predicate(slot.descriptor || { slug: slug })) {
          slugsToClose.push(slug);
        }
      });

      slugsToClose.forEach(function (slug) {
        const slot = activeSlots.get(slug);
        activeSlots.delete(slug);
        if (currentSlug === slug) currentSlug = null;
        destroySlot(slot);
        const idx = findRecentIndex(slug);
        if (idx !== -1 && !clearScreenshots) {
          recents[idx].isRunning = false;
        }
      });

      if (clearScreenshots) {
        for (let i = recents.length - 1; i >= 0; i--) {
          if (!predicate || predicate(recents[i].descriptor || { slug: recents[i].slug })) {
            recents.splice(i, 1);
          }
        }
      }

      if (switcherOpen) {
        renderSwitcherCards();
      } else if (!currentSlug && onHome) {
        onHome();
      }
    }

    function getState() {
      return {
        currentSlug: currentSlug,
        activeSlugs: Array.from(activeSlots.keys()),
        recents: recents.map(function (r) {
          return {
            slug: r.slug,
            title: r.title,
            screenshot: r.screenshot,
            updatedAt: r.updatedAt,
            isRunning: r.isRunning
          };
        }),
        switcherOpen: switcherOpen
      };
    }

    // Gesture & UI wiring
    let swipeState = null;
    const onSwipeStart = function (e, fromHandle) {
      if (destroyed || switcherOpen) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (e.target && e.target.closest && e.target.closest('.mobile-app-switcher')) return;
      const pt = e.touches && e.touches[0] ? e.touches[0] : e;
      if (!pt || typeof pt.clientY !== 'number') return;
      const rect = screenEl.getBoundingClientRect ? screenEl.getBoundingClientRect() : { top: 0, height: 640 };
      swipeState = {
        startX: pt.clientX || 0,
        startY: pt.clientY - rect.top,
        containerHeight: rect.height || screenEl.clientHeight || 640,
        fromHandle: Boolean(fromHandle),
        isHomeScreen: currentSlug === null
      };
    };

    const onSwipeEnd = function (e) {
      if (!swipeState || destroyed) return;
      const snap = swipeState;
      swipeState = null;
      const pt = e.changedTouches && e.changedTouches[0] ? e.changedTouches[0] : e;
      if (!pt || typeof pt.clientY !== 'number') return;
      const rect = screenEl.getBoundingClientRect ? screenEl.getBoundingClientRect() : { top: 0, height: snap.containerHeight };
      const endY = pt.clientY - rect.top;
      if (shouldTriggerSwipeUp({
        startX: snap.startX,
        startY: snap.startY,
        endX: pt.clientX || 0,
        endY: endY,
        containerHeight: snap.containerHeight,
        fromHandle: snap.fromHandle,
        isHomeScreen: snap.isHomeScreen
      })) {
        openSwitcher();
      }
    };

    const onScreenPointerDown = function (e) {
      const fromHandle = Boolean(e.target && handleZone.contains && handleZone.contains(e.target));
      onSwipeStart(e, fromHandle);
    };
    const onScreenTouchStart = function (e) {
      const fromHandle = Boolean(e.target && handleZone.contains && handleZone.contains(e.target));
      onSwipeStart(e, fromHandle);
    };
    const onKeyDown = function (e) {
      if (switcherOpen && e.key === 'Escape') {
        e.preventDefault();
        closeSwitcher();
      }
    };

    // Track pointer drag + wheel horizontal scroll
    let trackDrag = null;
    let dragMoved = false;
    const onTrackPointerDown = function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (e.target && e.target.closest && e.target.closest('.mobile-switcher-dismiss')) return;
      trackDrag = {
        x: e.clientX || 0,
        scrollLeft: trackEl.scrollLeft || 0,
        moved: false
      };
      dragMoved = false;
    };
    const onTrackPointerMove = function (e) {
      if (!trackDrag) return;
      const dx = (e.clientX || 0) - trackDrag.x;
      if (Math.abs(dx) >= 8) {
        trackDrag.moved = true;
        dragMoved = true;
      }
      if (trackDrag.moved && typeof trackEl.scrollLeft === 'number') {
        trackEl.scrollLeft = trackDrag.scrollLeft - dx;
      }
    };
    const onTrackPointerUp = function () {
      if (!trackDrag) return;
      const wasMoved = trackDrag.moved;
      trackDrag = null;
      if (wasMoved) {
        setTimeoutFn(function () {
          dragMoved = false;
        }, 50);
      } else {
        dragMoved = false;
      }
    };
    const onTrackWheel = function (e) {
      if (!switcherOpen) return;
      if (Math.abs(e.deltaY || 0) > Math.abs(e.deltaX || 0) && e.deltaY) {
        e.preventDefault();
        trackEl.scrollLeft = (trackEl.scrollLeft || 0) + e.deltaY;
      }
    };

    const onHandleClick = function () {
      if (!switcherOpen) openSwitcher();
    };
    const onClearAllClick = function () {
      closeAll({ clearScreenshots: true });
    };
    const onCloseSwitcherClick = function () {
      closeSwitcher();
    };
    const onSwitcherBackdropClick = function (e) {
      if (e.target === switcherEl || e.target === trackEl) {
        closeSwitcher();
      }
    };

    screenEl.addEventListener('pointerdown', onScreenPointerDown, true);
    screenEl.addEventListener('pointerup', onSwipeEnd, true);
    screenEl.addEventListener('pointercancel', onSwipeEnd, true);
    screenEl.addEventListener('touchstart', onScreenTouchStart, { capture: true, passive: true });
    screenEl.addEventListener('touchend', onSwipeEnd, { capture: true, passive: true });
    if (typeof document !== 'undefined' && document.addEventListener) {
      document.addEventListener('keydown', onKeyDown);
    }

    handleBtn.addEventListener('click', onHandleClick);
    clearAllBtn.addEventListener('click', onClearAllClick);
    closeSwitcherBtn.addEventListener('click', onCloseSwitcherClick);
    switcherEl.addEventListener('click', onSwitcherBackdropClick);
    trackEl.addEventListener('pointerdown', onTrackPointerDown);
    trackEl.addEventListener('pointermove', onTrackPointerMove);
    trackEl.addEventListener('pointerup', onTrackPointerUp);
    trackEl.addEventListener('pointercancel', onTrackPointerUp);
    trackEl.addEventListener('wheel', onTrackWheel, { passive: false });

    function destroy() {
      if (destroyed) return;
      destroyed = true;
      activeSlots.forEach(function (slot) {
        destroySlot(slot);
      });
      activeSlots.clear();
      currentSlug = null;

      iframeListeners.forEach(function (fn) { fn(); });
      iframeListeners.length = 0;

      screenEl.removeEventListener('pointerdown', onScreenPointerDown, true);
      screenEl.removeEventListener('pointerup', onSwipeEnd, true);
      screenEl.removeEventListener('pointercancel', onSwipeEnd, true);
      screenEl.removeEventListener('touchstart', onScreenTouchStart, true);
      screenEl.removeEventListener('touchend', onSwipeEnd, true);
      if (typeof document !== 'undefined' && document.removeEventListener) {
        document.removeEventListener('keydown', onKeyDown);
      }

      handleBtn.removeEventListener('click', onHandleClick);
      clearAllBtn.removeEventListener('click', onClearAllClick);
      closeSwitcherBtn.removeEventListener('click', onCloseSwitcherClick);
      switcherEl.removeEventListener('click', onSwitcherBackdropClick);
      trackEl.removeEventListener('pointerdown', onTrackPointerDown);
      trackEl.removeEventListener('pointermove', onTrackPointerMove);
      trackEl.removeEventListener('pointerup', onTrackPointerUp);
      trackEl.removeEventListener('pointercancel', onTrackPointerUp);
      trackEl.removeEventListener('wheel', onTrackWheel);

      screenEl.classList.remove('is-switcher-open');
      if (stageEl.parentNode) stageEl.parentNode.removeChild(stageEl);
      if (handleZone.parentNode) handleZone.parentNode.removeChild(handleZone);
      if (switcherEl.parentNode) switcherEl.parentNode.removeChild(switcherEl);
    }

    return {
      openApp: openApp,
      goHome: goHome,
      openSwitcher: openSwitcher,
      closeSwitcher: closeSwitcher,
      closeAll: closeAll,
      dismissRecent: dismissRecent,
      getState: getState,
      destroy: destroy
    };
  }

  return {
    AUTO_CLOSE_MS: AUTO_CLOSE_MS,
    SWIPE_MIN_DISTANCE: SWIPE_MIN_DISTANCE,
    SWIPE_EDGE_ZONE_PX: SWIPE_EDGE_ZONE_PX,
    shouldTriggerSwipeUp: shouldTriggerSwipeUp,
    createFallbackScreenshot: createFallbackScreenshot,
    captureAppScreenshot: captureAppScreenshot,
    create: create
  };
});
