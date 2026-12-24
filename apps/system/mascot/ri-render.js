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
   * Draw a subtle animated hexagon halo & pulsing vertices around Ri's head,
   * echoing the geometric hexagon animation on the site.
   */
  function drawHexAura(ctx, x, y, scale, phase) {
    if (!ctx || !sprites) return;
    var s = Math.max(1, Math.round(scale || getScale()));
    var cx = Math.round(x + (sprites.WIDTH * s) / 2);
    var cy = Math.round(y + 6.5 * s);
    var pulse = 1 + 0.08 * Math.sin(phase * 3.2);
    var rad = 9.5 * s * pulse;

    ctx.save();
    ctx.strokeStyle = 'rgba(138, 92, 196, ' + (0.28 + 0.16 * Math.sin(phase * 2.4)).toFixed(2) + ')';
    ctx.lineWidth = Math.max(1, Math.floor(s * 0.5));
    ctx.beginPath();
    for (var i = 0; i < 6; i++) {
      var ang = (Math.PI / 3) * i + Math.sin(phase * 0.8) * 0.06;
      var px = cx + Math.cos(ang) * rad;
      var py = cy + Math.sin(ang) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();

    // Glowing corner pixels traveling around the hexagon
    var activeV = Math.floor((phase * 2.5) % 6);
    for (var v = 0; v < 6; v++) {
      var va = (Math.PI / 3) * v + Math.sin(phase * 0.8) * 0.06;
      var vx = Math.round(cx + Math.cos(va) * rad);
      var vy = Math.round(cy + Math.sin(va) * rad);
      ctx.fillStyle = (v === activeV) ? 'rgba(210, 180, 255, 0.9)' : 'rgba(138, 92, 196, 0.55)';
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
    drawHold: drawHold,
    drawHexAura: drawHexAura,
    startLoop: startLoop,
    stopLoop: stopLoop
  });
})(typeof window !== 'undefined' ? window : globalThis);
