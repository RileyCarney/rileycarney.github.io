/* Pre-paint arrival check for landing page when returning from /apps/ */
(function () {
  'use strict';

  var root = document.documentElement;
  var shouldSkip = false;

  try {
    var winName = window.name || '';
    if (winName.indexOf('carnsi_return_transition:') === 0) {
      var tsStr = winName.slice('carnsi_return_transition:'.length);
      var winTs = Number(tsStr);
      window.name = '';
      if (winTs && Date.now() - winTs < 5000) {
        shouldSkip = true;
        try {
          if (!sessionStorage.getItem('carnsi_return_transition')) {
            sessionStorage.setItem('carnsi_return_transition', JSON.stringify({ ts: winTs }));
          }
        } catch (_sErr) {
          // Ignore storage errors
        }
      }
    }
  } catch (_err) {
    // Ignore window.name access errors
  }

  if (!shouldSkip) {
    try {
      var raw = sessionStorage.getItem('carnsi_return_transition');
      if (raw) {
        var parsed = JSON.parse(raw);
        var ts = typeof parsed === 'number' ? parsed : (parsed && Number(parsed.ts));
        if (ts && Date.now() - ts < 5000) {
          shouldSkip = true;
        }
      }
    } catch (_err2) {
      // Ignore storage/parse errors
    }
  }

  if (!shouldSkip && document.referrer) {
    try {
      var ref = new URL(document.referrer);
      if (ref.origin === window.location.origin && /\/apps\/(?:index\.html)?$/i.test(ref.pathname)) {
        shouldSkip = true;
      }
    } catch (_err3) {
      // Ignore invalid referrer URLs
    }
  }

  if (shouldSkip) {
    root.classList.add('skip-site-loader');
  }
})();
