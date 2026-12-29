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

  var _spriteCache = typeof WeakMap === 'function' ? new WeakMap() : null;
  var _shadowCache = typeof WeakMap === 'function' ? new WeakMap() : null;

  function canUseOffscreenCanvas() {
    return Boolean(typeof document !== 'undefined' && typeof document.createElement === 'function' && _spriteCache);
  }

  function getSpriteCanvas(frameRows, scale) {
    if (!canUseOffscreenCanvas() || !frameRows || typeof frameRows !== 'object' || !sprites) return null;
    var scaleMap = _spriteCache.get(frameRows);
    if (!scaleMap) {
      scaleMap = new Map();
      _spriteCache.set(frameRows, scaleMap);
    }
    if (scaleMap.has(scale)) return scaleMap.get(scale);

    var w = sprites.WIDTH;
    var h = frameRows.length;
    var canvas = document.createElement('canvas');
    canvas.width = w * scale;
    canvas.height = h * scale;
    var octx = canvas.getContext && canvas.getContext('2d');
    if (!octx) return null;

    var palette = sprites.PALETTE;
    for (var row = 0; row < h; row++) {
      var line = frameRows[row];
      for (var col = 0; col < line.length; col++) {
        var color = palette[line.charAt(col)];
        if (!color) continue;
        octx.fillStyle = color;
        octx.fillRect(col * scale, row * scale, scale, scale);
      }
    }
    scaleMap.set(scale, canvas);
    return canvas;
  }

  function getShadowCanvas(frameRows, scale) {
    if (!canUseOffscreenCanvas() || !frameRows || typeof frameRows !== 'object' || !sprites) return null;
    var scaleMap = _shadowCache.get(frameRows);
    if (!scaleMap) {
      scaleMap = new Map();
      _shadowCache.set(frameRows, scaleMap);
    }
    if (scaleMap.has(scale)) return scaleMap.get(scale);

    var w = sprites.WIDTH;
    var h = frameRows.length;
    var canvas = document.createElement('canvas');
    canvas.width = w * scale;
    canvas.height = h * scale;
    var octx = canvas.getContext && canvas.getContext('2d');
    if (!octx) return null;

    octx.fillStyle = 'rgb(18, 12, 30)';
    for (var sr = 0; sr < h; sr += 2) {
      var sline = frameRows[sr];
      for (var sc = 0; sc < w; sc++) {
        if (sline.charAt(sc) === '.') continue;
        octx.fillRect(sc * scale, sr * scale, scale, scale * 2);
      }
    }
    scaleMap.set(scale, canvas);
    return canvas;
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
    var shadowCanvas = typeof ctx.drawImage === 'function' ? getShadowCanvas(frameRows, s) : null;
    ctx.save();
    ctx.translate(cx + shOffX, pivotY + shOffY);
    ctx.rotate(swingAngle * 0.9);
    ctx.scale((flipX ? -1 : 1) * turnScaleX * (1 + depth * 0.08), 1 + depth * 0.08);
    ctx.translate(-drawW / 2, -drawH * 0.18);
    if (shadowCanvas) {
      ctx.globalAlpha = (typeof ctx.globalAlpha === 'number' ? ctx.globalAlpha : 1) * shAlpha;
      ctx.drawImage(shadowCanvas, 0, 0);
    } else {
      ctx.fillStyle = 'rgba(18, 12, 30, ' + shAlpha.toFixed(2) + ')';
      for (var sr = 0; sr < h; sr += 2) {
        var sline = frameRows[sr];
        for (var sc = 0; sc < w; sc++) {
          if (sline.charAt(sc) === '.') continue;
          ctx.fillRect(sc * s, sr * s, s, s * 2);
        }
      }
    }
    ctx.restore();

    // 2. Main pixel figure with fake-3D scale, turn foreshortening, and swing rotation
    var spriteCanvas = typeof ctx.drawImage === 'function' ? getSpriteCanvas(frameRows, s) : null;
    ctx.save();
    ctx.translate(cx, pivotY);
    ctx.rotate(swingAngle);
    ctx.scale((flipX ? -1 : 1) * turnScaleX * pScale, pScale);
    ctx.translate(-drawW / 2, -drawH * 0.18);
    if (spriteCanvas) {
      ctx.drawImage(spriteCanvas, 0, 0);
    } else {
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
    }
    ctx.restore();
  }

  var SPINNER_RECTS = [
    { x: 7, y: 1, w: 2, h: 3, accent: true, alpha: 1 },
    { x: 11, y: 3, w: 2, h: 2, accent: false, alpha: 0.85 },
    { x: 12, y: 7, w: 3, h: 2, accent: false, alpha: 0.7 },
    { x: 11, y: 11, w: 2, h: 2, accent: false, alpha: 0.55 },
    { x: 7, y: 12, w: 2, h: 3, accent: false, alpha: 0.4 },
    { x: 3, y: 11, w: 2, h: 2, accent: false, alpha: 0.28 },
    { x: 1, y: 7, w: 3, h: 2, accent: false, alpha: 0.2 },
    { x: 3, y: 3, w: 2, h: 2, accent: false, alpha: 0.12 }
  ];

  function getSpinnerColors() {
    var accent = '#6b3fa0';
    var text = '#15151c';
    try {
      if (typeof getComputedStyle === 'function' && document && document.documentElement) {
        var cs = getComputedStyle(document.documentElement);
        var a = (cs.getPropertyValue('--d-accent') || '').trim();
        var t = (cs.getPropertyValue('--d-text') || '').trim();
        if (a) accent = a;
        if (t) text = t;
      }
    } catch (_e) { /* ignore */ }
    return { accent: accent, text: text };
  }

  /**
   * Draw the 8-step pixel loading spinner centered at (cx, cy), matching
   * .apps-loading-spinner (16x16 viewBox, 0.8s per revolution).
   */
  function drawLoadingSpinnerHead(ctx, cx, cy, size, phase) {
    if (!ctx) return;
    var unit = Math.max(1, size / 16);
    var colors = getSpinnerColors();
    var step = prefersReducedMotion() ? 0 : Math.floor((((phase || 0) % 0.8) + 0.8) % 0.8 / 0.1);
    ctx.save();
    ctx.translate(Math.round(cx), Math.round(cy));
    ctx.rotate(step * (Math.PI / 4));
    for (var i = 0; i < SPINNER_RECTS.length; i++) {
      var r = SPINNER_RECTS[i];
      ctx.globalAlpha = r.alpha;
      ctx.fillStyle = r.accent ? colors.accent : colors.text;
      ctx.fillRect(
        Math.round((r.x - 8) * unit),
        Math.round((r.y - 8) * unit),
        Math.max(1, Math.round(r.w * unit)),
        Math.max(1, Math.round(r.h * unit))
      );
    }
    ctx.restore();
  }

  /**
   * Draw an articulated pixel ragdoll version of Ri while dragged/tossed.
   * Each limb swings independently around its shoulder/hip joint using the
   * caller's pendulum angles (head/torso, left/right arm, left/right leg).
   */
  function drawRagdoll(ctx, x, y, scale, pose) {
    if (!ctx || !sprites) return;
    var s = Math.max(2, Math.round(scale || getScale()));
    var p = pose || {};
    var bodyAngle = Number(p.bodyAngle) || 0;
    var lArmA = Number(p.lArmAngle) || 0;
    var rArmA = Number(p.rArmAngle) || 0;
    var lLegA = Number(p.lLegAngle) || 0;
    var rLegA = Number(p.rLegAngle) || 0;

    function drawLimb(jx, jy, angle, len, width, sleeveColor, tipColor) {
      ctx.save();
      ctx.translate(jx, jy);
      ctx.rotate(angle);
      ctx.fillStyle = sleeveColor;
      ctx.fillRect(-Math.round((width * s) / 2), 0, width * s, len * s);
      // Tip (white glove or shoe)
      ctx.fillStyle = tipColor;
      ctx.fillRect(-Math.round((width * s) / 2), (len - 2) * s, width * s, 2 * s);
      ctx.restore();
    }

    // Grab point is roughly upper torso / neck center
    var cx = Math.round(x + (sprites.WIDTH * s) / 2);
    var neckY = Math.round(y + 11 * s);

    ctx.save();
    ctx.translate(cx, neckY);
    ctx.rotate(bodyAngle);

    // Legs (attached at hip y = 10*s)
    drawLimb(-3 * s, 10 * s, lLegA, 9, 3, '#15151c', '#0e0e14');
    drawLimb(3 * s, 10 * s, rLegA, 9, 3, '#15151c', '#0e0e14');

    // Arms (attached at shoulders y = 2*s)
    drawLimb(-5 * s, 2 * s, lArmA, 9, 3, '#15151c', '#f4f4f8');
    drawLimb(5 * s, 2 * s, rArmA, 9, 3, '#15151c', '#f4f4f8');

    // Tuxedo torso
    ctx.fillStyle = '#15151c';
    ctx.fillRect(-5 * s, 1 * s, 10 * s, 10 * s);
    // Lapel highlight
    ctx.fillStyle = '#343444';
    ctx.fillRect(-3 * s, 1 * s, 6 * s, 3 * s);
    // White shirt V
    ctx.fillStyle = '#f4f4f8';
    ctx.fillRect(-2 * s, 1 * s, 4 * s, 4 * s);
    ctx.fillRect(-1 * s, 5 * s, 2 * s, 2 * s);
    // Red bowtie
    ctx.fillStyle = '#c0392b';
    ctx.fillRect(-2 * s, 1 * s, 4 * s, 2 * s);
    ctx.fillStyle = '#922b21';
    ctx.fillRect(-1 * s, 2 * s, 2 * s, 1 * s);

    if (p.spinnerHead) {
      drawLoadingSpinnerHead(ctx, 0, -4.5 * s, 13 * s, p.spinnerPhase || 0);
    } else {
      // Filled flat-top purple hexagon head (using HEAD_SURPRISED)
      var headRows = sprites.ANIMATIONS.slip && sprites.ANIMATIONS.slip[0]
        ? sprites.ANIMATIONS.slip[0].slice(0, 12)
        : sprites.ANIMATIONS.idle[0].slice(0, 12);
      var pal = sprites.PALETTE;
      var hx = -Math.round((sprites.WIDTH * s) / 2);
      var hy = -11 * s;
      for (var hr = 0; hr < headRows.length; hr++) {
        var line = headRows[hr];
        for (var hc = 0; hc < line.length; hc++) {
          var col = pal[line.charAt(hc)];
          if (!col) continue;
          ctx.fillStyle = col;
          ctx.fillRect(hx + hc * s, hy + hr * s, s, s);
        }
      }
    }

    ctx.restore();
  }

  /**
   * Draw Ri sitting on the top edge of the Sign In window with legs dangling
   * and swinging back and forth. When the window is dragged, `phys` raises
   * both arms up and drives arms + legs with spring-damped inertia physics.
   */
  function drawSittingMascot(ctx, frameRows, x, y, scale, swingPhase, phys) {
    if (!ctx || !frameRows || !sprites) return;
    var s = Math.max(2, Math.round(scale || getScale()));
    var pal = sprites.PALETTE;
    var cx = Math.round(x + (sprites.WIDTH * s) / 2);
    var p = phys || {};
    var armsUp = Math.max(0, Math.min(1, Number(p.armsUp) || 0));
    var bodyTilt = Number(p.bodyTilt) || 0;
    var lLegOff = Number(p.lLegAngle) || 0;
    var rLegOff = Number(p.rLegAngle) || 0;
    var lArmA = Number(p.lArmAngle) || 0;
    var rArmA = Number(p.rArmAngle) || 0;

    // Dangling swinging legs hanging over the window border
    function drawSwingLeg(jx, jy, angle) {
      ctx.save();
      ctx.translate(jx, jy);
      ctx.rotate(angle);
      ctx.fillStyle = '#15151c';
      ctx.fillRect(-Math.round(1.5 * s), 0, 3 * s, 7 * s);
      // Shoe
      ctx.fillStyle = '#0e0e14';
      ctx.fillRect(-Math.round(1.5 * s), 6 * s, 3.5 * s, 2 * s);
      ctx.restore();
    }

    var legSwing = Math.sin(swingPhase * 3.1) * 0.36;
    drawSwingLeg(cx - 2.6 * s, y + 21 * s, legSwing + lLegOff);
    drawSwingLeg(cx + 2.6 * s, y + 21 * s, -legSwing + rLegOff);

    ctx.save();
    ctx.translate(cx, y + 20 * s);
    ctx.rotate(bodyTilt);
    ctx.translate(-cx, -(y + 20 * s));

    // When window is being dragged, draw physics-driven raised arms behind/beside head
    if (armsUp > 0.05) {
      var drawRaisedArm = function (jx, jy, angle) {
        ctx.save();
        ctx.translate(jx, jy);
        ctx.rotate(angle);
        ctx.fillStyle = '#15151c';
        ctx.fillRect(-Math.round(1.3 * s), -7 * s, Math.round(2.6 * s), 7 * s);
        ctx.fillStyle = '#f4f4f8';
        ctx.fillRect(-Math.round(1.3 * s), -9 * s, Math.round(2.6 * s), 2 * s);
        ctx.restore();
      };
      drawRaisedArm(cx - 5.2 * s, y + 15 * s, -0.35 + lArmA);
      drawRaisedArm(cx + 5.2 * s, y + 15 * s, 0.35 + rArmA);
    }

    // Upper body & expressive head (rows 0..21 of sprite, sitting cleanly on ledge)
    for (var row = 0; row < Math.min(22, frameRows.length); row++) {
      var line = frameRows[row];
      for (var col = 0; col < line.length; col++) {
        var color = pal[line.charAt(col)];
        if (!color) continue;
        ctx.fillStyle = color;
        ctx.fillRect(Math.round(x + col * s), Math.round(y + row * s), s, s);
      }
    }

    // Resting gloved hands on the ledge when not being dragged
    if (armsUp <= 0.05) {
      ctx.fillStyle = '#f4f4f8';
      ctx.fillRect(Math.round(cx - 6.5 * s), Math.round(y + 20 * s), 2.5 * s, 2 * s);
      ctx.fillRect(Math.round(cx + 4 * s), Math.round(y + 20 * s), 2.5 * s, 2 * s);
    }

    ctx.restore();
  }

  /**
   * Draw Ri perched on top of a focused window's title bar with both tuxedo arms
   * placed wide at his outer shoulders, proportioned naturally to his body, and
   * draped neatly over the top of the window bar. When the window is dragged, the
   * hanging forearms & gloved hands sway freely as a dead-hang pendulum.
   */
  function drawWindowPerchMascot(ctx, frameRows, x, y, scale, opts) {
    if (!ctx || !frameRows || !sprites) return;
    var o = opts || {};
    var pal = sprites.PALETTE;
    var s = Math.max(1, Math.round(scale || getScale()));
    var w = sprites.WIDTH;
    var cx = x + (w * s) / 2;
    var titlebarTop = typeof o.titlebarTop === 'number' ? o.titlebarTop : (y + 19 * s);
    var bodyTilt = Number(o.bodyTilt) || 0;
    var lArmAngle = Number(o.lArmAngle) || 0;
    var rArmAngle = Number(o.rArmAngle) || 0;
    var dragging = Boolean(o.dragging);

    var upperRows = Math.min(19, frameRows.length);
    var shoulderY = y + 15.0 * s;
    var shoulderH = Math.round(2.2 * s);
    var lArmX = x + 4.2 * s;
    var rArmX = x + 18.8 * s;

    // 1. Upper body & head resting cleanly on top of the title bar (subtle tilt on drag)
    // Skip static outer arm columns (rows 16..18, col < 6 || col > 16) so no double-shoulders appear.
    ctx.save();
    ctx.translate(cx, titlebarTop);
    ctx.rotate(bodyTilt);
    ctx.translate(-cx, -titlebarTop);
    for (var row = 0; row < upperRows; row++) {
      var line = frameRows[row];
      for (var col = 0; col < line.length; col++) {
        if (row >= 16 && (col < 6 || col > 16)) continue;
        var color = pal[line.charAt(col)];
        if (!color) continue;
        ctx.fillStyle = color;
        ctx.fillRect(Math.round(x + col * s), Math.round(y + row * s), s, s);
      }
    }

    // Seamless shoulder caps connecting tuxedo torso edges (col 6 / col 16) out to wide arms
    var sleeveW = Math.round(2.4 * s);
    var lCapX = Math.round(lArmX - sleeveW / 2);
    var rCapRight = Math.round(rArmX + sleeveW / 2);
    ctx.fillStyle = '#15151c';
    ctx.fillRect(lCapX, Math.round(shoulderY), Math.round(x + 6 * s) - lCapX + Math.round(0.5 * s), shoulderH);
    ctx.fillRect(Math.round(x + 16 * s) - Math.round(0.5 * s), Math.round(shoulderY), rCapRight - Math.round(x + 16 * s) + Math.round(0.5 * s), shoulderH);
    ctx.fillStyle = '#343444';
    ctx.fillRect(lCapX, Math.round(shoulderY), Math.round(x + 6 * s) - lCapX, Math.max(1, Math.round(0.6 * s)));
    ctx.fillRect(Math.round(x + 16 * s), Math.round(shoulderY), rCapRight - Math.round(x + 16 * s), Math.max(1, Math.round(0.6 * s)));
    ctx.restore();

    // 2. Proportional upper sleeves from shoulder down to the top edge of the window bar
    function drawUpperSleeve(ax, side) {
      var drawX = Math.round(ax - sleeveW / 2);
      var drawY = Math.round(shoulderY + 0.5 * s);
      var drawH = Math.max(s, Math.round(titlebarTop - drawY + 0.6 * s));
      ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
      ctx.fillRect(drawX + (side < 0 ? -1 : 1), drawY + 1, sleeveW, drawH);
      ctx.fillStyle = '#15151c';
      ctx.fillRect(drawX, drawY, sleeveW, drawH);
      ctx.fillStyle = '#343444';
      ctx.fillRect(drawX + (side < 0 ? 0 : sleeveW - Math.max(1, Math.round(0.6 * s))), drawY, Math.max(1, Math.round(0.6 * s)), drawH);
    }

    drawUpperSleeve(lArmX, -1);
    drawUpperSleeve(rArmX, 1);

    // 3. Short proportional forearms & white-gloved hands draped over the top of the window bar
    var cuffLen = Math.round((dragging ? 3.2 : 2.4) * s);
    var cuffW = Math.round(2.4 * s);
    var gloveW = Math.round(2.8 * s);
    var gloveH = Math.round(2.4 * s);

    function drawHangingHand(px, py, angle) {
      ctx.save();
      ctx.translate(Math.round(px), Math.round(py));
      ctx.rotate(angle);

      // Subtle shadow behind hanging forearm & glove
      ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
      ctx.fillRect(Math.round(-cuffW / 2) + 1, 1, cuffW, cuffLen);
      ctx.fillRect(Math.round(-gloveW / 2) + 1, cuffLen, gloveW, gloveH);

      // Short tuxedo cuff hanging over the top edge of the window bar
      ctx.fillStyle = '#15151c';
      ctx.fillRect(Math.round(-cuffW / 2), 0, cuffW, cuffLen);
      ctx.fillStyle = '#343444';
      ctx.fillRect(Math.round(-cuffW / 2), 0, Math.max(1, Math.round(0.6 * s)), cuffLen);

      // White gloved hand
      var gx = Math.round(-gloveW / 2);
      var gy = cuffLen - Math.max(1, Math.round(0.4 * s));
      ctx.fillStyle = '#15151c';
      ctx.fillRect(gx - 1, gy - 1, gloveW + 2, gloveH + 2);
      ctx.fillStyle = '#f4f4f8';
      ctx.fillRect(gx, gy, gloveW, gloveH);
      // Finger seam ticks
      ctx.fillStyle = '#d0d0dc';
      ctx.fillRect(gx + Math.round(gloveW * 0.35), gy + Math.round(gloveH * 0.55), 1, Math.max(1, Math.round(gloveH * 0.35)));
      ctx.fillRect(gx + Math.round(gloveW * 0.68), gy + Math.round(gloveH * 0.55), 1, Math.max(1, Math.round(gloveH * 0.35)));

      ctx.restore();
    }

    drawHangingHand(lArmX, titlebarTop, lArmAngle);
    drawHangingHand(rArmX, titlebarTop, rArmAngle);
  }

  function drawFrame(ctx, frameRows, x, y, scale, flipX, alpha, opts) {
    if (!ctx || !frameRows || !sprites) return;
    var palette = sprites.PALETTE;
    var s = Math.max(1, Math.round(scale || getScale()));
    var w = sprites.WIDTH;
    var h = frameRows.length;
    var startRow = (opts && typeof opts.startRow === 'number') ? opts.startRow : 0;
    var spriteCanvas = typeof ctx.drawImage === 'function' ? getSpriteCanvas(frameRows, s) : null;

    ctx.save();
    if (typeof alpha === 'number') ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    if (flipX) {
      ctx.translate(Math.round(x + w * s), Math.round(y));
      ctx.scale(-1, 1);
    } else {
      ctx.translate(Math.round(x), Math.round(y));
    }

    if (spriteCanvas) {
      if (startRow <= 0) {
        ctx.drawImage(spriteCanvas, 0, 0);
      } else if (startRow < h) {
        var sy = startRow * s;
        var sh = (h - startRow) * s;
        ctx.drawImage(spriteCanvas, 0, sy, w * s, sh, 0, sy, w * s, sh);
      }
    } else {
      for (var row = startRow; row < h; row++) {
        var line = frameRows[row];
        for (var col = 0; col < line.length; col++) {
          var ch = line.charAt(col);
          var color = palette[ch];
          if (!color) continue;
          ctx.fillStyle = color;
          ctx.fillRect(col * s, row * s, s, s);
        }
      }
    }
    ctx.restore();
    if (opts && opts.spinnerHead) {
      drawLoadingSpinnerHead(ctx, x + (w * s) / 2, y + 6.5 * s, 13 * s, opts.spinnerPhase || 0);
    }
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
   * Draw an animated hexagon outline hugging the filled flat-top hexagon head
   * so the head smoothly morphs/pulses between filled pixel-art and a crisp
   * geometric hexagon outline matching the site's aesthetic.
   */
  function drawHexAura(ctx, x, y, scale, phase) {
    if (!ctx || !sprites) return;
    var s = Math.max(1, Math.round(scale || getScale()));
    var cx = Math.round(x + (sprites.WIDTH * s) / 2);
    var cy = Math.round(y + 6.5 * s);
    // Smooth morph wave (0 = hugging pixel head, 1 = crisp geometric hexagon outline)
    var morph = 0.5 + 0.5 * Math.sin(phase * 1.8);
    var rad = 9.0 * s + morph * (s * 0.8);

    ctx.save();
    // Flat-top hexagon vertices
    ctx.beginPath();
    for (var i = 0; i < 6; i++) {
      var ang = (Math.PI / 3) * i;
      var px = cx + Math.cos(ang) * rad;
      var py = cy + Math.sin(ang) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();

    // Subtle purple fill tint as it morphs into the outline
    ctx.fillStyle = 'rgba(107, 63, 160, ' + (0.08 + morph * 0.22).toFixed(2) + ')';
    ctx.fill();

    // Crisp outer hexagon border matching the site's hexagon outline
    ctx.strokeStyle = 'rgba(168, 130, 224, ' + (0.45 + morph * 0.5).toFixed(2) + ')';
    ctx.lineWidth = Math.max(1.5, s * 0.65);
    ctx.stroke();

    // Inner deep outline for contrast on purple backgrounds
    ctx.strokeStyle = 'rgba(42, 23, 69, ' + (0.35 + morph * 0.35).toFixed(2) + ')';
    ctx.lineWidth = 1;
    ctx.stroke();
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
    drawRagdoll: drawRagdoll,
    drawLoadingSpinnerHead: drawLoadingSpinnerHead,
    drawSittingMascot: drawSittingMascot,
    drawWindowPerchMascot: drawWindowPerchMascot,
    drawHold: drawHold,
    drawHexAura: drawHexAura,
    startLoop: startLoop,
    stopLoop: stopLoop
  });
})(typeof window !== 'undefined' ? window : globalThis);
