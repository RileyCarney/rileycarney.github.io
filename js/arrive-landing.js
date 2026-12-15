/* Pre-paint arrival check for landing page when returning from /apps/ */
(function () {
  'use strict';

  try {
    var winName = window.name || '';
    if (winName.indexOf('carnsi_return_transition:') === 0) {
      var tsStr = winName.slice('carnsi_return_transition:'.length);
      var winTs = Number(tsStr);
      window.name = '';
      if (winTs && Date.now() - winTs < 5000) {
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
})();
