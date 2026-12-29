/* ==========================================================================
   apps/system/mascot/ri-tutorial.js
   Interactive "Professor Ri" in-window walking tutorial.
   Reads apps/<slug>/tutorial.json, normalizes structured pieces
   and interactive DOM target selectors/anchors, and walks Professor Ri
   (glasses, mortarboard teacher cap, gold tassel, wooden chalk pointer)
   around inside the application window pointing at and explaining each part.
   Controls embedded right beneath the mascot:
     < (previous icon button) | list (numbered breakdown) | > (next icon button) | X (close)
   Pure DOM creation (document.createElement + createElementNS + textContent, zero innerHTML).
   ========================================================================== */
(function (root) {
  'use strict';

  var SVG_NS = 'http://www.w3.org/2000/svg';
  var WALK_SPEED_PX_S = 260;
  var CONTROL_BAR_H = 32;
  var CONTROL_BAR_W = 124;
  var TARGET_SYNC_INTERVAL_MS = 200;

  var overlayEl = null;
  var hostWellEl = null;
  var hostFrameEl = null;
  var canvasEl = null;
  var canvasCtx = null;
  var airCanvasEl = null;
  var airCanvasCtx = null;
  var highlightEl = null;
  var highlightBadgeEl = null;
  var mascotDockEl = null;
  var mascotHitEl = null;
  var controlsEl = null;
  var prevBtn = null;
  var listBtn = null;
  var nextBtn = null;
  var closeBtn = null;
  var bubbleEl = null;
  var listPopoverEl = null;
  var cursorEl = null;
  var cursorRippleEl = null;

  var UNSAFE_CLICK_RE = /(?:^|[-_\s])(delete|remove|clear|reset|wipe|lock|unlock|logout|signout|sign-out|drop|uninstall|new-game|mute|pause|record|browse|import|upload|play|autofix|random|undo|redo|prev|next|generate|run-sql|live-create|create-passphrase)(?:$|[-_\s])/i;
  var SAFE_OPENER_ID_RE = /^(?:btn-settings|btn-gallery|btn-data|btn-export-open|btn-toggle-inspector|day-new|btn-new-order|btn-add-item|edu-btn-author|edu-btn-backup|tst-btn-backup|tst-btn-report|category-dropdown-btn|new-passage-btn|toggle-folder-form-btn|hotkeys-btn|download-menu-btn)$/i;
  var SAFE_TOGGLE_ID_RE = /^(?:btn-toggle-inspector|download-menu-btn|category-dropdown-btn|toggle-folder-form-btn|btn-data)$/i;
  var CLOSE_BTN_SELECTOR = 'button[data-close-modal], [role="dialog"] button[data-close-modal], button[id*="close" i], button[aria-label*="close" i], button[class*="close" i], [role="dialog"] button[id*="cancel" i], [role="dialog"] button[class*="cancel" i]';
  var MODAL_CONTAINER_SELECTOR = 'dialog[open], [role="dialog"], .modal, .modal-backdrop, .overlay, [id*="modal" i], [class*="modal" i], [class*="dropdown" i], [role="menu"]';

  var activeState = {
    open: false,
    slug: null,
    appTitle: null,
    plan: null,
    pieceIndex: 0,
    loading: false,
    error: null,
    listOpen: false,
    mode: 'idle', // 'walk' | 'point' | 'idle'
    animPhase: 0,
    rafId: null,
    lastTime: 0,
    overlayW: 640,
    overlayH: 420,
    scale: 2,
    curX: 24,
    curY: 24,
    destX: 24,
    destY: 24,
    facingLeft: false,
    targetRect: null,
    spinAngle: 0,
    landSquash: 0,
    enterAnim: null,
    exitAnim: null,
    cursorX: 120,
    cursorY: 120,
    cursorAnim: null,
    cursorActionToken: 0,
    lastOpenedOpener: false,
    openedSubWindows: [],
    waitingForIframeLoad: false,
    pendingStep: null,
    pendingStepAfterTab: null,
    pendingMascotAnim: null,
    pendingClose: false,
    lastTargetSyncAt: 0,
    lastFrameCheckAt: 0,
    iframeEl: null,
    iframeLoadHandler: null,
    iframeScrollWin: null,
    iframeScrollHandler: null,
    keyHandlerInstalled: false,
    resizeHandlerInstalled: false
  };

  function fallbackAnchorForIndex(pieceNum, totalCount) {
    var presets = [
      { x: 26, y: 34 },
      { x: 70, y: 34 },
      { x: 28, y: 68 },
      { x: 72, y: 68 },
      { x: 50, y: 22 }
    ];
    if (pieceNum >= 1 && pieceNum <= presets.length) {
      return presets[pieceNum - 1];
    }
    var count = Math.max(1, totalCount || 4);
    var t = ((pieceNum - 1) % count) / count;
    return {
      x: Math.round(20 + t * 60),
      y: pieceNum % 2 === 0 ? 64 : 34
    };
  }

  function clampNum(v, minV, maxV) {
    return Math.max(minV, Math.min(maxV, v));
  }

  function parseTutorialJson(input) {
    var data = typeof input === 'string'
      ? JSON.parse(input.replace(/^\uFEFF/, ''))
      : input;
    if (!data || typeof data !== 'object') {
      return { appSummary: '', pieces: [] };
    }

    var appSummary = String(data.appSummary || '').trim();
    var rawPieces = Array.isArray(data.pieces) ? data.pieces : [];
    var pieces = rawPieces.map(function (p, i) {
      var item = (p && typeof p === 'object') ? p : {};
      var index = (typeof item.index === 'number' && Number.isFinite(item.index) && item.index >= 1)
        ? Math.floor(item.index)
        : (i + 1);
      var companyExamples = (Array.isArray(item.companyExamples) ? item.companyExamples : [])
        .filter(function (ex) { return ex && typeof ex === 'object'; })
        .map(function (ex) {
          return {
            company: String(ex.company || '').trim(),
            detail: String(ex.detail || '').trim()
          };
        })
        .filter(function (ex) { return ex.company || ex.detail; });
      var anchor = (item.anchor &&
        typeof item.anchor.x === 'number' &&
        typeof item.anchor.y === 'number' &&
        Number.isFinite(item.anchor.x) &&
        Number.isFinite(item.anchor.y))
        ? { x: clampNum(item.anchor.x, 0, 100), y: clampNum(item.anchor.y, 0, 100) }
        : fallbackAnchorForIndex(index, rawPieces.length);

      return {
        index: index,
        name: String(item.name || '').trim(),
        summary: String(item.summary || '').trim(),
        blackboardText: String(item.blackboardText || '').trim(),
        blackboardDiagram: String(item.blackboardDiagram || '').replace(/\s+$/, ''),
        companyExamples: companyExamples,
        selector: String(item.selector || '').trim(),
        clickSelector: String(item.clickSelector || '').trim(),
        tabSelector: String(item.tabSelector || '').trim(),
        anchor: anchor,
        tourSpot: String(item.tourSpot || '').trim()
      };
    });

    return {
      appSummary: appSummary,
      pieces: pieces
    };
  }

  function rectOverlapArea(a, b) {
    var x1 = Math.max(a.x, b.x);
    var y1 = Math.max(a.y, b.y);
    var x2 = Math.min(a.x + a.w, b.x + b.w);
    var y2 = Math.min(a.y + a.h, b.y + b.h);
    if (x2 <= x1 || y2 <= y1) return 0;
    return (x2 - x1) * (y2 - y1);
  }

  function computeEntryJumpPose(startX, startY, endX, endY, progress) {
    var p = clampNum(Number(progress) || 0, 0, 1);
    var sx = Number(startX) || 0;
    var sy = Number(startY) || 0;
    var ex = Number(endX) || 0;
    var ey = Number(endY) || 0;
    var airEnd = 0.85;
    if (p < airEnd) {
      var t = p / airEnd;
      var arc = Math.sin(t * Math.PI) * 42;
      return {
        x: sx + (ex - sx) * t,
        y: sy + (ey - sy) * (t * t) - arc,
        facingLeft: ex < sx,
        shadowScale: 0.25 + 0.75 * t,
        squash: 0,
        landed: false
      };
    }
    var lt = (p - airEnd) / (1 - airEnd);
    return {
      x: ex,
      y: ey,
      facingLeft: ex < sx,
      shadowScale: 1,
      squash: p >= 1 ? 0 : Math.sin(lt * Math.PI),
      landed: true
    };
  }

  function computeSomersaultPose(startX, startY, endX, endY, progress, numFlips) {
    var p = clampNum(Number(progress) || 0, 0, 1);
    var flips = Math.max(1, Number(numFlips) || 1);
    var hopHeight = 36;
    var sx = Number(startX) || 0;
    var sy = Number(startY) || 0;
    var ex = Number(endX) || 0;
    var ey = Number(endY) || 0;
    var spinDir = ex >= sx ? 1 : -1;
    var hop = (p <= 0 || p >= 1) ? 0 : Math.abs(Math.sin(p * Math.PI * flips)) * hopHeight;
    return {
      x: sx + (ex - sx) * p,
      y: sy + (ey - sy) * p - hop,
      spinAngle: spinDir * p * Math.PI * 2 * flips,
      facingLeft: ex < sx
    };
  }

  function computeTitleBarPerchOrigin(opts) {
    var ow = activeState.overlayW;
    var s = activeState.scale;
    var spriteW = 24 * s;
    var spriteH = 32 * s;
    var fallback = {
      x: clampNum(ow - spriteW - 140, 12, Math.max(12, ow - spriteW - 12)),
      y: -Math.round(19 * s)
    };
    if (!overlayEl || typeof overlayEl.getBoundingClientRect !== 'function') {
      return fallback;
    }
    var ovRect = overlayEl.getBoundingClientRect();
    if (!ovRect) return fallback;

    var hasExplicitPerch = opts &&
      typeof opts.perchX === 'number' && isFinite(opts.perchX) &&
      typeof opts.perchY === 'number' && isFinite(opts.perchY);
    if (hasExplicitPerch) {
      return {
        x: Math.round(opts.perchX - ovRect.left),
        y: Math.round(opts.perchY - ovRect.top)
      };
    }

    if (hostFrameEl && typeof hostFrameEl.getBoundingClientRect === 'function') {
      try {
        var fRect = hostFrameEl.getBoundingClientRect();
        var perch;
        if (root.RCRiDirector && typeof root.RCRiDirector.computeWindowPerchTarget === 'function') {
          perch = root.RCRiDirector.computeWindowPerchTarget(fRect, spriteW, spriteH, s);
        } else {
          perch = {
            x: Math.max(fRect.left + 20, fRect.right - spriteW - 140),
            y: Math.max(4, Math.round(fRect.top - 19 * s))
          };
        }
        return {
          x: Math.round(perch.x - ovRect.left),
          y: Math.round(perch.y - ovRect.top)
        };
      } catch (_e) { /* keep fallback */ }
    }
    return fallback;
  }

  function computeExitEdgeTarget() {
    return computeTitleBarPerchOrigin(null);
  }

  function computePointerTarget(handX, handY, targetRect) {
    if (!targetRect) return { x: handX, y: handY };
    var w = Math.max(1, Number(targetRect.w) || 0);
    var h = Math.max(1, Number(targetRect.h) || 0);
    var insetX = Math.min(8, w / 4);
    var insetY = Math.min(8, h / 4);
    var minX = Number(targetRect.x) + insetX;
    var maxX = Number(targetRect.x) + w - insetX;
    var minY = Number(targetRect.y) + insetY;
    var maxY = Number(targetRect.y) + h - insetY;
    return {
      x: Math.round(clampNum(Number(handX) || 0, minX, maxX)),
      y: Math.round(clampNum(Number(handY) || 0, minY, maxY))
    };
  }

  function shouldDeferMascotAnim(state) {
    return Boolean(state && state.cursorAnim);
  }

  function computeCursorPose(startX, startY, endX, endY, progress) {
    var p = clampNum(Number(progress) || 0, 0, 1);
    var sx = Number(startX) || 0;
    var sy = Number(startY) || 0;
    var ex = Number(endX) || 0;
    var ey = Number(endY) || 0;
    // Cubic ease-in-out for natural mouse glide
    var t = p < 0.5
      ? 4 * p * p * p
      : 1 - Math.pow(-2 * p + 2, 3) / 2;
    var dist = Math.hypot(ex - sx, ey - sy);
    var arc = dist > 40 ? Math.sin(t * Math.PI) * Math.min(22, dist * 0.08) : 0;
    return {
      x: Math.round(sx + (ex - sx) * t),
      y: Math.round(sy + (ey - sy) * t - arc)
    };
  }

  function isSafeAutoClickElement(meta) {
    if (!meta || meta.disabled) return false;
    var tag = String(meta.tagName || '').toLowerCase();
    var role = String(meta.role || '').toLowerCase();
    var type = String(meta.type || '').toLowerCase();
    var id = String(meta.id || '');
    var cls = String(meta.className || '');
    var label = (id + ' ' + cls + ' ' + String(meta.text || '')).toLowerCase();

    if (tag === 'input' && (type === 'file' || type === 'password')) return false;
    if (UNSAFE_CLICK_RE.test(id) || UNSAFE_CLICK_RE.test(cls)) return false;

    // Tabs and subtabs switch views safely inside the app
    if (role === 'tab' || meta.ariaSelected !== null && meta.ariaSelected !== undefined && meta.ariaSelected !== '') {
      return true;
    }
    if (/^(?:tab|subtab)-/i.test(id) || /^edu-mode-/i.test(id)) {
      return tag === 'button' || role === 'tab' || tag === 'a';
    }
    if ((tag === 'button' || role === 'button') && meta.dataTab) {
      return true;
    }
    // Safe explicit panel/modal/drawer/dropdown openers
    if (SAFE_OPENER_ID_RE.test(id)) {
      return true;
    }
    if ((tag === 'button' || role === 'button') &&
        (meta.hasPopup || meta.ariaControls || (meta.ariaExpanded !== null && meta.ariaExpanded !== undefined && meta.ariaExpanded !== ''))) {
      if (!UNSAFE_CLICK_RE.test(label)) return true;
    }
    return false;
  }

  function isPureTabElement(meta) {
    if (!meta) return false;
    var id = String(meta.id || '');
    var role = String(meta.role || '').toLowerCase();
    if (meta.ariaHasPopup || meta.hasPopup) return false;
    if (SAFE_OPENER_ID_RE.test(id) || SAFE_TOGGLE_ID_RE.test(id)) return false;
    if (role === 'tab') return true;
    if (meta.ariaSelected !== null && meta.ariaSelected !== undefined && meta.ariaSelected !== '') return true;
    if (/^edu-mode-/i.test(id)) return true;
    if (meta.dataTab && (meta.ariaPressed === null || meta.ariaPressed === undefined || meta.ariaPressed === '')) return true;
    return false;
  }

  function getElementMeta(el) {
    if (!el) return null;
    var getAttr = typeof el.getAttribute === 'function'
      ? function (name) { return el.getAttribute(name); }
      : function () { return null; };
    var ariaHasPopup = getAttr('aria-haspopup') || '';
    return {
      tagName: el.tagName || '',
      role: getAttr('role') || '',
      type: getAttr('type') || '',
      id: el.id || '',
      className: typeof el.className === 'string' ? el.className : '',
      text: typeof el.textContent === 'string' ? el.textContent.slice(0, 60) : '',
      disabled: Boolean(el.disabled || getAttr('aria-disabled') === 'true'),
      ariaSelected: getAttr('aria-selected'),
      ariaExpanded: getAttr('aria-expanded'),
      ariaPressed: getAttr('aria-pressed'),
      ariaControls: getAttr('aria-controls') || '',
      ariaHasPopup: ariaHasPopup,
      hasPopup: Boolean(ariaHasPopup),
      dataTab: getAttr('data-tab') || ''
    };
  }

  function makeCursorSvg() {
    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '22');
    svg.setAttribute('height', '22');
    svg.setAttribute('aria-hidden', 'true');
    var path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', 'M4 2 L4 20 L8.8 15.6 L12.4 22 L15 20.6 L11.5 14.3 L18.5 14.3 Z');
    path.setAttribute('fill', '#ffffff');
    path.setAttribute('stroke', '#1b1428');
    path.setAttribute('stroke-width', '1.8');
    path.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(path);
    return svg;
  }

  function computeMascotSpot(overlayW, overlayH, targetRect, mascotW, mascotH) {
    var ow = Math.max(120, Number(overlayW) || 640);
    var oh = Math.max(120, Number(overlayH) || 420);
    var mw = Math.max(24, Number(mascotW) || 72);
    var mh = Math.max(32, Number(mascotH) || 96);
    var tr = targetRect || { x: ow * 0.4, y: oh * 0.4, w: 120, h: 60 };
    var margin = 14;
    // Reserve extra horizontal padding so the 4-button .ri-tour-controls bar beneath Ri never clips at window edges.
    var edgePadX = Math.max(8, Math.ceil((CONTROL_BAR_W - mw) / 2) + 6);
    var minX = Math.min(edgePadX, Math.max(4, Math.floor((ow - mw) / 2)));
    var maxX = Math.max(minX, ow - mw - edgePadX);
    var minY = 18; // leave headroom for mortarboard cap
    var maxY = Math.max(minY, oh - mh - CONTROL_BAR_H - 8);

    var targetCx = tr.x + tr.w / 2;
    var targetCy = tr.y + tr.h / 2;

    var candidates = [
      // right side (preferred, tie-break weight 0)
      {
        name: 'right',
        priority: 0,
        x: clampNum(Math.round(tr.x + tr.w + margin), minX, maxX),
        y: clampNum(Math.round(targetCy - mh / 2), minY, maxY)
      },
      // left side
      {
        name: 'left',
        priority: 1,
        x: clampNum(Math.round(tr.x - mw - margin), minX, maxX),
        y: clampNum(Math.round(targetCy - mh / 2), minY, maxY)
      },
      // below
      {
        name: 'below',
        priority: 2,
        x: clampNum(Math.round(targetCx - mw / 2), minX, maxX),
        y: clampNum(Math.round(tr.y + tr.h + margin), minY, maxY)
      },
      // above
      {
        name: 'above',
        priority: 3,
        x: clampNum(Math.round(targetCx - mw / 2), minX, maxX),
        y: clampNum(Math.round(tr.y - mh - margin - CONTROL_BAR_H * 0.6), minY, maxY)
      }
    ];

    var best = candidates[0];
    var bestOverlap = Infinity;
    var bestPriority = Infinity;

    for (var i = 0; i < candidates.length; i++) {
      var c = candidates[i];
      var mRect = { x: c.x, y: c.y, w: mw, h: mh + CONTROL_BAR_H * 0.5 };
      var overlap = rectOverlapArea(mRect, tr);
      if (overlap < bestOverlap - 1 || (Math.abs(overlap - bestOverlap) <= 1 && c.priority < bestPriority)) {
        bestOverlap = overlap;
        bestPriority = c.priority;
        best = c;
      }
    }

    var mascotCx = best.x + mw / 2;
    return {
      x: best.x,
      y: best.y,
      facingLeft: targetCx < mascotCx
    };
  }

  function wrapCanvasText(ctx, text, maxWidth, maxLines) {
    var words = String(text || '').replace(/\s+/g, ' ').trim().split(' ');
    var lines = [];
    var line = '';
    for (var i = 0; i < words.length; i++) {
      var word = words[i];
      if (!word) continue;
      var test = line ? (line + ' ' + word) : word;
      if (ctx.measureText(test).width > maxWidth && line) {
        lines.push(line);
        line = word;
        if (maxLines && lines.length >= maxLines) {
          lines[lines.length - 1] = lines[lines.length - 1].replace(/[.,;:\s]*$/, '') + '...';
          return lines;
        }
      } else {
        line = test;
      }
    }
    if (line && (!maxLines || lines.length < maxLines)) {
      lines.push(line);
    }
    return lines;
  }

  function drawProfessorAccessories(ctx, rx, ry, s, phase, flipX) {
    var u = s / 4; // original accessories were authored at scale s=4

    ctx.save();
    if (flipX) {
      var spriteW = 24 * s;
      ctx.translate(rx + spriteW, 0);
      ctx.scale(-1, 1);
      rx = 0;
    }

    // Teacher mortarboard cap on top of Ri's purple hexagon head
    var capY = ry - Math.round(6 * u);
    // Skullcap base
    ctx.fillStyle = '#14141c';
    ctx.fillRect(rx + Math.round(30 * u), capY + Math.round(6 * u), Math.round(36 * u), Math.round(10 * u));
    ctx.fillStyle = '#282838';
    ctx.fillRect(rx + Math.round(34 * u), capY + Math.round(6 * u), Math.round(28 * u), Math.round(4 * u));
    // Flat mortarboard diamond / top plate
    ctx.fillStyle = '#0e0e15';
    ctx.beginPath();
    ctx.moveTo(rx + Math.round(48 * u), capY - Math.round(8 * u));
    ctx.lineTo(rx + Math.round(92 * u), capY + Math.round(4 * u));
    ctx.lineTo(rx + Math.round(48 * u), capY + Math.round(14 * u));
    ctx.lineTo(rx + Math.round(4 * u), capY + Math.round(4 * u));
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#3c3c52';
    ctx.lineWidth = Math.max(1, Math.round(2 * u));
    ctx.stroke();
    // Center button
    ctx.fillStyle = '#f1c40f';
    ctx.fillRect(rx + Math.round(45 * u), capY + Math.round(1 * u), Math.max(2, Math.round(6 * u)), Math.max(2, Math.round(4 * u)));
    // Hanging gold tassel (with subtle sway)
    var tasselSway = Math.round(Math.sin(phase * 2.5) * 2 * u);
    ctx.fillStyle = '#f1c40f';
    ctx.fillRect(rx + Math.round(48 * u), capY + Math.round(3 * u), Math.round(28 * u), Math.max(1, Math.round(2 * u)));
    ctx.fillRect(rx + Math.round(74 * u), capY + Math.round(5 * u), Math.max(2, Math.round(3 * u)), Math.round(18 * u));
    ctx.fillRect(rx + Math.round(72 * u) + tasselSway, capY + Math.round(23 * u), Math.max(3, Math.round(7 * u)), Math.max(4, Math.round(8 * u)));

    // Pixel-art teacher glasses over Ri's eyes
    var gy = ry + Math.round(19 * u);
    ctx.fillStyle = '#121218';
    // Bridge
    ctx.fillRect(rx + Math.round(42 * u), gy + Math.round(3 * u), Math.round(12 * u), Math.max(1, Math.round(3 * u)));
    // Left lens frame + glint
    ctx.fillRect(rx + Math.round(24 * u), gy, Math.round(20 * u), Math.round(12 * u));
    ctx.fillStyle = '#a6e3ff';
    ctx.fillRect(rx + Math.round(27 * u), gy + Math.round(2 * u), Math.round(14 * u), Math.round(8 * u));
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(rx + Math.round(29 * u), gy + Math.round(3 * u), Math.max(2, Math.round(4 * u)), Math.max(1, Math.round(2 * u)));
    // Right lens frame + glint
    ctx.fillStyle = '#121218';
    ctx.fillRect(rx + Math.round(52 * u), gy, Math.round(20 * u), Math.round(12 * u));
    ctx.fillStyle = '#a6e3ff';
    ctx.fillRect(rx + Math.round(55 * u), gy + Math.round(2 * u), Math.round(14 * u), Math.round(8 * u));
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(rx + Math.round(57 * u), gy + Math.round(3 * u), Math.max(2, Math.round(4 * u)), Math.max(1, Math.round(2 * u)));
    // Subtle dark pupils visible behind glasses
    ctx.fillStyle = '#1b1b26';
    ctx.fillRect(rx + Math.round(34 * u), gy + Math.round(5 * u), Math.max(2, Math.round(4 * u)), Math.max(2, Math.round(4 * u)));
    ctx.fillRect(rx + Math.round(60 * u), gy + Math.round(5 * u), Math.max(2, Math.round(4 * u)), Math.max(2, Math.round(4 * u)));
    // Side arms of glasses
    ctx.fillStyle = '#121218';
    ctx.fillRect(rx + Math.round(18 * u), gy + Math.round(2 * u), Math.max(2, Math.round(6 * u)), Math.max(1, Math.round(3 * u)));
    ctx.fillRect(rx + Math.round(72 * u), gy + Math.round(2 * u), Math.max(2, Math.round(6 * u)), Math.max(1, Math.round(3 * u)));

    ctx.restore();
  }

  function drawSpriteFrame(ctx, frame, rx, ry, s, flipX) {
    var sprites = root.RCRiSprites;
    if (sprites && sprites.PALETTE && frame) {
      var pal = sprites.PALETTE;
      var w = (sprites.WIDTH || frame[0].length) * s;
      ctx.save();
      if (flipX) {
        ctx.translate(rx + w, 0);
        ctx.scale(-1, 1);
        rx = 0;
      }
      for (var row = 0; row < frame.length; row++) {
        var rline = frame[row];
        for (var col = 0; col < rline.length; col++) {
          var ch = rline.charAt(col);
          var color = pal[ch];
          if (!color) continue;
          ctx.fillStyle = color;
          ctx.fillRect(rx + col * s, ry + row * s, s, s);
        }
      }
      ctx.restore();
    } else {
      var u = s / 4;
      ctx.fillStyle = '#2a1745';
      ctx.fillRect(rx + Math.round(24 * u), ry + Math.round(4 * u), Math.round(48 * u), Math.round(44 * u));
      ctx.fillStyle = '#6b3fa0';
      ctx.fillRect(rx + Math.round(28 * u), ry + Math.round(8 * u), Math.round(40 * u), Math.round(36 * u));
      ctx.fillStyle = '#15151c';
      ctx.fillRect(rx + Math.round(28 * u), ry + Math.round(52 * u), Math.round(40 * u), Math.round(56 * u));
      ctx.fillStyle = '#c0392b';
      ctx.fillRect(rx + Math.round(42 * u), ry + Math.round(58 * u), Math.round(12 * u), Math.round(8 * u));
    }
  }

  function drawWalkingProfessorRi(ctx, opts) {
    if (!ctx) return;
    var o = opts || {};
    var s = Math.max(2, Math.round(Number(o.scale) || 2));
    var rx = Math.round(Number(o.x) || 0);
    var baseRy = Math.round(Number(o.y) || 0);
    var phase = Number(o.phase) || 0;
    var mode = o.mode || 'idle';
    var flipX = Boolean(o.flipX);
    var spinAngle = Number(o.spinAngle) || 0;
    var squash = clampNum(Number(o.squash) || 0, 0, 1);
    var shadowScale = typeof o.shadowScale === 'number' ? clampNum(o.shadowScale, 0.15, 1) : 1;
    var pointerTarget = o.pointerTarget || null;

    var bob = mode === 'walk'
      ? Math.round(Math.abs(Math.sin(phase * 10.0)) * -s)
      : ((mode === 'somersault' || mode === 'enterJump') ? 0 : Math.round(Math.sin(phase * 2.2) * 1.2));
    var ry = baseRy + bob;

    // Soft ground shadow under Ri (skip when vaulting mid-somersault)
    var spriteW = 24 * s;
    var spriteH = 32 * s;
    if (mode !== 'somersault') {
      var shadowY = (mode === 'enterJump' && typeof o.landY === 'number' ? Math.round(o.landY) : baseRy) + spriteH - 2;
      ctx.save();
      ctx.fillStyle = 'rgba(10, 6, 20, ' + (0.18 + 0.17 * shadowScale).toFixed(2) + ')';
      ctx.beginPath();
      ctx.ellipse(rx + spriteW / 2, shadowY, spriteW * 0.34 * shadowScale, Math.max(2, s * 1.4 * shadowScale), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Pick sprite frame
    var sprites = root.RCRiSprites;
    var frame = null;
    if (sprites && sprites.ANIMATIONS) {
      if (mode === 'somersault' || (mode === 'enterJump' && squash === 0)) {
        if (sprites.ANIMATIONS.windowJump && sprites.ANIMATIONS.windowJump.length > 0) {
          frame = sprites.ANIMATIONS.windowJump[0];
        } else if (sprites.ANIMATIONS.walk && sprites.ANIMATIONS.walk.length > 0) {
          frame = sprites.ANIMATIONS.walk[0];
        } else if (sprites.ANIMATIONS.idle && sprites.ANIMATIONS.idle.length > 0) {
          frame = sprites.ANIMATIONS.idle[0];
        }
      } else if (mode === 'walk' && sprites.ANIMATIONS.walk && sprites.ANIMATIONS.walk.length > 0) {
        var wi = Math.floor(phase * 7) % sprites.ANIMATIONS.walk.length;
        frame = sprites.ANIMATIONS.walk[wi];
      } else if (mode === 'point' && sprites.ANIMATIONS.point && sprites.ANIMATIONS.point.length > 0) {
        frame = sprites.ANIMATIONS.point[0];
      } else if (sprites.ANIMATIONS.idle && sprites.ANIMATIONS.idle.length > 0) {
        frame = sprites.ANIMATIONS.idle[0];
      }
    }

    if (mode === 'somersault' && Math.abs(spinAngle) > 0.001) {
      var cx = rx + spriteW / 2;
      var cy = ry + spriteH / 2;
      // Subtle chalk speed-trail arcs around the spinning mascot
      ctx.save();
      ctx.strokeStyle = 'rgba(246, 223, 140, 0.5)';
      ctx.lineWidth = Math.max(1.5, s * 0.7);
      ctx.beginPath();
      ctx.arc(cx, cy, spriteW * 0.62, spinAngle - 1.3, spinAngle - 0.15);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(166, 227, 255, 0.45)';
      ctx.beginPath();
      ctx.arc(cx, cy, spriteW * 0.74, spinAngle + Math.PI - 1.1, spinAngle + Math.PI - 0.1);
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(spinAngle);
      ctx.scale(0.94, 0.94);
      drawSpriteFrame(ctx, frame, -spriteW / 2, -spriteH / 2, s, flipX);
      drawProfessorAccessories(ctx, -spriteW / 2, -spriteH / 2, s, phase, flipX);
      ctx.restore();
    } else if (squash > 0.01) {
      var footX = rx + spriteW / 2;
      var footY = ry + spriteH;
      ctx.save();
      ctx.translate(footX, footY);
      ctx.scale(1 + squash * 0.12, 1 - squash * 0.12);
      drawSpriteFrame(ctx, frame, -spriteW / 2, -spriteH, s, flipX);
      drawProfessorAccessories(ctx, -spriteW / 2, -spriteH, s, phase, flipX);
      ctx.restore();
    } else {
      drawSpriteFrame(ctx, frame, rx, ry, s, flipX);
      drawProfessorAccessories(ctx, rx, ry, s, phase, flipX);
    }

    // Chalk pointer stick + pulsing highlight ray when pointing at a target
    var targetRect = o.targetRect || null;
    if (mode === 'point' && (targetRect || (pointerTarget && typeof pointerTarget.x === 'number' && typeof pointerTarget.y === 'number'))) {
      // Anchor at BODY_POINT's outstretched white-gloved hand (sprites.js rows 16..17, cols 21..23).
      var handX = flipX ? (rx + Math.round(2 * s)) : (rx + Math.round(22 * s));
      var handY = ry + Math.round(16.5 * s);
      var aim = targetRect ? computePointerTarget(handX, handY, targetRect) : pointerTarget;
      var tx = aim.x;
      var ty = aim.y;
      var dx = tx - handX;
      var dy = ty - handY;
      var dist = Math.hypot(dx, dy) || 1;
      var ux = dx / dist;
      var uy = dy / dist;

      // Wooden chalk pointer (short stick extending from hand toward target)
      var stickLen = Math.min(Math.max(18, dist * 0.65), 42 * (s / 3));
      var tipLift = Math.sin(phase * 3.0) * 3;
      var stickEndX = handX + ux * stickLen;
      var stickEndY = handY + uy * stickLen + tipLift;

      // Pulsing dashed highlight ray from pointer tip to target center
      var pulse = 0.5 + 0.4 * Math.sin(phase * 3.2);
      ctx.save();
      ctx.strokeStyle = 'rgba(246, 223, 140, ' + pulse.toFixed(2) + ')';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.moveTo(stickEndX, stickEndY);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      ctx.restore();

      // Solid wooden pointer rod + white chalk tip
      ctx.save();
      ctx.strokeStyle = '#d4a373';
      ctx.lineWidth = Math.max(2, Math.round(s * 1.1));
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(handX, handY);
      ctx.lineTo(stickEndX, stickEndY);
      ctx.stroke();

      ctx.strokeStyle = '#f4f4f8';
      ctx.lineWidth = Math.max(2, Math.round(s * 0.9));
      ctx.beginPath();
      ctx.moveTo(stickEndX - ux * 5, stickEndY - uy * 5);
      ctx.lineTo(stickEndX, stickEndY);
      ctx.stroke();

      // Small pulsing target dot
      ctx.fillStyle = '#f9e79f';
      ctx.beginPath();
      ctx.arc(tx, ty, 3.5 + Math.sin(phase * 4.0) * 1.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawProfessorScene(ctx, opts) {
    if (!ctx) return;
    var o = opts || {};
    var w = o.width || 560;
    var h = o.height || 220;
    var phase = Number(o.phase) || 0;
    var heading = String(o.heading || 'Professor Ri');
    var lines = Array.isArray(o.lines) ? o.lines : [];
    var diagramLines = Array.isArray(o.diagramLines) ? o.diagramLines : [];
    var sublabel = String(o.sublabel || '');

    // Classroom wall background
    ctx.fillStyle = '#181426';
    ctx.fillRect(0, 0, w, h);

    // Subtle pixel floor trim
    ctx.fillStyle = '#2a223f';
    ctx.fillRect(0, h - 22, w, 22);
    ctx.fillStyle = '#3b3058';
    ctx.fillRect(0, h - 22, w, 2);

    // --- Slate Blackboard (right side) ---
    var bx = 148;
    var by = 14;
    var bw = w - bx - 14;
    var bh = h - 38;

    ctx.fillStyle = '#5a351c';
    ctx.fillRect(bx - 6, by - 6, bw + 12, bh + 12);
    ctx.fillStyle = '#8b5732';
    ctx.fillRect(bx - 4, by - 4, bw + 8, bh + 8);
    ctx.fillStyle = '#3f2411';
    ctx.fillRect(bx - 2, by - 2, bw + 4, bh + 4);

    ctx.fillStyle = '#1b3b2b';
    ctx.fillRect(bx, by, bw, bh);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.035)';
    ctx.fillRect(bx + 10, by + 18, bw - 28, bh - 42);
    ctx.fillRect(bx + 30, by + 40, bw - 80, 14);

    ctx.fillStyle = '#6f4324';
    ctx.fillRect(bx - 8, by + bh + 4, bw + 16, 8);
    ctx.fillStyle = '#4c2c16';
    ctx.fillRect(bx - 8, by + bh + 10, bw + 16, 2);
    ctx.fillStyle = '#f4f4f8';
    ctx.fillRect(bx + 18, by + bh + 1, 22, 4);
    ctx.fillStyle = '#f6df8c';
    ctx.fillRect(bx + 46, by + bh + 1, 14, 4);
    ctx.fillStyle = '#2d2d34';
    ctx.fillRect(bx + bw - 54, by + bh - 4, 28, 6);
    ctx.fillStyle = '#8d6e63';
    ctx.fillRect(bx + bw - 54, by + bh + 2, 28, 3);

    var pulse = 0.55 + 0.35 * Math.sin(phase * 3.0);
    ctx.save();
    ctx.strokeStyle = 'rgba(246, 223, 140, ' + pulse.toFixed(2) + ')';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]);
    var rayOriginX = 114;
    var rayOriginY = 92;
    ctx.beginPath();
    ctx.moveTo(rayOriginX, rayOriginY - 12);
    ctx.lineTo(bx + 8, by + 26);
    ctx.moveTo(rayOriginX + 4, rayOriginY);
    ctx.lineTo(bx + 8, by + 62);
    ctx.moveTo(rayOriginX, rayOriginY + 12);
    ctx.lineTo(bx + 8, by + 98);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.rect(bx + 6, by + 6, bw - 12, bh - 12);
    ctx.clip();

    if (sublabel) {
      ctx.fillStyle = '#9fe2bf';
      ctx.font = 'bold 10px "JetBrains Mono", monospace';
      ctx.fillText(sublabel.toUpperCase(), bx + 14, by + 20);
    }

    ctx.fillStyle = '#f9e79f';
    ctx.font = 'bold 13px "JetBrains Mono", monospace';
    var headingLines = wrapCanvasText(ctx, heading, bw - 28, 2);
    var cursorY = by + (sublabel ? 38 : 26);
    for (var hi = 0; hi < headingLines.length; hi++) {
      ctx.fillText(headingLines[hi], bx + 14, cursorY);
      cursorY += 16;
    }

    ctx.fillStyle = 'rgba(244, 244, 248, 0.45)';
    ctx.fillRect(bx + 14, cursorY - 10, Math.min(bw - 28, 220), 2);
    cursorY += 4;

    ctx.fillStyle = '#eef5f0';
    ctx.font = '11px "JetBrains Mono", monospace';
    for (var li = 0; li < lines.length && cursorY < by + bh - 18; li++) {
      var wrapped = wrapCanvasText(ctx, lines[li], bw - 30, 3);
      for (var wi = 0; wi < wrapped.length && cursorY < by + bh - 14; wi++) {
        ctx.fillText(wrapped[wi], bx + 14, cursorY);
        cursorY += 14;
      }
      cursorY += 2;
    }

    if (diagramLines.length > 0 && cursorY < by + bh - 18) {
      ctx.fillStyle = '#b9f6ca';
      ctx.font = '10px "JetBrains Mono", monospace';
      var diagStart = Math.max(cursorY + 2, by + bh - 14 - Math.min(4, diagramLines.length) * 12);
      for (var di = 0; di < diagramLines.length && di < 4; di++) {
        ctx.fillText(diagramLines[di].slice(0, 56), bx + 14, diagStart + di * 12);
      }
    }
    ctx.restore();

    var s = 4;
    var rx = 24;
    var ry = 60 + Math.round(Math.sin(phase * 2.2) * 1.5);
    var sprites = root.RCRiSprites;
    var idleFrame = (sprites && sprites.ANIMATIONS && sprites.ANIMATIONS.idle) ? sprites.ANIMATIONS.idle[0] : null;
    drawSpriteFrame(ctx, idleFrame, rx, ry, s, false);
    drawProfessorAccessories(ctx, rx, ry, s, phase, false);

    var tipLift = Math.round(Math.sin(phase * 3.0) * 6);
    ctx.strokeStyle = '#d4a373';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(rx + 74, ry + 78);
    ctx.lineTo(bx + 10, by + 62 + tipLift);
    ctx.stroke();
    ctx.strokeStyle = '#f4f4f8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(bx + 5, by + 60 + tipLift);
    ctx.lineTo(bx + 12, by + 63 + tipLift);
    ctx.stroke();

    ctx.fillStyle = '#6b3fa0';
    ctx.fillRect(20, h - 19, 108, 15);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 10px "JetBrains Mono", monospace';
    ctx.fillText('PROFESSOR RI', 36, h - 8);
  }

  function prefersReducedMotion() {
    try {
      return Boolean(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (_e) {
      return false;
    }
  }

  function clearEl(el) {
    while (el && el.firstChild) {
      el.removeChild(el.firstChild);
    }
  }

  function makeIconSvg(kind) {
    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('width', '14');
    svg.setAttribute('height', '14');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');

    if (kind === 'prev') {
      var p1 = document.createElementNS(SVG_NS, 'polyline');
      p1.setAttribute('points', '10 3 5 8 10 13');
      svg.appendChild(p1);
    } else if (kind === 'next') {
      var p2 = document.createElementNS(SVG_NS, 'polyline');
      p2.setAttribute('points', '6 3 11 8 6 13');
      svg.appendChild(p2);
    } else if (kind === 'list') {
      var lines = [
        { x1: 6, y1: 4, x2: 14, y2: 4 },
        { x1: 6, y1: 8, x2: 14, y2: 8 },
        { x1: 6, y1: 12, x2: 14, y2: 12 }
      ];
      lines.forEach(function (ln) {
        var el = document.createElementNS(SVG_NS, 'line');
        el.setAttribute('x1', String(ln.x1));
        el.setAttribute('y1', String(ln.y1));
        el.setAttribute('x2', String(ln.x2));
        el.setAttribute('y2', String(ln.y2));
        svg.appendChild(el);
      });
      [4, 8, 12].forEach(function (cy) {
        var dot = document.createElementNS(SVG_NS, 'circle');
        dot.setAttribute('cx', '2.5');
        dot.setAttribute('cy', String(cy));
        dot.setAttribute('r', '1');
        dot.setAttribute('fill', 'currentColor');
        dot.setAttribute('stroke', 'none');
        svg.appendChild(dot);
      });
    } else if (kind === 'close') {
      var x1 = document.createElementNS(SVG_NS, 'line');
      x1.setAttribute('x1', '4');
      x1.setAttribute('y1', '4');
      x1.setAttribute('x2', '12');
      x1.setAttribute('y2', '12');
      var x2 = document.createElementNS(SVG_NS, 'line');
      x2.setAttribute('x1', '12');
      x2.setAttribute('y1', '4');
      x2.setAttribute('x2', '4');
      x2.setAttribute('y2', '12');
      svg.appendChild(x1);
      svg.appendChild(x2);
    }
    return svg;
  }

  function findHostFrame(slug, opts) {
    if (opts && opts.frame && opts.frame.nodeType === 1) {
      var f = opts.frame;
      if (f.isConnected && !(f.classList && (f.classList.contains('is-closed') || f.classList.contains('is-minimized')))) {
        return f;
      }
    }
    if (typeof document === 'undefined' || !document.querySelector) return null;
    try {
      return document.querySelector('.app-win-frame[data-app-slug="' + slug + '"]:not(.is-closed):not(.is-minimized)');
    } catch (_e) {
      return null;
    }
  }

  function ensureAppWindowOpen(slug, opts) {
    var s = String(slug || '');
    var frame = findHostFrame(s, opts);
    if (frame) return frame;
    var bridge = root.RCRiBridge;
    if (bridge) {
      try {
        if (typeof bridge.focusApp === 'function') {
          bridge.focusApp(s);
        } else if (typeof bridge.openApp === 'function') {
          bridge.openApp(s);
        }
      } catch (_e) { /* bridge may not be ready or slug not registered */ }
    }
    return findHostFrame(s, opts);
  }

  function attachToHostFrame(frame) {
    var well = frame && frame.querySelector ? frame.querySelector('.app-win-frame-well') : null;
    hostFrameEl = frame || null;
    hostWellEl = well || document.body;
    if (overlayEl && overlayEl.parentNode !== hostWellEl) {
      hostWellEl.appendChild(overlayEl);
    }
    if (overlayEl) {
      overlayEl.classList.toggle('is-viewport-fallback', !well);
    }
  }

  function measureOverlay() {
    if (!overlayEl || !canvasEl) return;
    var r = overlayEl.getBoundingClientRect ? overlayEl.getBoundingClientRect() : null;
    var w = Math.max(240, Math.round((r && r.width) || root.innerWidth || 640));
    var h = Math.max(200, Math.round((r && r.height) || root.innerHeight || 420));
    activeState.overlayW = w;
    activeState.overlayH = h;
    activeState.scale = (w < 500 || h < 340) ? 2 : 3;
    if (canvasEl.width !== w || canvasEl.height !== h) {
      canvasEl.width = w;
      canvasEl.height = h;
    }
  }

  function isElementVisibleInDoc(el, doc) {
    if (!el || typeof el.getBoundingClientRect !== 'function') return false;
    var rect = el.getBoundingClientRect();
    if (!rect || rect.width <= 4 || rect.height <= 4) return false;
    try {
      var win = doc && doc.defaultView ? doc.defaultView : null;
      var cs = (win && typeof win.getComputedStyle === 'function') ? win.getComputedStyle(el) : null;
      if (cs && (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0)) {
        return false;
      }
      if ('offsetParent' in el && el.offsetParent === null && (!cs || cs.position !== 'fixed')) {
        return false;
      }
    } catch (_e) { /* ignore */ }
    return true;
  }

  function findElementRectInOverlay(el, shouldScroll) {
    if (!hostFrameEl || !el) return null;
    var iframe = hostFrameEl.querySelector ? hostFrameEl.querySelector('iframe.app-win-iframe') : null;
    if (!iframe || typeof iframe.getBoundingClientRect !== 'function') return null;
    try {
      var doc = iframe.contentDocument;
      if (!doc || !isElementVisibleInDoc(el, doc)) return null;
      var ow = activeState.overlayW;
      var oh = activeState.overlayH;
      var iframeRect = iframe.getBoundingClientRect();
      var ovRect = overlayEl && overlayEl.getBoundingClientRect ? overlayEl.getBoundingClientRect() : iframeRect;
      var er = el.getBoundingClientRect();
      if (shouldScroll && typeof el.scrollIntoView === 'function' &&
          (er.bottom < 8 || er.top > iframeRect.height - 8 || er.right < 8 || er.left > iframeRect.width - 8)) {
        try {
          el.scrollIntoView({ behavior: 'auto', block: 'center', inline: 'nearest' });
          er = el.getBoundingClientRect();
        } catch (_se) { /* ignore */ }
      }
      var lx = (iframeRect.left - ovRect.left) + er.left;
      var ly = (iframeRect.top - ovRect.top) + er.top;
      var rx = Math.min(ow - 4, lx + er.width);
      var by = Math.min(oh - 4, ly + er.height);
      lx = Math.max(4, lx);
      ly = Math.max(4, ly);
      if (rx - lx > 8 && by - ly > 8) {
        return { x: Math.round(lx), y: Math.round(ly), w: Math.round(rx - lx), h: Math.round(by - ly), resolved: true };
      }
    } catch (_e) { /* cross-origin / opaque */ }
    return null;
  }

  function findActionableElement(piece) {
    if (!hostFrameEl || !piece) return null;
    var iframe = hostFrameEl.querySelector ? hostFrameEl.querySelector('iframe.app-win-iframe') : null;
    if (!iframe) return null;
    var doc = null;
    try {
      doc = iframe.contentDocument;
    } catch (_e) {
      return null;
    }
    if (!doc || typeof doc.querySelector !== 'function') return null;

    // 1. Explicit clickSelector takes top priority
    if (piece.clickSelector) {
      var explicitParts = piece.clickSelector.split(',');
      for (var ei = 0; ei < explicitParts.length; ei++) {
        var esel = explicitParts[ei].trim();
        if (!esel) continue;
        try {
          var eel = doc.querySelector(esel);
          if (eel && isElementVisibleInDoc(eel, doc)) {
            return { el: eel, safeClick: true, rect: findElementRectInOverlay(eel, true) };
          }
        } catch (_e) { /* ignore invalid selector */ }
      }
    }

    // 2. Otherwise inspect piece.selector: prefer safe clickable tabs/openers
    if (!piece.selector) return null;
    var parts = piece.selector.split(',');
    var firstVisible = null;
    for (var i = 0; i < parts.length; i++) {
      var sel = parts[i].trim();
      if (!sel) continue;
      var el = null;
      try {
        el = doc.querySelector(sel);
      } catch (_e) {
        continue;
      }
      if (!el || !isElementVisibleInDoc(el, doc)) continue;
      if (!firstVisible) firstVisible = el;
      var meta = getElementMeta(el);
      if (isSafeAutoClickElement(meta)) {
        return { el: el, safeClick: true, rect: findElementRectInOverlay(el, true) };
      }
    }
    if (firstVisible) {
      return { el: firstVisible, safeClick: false, rect: findElementRectInOverlay(firstVisible, true) };
    }
    return null;
  }

  function snapshotVisibleElements(doc, selector) {
    var set = typeof Set === 'function' ? new Set() : null;
    if (!doc || typeof doc.querySelectorAll !== 'function' || !set) return set;
    try {
      var list = doc.querySelectorAll(selector);
      for (var i = 0; i < list.length; i++) {
        if (isElementVisibleInDoc(list[i], doc)) {
          set.add(list[i]);
        }
      }
    } catch (_e) { /* ignore */ }
    return set;
  }

  function findCloseButtonInDoc(doc, beforeVisibleCloseBtns, openerEl) {
    if (!doc || typeof doc.querySelectorAll !== 'function') return null;
    var bestBtn = null;
    var bestScore = -1;
    try {
      var btns = doc.querySelectorAll(CLOSE_BTN_SELECTOR);
      for (var i = 0; i < btns.length; i++) {
        var b = btns[i];
        if (!isElementVisibleInDoc(b, doc)) continue;
        if (beforeVisibleCloseBtns && typeof beforeVisibleCloseBtns.has === 'function' && beforeVisibleCloseBtns.has(b)) {
          continue;
        }
        var id = String(b.id || '');
        var aria = (typeof b.getAttribute === 'function' ? String(b.getAttribute('aria-label') || '') : '');
        var cls = String(b.className || '');
        var hasDataClose = typeof b.getAttribute === 'function' && b.getAttribute('data-close-modal') !== null;
        var isClose = hasDataClose || /close/i.test(id) || /close/i.test(aria) || /close/i.test(cls);
        var score = isClose ? 2 : 1;
        if (score > bestScore) {
          bestScore = score;
          bestBtn = b;
        }
      }
    } catch (_e) { /* ignore */ }
    if (bestBtn) {
      return { closeEl: bestBtn, isToggle: false };
    }
    if (openerEl && isElementVisibleInDoc(openerEl, doc)) {
      var exp = typeof openerEl.getAttribute === 'function' ? openerEl.getAttribute('aria-expanded') : null;
      var pressed = typeof openerEl.getAttribute === 'function' ? openerEl.getAttribute('aria-pressed') : null;
      var opId = String(openerEl.id || '');
      if (exp === 'true' || pressed === 'true' || SAFE_TOGGLE_ID_RE.test(opId)) {
        return { closeEl: openerEl, isToggle: true };
      }
    }
    return null;
  }

  function findNeededTabAction(piece, docOverride) {
    if (!piece || !piece.tabSelector) return null;
    var doc = docOverride || null;
    if (!doc) {
      if (!hostFrameEl) return null;
      var iframe = hostFrameEl.querySelector ? hostFrameEl.querySelector('iframe.app-win-iframe') : null;
      if (!iframe) return null;
      try {
        doc = iframe.contentDocument;
      } catch (_e) {
        return null;
      }
    }
    if (!doc || typeof doc.querySelector !== 'function') return null;
    var parts = piece.tabSelector.split(',');
    for (var i = 0; i < parts.length; i++) {
      var sel = parts[i].trim();
      if (!sel) continue;
      var el = null;
      try {
        el = doc.querySelector(sel);
      } catch (_e) {
        continue;
      }
      if (!el || !isElementVisibleInDoc(el, doc)) continue;
      var getAttr = typeof el.getAttribute === 'function'
        ? function (name) { return el.getAttribute(name); }
        : function () { return null; };
      var ariaSel = getAttr('aria-selected');
      var ariaPres = getAttr('aria-pressed');
      var hasActiveCls = Boolean(el.classList && typeof el.classList.contains === 'function' && el.classList.contains('active'));
      var ctrlId = getAttr('aria-controls');
      if (ariaSel === 'true') return null;
      if (ariaPres === 'true') return null;
      if (hasActiveCls) {
        if (!ctrlId) return null;
        var ctrlEl = typeof doc.getElementById === 'function' ? doc.getElementById(ctrlId) : null;
        if (ctrlEl && isElementVisibleInDoc(ctrlEl, doc)) return null;
      }
      return {
        el: el,
        safeClick: true,
        rect: docOverride ? null : findElementRectInOverlay(el, true)
      };
    }
    return null;
  }

  function resolveActiveCloseTarget() {
    var stack = activeState.openedSubWindows;
    if (!stack || stack.length === 0 || !hostFrameEl) {
      activeState.lastOpenedOpener = Boolean(stack && stack.length > 0);
      return null;
    }
    try {
      var iframe = hostFrameEl.querySelector ? hostFrameEl.querySelector('iframe.app-win-iframe') : null;
      var doc = iframe && iframe.contentDocument;
      if (!doc) return null;
      for (var i = stack.length - 1; i >= 0; i--) {
        var sw = stack[i];
        if (!sw) {
          stack.splice(i, 1);
          continue;
        }
        var openerVisible = Boolean(sw.openerEl && isElementVisibleInDoc(sw.openerEl, doc));
        var closeVisible = Boolean(sw.closeEl && isElementVisibleInDoc(sw.closeEl, doc));
        var modalVisible = Boolean(sw.modalEl && isElementVisibleInDoc(sw.modalEl, doc));
        var stillOpen = false;
        if (sw.isToggle) {
          var exp = openerVisible && typeof sw.openerEl.getAttribute === 'function'
            ? sw.openerEl.getAttribute('aria-expanded')
            : null;
          var pressed = openerVisible && typeof sw.openerEl.getAttribute === 'function'
            ? sw.openerEl.getAttribute('aria-pressed')
            : null;
          var opId = sw.openerEl ? String(sw.openerEl.id || '') : '';
          stillOpen = Boolean(
            modalVisible ||
            (openerVisible && (
              exp === 'true' ||
              pressed === 'true' ||
              (SAFE_TOGGLE_ID_RE.test(opId) && !sw.toggleClosed)
            ))
          );
        } else {
          stillOpen = Boolean(closeVisible || modalVisible);
        }
        if (!stillOpen) {
          stack.splice(i, 1);
          continue;
        }
        var closeEl = null;
        if (sw.isToggle && openerVisible) {
          closeEl = sw.openerEl;
        } else if (closeVisible) {
          closeEl = sw.closeEl;
        } else if (modalVisible) {
          var rescanned = findCloseButtonInDoc(sw.modalEl, null, null) || findCloseButtonInDoc(doc, sw.beforeCloseBtns || null, null);
          if (rescanned && rescanned.closeEl && isElementVisibleInDoc(rescanned.closeEl, doc)) {
            closeEl = rescanned.closeEl;
            sw.closeEl = closeEl;
          }
        }
        var rect = closeEl ? findElementRectInOverlay(closeEl, false) : null;
        activeState.lastOpenedOpener = stack.length > 0;
        return {
          entry: sw,
          el: closeEl,
          modalEl: sw.modalEl || null,
          rect: rect,
          isToggle: Boolean(sw.isToggle && closeEl === sw.openerEl)
        };
      }
      activeState.lastOpenedOpener = stack.length > 0;
      return null;
    } catch (_e) {
      return null;
    }
  }

  function closeOpenedSubWindowNow(targetOverride, closeAll) {
    if (closeAll) {
      closeAllOpenedSubWindowsNow();
      return;
    }
    var stack = activeState.openedSubWindows;
    var hadOpened = Boolean((stack && stack.length > 0) || activeState.lastOpenedOpener);
    if (!hadOpened || !hostFrameEl) {
      if (stack) stack.length = 0;
      activeState.lastOpenedOpener = false;
      return;
    }
    var target = targetOverride || resolveActiveCloseTarget();
    var sw = (target && target.entry) || (stack && stack.length > 0 ? stack[stack.length - 1] : null);
    try {
      var iframe = hostFrameEl.querySelector ? hostFrameEl.querySelector('iframe.app-win-iframe') : null;
      var doc = iframe && iframe.contentDocument;
      if (target && target.el && typeof target.el.click === 'function') {
        target.el.click();
      }
      if (sw && sw.isToggle) {
        sw.toggleClosed = true;
      }
      // Fallback HTML <dialog>.close() and Escape dispatch if modal container is still visible or no close button was found.
      var modalEl = (target && target.modalEl) || (sw && sw.modalEl) || null;
      var stillVisible = Boolean(modalEl && doc && isElementVisibleInDoc(modalEl, doc));
      if (!target || !target.el || stillVisible) {
        if (modalEl && stillVisible && typeof modalEl.close === 'function') {
          try { modalEl.close(); } catch (_ce) { /* ignore */ }
          stillVisible = Boolean(doc && isElementVisibleInDoc(modalEl, doc));
        }
        if ((!target || !target.el || stillVisible) && doc && typeof doc.dispatchEvent === 'function') {
          var KEvt = (iframe.contentWindow && iframe.contentWindow.KeyboardEvent) || root.KeyboardEvent;
          if (typeof KEvt === 'function') {
            if (modalEl && typeof modalEl.dispatchEvent === 'function') {
              modalEl.dispatchEvent(new KEvt('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
            }
            var ev = new KEvt('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true });
            doc.dispatchEvent(ev);
            if (iframe.contentWindow && typeof iframe.contentWindow.dispatchEvent === 'function') {
              iframe.contentWindow.dispatchEvent(new KEvt('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
            }
          }
        }
      }
    } catch (_e) { /* cross-origin / ignore */ }
    if (stack && stack.length > 0) {
      if (sw) {
        var idx = stack.indexOf(sw);
        if (idx >= 0) {
          stack.splice(idx, 1);
        } else {
          stack.pop();
        }
      } else {
        stack.pop();
      }
    }
    activeState.lastOpenedOpener = Boolean(stack && stack.length > 0);
  }

  function closeAllOpenedSubWindowsNow() {
    var guard = 0;
    while (guard < 16 && ((activeState.openedSubWindows && activeState.openedSubWindows.length > 0) || activeState.lastOpenedOpener)) {
      guard += 1;
      var beforeLen = activeState.openedSubWindows ? activeState.openedSubWindows.length : 0;
      closeOpenedSubWindowNow(null, false);
      var afterLen = activeState.openedSubWindows ? activeState.openedSubWindows.length : 0;
      if (afterLen >= beforeLen && !activeState.lastOpenedOpener) break;
      if (afterLen >= beforeLen && beforeLen > 0) {
        activeState.openedSubWindows.pop();
      }
    }
    if (activeState.openedSubWindows) activeState.openedSubWindows.length = 0;
    activeState.lastOpenedOpener = false;
  }

  function dismissOpenIframeSubWindow() {
    closeOpenedSubWindowNow();
  }

  function hideCursor() {
    activeState.cursorAnim = null;
    if (cursorEl) {
      cursorEl.hidden = true;
      cursorEl.classList.remove('is-clicking');
    }
    if (cursorRippleEl) {
      cursorRippleEl.hidden = true;
      cursorRippleEl.classList.remove('is-active');
    }
  }

  function positionCursorEl(x, y, clicking) {
    if (!cursorEl) return;
    cursorEl.hidden = false;
    cursorEl.style.left = Math.round(x) + 'px';
    cursorEl.style.top = Math.round(y) + 'px';
    cursorEl.classList.toggle('is-clicking', Boolean(clicking));
  }

  function triggerCursorRipple(x, y) {
    if (!cursorRippleEl) return;
    cursorRippleEl.style.left = Math.round(x) + 'px';
    cursorRippleEl.style.top = Math.round(y) + 'px';
    cursorRippleEl.hidden = false;
    cursorRippleEl.classList.remove('is-active');
    // Force reflow so the CSS animation restarts cleanly on every step
    void cursorRippleEl.offsetWidth;
    cursorRippleEl.classList.add('is-active');
  }

  function performIframeClick(action) {
    if (!action || !action.el || !action.safeClick) return;
    var el = action.el;
    var meta = getElementMeta(el);
    var isPureTab = isPureTabElement(meta);
    var doc = null;
    var beforeCloseBtns = null;
    var beforeModals = null;
    try {
      var iframe = hostFrameEl && hostFrameEl.querySelector ? hostFrameEl.querySelector('iframe.app-win-iframe') : null;
      doc = (iframe && iframe.contentDocument) || el.ownerDocument || null;
      if (!isPureTab && doc) {
        beforeCloseBtns = snapshotVisibleElements(doc, CLOSE_BTN_SELECTOR);
        beforeModals = snapshotVisibleElements(doc, MODAL_CONTAINER_SELECTOR);
      }
      if (typeof el.click === 'function') {
        el.click();
      }
    } catch (_e) { /* ignore cross-origin or detached element */ }

    var recordedEntry = null;
    var detectOpened = function () {
      if (isPureTab || !doc || !activeState.open) return;
      var found = findCloseButtonInDoc(doc, beforeCloseBtns, el);
      var newModal = null;
      try {
        var modals = doc.querySelectorAll(MODAL_CONTAINER_SELECTOR);
        for (var i = 0; i < modals.length; i++) {
          var m = modals[i];
          if (!isElementVisibleInDoc(m, doc)) continue;
          if (beforeModals && typeof beforeModals.has === 'function' && beforeModals.has(m)) continue;
          newModal = m;
          break;
        }
      } catch (_e) { /* ignore */ }
      if (found || newModal) {
        var stack = activeState.openedSubWindows;
        var dup = false;
        for (var si = 0; si < stack.length; si++) {
          var existing = stack[si];
          if (existing && (existing.openerEl === el || (newModal && existing.modalEl === newModal))) {
            dup = true;
            recordedEntry = existing;
            break;
          }
        }
        if (!dup) {
          recordedEntry = {
            openerEl: el,
            closeEl: found ? found.closeEl : null,
            modalEl: newModal,
            beforeCloseBtns: beforeCloseBtns,
            isToggle: Boolean(found && found.isToggle),
            toggleClosed: false
          };
          stack.push(recordedEntry);
        }
        activeState.lastOpenedOpener = true;
      }
    };

    if (!isPureTab) {
      detectOpened();
    }

    var token = activeState.cursorActionToken;
    var reSync = function () {
      if (!activeState.open || activeState.cursorActionToken !== token) return;
      if (!isPureTab && !recordedEntry) {
        detectOpened();
      }
      syncLiveTarget(false);
    };
    if (typeof root.setTimeout === 'function') {
      root.setTimeout(reSync, 60);
      root.setTimeout(reSync, 220);
    } else {
      reSync();
    }
  }

  function startCursorAction(piece, opts) {
    if (!piece || !activeState.open) {
      hideCursor();
      return;
    }
    var token = ++activeState.cursorActionToken;
    var isInstant = Boolean(opts && opts.instant);
    var action = findActionableElement(piece);
    var tr = (action && action.rect) ? action.rect : activeState.targetRect;
    if (!tr) {
      hideCursor();
      return;
    }
    var endX = clampNum(Math.round(tr.x + Math.min(tr.w * 0.5, 90)), 8, Math.max(8, activeState.overlayW - 12));
    var endY = clampNum(Math.round(tr.y + Math.min(tr.h * 0.5, 28)), 8, Math.max(8, activeState.overlayH - 12));

    if (isInstant || prefersReducedMotion() || typeof root.requestAnimationFrame !== 'function') {
      activeState.cursorX = endX;
      activeState.cursorY = endY;
      activeState.cursorAnim = null;
      positionCursorEl(endX, endY, false);
      if (action && action.safeClick && !(opts && opts.skipClick)) {
        performIframeClick(action);
        triggerCursorRipple(endX, endY);
      }
      return;
    }

    var startX = (typeof activeState.cursorX === 'number' && Number.isFinite(activeState.cursorX))
      ? activeState.cursorX
      : Math.round(activeState.overlayW * 0.5);
    var startY = (typeof activeState.cursorY === 'number' && Number.isFinite(activeState.cursorY))
      ? activeState.cursorY
      : Math.round(activeState.overlayH * 0.5);
    var dist = Math.hypot(endX - startX, endY - startY);
    var moveDuration = clampNum(0.32 + dist / 1400, 0.34, 0.62);

    positionCursorEl(startX, startY, false);
    activeState.cursorAnim = {
      token: token,
      phase: 'move', // 'move' -> 'click' -> 'hold'
      startX: startX,
      startY: startY,
      endX: endX,
      endY: endY,
      elapsed: 0,
      moveDuration: moveDuration,
      clickDuration: 0.22,
      holdDuration: 0.6,
      clicked: false,
      action: (opts && opts.skipClick) ? null : action
    };
  }

  function resolveTargetRect(piece, opts) {
    var ow = activeState.overlayW;
    var oh = activeState.overlayH;
    var shouldScroll = Boolean(opts && opts.scrollIntoView);
    var anchor = (piece && piece.anchor) || fallbackAnchorForIndex(piece ? piece.index : 1, activeState.plan ? activeState.plan.pieces.length : 4);

    if (hostFrameEl && piece && piece.selector) {
      var iframe = hostFrameEl.querySelector ? hostFrameEl.querySelector('iframe.app-win-iframe') : null;
      if (iframe && typeof iframe.getBoundingClientRect === 'function') {
        try {
          var doc = iframe.contentDocument;
          if (doc && typeof doc.querySelector === 'function') {
            var iframeRect = iframe.getBoundingClientRect();
            var ovRect = overlayEl && overlayEl.getBoundingClientRect ? overlayEl.getBoundingClientRect() : iframeRect;
            var parts = piece.selector.split(',');
            for (var i = 0; i < parts.length; i++) {
              var sel = parts[i].trim();
              if (!sel) continue;
              var el = doc.querySelector(sel);
              if (!isElementVisibleInDoc(el, doc)) continue;
              var er = el.getBoundingClientRect();
              if (shouldScroll && typeof el.scrollIntoView === 'function' &&
                  (er.bottom < 8 || er.top > iframeRect.height - 8 || er.right < 8 || er.left > iframeRect.width - 8)) {
                try {
                  el.scrollIntoView({ behavior: 'auto', block: 'center', inline: 'nearest' });
                  er = el.getBoundingClientRect();
                } catch (_se) { /* ignore */ }
              }
              var lx = (iframeRect.left - ovRect.left) + er.left;
              var ly = (iframeRect.top - ovRect.top) + er.top;
              var rx = Math.min(ow - 4, lx + er.width);
              var by = Math.min(oh - 4, ly + er.height);
              lx = Math.max(4, lx);
              ly = Math.max(4, ly);
              if (rx - lx > 8 && by - ly > 8) {
                return { x: Math.round(lx), y: Math.round(ly), w: Math.round(rx - lx), h: Math.round(by - ly), resolved: true };
              }
            }
          }
        } catch (_e) {
          // Cross-origin / opaque file:// fallback uses anchor percentages below.
        }
      }
    }

    var fw = Math.min(180, Math.max(96, Math.round(ow * 0.24)));
    var fh = Math.min(92, Math.max(54, Math.round(oh * 0.16)));
    var fx = clampNum(Math.round((anchor.x / 100) * ow - fw / 2), 10, Math.max(10, ow - fw - 10));
    var fy = clampNum(Math.round((anchor.y / 100) * oh - fh / 2), 10, Math.max(10, oh - fh - 10));
    return { x: fx, y: fy, w: fw, h: fh, resolved: false };
  }

  function updateMascotDockPosition() {
    if (!mascotDockEl) return;
    var s = activeState.scale;
    var mw = 24 * s;
    var mh = 32 * s;
    mascotDockEl.style.left = Math.round(activeState.curX) + 'px';
    mascotDockEl.style.top = Math.round(activeState.curY) + 'px';
    mascotDockEl.style.width = mw + 'px';
    mascotDockEl.style.height = (mh + CONTROL_BAR_H) + 'px';
    if (mascotHitEl) {
      mascotHitEl.style.height = mh + 'px';
    }
  }

  function positionHighlightAndBubble() {
    var ow = activeState.overlayW;
    var oh = activeState.overlayH;
    var tr = activeState.targetRect;
    var s = activeState.scale;
    var mw = 24 * s;
    var mh = 32 * s;

    if (highlightEl) {
      if (tr && !activeState.loading && !activeState.error && activeState.plan &&
          activeState.mode !== 'enterJump' && activeState.mode !== 'preEnter') {
        highlightEl.hidden = false;
        highlightEl.style.left = tr.x + 'px';
        highlightEl.style.top = tr.y + 'px';
        highlightEl.style.width = tr.w + 'px';
        highlightEl.style.height = tr.h + 'px';
        if (highlightBadgeEl) {
          var curPiece = activeState.plan.pieces[activeState.pieceIndex];
          highlightBadgeEl.textContent = curPiece ? String(curPiece.index) : String(activeState.pieceIndex + 1);
        }
      } else {
        highlightEl.hidden = true;
      }
    }

    if (bubbleEl) {
      var showBubble = activeState.mode !== 'walk' &&
        activeState.mode !== 'enterJump' &&
        activeState.mode !== 'preEnter' &&
        !activeState.cursorAnim &&
        !activeState.listOpen;
      if (!showBubble) {
        bubbleEl.hidden = true;
      } else {
        var bw = Math.min(310, Math.max(210, ow - 24));
        bubbleEl.style.width = bw + 'px';
        // Unhide before measuring offsetHeight so vertical placement uses the real bubble height.
        bubbleEl.hidden = false;
        var bh = Math.min(Math.round(oh * 0.56), bubbleEl.offsetHeight || 160);
        var anchorX = activeState.mode === 'point' ? activeState.curX : activeState.destX;
        var anchorY = activeState.mode === 'point' ? activeState.curY : activeState.destY;

        var candidates = [
          // below mascot
          { x: anchorX + mw / 2 - bw / 2, y: anchorY + mh + CONTROL_BAR_H + 8 },
          // right of mascot
          { x: anchorX + mw + 12, y: anchorY },
          // left of mascot
          { x: anchorX - bw - 12, y: anchorY },
          // above mascot
          { x: anchorX + mw / 2 - bw / 2, y: anchorY - bh - 18 }
        ];

        var best = { x: 12, y: Math.max(12, oh - bh - 12) };
        var bestOverlap = Infinity;
        for (var i = 0; i < candidates.length; i++) {
          var cx = clampNum(Math.round(candidates[i].x), 8, Math.max(8, ow - bw - 8));
          var cy = clampNum(Math.round(candidates[i].y), 8, Math.max(8, oh - bh - 8));
          var br = { x: cx, y: cy, w: bw, h: bh };
          var ov = tr ? rectOverlapArea(br, tr) : 0;
          ov += rectOverlapArea(br, { x: anchorX, y: anchorY, w: mw, h: mh + CONTROL_BAR_H }) * 1.5;
          if (ov < bestOverlap) {
            bestOverlap = ov;
            best = { x: cx, y: cy };
          }
        }
        bubbleEl.style.left = best.x + 'px';
        bubbleEl.style.top = best.y + 'px';
      }
    }

    if (listPopoverEl) {
      listPopoverEl.hidden = !activeState.listOpen;
      if (activeState.listOpen) {
        var lw = Math.min(320, Math.max(220, ow - 24));
        var lh = Math.min(320, Math.max(140, oh - 40));
        listPopoverEl.style.width = lw + 'px';
        listPopoverEl.style.maxHeight = lh + 'px';
        var lx = clampNum(Math.round(activeState.curX + mw / 2 - lw / 2), 8, Math.max(8, ow - lw - 8));
        var ly = clampNum(Math.round(activeState.curY - lh - 12), 8, Math.max(8, oh - lh - 8));
        if (activeState.curY < lh + 20) {
          ly = clampNum(Math.round(activeState.curY + mh + CONTROL_BAR_H + 8), 8, Math.max(8, oh - lh - 8));
        }
        listPopoverEl.style.left = lx + 'px';
        listPopoverEl.style.top = ly + 'px';
      }
    }
  }

  function getEffectivePieceIndex() {
    return activeState.pendingStep ? activeState.pendingStep.idx : activeState.pieceIndex;
  }

  function renderControlsState() {
    var plan = activeState.plan;
    var total = plan && plan.pieces ? plan.pieces.length : 0;
    var effIdx = getEffectivePieceIndex();
    if (prevBtn) prevBtn.disabled = !plan || effIdx <= 0;
    if (nextBtn) nextBtn.disabled = !plan || effIdx >= total - 1;
    if (listBtn) {
      listBtn.disabled = !plan || total === 0;
      listBtn.setAttribute('aria-expanded', activeState.listOpen ? 'true' : 'false');
      listBtn.classList.toggle('is-active', activeState.listOpen);
    }
  }

  function renderBubbleContent() {
    if (!bubbleEl) return;
    clearEl(bubbleEl);

    var appLabel = activeState.appTitle || activeState.slug || 'Application';
    var planPath = 'apps/' + (activeState.slug || 'app') + '/tutorial.json';

    var head = document.createElement('div');
    head.className = 'ri-tour-bubble-head';

    var stepBadge = document.createElement('span');
    stepBadge.className = 'ri-tour-step-badge';

    var spotBadge = document.createElement('span');
    spotBadge.className = 'ri-tour-spot-badge';

    head.appendChild(stepBadge);
    head.appendChild(spotBadge);
    bubbleEl.appendChild(head);

    var title = document.createElement('h3');
    title.className = 'ri-tour-bubble-title';
    bubbleEl.appendChild(title);

    var body = document.createElement('p');
    body.className = 'ri-tour-bubble-body';
    bubbleEl.appendChild(body);

    if (activeState.loading) {
      stepBadge.textContent = 'Loading';
      title.textContent = 'Professor Ri — ' + appLabel;
      body.textContent = 'Opening ' + planPath + '...';
      return;
    }

    if (activeState.error || !activeState.plan || activeState.plan.pieces.length === 0) {
      stepBadge.textContent = 'Offline Note';
      title.textContent = appLabel + ' Tutorial';
      body.textContent = 'Could not load ' + planPath + ' (' + (activeState.error || 'unavailable') + '). Serve the site over HTTP or open the tutorial file directly.';
      return;
    }

    var total = activeState.plan.pieces.length;
    var piece = activeState.plan.pieces[activeState.pieceIndex];
    if (!piece) return;

    stepBadge.textContent = piece.index + ' / ' + total;
    spotBadge.textContent = piece.tourSpot || appLabel;
    title.textContent = piece.name;
    body.textContent = piece.summary + (piece.blackboardText ? ' ' + piece.blackboardText : '');

    if (piece.blackboardDiagram || (piece.companyExamples && piece.companyExamples.length > 0)) {
      var details = document.createElement('details');
      details.className = 'ri-tour-details';
      var sum = document.createElement('summary');
      sum.textContent = 'Architecture & Company Examples';
      details.appendChild(sum);

      if (piece.blackboardDiagram) {
        var pre = document.createElement('pre');
        pre.className = 'ri-tour-diagram';
        pre.textContent = piece.blackboardDiagram;
        details.appendChild(pre);
      }
      if (piece.companyExamples && piece.companyExamples.length > 0) {
        var ul = document.createElement('ul');
        ul.className = 'ri-tour-examples';
        piece.companyExamples.forEach(function (ex) {
          var li = document.createElement('li');
          var strong = document.createElement('strong');
          strong.textContent = ex.company + ': ';
          li.appendChild(strong);
          li.appendChild(document.createTextNode(ex.detail));
          ul.appendChild(li);
        });
        details.appendChild(ul);
      }
      bubbleEl.appendChild(details);
    }
  }

  function renderListPopover() {
    if (!listPopoverEl) return;
    clearEl(listPopoverEl);

    var plan = activeState.plan;
    var appLabel = activeState.appTitle || activeState.slug || 'Application';

    var header = document.createElement('div');
    header.className = 'ri-tour-list-head';
    var hTitle = document.createElement('strong');
    hTitle.textContent = appLabel + ' — App Parts';
    header.appendChild(hTitle);
    listPopoverEl.appendChild(header);

    if (plan && plan.appSummary) {
      var summary = document.createElement('p');
      summary.className = 'ri-tour-list-summary';
      summary.textContent = plan.appSummary;
      listPopoverEl.appendChild(summary);
    }

    if (!plan || !plan.pieces || plan.pieces.length === 0) return;

    var ol = document.createElement('ol');
    ol.className = 'ri-tour-breakdown';
    plan.pieces.forEach(function (piece, idx) {
      var li = document.createElement('li');
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ri-tour-breakdown-item' + (idx === activeState.pieceIndex ? ' is-active' : '');

      var num = document.createElement('span');
      num.className = 'ri-tour-num-badge';
      num.textContent = String(piece.index);

      var textWrap = document.createElement('span');
      textWrap.className = 'ri-tour-breakdown-text';

      var nameEl = document.createElement('strong');
      nameEl.textContent = piece.name;
      textWrap.appendChild(nameEl);

      if (piece.summary) {
        var desc = document.createElement('span');
        desc.className = 'ri-tour-breakdown-desc';
        desc.textContent = piece.summary;
        textWrap.appendChild(desc);
      }

      btn.appendChild(num);
      btn.appendChild(textWrap);
      btn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        activeState.listOpen = false;
        goToPiece(idx);
      });
      li.appendChild(btn);
      ol.appendChild(li);
    });
    listPopoverEl.appendChild(ol);
  }

  function syncAirCanvasSize() {
    if (!airCanvasEl) return;
    var vw = Math.max(1, Math.round(root.innerWidth || 1024));
    var vh = Math.max(1, Math.round(root.innerHeight || 768));
    if (airCanvasEl.width !== vw || airCanvasEl.height !== vh) {
      airCanvasEl.width = vw;
      airCanvasEl.height = vh;
    }
  }

  function renderCanvasFrame() {
    if (!canvasCtx || !canvasEl) return;
    canvasCtx.clearRect(0, 0, canvasEl.width, canvasEl.height);

    var isAirborne = activeState.mode === 'preEnter' || activeState.mode === 'enterJump' || activeState.mode === 'somersault';
    var pointerTarget = null;
    if (activeState.mode === 'point' && activeState.targetRect) {
      pointerTarget = {
        x: activeState.targetRect.x + activeState.targetRect.w / 2,
        y: activeState.targetRect.y + activeState.targetRect.h / 2
      };
    }

    var enterShadowScale = 1;
    var enterLandY = undefined;
    if (activeState.mode === 'enterJump' && activeState.enterAnim) {
      var ep = Math.min(1, activeState.enterAnim.elapsed / activeState.enterAnim.duration);
      var ePose = computeEntryJumpPose(
        activeState.enterAnim.startX,
        activeState.enterAnim.startY,
        activeState.enterAnim.endX,
        activeState.enterAnim.endY,
        ep
      );
      enterShadowScale = ePose.shadowScale;
      enterLandY = activeState.enterAnim.endY;
    }

    // Use the unclipped viewport transition canvas for enterJump and somersault so Ri
    // visibly hops off and flips back onto the top of the app window's title bar.
    if (isAirborne && airCanvasEl && airCanvasCtx) {
      syncAirCanvasSize();
      airCanvasEl.hidden = false;
      airCanvasCtx.clearRect(0, 0, airCanvasEl.width, airCanvasEl.height);
      var ovRect = (overlayEl && typeof overlayEl.getBoundingClientRect === 'function')
        ? overlayEl.getBoundingClientRect()
        : { left: 0, top: 0 };
      var offX = (ovRect && typeof ovRect.left === 'number') ? ovRect.left : 0;
      var offY = (ovRect && typeof ovRect.top === 'number') ? ovRect.top : 0;
      drawWalkingProfessorRi(airCanvasCtx, {
        x: offX + activeState.curX,
        y: offY + activeState.curY,
        scale: activeState.scale,
        mode: activeState.mode,
        flipX: activeState.facingLeft,
        phase: activeState.animPhase,
        spinAngle: activeState.mode === 'somersault' ? activeState.spinAngle : 0,
        squash: activeState.mode === 'enterJump' ? activeState.landSquash : 0,
        shadowScale: enterShadowScale,
        landY: typeof enterLandY === 'number' ? offY + enterLandY : undefined,
        targetRect: null,
        pointerTarget: null
      });
      return;
    }

    if (airCanvasEl && airCanvasCtx) {
      airCanvasCtx.clearRect(0, 0, airCanvasEl.width, airCanvasEl.height);
      airCanvasEl.hidden = true;
    }

    drawWalkingProfessorRi(canvasCtx, {
      x: activeState.curX,
      y: activeState.curY,
      scale: activeState.scale,
      mode: activeState.mode,
      flipX: activeState.facingLeft,
      phase: activeState.animPhase,
      spinAngle: activeState.mode === 'somersault' ? activeState.spinAngle : 0,
      squash: activeState.mode === 'enterJump' ? activeState.landSquash : 0,
      shadowScale: enterShadowScale,
      landY: enterLandY,
      targetRect: (activeState.mode === 'point' && activeState.targetRect) ? activeState.targetRect : null,
      pointerTarget: pointerTarget
    });
  }

  function detachIframeListeners() {
    if (activeState.iframeScrollWin && activeState.iframeScrollHandler) {
      try {
        activeState.iframeScrollWin.removeEventListener('scroll', activeState.iframeScrollHandler, true);
      } catch (_e) { /* ignore */ }
    }
    activeState.iframeScrollWin = null;
    activeState.iframeScrollHandler = null;
    if (activeState.iframeEl && activeState.iframeLoadHandler) {
      try {
        activeState.iframeEl.removeEventListener('load', activeState.iframeLoadHandler);
      } catch (_e) { /* ignore */ }
    }
    activeState.iframeEl = null;
    activeState.iframeLoadHandler = null;
  }

  function attachIframeScrollListener(iframe) {
    if (activeState.iframeScrollWin && activeState.iframeScrollHandler) {
      try {
        activeState.iframeScrollWin.removeEventListener('scroll', activeState.iframeScrollHandler, true);
      } catch (_e) { /* ignore */ }
      activeState.iframeScrollWin = null;
      activeState.iframeScrollHandler = null;
    }
    if (!iframe) return;
    try {
      var cw = iframe.contentWindow;
      if (cw && typeof cw.addEventListener === 'function') {
        var onScroll = function () {
          if (activeState.open) syncLiveTarget(false);
        };
        cw.addEventListener('scroll', onScroll, true);
        activeState.iframeScrollWin = cw;
        activeState.iframeScrollHandler = onScroll;
      }
    } catch (_e) { /* cross-origin / file:// */ }
  }

  function isHostIframeReady() {
    if (!hostFrameEl || !hostFrameEl.querySelector) return true;
    var iframe = hostFrameEl.querySelector('iframe.app-win-iframe');
    if (!iframe) return true;
    try {
      var doc = iframe.contentDocument;
      if (!doc) return true; // cross-origin/unavailable: don't block
      var href = String((doc.location && doc.location.href) || '');
      if (href === 'about:blank' && iframe.getAttribute('src')) return false;
      return doc.readyState === 'complete';
    } catch (_e) {
      return true;
    }
  }

  function beginInitialStepSequence(startEdge) {
    if (!activeState.open || !activeState.plan || activeState.plan.pieces.length === 0) return;
    var firstPiece = activeState.plan.pieces[0];
    activeState.pieceIndex = 0;
    activeState.waitingForIframeLoad = false;
    var entryEdge = startEdge || (activeState.pendingMascotAnim && activeState.pendingMascotAnim.startEdge) || computeTitleBarPerchOrigin(null);
    var tabAction = findNeededTabAction(firstPiece);
    if (tabAction && tabAction.rect && !prefersReducedMotion() && typeof root.requestAnimationFrame === 'function') {
      activeState.pendingStepAfterTab = { idx: 0, opts: { isInitial: true, startEdge: entryEdge } };
      activeState.pendingMascotAnim = { type: 'enterJump', startEdge: entryEdge };
      startTabSetupCursorAnim(tabAction);
      renderControlsState();
      renderBubbleContent();
      renderListPopover();
      positionHighlightAndBubble();
      return;
    }
    if (tabAction) {
      performIframeClick(tabAction);
    }
    activeState.targetRect = resolveTargetRect(firstPiece, { scrollIntoView: true });
    activeState.lastTargetSyncAt = Date.now();
    renderControlsState();
    renderBubbleContent();
    renderListPopover();
    positionHighlightAndBubble();
    // Process Piece 1 with the mouse cursor FIRST before leaping off the title bar.
    startCursorAction(firstPiece, { instant: false });
    if (shouldDeferMascotAnim(activeState)) {
      activeState.pendingMascotAnim = { type: 'enterJump', startEdge: entryEdge };
    } else {
      activeState.pendingMascotAnim = null;
      startPendingMascotAnim({ type: 'enterJump', startEdge: entryEdge });
    }
  }

  function attachIframeListeners() {
    detachIframeListeners();
    if (!hostFrameEl || !hostFrameEl.querySelector) return;
    var iframe = hostFrameEl.querySelector('iframe.app-win-iframe');
    if (!iframe) return;
    var onLoad = function () {
      if (!activeState.open) return;
      attachIframeScrollListener(iframe);
      if (activeState.plan && activeState.plan.pieces.length > 0) {
        if (activeState.mode === 'preEnter' && activeState.waitingForIframeLoad) {
          beginInitialStepSequence();
        } else if (activeState.mode !== 'preEnter' && !activeState.cursorAnim) {
          goToPiece(activeState.pieceIndex, { instant: true, skipClick: true });
        }
      }
    };
    iframe.addEventListener('load', onLoad);
    activeState.iframeEl = iframe;
    activeState.iframeLoadHandler = onLoad;
    attachIframeScrollListener(iframe);
  }

  function rectsDiffer(a, b, threshold) {
    if (!a || !b) return a !== b;
    var t = typeof threshold === 'number' ? threshold : 2;
    return Math.abs(a.x - b.x) > t ||
      Math.abs(a.y - b.y) > t ||
      Math.abs(a.w - b.w) > t ||
      Math.abs(a.h - b.h) > t ||
      Boolean(a.resolved) !== Boolean(b.resolved);
  }

  function syncLiveTarget(repositionMascot) {
    var plan = activeState.plan;
    if (!activeState.open || !plan || !plan.pieces || plan.pieces.length === 0) return;
    var piece = plan.pieces[activeState.pieceIndex];
    if (!piece) return;

    var prevRect = activeState.targetRect;
    var nextRect = resolveTargetRect(piece, { scrollIntoView: false });
    var shifted = rectsDiffer(prevRect, nextRect, 2);
    var bigShift = rectsDiffer(prevRect, nextRect, 16);
    if (!shifted && !repositionMascot) return;

    activeState.targetRect = nextRect;
    if (repositionMascot || bigShift) {
      var s = activeState.scale;
      var spot = computeMascotSpot(activeState.overlayW, activeState.overlayH, nextRect, 24 * s, 32 * s);
      activeState.destX = spot.x;
      activeState.destY = spot.y;
      if (activeState.mode === 'point') {
        activeState.curX = spot.x;
        activeState.curY = spot.y;
        activeState.facingLeft = spot.facingLeft;
      }
    }
    updateMascotDockPosition();
    positionHighlightAndBubble();
    renderCanvasFrame();
  }

  function startPendingMascotAnim(req) {
    if (!req || !activeState.open) return;
    if (req.type === 'somersault') {
      beginSomersaultExit();
      return;
    }
    var plan = activeState.plan;
    if (!plan || !plan.pieces || plan.pieces.length === 0) {
      activeState.mode = 'idle';
      if (mascotDockEl) mascotDockEl.hidden = false;
      updateMascotDockPosition();
      positionHighlightAndBubble();
      renderCanvasFrame();
      return;
    }
    var piece = plan.pieces[activeState.pieceIndex];
    measureOverlay();
    // Re-resolve live bounds after the mouse cursor finishes clicking/switching UI.
    activeState.targetRect = resolveTargetRect(piece, { scrollIntoView: true });
    activeState.lastTargetSyncAt = Date.now();
    var s = activeState.scale;
    var spot = computeMascotSpot(activeState.overlayW, activeState.overlayH, activeState.targetRect, 24 * s, 32 * s);
    activeState.destX = spot.x;
    activeState.destY = spot.y;

    if (req.type === 'enterJump') {
      var startEdge = req.startEdge || computeTitleBarPerchOrigin(null);
      if (prefersReducedMotion() || typeof root.requestAnimationFrame !== 'function') {
        activeState.curX = spot.x;
        activeState.curY = spot.y;
        activeState.facingLeft = spot.facingLeft;
        activeState.mode = 'point';
        if (mascotDockEl) mascotDockEl.hidden = false;
      } else {
        activeState.curX = startEdge.x;
        activeState.curY = startEdge.y;
        activeState.facingLeft = spot.x < startEdge.x;
        activeState.mode = 'enterJump';
        activeState.enterAnim = {
          startX: startEdge.x,
          startY: startEdge.y,
          endX: spot.x,
          endY: spot.y,
          elapsed: 0,
          duration: 0.48,
          finalFacingLeft: spot.facingLeft
        };
        if (mascotDockEl) mascotDockEl.hidden = true;
      }
      renderControlsState();
      renderBubbleContent();
      renderListPopover();
      updateMascotDockPosition();
      positionHighlightAndBubble();
      renderCanvasFrame();
      return;
    }

    // type === 'walk'
    var dist = Math.hypot(activeState.destX - activeState.curX, activeState.destY - activeState.curY);
    if (req.instant || prefersReducedMotion() || dist < 12) {
      activeState.curX = activeState.destX;
      activeState.curY = activeState.destY;
      activeState.facingLeft = spot.facingLeft;
      activeState.mode = 'point';
    } else {
      activeState.facingLeft = activeState.destX < activeState.curX;
      activeState.mode = 'walk';
    }
    renderControlsState();
    renderBubbleContent();
    renderListPopover();
    updateMascotDockPosition();
    positionHighlightAndBubble();
    renderCanvasFrame();
  }

  function startTabSetupCursorAnim(tabAction) {
    var tr = tabAction.rect;
    var endX = clampNum(Math.round(tr.x + Math.min(tr.w * 0.5, 90)), 8, Math.max(8, activeState.overlayW - 12));
    var endY = clampNum(Math.round(tr.y + Math.min(tr.h * 0.5, 28)), 8, Math.max(8, activeState.overlayH - 12));
    var startX = (typeof activeState.cursorX === 'number' && Number.isFinite(activeState.cursorX))
      ? activeState.cursorX
      : Math.round(activeState.overlayW * 0.5);
    var startY = (typeof activeState.cursorY === 'number' && Number.isFinite(activeState.cursorY))
      ? activeState.cursorY
      : Math.round(activeState.overlayH * 0.5);
    var dist = Math.hypot(endX - startX, endY - startY);
    positionCursorEl(startX, startY, false);
    activeState.cursorAnim = {
      token: ++activeState.cursorActionToken,
      isTabSetupAction: true,
      phase: 'move',
      startX: startX,
      startY: startY,
      endX: endX,
      endY: endY,
      elapsed: 0,
      moveDuration: clampNum(0.22 + dist / 1600, 0.24, 0.42),
      clickDuration: 0.16,
      holdDuration: 0.14,
      clicked: false,
      action: tabAction
    };
  }

  function finishGoToPieceAfterTab(idx, opts) {
    var plan = activeState.plan;
    if (!plan || !plan.pieces || plan.pieces.length === 0) return;
    var o = (opts && typeof opts === 'object') ? opts : {};
    var instant = typeof opts === 'boolean' ? opts : Boolean(o.instant);
    var skipClick = Boolean(o.skipClick);
    var piece = plan.pieces[idx];
    if (!piece) return;

    measureOverlay();
    activeState.pieceIndex = idx;
    activeState.targetRect = resolveTargetRect(piece, { scrollIntoView: true });
    activeState.lastTargetSyncAt = Date.now();

    renderControlsState();
    renderBubbleContent();
    renderListPopover();
    startCursorAction(piece, { instant: instant, skipClick: skipClick });

    if (o.isInitial) {
      var entryEdge = o.startEdge || computeTitleBarPerchOrigin(null);
      if (shouldDeferMascotAnim(activeState)) {
        activeState.pendingMascotAnim = { type: 'enterJump', startEdge: entryEdge };
        positionHighlightAndBubble();
        renderCanvasFrame();
      } else {
        activeState.pendingMascotAnim = null;
        startPendingMascotAnim({ type: 'enterJump', startEdge: entryEdge });
      }
      return;
    }

    if (shouldDeferMascotAnim(activeState)) {
      activeState.mode = 'idle';
      activeState.pendingMascotAnim = { type: 'walk', instant: instant };
      updateMascotDockPosition();
      positionHighlightAndBubble();
      renderCanvasFrame();
      return;
    }

    startPendingMascotAnim({ type: 'walk', instant: instant });
  }

  function goToPiece(idx, opts) {
    var plan = activeState.plan;
    if (!plan || !plan.pieces || plan.pieces.length === 0) return;
    var instant = typeof opts === 'boolean' ? opts : Boolean(opts && opts.instant);
    var skipClick = Boolean(opts && typeof opts === 'object' && opts.skipClick);
    var fromPendingClose = Boolean(opts && typeof opts === 'object' && opts.fromPendingClose);
    var clamped = clampNum(idx, 0, plan.pieces.length - 1);

    if (activeState.cursorAnim && activeState.cursorAnim.isCloseAction) {
      activeState.pendingStep = { idx: clamped, opts: opts };
      renderControlsState();
      return;
    }
    if (activeState.cursorAnim && !activeState.cursorAnim.isCloseAction) {
      activeState.cursorActionToken += 1;
      activeState.pendingStepAfterTab = null;
      hideCursor();
    }

    var pieceChanged = clamped !== activeState.pieceIndex;
    if (pieceChanged || fromPendingClose) {
      var hasOpenWindows = Boolean((activeState.openedSubWindows && activeState.openedSubWindows.length > 0) || activeState.lastOpenedOpener);
      if (hasOpenWindows) {
        if (instant || prefersReducedMotion() || typeof root.requestAnimationFrame !== 'function') {
          closeAllOpenedSubWindowsNow();
        } else {
          var guard = 0;
          while (guard < 16 && ((activeState.openedSubWindows && activeState.openedSubWindows.length > 0) || activeState.lastOpenedOpener)) {
            guard += 1;
            var closeTarget = resolveActiveCloseTarget();
            if (closeTarget && closeTarget.rect) {
              var endX = clampNum(Math.round(closeTarget.rect.x + closeTarget.rect.w / 2), 8, Math.max(8, activeState.overlayW - 8));
              var endY = clampNum(Math.round(closeTarget.rect.y + closeTarget.rect.h / 2), 8, Math.max(8, activeState.overlayH - 8));
              var startX = (typeof activeState.cursorX === 'number' && Number.isFinite(activeState.cursorX))
                ? activeState.cursorX
                : Math.round(activeState.overlayW * 0.5);
              var startY = (typeof activeState.cursorY === 'number' && Number.isFinite(activeState.cursorY))
                ? activeState.cursorY
                : Math.round(activeState.overlayH * 0.5);
              var cDist = Math.hypot(endX - startX, endY - startY);
              activeState.pendingStep = { idx: clamped, opts: opts };
              renderControlsState();
              positionCursorEl(startX, startY, false);
              activeState.cursorAnim = {
                token: ++activeState.cursorActionToken,
                isCloseAction: true,
                closeTarget: closeTarget,
                phase: 'move',
                startX: startX,
                startY: startY,
                endX: endX,
                endY: endY,
                elapsed: 0,
                moveDuration: clampNum(0.22 + cDist / 1600, 0.24, 0.38),
                clickDuration: 0.16,
                holdDuration: 0.10,
                clicked: false,
                action: null
              };
              return;
            }
            closeOpenedSubWindowNow(closeTarget, false);
          }
          if (activeState.openedSubWindows) activeState.openedSubWindows.length = 0;
          activeState.lastOpenedOpener = false;
        }
      }
    }

    measureOverlay();
    activeState.pieceIndex = clamped;

    var piece = plan.pieces[clamped];
    if (!skipClick) {
      var tabAction = findNeededTabAction(piece);
      if (tabAction) {
        if (instant || prefersReducedMotion() || typeof root.requestAnimationFrame !== 'function' || !tabAction.rect) {
          performIframeClick(tabAction);
        } else {
          activeState.pendingStepAfterTab = { idx: clamped, opts: opts };
          activeState.mode = 'idle';
          activeState.pendingMascotAnim = { type: 'walk', instant: instant };
          startTabSetupCursorAnim(tabAction);
          renderControlsState();
          renderBubbleContent();
          renderListPopover();
          updateMascotDockPosition();
          positionHighlightAndBubble();
          renderCanvasFrame();
          return;
        }
      }
    }

    finishGoToPieceAfterTab(clamped, opts);
  }

  function isHostWindowGone() {
    if (!hostFrameEl) return false;
    if (!hostFrameEl.isConnected) return true;
    if (hostFrameEl.classList && (hostFrameEl.classList.contains('is-closed') || hostFrameEl.classList.contains('is-minimized'))) {
      return true;
    }
    return false;
  }

  function stepAnimation(ts) {
    if (!activeState.open) {
      activeState.rafId = null;
      return;
    }
    if (isHostWindowGone()) {
      finishClose();
      return;
    }

    if (!activeState.lastTime) activeState.lastTime = ts;
    var dt = Math.min(0.05, Math.max(0, (ts - activeState.lastTime) / 1000));
    activeState.lastTime = ts;
    if (!prefersReducedMotion()) {
      activeState.animPhase += dt;
    }

    // If the app window wasn't open yet (e.g. async/auth open), attach as soon as its frame appears.
    if (!hostFrameEl && activeState.slug) {
      var frameCheckNow = Date.now();
      if (frameCheckNow - activeState.lastFrameCheckAt >= TARGET_SYNC_INTERVAL_MS) {
        activeState.lastFrameCheckAt = frameCheckNow;
        var lateFrame = findHostFrame(activeState.slug);
        if (lateFrame) {
          attachToHostFrame(lateFrame);
          attachIframeListeners();
          measureOverlay();
          if (activeState.plan && activeState.plan.pieces.length > 0) {
            if (activeState.mode === 'preEnter') {
              if (isHostIframeReady()) {
                beginInitialStepSequence();
              } else {
                activeState.waitingForIframeLoad = true;
              }
            } else {
              goToPiece(activeState.pieceIndex, { instant: true });
            }
          } else {
            updateMascotDockPosition();
            positionHighlightAndBubble();
          }
        }
      }
    }

    // Step emulated mouse cursor glide + click + ripple animation
    if (activeState.cursorAnim) {
      var ca = activeState.cursorAnim;
      ca.elapsed += dt;
      if (ca.phase === 'move') {
        var mp = Math.min(1, ca.elapsed / Math.max(0.01, ca.moveDuration));
        var cPose = computeCursorPose(ca.startX, ca.startY, ca.endX, ca.endY, mp);
        activeState.cursorX = cPose.x;
        activeState.cursorY = cPose.y;
        positionCursorEl(cPose.x, cPose.y, false);
        if (mp >= 1) {
          ca.phase = 'click';
          ca.elapsed = 0;
          positionCursorEl(ca.endX, ca.endY, true);
          triggerCursorRipple(ca.endX, ca.endY);
          if (!ca.clicked) {
            ca.clicked = true;
            if (ca.isCloseAction) {
              closeOpenedSubWindowNow(ca.closeTarget, false);
            } else if (ca.action && ca.action.safeClick) {
              performIframeClick(ca.action);
            }
          }
        }
      } else if (ca.phase === 'click') {
        if (ca.elapsed >= ca.clickDuration) {
          ca.phase = 'hold';
          ca.elapsed = 0;
          positionCursorEl(ca.endX, ca.endY, false);
        }
      } else if (ca.phase === 'hold') {
        if (ca.elapsed >= ca.holdDuration) {
          var wasClose = Boolean(ca.isCloseAction);
          var wasTabSetup = Boolean(ca.isTabSetupAction);
          activeState.cursorAnim = null;
          if (wasClose && activeState.pendingClose) {
            activeState.pendingClose = false;
            activeState.rafId = null;
            if (activeState.openedSubWindows && activeState.openedSubWindows.length > 0) {
              close();
            } else {
              closeAllOpenedSubWindowsNow();
              beginSomersaultExit();
            }
            return;
          }
          if (wasClose && activeState.pendingStep) {
            var nextStep = activeState.pendingStep;
            activeState.pendingStep = null;
            var resumeOpts = Object.assign(
              {},
              (nextStep.opts && typeof nextStep.opts === 'object') ? nextStep.opts : {},
              { fromPendingClose: true }
            );
            goToPiece(nextStep.idx, resumeOpts);
          } else if (wasTabSetup && activeState.pendingStepAfterTab) {
            var tabStep = activeState.pendingStepAfterTab;
            activeState.pendingStepAfterTab = null;
            finishGoToPieceAfterTab(tabStep.idx, tabStep.opts);
          } else if (activeState.pendingMascotAnim) {
            var pendingAnim = activeState.pendingMascotAnim;
            activeState.pendingMascotAnim = null;
            startPendingMascotAnim(pendingAnim);
          }
        }
      }
      // Cursor-first gate: never advance Ri mascot animations while the mouse cursor is still processing.
      renderCanvasFrame();
      activeState.rafId = root.requestAnimationFrame(stepAnimation);
      return;
    }

    if (activeState.mode === 'enterJump' && activeState.enterAnim) {
      var ea = activeState.enterAnim;
      ea.elapsed += dt;
      var ep = Math.min(1, ea.elapsed / ea.duration);
      var ePose = computeEntryJumpPose(ea.startX, ea.startY, ea.endX, ea.endY, ep);
      activeState.curX = ePose.x;
      activeState.curY = ePose.y;
      activeState.facingLeft = ePose.facingLeft;
      activeState.landSquash = ePose.squash;
      if (ep >= 1) {
        var finalFlip = ea.finalFacingLeft;
        activeState.enterAnim = null;
        activeState.landSquash = 0;
        if (mascotDockEl) mascotDockEl.hidden = false;
        if (activeState.plan && activeState.plan.pieces.length > 0) {
          activeState.mode = 'point';
          activeState.facingLeft = finalFlip !== null ? finalFlip : ePose.facingLeft;
        } else {
          activeState.mode = 'idle';
        }
        updateMascotDockPosition();
        positionHighlightAndBubble();
      }
      renderCanvasFrame();
      activeState.rafId = root.requestAnimationFrame(stepAnimation);
      return;
    }

    if (activeState.mode === 'somersault' && activeState.exitAnim) {
      var anim = activeState.exitAnim;
      anim.elapsed += dt;
      var p = Math.min(1, anim.elapsed / anim.duration);
      var pose = computeSomersaultPose(anim.startX, anim.startY, anim.endX, anim.endY, p, anim.numFlips);
      activeState.curX = pose.x;
      activeState.curY = pose.y;
      activeState.facingLeft = pose.facingLeft;
      activeState.spinAngle = pose.spinAngle;
      renderCanvasFrame();
      if (p >= 1) {
        finishClose();
        return;
      }
      activeState.rafId = root.requestAnimationFrame(stepAnimation);
      return;
    }

    var prevW = activeState.overlayW;
    var prevH = activeState.overlayH;
    measureOverlay();
    if (prevW !== activeState.overlayW || prevH !== activeState.overlayH) {
      if (activeState.plan && activeState.plan.pieces.length > 0) {
        syncLiveTarget(true);
      } else {
        updateMascotDockPosition();
        positionHighlightAndBubble();
      }
    } else if (activeState.mode === 'point' && activeState.plan && activeState.plan.pieces.length > 0) {
      var nowMs = Date.now();
      if (nowMs - activeState.lastTargetSyncAt >= TARGET_SYNC_INTERVAL_MS) {
        activeState.lastTargetSyncAt = nowMs;
        syncLiveTarget(false);
      }
    }

    if (activeState.mode === 'walk') {
      var dx = activeState.destX - activeState.curX;
      var dy = activeState.destY - activeState.curY;
      var dist = Math.hypot(dx, dy);
      var step = WALK_SPEED_PX_S * dt;
      if (dist <= step || dist < 2) {
        activeState.curX = activeState.destX;
        activeState.curY = activeState.destY;
        var s = activeState.scale;
        var spot = computeMascotSpot(activeState.overlayW, activeState.overlayH, activeState.targetRect, 24 * s, 32 * s);
        activeState.facingLeft = spot.facingLeft;
        activeState.mode = 'point';
        updateMascotDockPosition();
        positionHighlightAndBubble();
      } else {
        activeState.curX += (dx / dist) * step;
        activeState.curY += (dy / dist) * step;
        activeState.facingLeft = dx < 0;
        updateMascotDockPosition();
      }
    }

    renderCanvasFrame();
    activeState.rafId = root.requestAnimationFrame(stepAnimation);
  }

  function startAnimation() {
    if (activeState.rafId !== null) return;
    activeState.lastTime = 0;
    renderCanvasFrame();
    if (typeof root.requestAnimationFrame === 'function') {
      activeState.rafId = root.requestAnimationFrame(stepAnimation);
    }
  }

  function stopAnimation() {
    if (activeState.rafId !== null && typeof root.cancelAnimationFrame === 'function') {
      root.cancelAnimationFrame(activeState.rafId);
    }
    activeState.rafId = null;
  }

  function onKeyDown(ev) {
    if (!activeState.open) return;
    if (ev.key === 'Escape') {
      ev.preventDefault();
      if (activeState.listOpen) {
        activeState.listOpen = false;
        renderControlsState();
        positionHighlightAndBubble();
      } else {
        close();
      }
    } else if (ev.key === 'ArrowRight' && activeState.plan) {
      var curRightIdx = getEffectivePieceIndex();
      if (curRightIdx < activeState.plan.pieces.length - 1) {
        ev.preventDefault();
        activeState.listOpen = false;
        goToPiece(curRightIdx + 1);
      }
    } else if (ev.key === 'ArrowLeft' && activeState.plan) {
      var curLeftIdx = getEffectivePieceIndex();
      if (curLeftIdx > 0) {
        ev.preventDefault();
        activeState.listOpen = false;
        goToPiece(curLeftIdx - 1);
      }
    }
  }

  function onResize() {
    if (!activeState.open) return;
    measureOverlay();
    if (activeState.plan && activeState.plan.pieces.length > 0) {
      goToPiece(activeState.pieceIndex, { instant: true, skipClick: true });
    } else {
      updateMascotDockPosition();
      positionHighlightAndBubble();
      renderCanvasFrame();
    }
  }

  function ensureUI() {
    if (!overlayEl) {
      overlayEl = document.createElement('div');
      overlayEl.id = 'ri-tour-overlay';
      overlayEl.className = 'ri-tour-overlay';
      overlayEl.setAttribute('role', 'region');
      overlayEl.setAttribute('aria-label', 'Professor Ri Interactive Tutorial');
      overlayEl.hidden = true;

      canvasEl = document.createElement('canvas');
      canvasEl.className = 'ri-tour-canvas';
      canvasEl.setAttribute('aria-hidden', 'true');
      canvasCtx = canvasEl.getContext ? canvasEl.getContext('2d') : null;

      highlightEl = document.createElement('div');
      highlightEl.className = 'ri-tour-highlight';
      highlightEl.hidden = true;
      highlightBadgeEl = document.createElement('span');
      highlightBadgeEl.className = 'ri-tour-highlight-badge';
      highlightBadgeEl.textContent = '1';
      highlightEl.appendChild(highlightBadgeEl);

      mascotDockEl = document.createElement('div');
      mascotDockEl.className = 'ri-tour-mascot-dock';

      mascotHitEl = document.createElement('div');
      mascotHitEl.className = 'ri-tour-mascot-hit';
      mascotHitEl.setAttribute('aria-hidden', 'true');

      controlsEl = document.createElement('div');
      controlsEl.className = 'ri-tour-controls';
      controlsEl.setAttribute('role', 'toolbar');
      controlsEl.setAttribute('aria-label', 'Professor Ri tutorial controls');

      prevBtn = document.createElement('button');
      prevBtn.type = 'button';
      prevBtn.className = 'ri-tour-icon-btn ri-tour-prev';
      prevBtn.setAttribute('aria-label', 'Previous part');
      prevBtn.title = 'Previous part';
      prevBtn.appendChild(makeIconSvg('prev'));
      prevBtn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        var curIdx = getEffectivePieceIndex();
        if (activeState.plan && curIdx > 0) {
          activeState.listOpen = false;
          goToPiece(curIdx - 1);
        }
      });

      listBtn = document.createElement('button');
      listBtn.type = 'button';
      listBtn.className = 'ri-tour-icon-btn ri-tour-list-btn';
      listBtn.setAttribute('aria-label', 'Show parts list');
      listBtn.setAttribute('aria-expanded', 'false');
      listBtn.title = 'Show numbered breakdown';
      listBtn.appendChild(makeIconSvg('list'));
      listBtn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        activeState.listOpen = !activeState.listOpen;
        renderControlsState();
        renderListPopover();
        positionHighlightAndBubble();
      });

      nextBtn = document.createElement('button');
      nextBtn.type = 'button';
      nextBtn.className = 'ri-tour-icon-btn ri-tour-next';
      nextBtn.setAttribute('aria-label', 'Next part');
      nextBtn.title = 'Next part';
      nextBtn.appendChild(makeIconSvg('next'));
      nextBtn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        var curIdx = getEffectivePieceIndex();
        if (activeState.plan && curIdx < activeState.plan.pieces.length - 1) {
          activeState.listOpen = false;
          goToPiece(curIdx + 1);
        }
      });

      closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'ri-tour-icon-btn ri-tour-close';
      closeBtn.setAttribute('aria-label', 'Close tutorial');
      closeBtn.title = 'Close tutorial';
      closeBtn.appendChild(makeIconSvg('close'));
      closeBtn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        close();
      });

      controlsEl.appendChild(prevBtn);
      controlsEl.appendChild(listBtn);
      controlsEl.appendChild(nextBtn);
      controlsEl.appendChild(closeBtn);

      mascotDockEl.appendChild(mascotHitEl);
      mascotDockEl.appendChild(controlsEl);

      bubbleEl = document.createElement('div');
      bubbleEl.className = 'ri-tour-bubble';
      bubbleEl.setAttribute('role', 'status');
      bubbleEl.setAttribute('aria-live', 'polite');

      listPopoverEl = document.createElement('div');
      listPopoverEl.className = 'ri-tour-list-popover';
      listPopoverEl.setAttribute('role', 'dialog');
      listPopoverEl.setAttribute('aria-label', 'Numbered application breakdown');
      listPopoverEl.hidden = true;

      cursorRippleEl = document.createElement('div');
      cursorRippleEl.className = 'ri-tour-cursor-ripple';
      cursorRippleEl.setAttribute('aria-hidden', 'true');
      cursorRippleEl.hidden = true;

      cursorEl = document.createElement('div');
      cursorEl.className = 'ri-tour-cursor';
      cursorEl.setAttribute('aria-hidden', 'true');
      cursorEl.hidden = true;
      cursorEl.appendChild(makeCursorSvg());

      overlayEl.appendChild(canvasEl);
      overlayEl.appendChild(highlightEl);
      overlayEl.appendChild(cursorRippleEl);
      overlayEl.appendChild(cursorEl);
      overlayEl.appendChild(bubbleEl);
      overlayEl.appendChild(listPopoverEl);
      overlayEl.appendChild(mascotDockEl);
    }

    if (!airCanvasEl && typeof document !== 'undefined' && document.body) {
      airCanvasEl = document.createElement('canvas');
      airCanvasEl.id = 'ri-tour-air-canvas';
      airCanvasEl.className = 'ri-tour-air-canvas';
      airCanvasEl.setAttribute('aria-hidden', 'true');
      airCanvasEl.hidden = true;
      airCanvasCtx = airCanvasEl.getContext ? airCanvasEl.getContext('2d') : null;
      document.body.appendChild(airCanvasEl);
    }

    if (!activeState.keyHandlerInstalled) {
      activeState.keyHandlerInstalled = true;
      root.addEventListener('keydown', onKeyDown);
    }
    if (!activeState.resizeHandlerInstalled) {
      activeState.resizeHandlerInstalled = true;
      root.addEventListener('resize', onResize);
    }
  }

  function open(slug, appTitle, opts) {
    if (!slug || typeof document === 'undefined') return;
    ensureUI();

    if (activeState.open) {
      closeAllOpenedSubWindowsNow();
    }
    var frame = ensureAppWindowOpen(String(slug), opts);
    attachToHostFrame(frame);
    overlayEl.hidden = false;

    activeState.open = true;
    activeState.slug = String(slug);
    activeState.appTitle = appTitle ? String(appTitle) : String(slug);
    activeState.plan = null;
    activeState.pieceIndex = 0;
    activeState.loading = true;
    activeState.error = null;
    activeState.listOpen = false;
    activeState.mode = 'idle';
    activeState.spinAngle = 0;
    activeState.landSquash = 0;
    activeState.enterAnim = null;
    activeState.exitAnim = null;
    activeState.targetRect = null;
    activeState.lastOpenedOpener = false;
    activeState.openedSubWindows = [];
    activeState.waitingForIframeLoad = false;
    activeState.pendingStep = null;
    activeState.pendingStepAfterTab = null;
    activeState.pendingMascotAnim = null;
    activeState.pendingClose = false;
    activeState.lastFrameCheckAt = 0;
    hideCursor();

    measureOverlay();
    activeState.cursorX = Math.round(activeState.overlayW * 0.5);
    activeState.cursorY = Math.round(activeState.overlayH * 0.5);
    var startEdge = computeTitleBarPerchOrigin(opts);
    var landX = clampNum(startEdge.x, 48, Math.max(48, activeState.overlayW - 24 * activeState.scale - 48));
    var landY = clampNum(Math.round(activeState.overlayH * 0.28), 32, Math.max(32, activeState.overlayH - 32 * activeState.scale - CONTROL_BAR_H - 16));
    if (!prefersReducedMotion() && typeof root.requestAnimationFrame === 'function') {
      // Wait perched on the title bar until tutorial.json loads and the mouse cursor completes Piece 1.
      activeState.curX = startEdge.x;
      activeState.curY = startEdge.y;
      activeState.destX = startEdge.x;
      activeState.destY = startEdge.y;
      activeState.facingLeft = landX < startEdge.x;
      activeState.mode = 'preEnter';
      activeState.pendingMascotAnim = { type: 'enterJump', startEdge: startEdge };
      if (mascotDockEl) mascotDockEl.hidden = true;
    } else {
      activeState.curX = landX;
      activeState.curY = landY;
      activeState.destX = landX;
      activeState.destY = landY;
      if (mascotDockEl) mascotDockEl.hidden = false;
    }

    renderControlsState();
    renderBubbleContent();
    renderListPopover();
    updateMascotDockPosition();
    positionHighlightAndBubble();
    attachIframeListeners();
    startAnimation();

    var url = './' + encodeURIComponent(activeState.slug) + '/tutorial.json';
    var reqSlug = activeState.slug;

    if (typeof root.fetch !== 'function') {
      activeState.loading = false;
      activeState.error = 'fetch unavailable';
      renderControlsState();
      renderBubbleContent();
      positionHighlightAndBubble();
      return;
    }

    root.fetch(url, { cache: 'no-store' })
      .then(function (resp) {
        if (!resp.ok) throw new Error('HTTP ' + resp.status);
        return resp.json();
      })
      .then(function (data) {
        if (!activeState.open || activeState.slug !== reqSlug) return;
        activeState.plan = parseTutorialJson(data);
        activeState.loading = false;
        activeState.error = null;
        if (activeState.plan.pieces.length > 0) {
          if (activeState.mode === 'preEnter') {
            var entryEdge = (activeState.pendingMascotAnim && activeState.pendingMascotAnim.startEdge) || startEdge;
            activeState.pendingMascotAnim = { type: 'enterJump', startEdge: entryEdge };
            if (isHostIframeReady()) {
              beginInitialStepSequence(entryEdge);
            } else {
              activeState.waitingForIframeLoad = true;
              renderControlsState();
              renderBubbleContent();
              renderListPopover();
              positionHighlightAndBubble();
            }
          } else {
            goToPiece(0, false);
          }
        } else {
          renderControlsState();
          renderBubbleContent();
          positionHighlightAndBubble();
        }
      })
      .catch(function (err) {
        if (!activeState.open || activeState.slug !== reqSlug) return;
        activeState.loading = false;
        activeState.error = err && err.message ? err.message : 'fetch failed';
        renderControlsState();
        renderBubbleContent();
        positionHighlightAndBubble();
      });
  }

  function finishClose() {
    activeState.open = false;
    activeState.listOpen = false;
    activeState.slug = null;
    activeState.mode = 'idle';
    activeState.spinAngle = 0;
    activeState.landSquash = 0;
    activeState.enterAnim = null;
    activeState.exitAnim = null;
    activeState.pendingStep = null;
    activeState.pendingStepAfterTab = null;
    activeState.pendingMascotAnim = null;
    activeState.pendingClose = false;
    closeAllOpenedSubWindowsNow();
    hideCursor();
    detachIframeListeners();
    hostFrameEl = null;
    hostWellEl = null;
    stopAnimation();
    if (mascotDockEl) mascotDockEl.hidden = false;
    if (airCanvasEl) {
      if (airCanvasCtx) airCanvasCtx.clearRect(0, 0, airCanvasEl.width, airCanvasEl.height);
      airCanvasEl.hidden = true;
    }
    if (overlayEl) {
      overlayEl.hidden = true;
      if (overlayEl.parentNode) {
        overlayEl.parentNode.removeChild(overlayEl);
      }
    }
  }

  function beginSomersaultExit() {
    hideCursor();
    detachIframeListeners();
    measureOverlay();
    var edge = computeExitEdgeTarget();
    var dist = Math.hypot(edge.x - activeState.curX, edge.y - activeState.curY);
    var numFlips = 1;
    var duration = clampNum(0.34 + dist / 1300, 0.38, 0.56);

    activeState.mode = 'somersault';
    activeState.spinAngle = 0;
    activeState.landSquash = 0;
    activeState.enterAnim = null;
    activeState.exitAnim = {
      startX: activeState.curX,
      startY: activeState.curY,
      endX: edge.x,
      endY: edge.y,
      elapsed: 0,
      duration: duration,
      numFlips: numFlips
    };
    startAnimation();
  }

  function close(opts) {
    if (!activeState.open) {
      finishClose();
      return;
    }
    if ((opts && opts.immediate) ||
        prefersReducedMotion() ||
        isHostWindowGone() ||
        !overlayEl ||
        typeof root.requestAnimationFrame !== 'function') {
      finishClose();
      return;
    }
    if (activeState.mode === 'somersault' || activeState.pendingClose) {
      return;
    }
    // Immediately hide tutorial UI; if a sub-window is open, close it with the mouse cursor FIRST.
    activeState.listOpen = false;
    activeState.pendingStep = null;
    activeState.pendingStepAfterTab = null;
    activeState.pendingMascotAnim = null;
    if (highlightEl) highlightEl.hidden = true;
    if (bubbleEl) bubbleEl.hidden = true;
    if (listPopoverEl) listPopoverEl.hidden = true;
    if (mascotDockEl) mascotDockEl.hidden = true;

    if ((activeState.openedSubWindows && activeState.openedSubWindows.length > 0) || activeState.lastOpenedOpener) {
      var guard = 0;
      while (guard < 16 && ((activeState.openedSubWindows && activeState.openedSubWindows.length > 0) || activeState.lastOpenedOpener)) {
        guard += 1;
        var closeTarget = resolveActiveCloseTarget();
        if (closeTarget && closeTarget.rect) {
          var endX = clampNum(Math.round(closeTarget.rect.x + closeTarget.rect.w / 2), 8, Math.max(8, activeState.overlayW - 8));
          var endY = clampNum(Math.round(closeTarget.rect.y + closeTarget.rect.h / 2), 8, Math.max(8, activeState.overlayH - 8));
          var startX = (typeof activeState.cursorX === 'number' && Number.isFinite(activeState.cursorX))
            ? activeState.cursorX
            : Math.round(activeState.overlayW * 0.5);
          var startY = (typeof activeState.cursorY === 'number' && Number.isFinite(activeState.cursorY))
            ? activeState.cursorY
            : Math.round(activeState.overlayH * 0.5);
          var cDist = Math.hypot(endX - startX, endY - startY);
          activeState.mode = 'idle';
          activeState.pendingClose = true;
          positionCursorEl(startX, startY, false);
          activeState.cursorAnim = {
            token: ++activeState.cursorActionToken,
            isCloseAction: true,
            closeTarget: closeTarget,
            phase: 'move',
            startX: startX,
            startY: startY,
            endX: endX,
            endY: endY,
            elapsed: 0,
            moveDuration: clampNum(0.22 + cDist / 1600, 0.24, 0.38),
            clickDuration: 0.16,
            holdDuration: 0.10,
            clicked: false,
            action: null
          };
          startAnimation();
          return;
        }
        closeOpenedSubWindowNow(closeTarget, false);
      }
      if (activeState.openedSubWindows) activeState.openedSubWindows.length = 0;
      activeState.lastOpenedOpener = false;
    }

    beginSomersaultExit();
  }

  function isOpen() {
    return Boolean(activeState.open);
  }

  function getActiveSlug() {
    return activeState.open ? activeState.slug : null;
  }

  var RiTutorial = Object.freeze({
    parseTutorialJson: parseTutorialJson,
    computePointerTarget: computePointerTarget,
    computeCursorPose: computeCursorPose,
    shouldDeferMascotAnim: shouldDeferMascotAnim,
    isSafeAutoClickElement: isSafeAutoClickElement,
    isPureTabElement: isPureTabElement,
    findNeededTabAction: findNeededTabAction,
    findCloseButtonInDoc: findCloseButtonInDoc,
    computeMascotSpot: computeMascotSpot,
    computeEntryJumpPose: computeEntryJumpPose,
    computeSomersaultPose: computeSomersaultPose,
    ensureAppWindowOpen: ensureAppWindowOpen,
    drawWalkingProfessorRi: drawWalkingProfessorRi,
    drawProfessorScene: drawProfessorScene,
    open: open,
    close: close,
    isOpen: isOpen,
    getActiveSlug: getActiveSlug
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = RiTutorial;
  }
  if (root) {
    root.RCRiTutorial = RiTutorial;
  }
})(typeof window !== 'undefined' ? window : globalThis);
