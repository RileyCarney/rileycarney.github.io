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
    '--d-radius', '--d-shadow', '--d-border-w'
  ];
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
              } catch (_err) { /* ignore detached/cross-origin errors */ }
            };
            syncFromParent();
            if (window.MutationObserver) {
              var parentObserver = new window.MutationObserver(syncFromParent);
              parentObserver.observe(src, {
                attributes: true,
                attributeFilter: ['style', styleAttr, fxAttr]
              });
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
