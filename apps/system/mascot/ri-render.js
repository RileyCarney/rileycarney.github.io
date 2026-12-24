/* ==========================================================================
   apps/system/mascot/ri-render.js
   Canvas renderer + shared rAF loop + reduced-motion helper for "Ri".
   Draws palette-indexed sprites at integer scales with crisp pixelated edges.
   ========================================================================== */
(function (root) {
  'use strict';

  var sprites = root.RCRiSprites;

  function prefersReducedMotion() {
    try {
      return Boolean(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (_e) {
      return false;
    }
  }

  function isMobileViewport() {
    return (root.innerWidth || 1024) <= 640;
  }

  function getScale() {
    return isMobileViewport() ? 2 : 3;
  }

  function drawFrame(ctx, frameRows, x, y, scale, flipX, alpha) {
    if (!ctx || !frameRows || !sprites) return;
    var palette = sprites.PALETTE;
    var s = Math.max(1, Math.round(scale || getScale()));
    var w = sprites.WIDTH;
    var h = frameRows.length;

    ctx.save();
    if (typeof alpha === 'number') ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    if (flipX) {
      ctx.translate(Math.round(x + w * s), Math.round(y));
      ctx.scale(-1, 1);
    } else {
      ctx.translate(Math.round(x), Math.round(y));
    }

    for (var row = 0; row < h; row++) {
      var line = frameRows[row];
      for (var col = 0; col < line.length; col++) {
        var ch = line.charAt(col);
        var color = palette[ch];
        if (!color) continue;
        ctx.fillStyle = color;
        ctx.fillRect(col * s, row * s, s, s);
      }
    }
    ctx.restore();
  }

  function drawHold(ctx, hold, scale) {
    if (!ctx || !hold || !sprites) return;
    var s = Math.max(1, Math.round(scale || getScale()));
    var alpha = typeof hold.alpha === 'number' ? hold.alpha : 1;
    if (alpha <= 0.01) return;
    var colors = sprites.ROCK_PALETTE;
    var x = Math.round(hold.x);
    var y = Math.round(hold.y);
    var r = Math.max(2, Math.round(hold.size || 3)) * s;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = colors[2];
    ctx.fillRect(x - r, y - Math.floor(r * 0.5), r * 2, r);
    ctx.fillStyle = colors[0];
    ctx.fillRect(x - r + s, y - Math.floor(r * 0.5), r * 2 - s * 2, r - s);
    ctx.fillStyle = colors[1];
    ctx.fillRect(x - r + s, y - Math.floor(r * 0.5), r - s, s);
    ctx.restore();
  }

  /* Shared animation loop: only runs when at least one subscriber is active. */
  var _rafId = 0;
  var _lastTs = 0;
  var _subscribers = new Set();

  function tick(ts) {
    _rafId = 0;
    if (document.hidden || _subscribers.size === 0) {
      _lastTs = 0;
      return;
    }
    var dt = _lastTs ? Math.min(0.1, (ts - _lastTs) / 1000) : 0.016;
    _lastTs = ts;
    _subscribers.forEach(function (fn) {
      try { fn(dt, ts); } catch (_e) { /* keep loop alive */ }
    });
    if (_subscribers.size > 0 && !document.hidden) {
      _rafId = root.requestAnimationFrame(tick);
    }
  }

  function startLoop(fn) {
    if (typeof fn === 'function') _subscribers.add(fn);
    if (!_rafId && !document.hidden && _subscribers.size > 0) {
      _lastTs = 0;
      _rafId = root.requestAnimationFrame(tick);
    }
  }

  function stopLoop(fn) {
    if (typeof fn === 'function') _subscribers.delete(fn);
    if (_subscribers.size === 0 && _rafId) {
      root.cancelAnimationFrame(_rafId);
      _rafId = 0;
      _lastTs = 0;
    }
  }

  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        if (_rafId) {
          root.cancelAnimationFrame(_rafId);
          _rafId = 0;
        }
        _lastTs = 0;
      } else if (_subscribers.size > 0 && !_rafId) {
        _rafId = root.requestAnimationFrame(tick);
      }
    });
  }

  root.RCRiRender = Object.freeze({
    prefersReducedMotion: prefersReducedMotion,
    isMobileViewport: isMobileViewport,
    getScale: getScale,
    drawFrame: drawFrame,
    drawHold: drawHold,
    startLoop: startLoop,
    stopLoop: stopLoop
  });
})(typeof window !== 'undefined' ? window : globalThis);
