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

  /**
   * Draw Ri with fake-3D wall depth (shadow + perspective scale),
   * pseudo-3D horizontal turn foreshortening, and pendulum swing rotation.
   */
  function drawFrame3D(ctx, frameRows, x, y, scale, opts) {
    if (!ctx || !frameRows || !sprites) return;
    var o = opts || {};
    var palette = sprites.PALETTE;
    var s = Math.max(1, Math.round(scale || getScale()));
    var w = sprites.WIDTH;
    var h = frameRows.length;
    var depth = Math.max(0, Math.min(1, Number(o.depth) || 0)); // 0 = hugging wall, 1 = leaning/dyno out
    var turnScaleX = typeof o.turnScaleX === 'number' ? Math.max(0.18, Math.min(1, Math.abs(o.turnScaleX))) : 1;
    var swingAngle = Number(o.swingAngle) || 0;
    var flipX = Boolean(o.flipX);
    var pScale = 1 + depth * 0.16;

    // Anchor pivot near the upper hands / shoulders when swinging
    var cx = Math.round(x + (w * s) / 2);
    var pivotY = Math.round(y + (h * s) * 0.18);
    var drawW = w * s;
    var drawH = h * s;

    // 1. Cast drop shadow on the wall behind Ri
    var shOffX = Math.round(5 + depth * 18);
    var shOffY = Math.round(5 + depth * 22);
    var shAlpha = 0.28 - depth * 0.12;
    ctx.save();
    ctx.translate(cx + shOffX, pivotY + shOffY);
    ctx.rotate(swingAngle * 0.9);
    ctx.scale((flipX ? -1 : 1) * turnScaleX * (1 + depth * 0.08), 1 + depth * 0.08);
    ctx.translate(-drawW / 2, -drawH * 0.18);
    ctx.fillStyle = 'rgba(18, 12, 30, ' + shAlpha.toFixed(2) + ')';
    for (var sr = 0; sr < h; sr += 2) {
      var sline = frameRows[sr];
      for (var sc = 0; sc < w; sc++) {
        if (sline.charAt(sc) === '.') continue;
        ctx.fillRect(sc * s, sr * s, s, s * 2);
      }
    }
    ctx.restore();

    // 2. Main pixel figure with fake-3D scale, turn foreshortening, and swing rotation
    ctx.save();
    ctx.translate(cx, pivotY);
    ctx.rotate(swingAngle);
    ctx.scale((flipX ? -1 : 1) * turnScaleX * pScale, pScale);
    ctx.translate(-drawW / 2, -drawH * 0.18);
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

  /* Pixel-art bouldering hold silhouettes (each row uses:
     'b' = base colour, 'h' = highlight, 's' = shadow, 'o' = bolt hole, '.' = empty). */
  var HOLD_SHAPES = {
    jug: [
      '...hhhhh...',
      '..hbbbbbh..',
      '.hbbobbbbs.',
      '.bbbbbbbbs.',
      '..ssbbsss..',
      '...sssss...'
    ],
    crimp: [
      '..hhhhhhh..',
      '.hbbobbbbs.',
      '..sssssss..'
    ],
    sloper: [
      '...hhhhh...',
      '..hhhhbbh..',
      '.hbbbbbbbs.',
      '.hbbbobbbb.',
      'bbbbbbbbsss',
      '.sssssssss.'
    ],
    pinch: [
      '..hhh..',
      '.hbbbs.',
      '.hbobs.',
      '.hbbbs.',
      '.hbbbs.',
      '..sss..'
    ],
    pocket: [
      '..hhhhhh..',
      '.hbbbbbbh.',
      '.hbsoobsb.',
      '.hbbbbbbs.',
      '..ssssss..'
    ],
    volume: [
      '.....h.....',
      '....hhh....',
      '...hbbbs...',
      '..hbbobbs..',
      '.hbbbbbbs..',
      'hbbbbbbbss.',
      '.ssssssss..'
    ]
  };

  function drawHold(ctx, hold, scale) {
    if (!ctx || !hold) return;
    var s = Math.max(2, Math.round(scale || getScale()));
    var alpha = typeof hold.alpha === 'number' ? hold.alpha : 1;
    if (alpha <= 0.01) return;

    var climbMod = root.RCRiClimb;
    var colorList = (climbMod && climbMod.HOLD_COLORS) || [
      { base: '#e04f5f', hi: '#ff8a96', sh: '#9b2335' }
    ];
    var c = colorList[Math.abs(hold.colorIdx || 0) % colorList.length];
    var shape = HOLD_SHAPES[hold.type] || HOLD_SHAPES.jug;
    var w = shape[0].length;
    var h = shape.length;
    var ox = Math.round(hold.x - (w * s) / 2);
    var oy = Math.round(hold.y - (h * s) / 2);

    ctx.save();
    ctx.globalAlpha = alpha;
    if (hold.flip) {
      ctx.translate(ox + w * s, oy);
      ctx.scale(-1, 1);
      ox = 0;
      oy = 0;
    }

    // Subtle wall contact shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
    for (var r0 = 0; r0 < h; r0++) {
      var line0 = shape[r0];
      for (var c0 = 0; c0 < w; c0++) {
        if (line0.charAt(c0) !== '.') {
          ctx.fillRect(ox + c0 * s + Math.max(1, Math.floor(s * 0.5)), oy + r0 * s + Math.max(1, Math.floor(s * 0.6)), s, s);
        }
      }
    }

    for (var row = 0; row < h; row++) {
      var line = shape[row];
      for (var col = 0; col < w; col++) {
        var ch = line.charAt(col);
        if (ch === '.') continue;
        if (ch === 'h') ctx.fillStyle = c.hi;
        else if (ch === 's') ctx.fillStyle = c.sh;
        else if (ch === 'o') ctx.fillStyle = '#1f1b29';
        else ctx.fillStyle = c.base;
        ctx.fillRect(ox + col * s, oy + row * s, s, s);
      }
    }
    ctx.restore();
  }

  /**
   * Subtle traveling pixel sparkles around the filled hexagon head
   * (no hollow stroked outline — the pixel head itself is the filled hexagon).
   */
  function drawHexAura(ctx, x, y, scale, phase) {
    if (!ctx || !sprites) return;
    var s = Math.max(1, Math.round(scale || getScale()));
    var cx = Math.round(x + (sprites.WIDTH * s) / 2);
    var cy = Math.round(y + 6.5 * s);
    var rad = 10.5 * s + Math.sin(phase * 3.0) * (s * 0.5);

    ctx.save();
    var activeV = Math.floor((phase * 2.8) % 6);
    for (var v = 0; v < 6; v++) {
      var va = (Math.PI / 3) * v;
      var vx = Math.round(cx + Math.cos(va) * rad);
      var vy = Math.round(cy + Math.sin(va) * rad);
      ctx.fillStyle = (v === activeV)
        ? 'rgba(210, 180, 255, 0.9)'
        : 'rgba(138, 92, 196, 0.45)';
      var dot = (v === activeV) ? s : Math.max(1, Math.floor(s * 0.7));
      ctx.fillRect(vx - Math.floor(dot / 2), vy - Math.floor(dot / 2), dot, dot);
    }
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
    drawFrame3D: drawFrame3D,
    drawHold: drawHold,
    drawHexAura: drawHexAura,
    startLoop: startLoop,
    stopLoop: stopLoop
  });
})(typeof window !== 'undefined' ? window : globalThis);
