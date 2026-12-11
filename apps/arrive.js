/* Pre-paint landing transition handoff for /apps/ */
(function () {
  'use strict';

  try {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      sessionStorage.removeItem('carnsi_enter_transition');
      return;
    }

    var raw = sessionStorage.getItem('carnsi_enter_transition');
    if (!raw) return;

    var parsed = JSON.parse(raw);
    var ts = typeof parsed === 'number' ? parsed : (parsed && Number(parsed.ts));
    if (!ts || Date.now() - ts >= 5000) {
      sessionStorage.removeItem('carnsi_enter_transition');
      return;
    }

    var root = document.documentElement;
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
  } catch (_err) {
    // Ignore storage/parse errors
  }
})();
