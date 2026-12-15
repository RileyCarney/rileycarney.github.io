/* Pre-paint landing transition handoff for /apps/ */
(function () {
  'use strict';

  var root = document.documentElement;
  var reducedMotion = Boolean(
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
  var hasFreshEnter = false;
  var parsed = null;
  var skipLoader = false;

  try {
    var winName = window.name || '';
    if (winName.indexOf('carnsi_enter_transition:') === 0) {
      var winRaw = winName.slice('carnsi_enter_transition:'.length);
      window.name = '';
      var winParsed = null;
      var winTs = 0;
      if (winRaw.charAt(0) === '{') {
        winParsed = JSON.parse(winRaw);
        winTs = winParsed && Number(winParsed.ts);
      } else {
        winTs = Number(winRaw);
      }
      if (winTs && Date.now() - winTs < 5000) {
        skipLoader = true;
        if (winParsed) {
          parsed = winParsed;
          hasFreshEnter = true;
        }
      }
    }
  } catch (_err) {
    // Ignore window.name errors
  }

  try {
    var raw = sessionStorage.getItem('carnsi_enter_transition');
    if (raw) {
      var sessionParsed = JSON.parse(raw);
      var ts = typeof sessionParsed === 'number' ? sessionParsed : (sessionParsed && Number(sessionParsed.ts));
      if (ts && Date.now() - ts < 5000) {
        parsed = sessionParsed;
        hasFreshEnter = true;
        skipLoader = true;
      } else {
        sessionStorage.removeItem('carnsi_enter_transition');
      }
    }
  } catch (_err2) {
    // Ignore storage/parse errors
  }

  if (!skipLoader && document.referrer) {
    try {
      var ref = new URL(document.referrer);
      if (
        ref.origin === window.location.origin &&
        (/^\/(?:index\.html)?$/i.test(ref.pathname) || /\/apps\/[^/]+\//i.test(ref.pathname))
      ) {
        skipLoader = true;
      }
    } catch (_err3) {
      // Ignore invalid referrer URLs
    }
  }

  if (skipLoader) {
    root.classList.add('skip-site-loader');
  }

  if (reducedMotion) {
    try {
      sessionStorage.removeItem('carnsi_enter_transition');
    } catch (_err4) {
      // Ignore storage errors
    }
    return;
  }

  if (!hasFreshEnter) return;

  try {
    root.classList.add('is-arriving-from-landing');

    var rect = parsed && parsed.rect;
    if (
      rect &&
      typeof rect.left === 'number' &&
      typeof rect.top === 'number' &&
      typeof rect.width === 'number' &&
      typeof rect.height === 'number' &&
      isFinite(rect.left) &&
      isFinite(rect.top) &&
      Number.isFinite(rect.width) &&
      Number.isFinite(rect.height) &&
      rect.width > 0 &&
      rect.height > 0
    ) {
      root.style.setProperty('--arrive-left', rect.left + 'px');
      root.style.setProperty('--arrive-top', rect.top + 'px');
      root.style.setProperty('--arrive-width', rect.width + 'px');
      root.style.setProperty('--arrive-height', rect.height + 'px');
    }

    window.setTimeout(function () {
      root.classList.remove('is-arriving-from-landing');
      root.classList.remove('is-arriving-settling');
    }, 1600);
  } catch (_err5) {
    // Ignore storage/parse errors
  }
})();
