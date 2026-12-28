/* ==========================================================================
   apps/system/no-zoom.js
   Disables browser zooming on mobile and desktop across carn.si apps:
   - Mobile: enforces viewport maximum-scale=1.0, user-scalable=no; sets
     touch-action: pan-x pan-y via CSSOM (CSP-safe, no inline <style>);
     prevents gesturestart/change/end and multi-touch/scaled touchmove.
   - Desktop: prevents Ctrl/Cmd + wheel (including trackpad pinch) and
     Ctrl/Cmd + +/-/0 keyboard zoom shortcuts.
   ========================================================================== */
(function (root) {
  'use strict';

  var ZOOM_KEYS = { '+': true, '=': true, '-': true, '_': true, '0': true };
  var ZOOM_CODES = {
    Equal: true,
    Minus: true,
    NumpadAdd: true,
    NumpadSubtract: true,
    Digit0: true,
    Numpad0: true
  };

  function ensureViewportContent(content) {
    var parts = String(content || '')
      .split(',')
      .map(function (p) { return p.trim(); })
      .filter(Boolean);

    var hasMaxScale = false;
    var hasUserScalable = false;
    var next = parts.map(function (part) {
      if (/^maximum-scale\s*=/i.test(part)) {
        hasMaxScale = true;
        return 'maximum-scale=1.0';
      }
      if (/^user-scalable\s*=/i.test(part)) {
        hasUserScalable = true;
        return 'user-scalable=no';
      }
      return part;
    });

    if (!hasMaxScale) next.push('maximum-scale=1.0');
    if (!hasUserScalable) next.push('user-scalable=no');
    return next.join(', ');
  }

  function applyTouchAction(el) {
    if (!el || !el.style) return;
    if (el.style.touchAction === 'none') return;
    el.style.touchAction = 'pan-x pan-y';
  }

  function installNoZoom(win, doc) {
    if (!win || !doc) return false;
    if (win.__carnsiNoZoomInstalled) return false;
    win.__carnsiNoZoomInstalled = true;

    // 1. Viewport meta safeguard
    if (typeof doc.querySelector === 'function') {
      var meta = doc.querySelector('meta[name="viewport"]');
      if (meta && typeof meta.getAttribute === 'function' && typeof meta.setAttribute === 'function') {
        var current = meta.getAttribute('content') || 'width=device-width, initial-scale=1.0';
        var updated = ensureViewportContent(current);
        if (updated !== current) {
          meta.setAttribute('content', updated);
        }
      }
    }

    // 2. CSSOM touch-action (CSP-safe: no inline <style> injection)
    applyTouchAction(doc.documentElement);
    if (doc.body) {
      applyTouchAction(doc.body);
    } else if (typeof doc.addEventListener === 'function') {
      doc.addEventListener('DOMContentLoaded', function () {
        applyTouchAction(doc.body);
      });
    }

    // 3. Mobile pinch-zoom listeners on document
    if (typeof doc.addEventListener === 'function') {
      var preventGesture = function (e) {
        if (e && typeof e.preventDefault === 'function') {
          e.preventDefault();
        }
      };
      doc.addEventListener('gesturestart', preventGesture, { passive: false });
      doc.addEventListener('gesturechange', preventGesture, { passive: false });
      doc.addEventListener('gestureend', preventGesture, { passive: false });

      doc.addEventListener('touchmove', function (e) {
        if (!e) return;
        var multiTouch = e.touches && e.touches.length > 1;
        var scaled = typeof e.scale === 'number' && e.scale !== 1;
        if (multiTouch || scaled) {
          if (typeof e.preventDefault === 'function') {
            e.preventDefault();
          }
        }
      }, { passive: false });
    }

    // 4. Desktop zoom listeners on window (bubble phase so child handlers run first)
    if (typeof win.addEventListener === 'function') {
      win.addEventListener('wheel', function (e) {
        if (e && (e.ctrlKey || e.metaKey)) {
          if (typeof e.preventDefault === 'function') {
            e.preventDefault();
          }
        }
      }, { passive: false });

      win.addEventListener('keydown', function (e) {
        if (!e || !(e.ctrlKey || e.metaKey) || e.altKey) return;
        if (ZOOM_KEYS[e.key] || ZOOM_CODES[e.code]) {
          if (typeof e.preventDefault === 'function') {
            e.preventDefault();
          }
        }
      });
    }

    return true;
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      installNoZoom: installNoZoom,
      ensureViewportContent: ensureViewportContent
    };
  }

  if (root && root.document) {
    installNoZoom(root, root.document);
  }
})(typeof window !== 'undefined' ? window : null);
