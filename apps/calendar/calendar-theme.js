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
