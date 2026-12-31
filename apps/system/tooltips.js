/* ==========================================================================
   apps/system/tooltips.js
   CSP-safe, theme-aware custom tooltip system for carn.si & all apps.
   Intercepts native browser `title` hover tooltips (and optional
   `data-rc-tooltip` attributes) without mutating source code, renders a
   singleton styled tooltip matching the active site theme, and restores
   `title` attributes cleanly when hover/focus ends.
   Zero dependencies, no inline <style> requirement (uses CSSStyleSheet +
   document.adoptedStyleSheets with graceful fallback).
   UMD: window.RCTooltips / module.exports
   ========================================================================== */
(function (root, factory) {
  'use strict';
  var api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.RCTooltips = api;
    if (root.document) {
      api.installTooltips(root, root.document);
    }
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var TOOLTIP_ID = 'rc-tooltip';
  var STYLE_ID = 'rc-tooltip-style';
  var HOVER_DELAY_MS = 220;
  var WARM_HOVER_DELAY_MS = 60;
  var WARM_WINDOW_MS = 120;
  var FOCUS_DELAY_MS = 150;
  var LARGE_EL_WIDTH = 240;
  var LARGE_EL_HEIGHT = 120;
  var VIEWPORT_MARGIN = 8;
  var ANCHOR_GAP = 8;
  var POINTER_OFFSET_X = 12;
  var POINTER_OFFSET_Y = 18;

  var IGNORED_TAGS = {
    HTML: true,
    HEAD: true,
    BODY: true,
    IFRAME: true,
    TITLE: true,
    STYLE: true,
    SCRIPT: true,
    LINK: true,
    META: true
  };

  var TOOLTIP_CSS = [
    '.rc-tooltip {',
    '  position: fixed;',
    '  top: 0;',
    '  left: 0;',
    '  z-index: 2147483000;',
    '  pointer-events: none;',
    '  box-sizing: border-box;',
    '  max-width: min(300px, calc(100vw - 16px));',
    '  padding: 4px 8px;',
    '  background: var(--d-surface, var(--term-bg, var(--bg, #ffffff)));',
    '  color: var(--d-text, var(--term-fg, var(--fg, #000000)));',
    '  border: 1px solid var(--d-border, var(--border-strong, var(--border, #808080)));',
    '  border-radius: var(--d-radius, 0px);',
    '  box-shadow: var(--d-shadow, 0 2px 6px rgba(0, 0, 0, 0.18));',
    '  font-family: var(--d-font-body, var(--font-sans, inherit));',
    '  font-size: 12px;',
    '  font-weight: 400;',
    '  line-height: 1.35;',
    '  letter-spacing: normal;',
    '  text-transform: none;',
    '  text-align: left;',
    '  white-space: pre-line;',
    '  word-wrap: break-word;',
    '  overflow-wrap: break-word;',
    '  opacity: 0;',
    '  transition: opacity 90ms ease-out;',
    '}',
    '.rc-tooltip.is-visible {',
    '  opacity: 1;',
    '}',
    '.rc-tooltip[hidden] {',
    '  display: none !important;',
    '}',
    'html[data-app-style="classic"] .rc-tooltip {',
    '  border-top: 2px solid #ffffff;',
    '  border-left: 2px solid #ffffff;',
    '  border-right: 2px solid var(--d-border, #808080);',
    '  border-bottom: 2px solid var(--d-border, #808080);',
    '  outline: 1px solid var(--d-border, #808080);',
    '  border-radius: 0px;',
    '  box-shadow: none;',
    '}',
    'html[data-app-style="classic-dark"] .rc-tooltip {',
    '  border-top: 2px solid rgba(255, 255, 255, 0.16);',
    '  border-left: 2px solid rgba(255, 255, 255, 0.16);',
    '  border-right: 2px solid #0d0f12;',
    '  border-bottom: 2px solid #0d0f12;',
    '  outline: 1px solid var(--d-border, #3a3f4b);',
    '  border-radius: 0px;',
    '  box-shadow: none;',
    '}',
    'html[data-app-style="blueprint"] .rc-tooltip {',
    '  border: 1px solid var(--d-border);',
    '  outline: none;',
    '  border-radius: 0px;',
    '  box-shadow: none;',
    '}',
    'html[data-app-style="minimalism"] .rc-tooltip {',
    '  border: 1px solid var(--d-border);',
    '  outline: none;',
    '  border-radius: 0px;',
    '  box-shadow: none;',
    '}',
    'html[data-app-style="editorial"] .rc-tooltip {',
    '  border: 1.5px solid var(--d-text);',
    '  outline: none;',
    '  border-radius: 6px;',
    '  box-shadow: 3px 3px 0 var(--d-border);',
    '}',
    'html[data-app-style="custom"] .rc-tooltip {',
    '  border: var(--d-border-w, 1px) solid var(--d-border);',
    '  outline: none;',
    '  border-radius: var(--d-ctrl-radius, var(--d-radius, 0px));',
    '  box-shadow: var(--d-shadow, none);',
    '}',
    '@media (prefers-reduced-motion: reduce) {',
    '  .rc-tooltip {',
    '    transition: none;',
    '  }',
    '}',
    '@media print {',
    '  .rc-tooltip {',
    '    display: none !important;',
    '  }',
    '}'
  ].join('\n');

  function isFiniteNumber(v) {
    return typeof v === 'number' && isFinite(v);
  }

  function clamp(val, min, max) {
    if (max < min) return min;
    if (val < min) return min;
    if (val > max) return max;
    return val;
  }

  /**
   * Compute viewport-clamped fixed coordinates for a tooltip.
   */
  function computeTooltipPosition(opts) {
    var o = opts || {};
    var rect = o.anchorRect || { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
    var tipW = isFiniteNumber(o.tipWidth) ? Math.max(0, o.tipWidth) : 0;
    var tipH = isFiniteNumber(o.tipHeight) ? Math.max(0, o.tipHeight) : 0;
    var vpW = isFiniteNumber(o.viewportWidth) ? Math.max(0, o.viewportWidth) : 1024;
    var vpH = isFiniteNumber(o.viewportHeight) ? Math.max(0, o.viewportHeight) : 768;
    var width = isFiniteNumber(rect.width) ? rect.width : Math.max(0, (rect.right || 0) - (rect.left || 0));
    var height = isFiniteNumber(rect.height) ? rect.height : Math.max(0, (rect.bottom || 0) - (rect.top || 0));
    var isLarge = width > LARGE_EL_WIDTH || height > LARGE_EL_HEIGHT;
    var hasPointer = isFiniteNumber(o.pointerX) && isFiniteNumber(o.pointerY);

    var left;
    var top;

    if (o.preferPointer && isLarge && hasPointer) {
      left = o.pointerX + POINTER_OFFSET_X;
      top = o.pointerY + POINTER_OFFSET_Y;
      if (left + tipW + VIEWPORT_MARGIN > vpW) {
        left = o.pointerX - tipW - POINTER_OFFSET_X;
      }
      if (top + tipH + VIEWPORT_MARGIN > vpH) {
        top = o.pointerY - tipH - ANCHOR_GAP;
      }
    } else {
      var centerX = rect.left + width / 2;
      left = centerX - tipW / 2;
      top = rect.bottom + ANCHOR_GAP;
      if (top + tipH + VIEWPORT_MARGIN > vpH) {
        var aboveTop = rect.top - tipH - ANCHOR_GAP;
        if (aboveTop >= VIEWPORT_MARGIN || rect.top > vpH - rect.bottom) {
          top = aboveTop;
        }
      }
    }

    var maxLeft = Math.max(VIEWPORT_MARGIN, vpW - tipW - VIEWPORT_MARGIN);
    var maxTop = Math.max(VIEWPORT_MARGIN, vpH - tipH - VIEWPORT_MARGIN);
    return {
      left: Math.round(clamp(left, VIEWPORT_MARGIN, maxLeft)),
      top: Math.round(clamp(top, VIEWPORT_MARGIN, maxTop))
    };
  }

  function installStyles(win, doc) {
    if (!doc) return false;
    var Ctor = (win && win.CSSStyleSheet) || (typeof CSSStyleSheet === 'function' ? CSSStyleSheet : null);
    if (Ctor && 'adoptedStyleSheets' in doc) {
      try {
        var sheet = new Ctor();
        if (typeof sheet.replaceSync === 'function') {
          sheet.replaceSync(TOOLTIP_CSS);
          var existing = Array.isArray(doc.adoptedStyleSheets) ? doc.adoptedStyleSheets : [];
          doc.adoptedStyleSheets = existing.concat([sheet]);
          return true;
        }
      } catch (_err) {
        /* fall through to <style> fallback */
      }
    }

    try {
      if (typeof doc.getElementById === 'function' && doc.getElementById(STYLE_ID)) {
        return true;
      }
      if (typeof doc.createElement === 'function') {
        var styleEl = doc.createElement('style');
        styleEl.id = STYLE_ID;
        styleEl.textContent = TOOLTIP_CSS;
        var host = doc.head || doc.documentElement;
        if (host && typeof host.appendChild === 'function') {
          host.appendChild(styleEl);
          return true;
        }
      }
    } catch (_err2) {
      /* strict CSP without adoptedStyleSheets support */
    }
    return false;
  }

  function isElementNode(node) {
    return !!(node && node.nodeType === 1);
  }

  function isIgnoredElement(el) {
    if (!el || !el.tagName) return true;
    return !!IGNORED_TAGS[String(el.tagName).toUpperCase()];
  }

  function resolveStartElement(target) {
    if (!target) return null;
    if (isElementNode(target)) return target;
    if (target.parentElement && isElementNode(target.parentElement)) return target.parentElement;
    if (target.parentNode && isElementNode(target.parentNode)) return target.parentNode;
    return null;
  }

  function getElementTooltipText(el) {
    if (!el || isIgnoredElement(el) || typeof el.getAttribute !== 'function') return '';
    var titleAttr = el.getAttribute('title');
    if (typeof titleAttr === 'string' && titleAttr.trim().length > 0) {
      return titleAttr.trim();
    }
    var dataAttr = el.getAttribute('data-rc-tooltip');
    if (typeof dataAttr === 'string' && dataAttr.trim().length > 0) {
      return dataAttr.trim();
    }
    return '';
  }

  function findTooltipSource(startEl) {
    var cur = startEl;
    while (cur && isElementNode(cur)) {
      if (!isIgnoredElement(cur)) {
        var text = getElementTooltipText(cur);
        if (text) return { el: cur, text: text };
      }
      cur = cur.parentElement || null;
    }
    return null;
  }

  function elementContains(container, node) {
    if (!container || !node) return false;
    if (container === node) return true;
    if (typeof container.contains === 'function') {
      try {
        return !!container.contains(node);
      } catch (_err) {
        /* ignore */
      }
    }
    var cur = node.parentElement || null;
    while (cur) {
      if (cur === container) return true;
      cur = cur.parentElement || null;
    }
    return false;
  }

  function installTooltips(win, doc) {
    if (!win || !doc) return false;
    if (win.__carnsiTooltipsInstalled) return false;
    win.__carnsiTooltipsInstalled = true;

    installStyles(win, doc);

    var setTimer = typeof win.setTimeout === 'function' ? win.setTimeout.bind(win) : setTimeout;
    var clearTimer = typeof win.clearTimeout === 'function' ? win.clearTimeout.bind(win) : clearTimeout;
    var getNow = function () {
      return win.Date && typeof win.Date.now === 'function' ? win.Date.now() : Date.now();
    };

    var tipEl = null;
    var activeEl = null;
    var activeText = '';
    var activeMode = ''; // 'pointer' | 'focus'
    var addedDescribedBy = false;
    var stashedTitles = [];
    var showTimer = null;
    var lastHiddenAt = 0;
    var lastPointerX = NaN;
    var lastPointerY = NaN;
    var pointerFocused = false;

    function isElementVisible(el) {
      var cur = el;
      while (cur && isElementNode(cur)) {
        if (cur.hidden) return false;
        if (typeof cur.hasAttribute === 'function' && cur.hasAttribute('hidden')) return false;
        cur = cur.parentElement || null;
      }
      if (typeof win.getComputedStyle === 'function') {
        try {
          var cs = win.getComputedStyle(el);
          if (cs && (cs.display === 'none' || cs.visibility === 'hidden')) return false;
        } catch (_err) {
          /* ignore */
        }
      }
      return true;
    }

    function ensureTipElement() {
      if (tipEl && tipEl.isConnected !== false) return tipEl;
      if (typeof doc.getElementById === 'function') {
        var existing = doc.getElementById(TOOLTIP_ID);
        if (existing) {
          tipEl = existing;
          return tipEl;
        }
      }
      if (!doc.body || typeof doc.createElement !== 'function') return null;
      var el = doc.createElement('div');
      el.id = TOOLTIP_ID;
      el.className = 'rc-tooltip';
      if (typeof el.setAttribute === 'function') {
        el.setAttribute('role', 'tooltip');
        el.setAttribute('hidden', '');
      }
      el.hidden = true;
      if (typeof doc.body.appendChild === 'function') {
        doc.body.appendChild(el);
      }
      tipEl = el;
      return tipEl;
    }

    function stashTitleFromElement(el) {
      if (!el || isIgnoredElement(el) || typeof el.getAttribute !== 'function') return;
      var val = el.getAttribute('title');
      if (typeof val === 'string' && val.length > 0) {
        // Avoid double-stashing the same element
        for (var i = 0; i < stashedTitles.length; i++) {
          if (stashedTitles[i].el === el) return;
        }
        stashedTitles.push({ el: el, text: val });
        if (typeof el.removeAttribute === 'function') {
          el.removeAttribute('title');
        }
      }
    }

    function stashAncestorTitles(startEl) {
      var cur = startEl;
      while (cur && isElementNode(cur)) {
        if (!isIgnoredElement(cur)) {
          stashTitleFromElement(cur);
        }
        cur = cur.parentElement || null;
      }
    }

    function restoreStashedTitles() {
      if (stashedTitles.length === 0) return;
      var list = stashedTitles;
      stashedTitles = [];
      for (var i = 0; i < list.length; i++) {
        var entry = list[i];
        var el = entry.el;
        if (!el || !el.isConnected) continue;
        if (typeof el.hasAttribute === 'function' && el.hasAttribute('title')) continue;
        if (typeof el.setAttribute === 'function') {
          el.setAttribute('title', entry.text);
        }
      }
    }

    function positionTooltip(el, node) {
      if (!el || !node || !node.style) return;
      var anchorRect = typeof el.getBoundingClientRect === 'function'
        ? el.getBoundingClientRect()
        : { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
      var tipRect = typeof node.getBoundingClientRect === 'function'
        ? node.getBoundingClientRect()
        : { width: node.offsetWidth || 0, height: node.offsetHeight || 0 };
      var tipW = isFiniteNumber(node.offsetWidth) && node.offsetWidth > 0 ? node.offsetWidth : (tipRect.width || 0);
      var tipH = isFiniteNumber(node.offsetHeight) && node.offsetHeight > 0 ? node.offsetHeight : (tipRect.height || 0);
      var vpW = isFiniteNumber(win.innerWidth) ? win.innerWidth : (doc.documentElement && doc.documentElement.clientWidth) || 1024;
      var vpH = isFiniteNumber(win.innerHeight) ? win.innerHeight : (doc.documentElement && doc.documentElement.clientHeight) || 768;

      var pos = computeTooltipPosition({
        anchorRect: anchorRect,
        tipWidth: tipW,
        tipHeight: tipH,
        viewportWidth: vpW,
        viewportHeight: vpH,
        pointerX: lastPointerX,
        pointerY: lastPointerY,
        preferPointer: activeMode === 'pointer'
      });
      node.style.left = pos.left + 'px';
      node.style.top = pos.top + 'px';
    }

    function showTooltipNow() {
      showTimer = null;
      if (!activeEl || !activeText) return;
      if (!activeEl.isConnected || activeEl.disabled || !isElementVisible(activeEl)) {
        hideTooltip();
        return;
      }
      var node = ensureTipElement();
      if (!node) return;
      node.textContent = activeText;
      node.hidden = false;
      if (typeof node.removeAttribute === 'function') {
        node.removeAttribute('hidden');
      }
      positionTooltip(activeEl, node);
      if (node.classList && typeof node.classList.add === 'function') {
        node.classList.add('is-visible');
      } else {
        node.className = 'rc-tooltip is-visible';
      }
      if (
        typeof activeEl.hasAttribute === 'function' &&
        typeof activeEl.setAttribute === 'function' &&
        !activeEl.hasAttribute('aria-describedby')
      ) {
        activeEl.setAttribute('aria-describedby', TOOLTIP_ID);
        addedDescribedBy = true;
      }
    }

    function hideTooltip() {
      if (showTimer !== null) {
        clearTimer(showTimer);
        showTimer = null;
      }
      var hadVisible = false;
      if (tipEl) {
        hadVisible = !tipEl.hidden;
        if (tipEl.classList && typeof tipEl.classList.remove === 'function') {
          tipEl.classList.remove('is-visible');
        } else {
          tipEl.className = 'rc-tooltip';
        }
        tipEl.hidden = true;
        if (typeof tipEl.setAttribute === 'function') {
          tipEl.setAttribute('hidden', '');
        }
      }
      if (hadVisible) {
        lastHiddenAt = getNow();
      }
      if (addedDescribedBy && activeEl && typeof activeEl.removeAttribute === 'function') {
        activeEl.removeAttribute('aria-describedby');
      }
      addedDescribedBy = false;
      activeEl = null;
      activeText = '';
      activeMode = '';
      restoreStashedTitles();
    }

    function activateSource(source, mode) {
      if (!source || !source.el || !source.text) return;
      if (activeEl && activeEl !== source.el) {
        // Keep any newly targeted element's ancestor titles suppressed while switching.
        hideTooltip();
      }
      activeEl = source.el;
      activeText = source.text;
      activeMode = mode;
      stashAncestorTitles(source.el);

      if (showTimer !== null) {
        clearTimer(showTimer);
        showTimer = null;
      }
      var delay = mode === 'focus'
        ? FOCUS_DELAY_MS
        : ((getNow() - lastHiddenAt) <= WARM_WINDOW_MS ? WARM_HOVER_DELAY_MS : HOVER_DELAY_MS);
      showTimer = setTimer(showTooltipNow, delay);
    }

    if (typeof doc.addEventListener === 'function') {
      doc.addEventListener('pointerover', function (e) {
        if (!e || e.pointerType === 'touch') return;
        if (isFiniteNumber(e.clientX)) lastPointerX = e.clientX;
        if (isFiniteNumber(e.clientY)) lastPointerY = e.clientY;

        var startEl = resolveStartElement(e.target);
        if (!startEl) return;

        var directSource = findTooltipSource(startEl);
        if (activeEl && elementContains(activeEl, startEl)) {
          // If moving onto a nested child that has its own distinct tooltip, switch to it.
          if (directSource && directSource.el !== activeEl) {
            activateSource(directSource, 'pointer');
          }
          return;
        }
        if (directSource) {
          activateSource(directSource, 'pointer');
        }
      }, true);

      doc.addEventListener('pointermove', function (e) {
        if (!e || e.pointerType === 'touch') return;
        if (isFiniteNumber(e.clientX)) lastPointerX = e.clientX;
        if (isFiniteNumber(e.clientY)) lastPointerY = e.clientY;
        if (!activeEl || !tipEl || tipEl.hidden || activeMode !== 'pointer') return;
        if (typeof activeEl.getBoundingClientRect !== 'function') return;
        var rect = activeEl.getBoundingClientRect();
        if (rect.width > LARGE_EL_WIDTH || rect.height > LARGE_EL_HEIGHT) {
          positionTooltip(activeEl, tipEl);
        }
      }, true);

      doc.addEventListener('pointerout', function (e) {
        if (!activeEl || activeMode !== 'pointer') return;
        var related = e ? e.relatedTarget : null;
        if (related && elementContains(activeEl, resolveStartElement(related))) {
          return;
        }
        hideTooltip();
      }, true);

      doc.addEventListener('focusin', function (e) {
        if (!e || pointerFocused) return;
        var startEl = resolveStartElement(e.target);
        if (!startEl) return;
        if (typeof startEl.matches === 'function') {
          try {
            if (startEl.matches(':focus-visible') === false) return;
          } catch (_err) {
            /* ignore */
          }
        }
        var source = findTooltipSource(startEl);
        if (source) {
          activateSource(source, 'focus');
        }
      }, true);

      doc.addEventListener('focusout', function () {
        if (activeEl && activeMode === 'focus') {
          hideTooltip();
        }
      }, true);

      doc.addEventListener('pointerdown', function () {
        pointerFocused = true;
        if (activeEl || stashedTitles.length > 0 || showTimer !== null) {
          hideTooltip();
        }
      }, true);

      doc.addEventListener('keydown', function (e) {
        pointerFocused = false;
        if (e && e.key === 'Escape') {
          if (activeEl || stashedTitles.length > 0 || showTimer !== null) {
            hideTooltip();
          }
        }
      }, true);

      doc.addEventListener('scroll', function () {
        if (activeEl || stashedTitles.length > 0 || showTimer !== null) {
          hideTooltip();
        }
      }, true);
    }

    if (typeof win.addEventListener === 'function') {
      win.addEventListener('blur', function () {
        if (activeEl || stashedTitles.length > 0 || showTimer !== null) {
          hideTooltip();
        }
      });
    }

    return true;
  }

  return Object.freeze({
    installTooltips: installTooltips,
    computeTooltipPosition: computeTooltipPosition,
    TOOLTIP_CSS: TOOLTIP_CSS
  });
});
