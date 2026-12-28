/* ==========================================================================
   apps/system/theme-sync.js
   Live theme synchronizer for standalone & iframe carn.si apps.
   - Mirrors --d-* tokens, data-app-style, and data-app-fx from window.parent
     via MutationObserver (desktop or mobile container).
   - Falls back to carnsi_apps_custom_palette_v1 in localStorage when loaded
     standalone, and computes --d-accent-ink for readable button contrast.
   ========================================================================== */
(function () {
  'use strict';

  var THEME_VARS = [
    '--d-bg', '--d-surface', '--d-surface2', '--d-text', '--d-muted',
    '--d-accent', '--d-accent2', '--d-border',
    '--d-font-head', '--d-font-body', '--d-font-mono',
    '--d-radius', '--d-shadow', '--d-border-w',
    '--d-cursor-default', '--d-cursor-pointer', '--d-cursor-text'
  ];
  var pointerSheetInstalled = false;
  var POINTER_CSS_RULES =
    'html[data-pointer-style], html[data-pointer-style] body { cursor: var(--d-cursor-default, auto); } ' +
    'html[data-pointer-style] a, html[data-pointer-style] button:not(:disabled), html[data-pointer-style] select:not(:disabled), ' +
    'html[data-pointer-style] summary, html[data-pointer-style] [role="button"], html[data-pointer-style] [role="tab"], ' +
    'html[data-pointer-style] [role="menuitem"], html[data-pointer-style] label[for] { cursor: var(--d-cursor-pointer, pointer); } ' +
    'html[data-pointer-style] input:not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="color"]):not([type="range"]):not(:disabled), ' +
    'html[data-pointer-style] textarea:not(:disabled), html[data-pointer-style] [contenteditable="true"] { cursor: var(--d-cursor-text, text); } ' +
    'html[data-pointer-style] button:disabled, html[data-pointer-style] select:disabled, html[data-pointer-style] input:disabled, ' +
    'html[data-pointer-style] textarea:disabled { cursor: not-allowed; }';

  function syncPointerRules(dst) {
    if (!dst) return;
    if (dst.hasAttribute('data-pointer-style')) {
      var defCur = dst.style.getPropertyValue('--d-cursor-default').trim();
      if (defCur) dst.style.cursor = defCur;
      else dst.style.removeProperty('cursor');
      if (!pointerSheetInstalled) {
        try {
          if (typeof CSSStyleSheet === 'function' && 'adoptedStyleSheets' in document) {
            var sheet = new CSSStyleSheet();
            sheet.replaceSync(POINTER_CSS_RULES);
            document.adoptedStyleSheets = document.adoptedStyleSheets.concat([sheet]);
            pointerSheetInstalled = true;
          }
        } catch (_err) { /* ignore strict CSP or unsupported browsers */ }
      }
    } else {
      dst.style.removeProperty('cursor');
    }
  }
  var PALETTE_STORAGE_KEY = 'carnsi_apps_custom_palette_v1';
  var DEFAULT_PALETTE = {
    '--d-bg': '#ffffff',
    '--d-surface': '#ffffff',
    '--d-surface2': '#f0f0f0',
    '--d-text': '#000000',
    '--d-muted': '#555555',
    '--d-accent': '#0000ee',
    '--d-accent2': '#800080',
    '--d-border': '#808080'
  };

  function colorLuminance(cssColor) {
    var s = String(cssColor || '').trim();
    var r = 0, g = 0, b = 0, parsed = false;
    var hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s);
    if (hex) {
      var h = hex[1];
      if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
      r = parseInt(h.slice(0, 2), 16);
      g = parseInt(h.slice(2, 4), 16);
      b = parseInt(h.slice(4, 6), 16);
      parsed = true;
    } else {
      var rgb = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i.exec(s);
      if (rgb) {
        r = Number(rgb[1]);
        g = Number(rgb[2]);
        b = Number(rgb[3]);
        parsed = true;
      }
    }
    if (!parsed) return null;
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  }

  function contrastInk(cssColor) {
    var lum = colorLuminance(cssColor);
    if (lum === null) return '#ffffff';
    return lum > 0.6 ? '#000000' : '#ffffff';
  }

  function applyAccentInk(dst) {
    var accent = dst.style.getPropertyValue('--d-accent').trim() || DEFAULT_PALETTE['--d-accent'];
    dst.style.setProperty('--d-accent-ink', contrastInk(accent));
  }

  function applyColorScheme(dst) {
    var bg = dst.style.getPropertyValue('--d-bg').trim() || DEFAULT_PALETTE['--d-bg'];
    var lum = colorLuminance(bg);
    if (lum === null) {
      dst.style.removeProperty('color-scheme');
      return;
    }
    dst.style.colorScheme = lum < 0.5 ? 'dark' : 'light';
  }

  function hideMobileBackButtons() {
    var selector = 'a[href="../"], a[href="../index.html"], a[aria-label="Back to apps"], a[aria-label="Back to Apps"]';
    var apply = function () {
      var links = document.querySelectorAll(selector);
      for (var i = 0; i < links.length; i++) {
        var link = links[i];
        link.hidden = true;
        link.style.setProperty('display', 'none', 'important');
        var next = link.nextElementSibling;
        if (link.classList.contains('brand-link') && next && next.classList.contains('brand-sep')) {
          next.hidden = true;
          next.style.setProperty('display', 'none', 'important');
        }
      }
    };
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', apply, { once: true });
    } else {
      apply();
    }
  }

  function initThemeSync() {
    var dst = document.documentElement;
    if (!dst) return;

    function applyFromStorage() {
      var parsed = null;
      try {
        var raw = window.localStorage.getItem(PALETTE_STORAGE_KEY);
        if (raw) {
          var obj = JSON.parse(raw);
          if (obj && typeof obj === 'object') parsed = obj;
        }
      } catch (_e) { /* ignore storage errors */ }

      THEME_VARS.forEach(function (name) {
        var val = '';
        if (parsed && typeof parsed[name] === 'string' && parsed[name].trim()) {
          val = parsed[name].trim();
        } else if (Object.prototype.hasOwnProperty.call(DEFAULT_PALETTE, name)) {
          val = DEFAULT_PALETTE[name];
        }
        if (val) dst.style.setProperty(name, val);
        else dst.style.removeProperty(name);
      });
      applyAccentInk(dst);
      applyColorScheme(dst);

      var styleName = (parsed && typeof parsed.style === 'string' && parsed.style.trim())
        ? parsed.style.trim()
        : 'classic';
      dst.setAttribute('data-app-style', styleName);
      dst.removeAttribute('data-app-fx');

      var ptrStyle = (parsed && typeof parsed.pointerStyle === 'string' && parsed.pointerStyle.trim())
        ? parsed.pointerStyle.trim()
        : '';
      var hasCursor = !!dst.style.getPropertyValue('--d-cursor-default').trim();
      if (ptrStyle && ptrStyle !== 'default' && hasCursor) {
        var ptrKey = (parsed && parsed.pointer && typeof parsed.pointer.key === 'string' && parsed.pointer.key.trim())
          ? parsed.pointer.key.trim()
          : ptrStyle;
        dst.setAttribute('data-pointer-style', ptrKey);
      } else {
        dst.removeAttribute('data-pointer-style');
      }
      syncPointerRules(dst);
    }

    if (window.parent && window.parent !== window) {
      try {
        var pDoc = window.parent.document;
        var fe = window.frameElement;
        var mobileContainer = (fe && typeof fe.closest === 'function')
          ? fe.closest('#mobile-app-screen, .phone-sim-screen')
          : null;
        var isMobile = !!mobileContainer;
        if (isMobile) {
          dst.setAttribute('data-mobile-shell', 'true');
          hideMobileBackButtons();
        }
        var src = isMobile ? mobileContainer : (pDoc && pDoc.documentElement);
        if (src) {
          var styleAttr = isMobile ? 'data-mobile-style' : 'data-app-style';
          var fxAttr = isMobile ? 'data-mobile-fx' : 'data-app-fx';
          var initialCs = window.parent.getComputedStyle(src);
          if (initialCs && initialCs.getPropertyValue('--d-surface').trim()) {
            var syncFromParent = function () {
              try {
                var cs = window.parent.getComputedStyle(src);
                THEME_VARS.forEach(function (name) {
                  var val = cs.getPropertyValue(name).trim();
                  if (val) dst.style.setProperty(name, val);
                  else dst.style.removeProperty(name);
                });
                applyAccentInk(dst);
                applyColorScheme(dst);
                var appStyle = src.getAttribute(styleAttr);
                if (appStyle) dst.setAttribute('data-app-style', appStyle);
                else dst.removeAttribute('data-app-style');
                var appFx = src.getAttribute(fxAttr);
                if (appFx) dst.setAttribute('data-app-fx', appFx);
                else dst.removeAttribute('data-app-fx');
                var ptrAttr = pDoc && pDoc.documentElement ? pDoc.documentElement.getAttribute('data-pointer-style') : null;
                if (ptrAttr) {
                  var pCs = window.parent.getComputedStyle(pDoc.documentElement);
                  ['--d-cursor-default', '--d-cursor-pointer', '--d-cursor-text'].forEach(function (cv) {
                    var cval = pCs.getPropertyValue(cv).trim();
                    if (cval) dst.style.setProperty(cv, cval);
                    else dst.style.removeProperty(cv);
                  });
                  dst.setAttribute('data-pointer-style', ptrAttr);
                } else {
                  dst.removeAttribute('data-pointer-style');
                  dst.style.removeProperty('--d-cursor-default');
                  dst.style.removeProperty('--d-cursor-pointer');
                  dst.style.removeProperty('--d-cursor-text');
                }
                syncPointerRules(dst);
              } catch (_err) { /* ignore detached/cross-origin errors */ }
            };
            syncFromParent();
            if (window.MutationObserver) {
              var parentObserver = new window.MutationObserver(syncFromParent);
              parentObserver.observe(src, {
                attributes: true,
                attributeFilter: ['style', styleAttr, fxAttr, 'data-pointer-style']
              });
              if (isMobile && pDoc && pDoc.documentElement && pDoc.documentElement !== src) {
                parentObserver.observe(pDoc.documentElement, {
                  attributes: true,
                  attributeFilter: ['style', 'data-pointer-style']
                });
              }
              var disconnectObserver = function () {
                parentObserver.disconnect();
              };
              window.addEventListener('pagehide', disconnectObserver);
              window.addEventListener('unload', disconnectObserver);
            }
            return;
          }
        }
      } catch (_e) { /* cross-origin or inaccessible parent; fall back to storage */ }
    }

    applyFromStorage();
    window.addEventListener('storage', function (ev) {
      if (ev.key === PALETTE_STORAGE_KEY || ev.key === null) {
        applyFromStorage();
      }
    });
  }

  initThemeSync();
})();
