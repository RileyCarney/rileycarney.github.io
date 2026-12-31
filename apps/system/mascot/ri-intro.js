/* ==========================================================================
   apps/system/mascot/ri-intro.js
   One-time welcome animation played once after transitioning from
   start-up/index.html (desktop) or index.html (mobile) to apps/index.html.

   Uses the exact 24x32 pixel-art Mascot Ri sprite matrices & palette from
   apps/system/mascot/sprites.js (window.RCRiSprites).

   Sequence:
     1. Pixel Mascot Ri sits typing at a blue-lit desk setup (reference room)
     2. Ri speaks a welcome chat bubble at the top-right of the avatar
     3. Camera rotates smoothly to reveal the monitor running a replica of
        carn.si/apps/ (exact 1996 Retro OS light palette)
     4. Ri's arm extends out from his right shoulder toward the viewer, grabs
        the viewer, and sweeps down past the bottom of the window
     5. Pulls the viewer directly into the monitor -> immediate handoff to
        the live apps/index.html desktop
   ========================================================================== */
(function (root) {
  'use strict';

  var PENDING_KEY = 'carnsi_ri_intro_pending';
  var NAME_PREFIX = PENDING_KEY + ':';
  var SEEN_KEY = 'carnsi_ri_intro_seen_v1';
  var MAX_PENDING_AGE_MS = 15000;
  var TOTAL_DURATION_MS = 11500;

  /* Exact Mascot Ri palette from apps/system/mascot/sprites.js */
  var FALLBACK_PALETTE = {
    '.': null,
    'o': '#2a1745',
    'p': '#6b3fa0',
    'd': '#4f2d7a',
    'h': '#8a5cc4',
    'k': '#15151c',
    'g': '#343444',
    'w': '#f4f4f8',
    'r': '#c0392b',
    'b': '#922b21'
  };

  function getSprites() {
    return root.RCRiSprites || null;
  }

  function getPalette() {
    var sp = getSprites();
    return (sp && sp.PALETTE) ? sp.PALETTE : FALLBACK_PALETTE;
  }

  function getFrame(animName, idx) {
    var sp = getSprites();
    if (sp && sp.ANIMATIONS && sp.ANIMATIONS[animName]) {
      var list = sp.ANIMATIONS[animName];
      return list[(idx || 0) % list.length];
    }
    return null;
  }

  function isIframe() {
    try {
      return root !== root.top;
    } catch (_e) {
      return true;
    }
  }

  function prefersReducedMotion() {
    try {
      return Boolean(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (_e) {
      return false;
    }
  }

  function hasSeenIntro() {
    try {
      return root.localStorage.getItem(SEEN_KEY) === '1';
    } catch (_e) {
      return false;
    }
  }

  function markIntroSeen() {
    try {
      root.localStorage.setItem(SEEN_KEY, '1');
    } catch (_e) {
      /* ignore */
    }
  }

  function consumePendingTimestamp() {
    var ts = 0;
    try {
      var winName = root.name || '';
      if (winName.indexOf(NAME_PREFIX) === 0) {
        ts = Number(winName.slice(NAME_PREFIX.length));
        root.name = '';
      }
    } catch (_e) {
      /* ignore */
    }
    try {
      var stored = root.sessionStorage.getItem(PENDING_KEY);
      if (stored) {
        root.sessionStorage.removeItem(PENDING_KEY);
        var parsed = Number(stored);
        if (parsed && (!ts || parsed > ts)) ts = parsed;
      }
    } catch (_e) {
      /* ignore */
    }
    return ts;
  }

  function clamp01(v) {
    return v < 0 ? 0 : (v > 1 ? 1 : v);
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function smoothstep(e0, e1, x) {
    var t = clamp01((x - e0) / (e1 - e0));
    return t * t * (3 - 2 * t);
  }

  function easeOutCubic(t) {
    var inv = 1 - clamp01(t);
    return 1 - inv * inv * inv;
  }

  function easeOutBack(t) {
    var x = clamp01(t);
    var c1 = 1.70158;
    var c3 = c1 + 1;
    return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
  }

  function easeInOutCubic(t) {
    var x = clamp01(t);
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  }

  function easeInQuart(t) {
    var x = clamp01(t);
    return x * x * x * x;
  }

  /* Seeded floating dust motes */
  var DUST_MOTES = [];
  for (var i = 0; i < 24; i++) {
    DUST_MOTES.push({
      x: ((i * 73) % 100) / 100,
      y: ((i * 41) % 100) / 100,
      r: 1 + (i % 3),
      speed: 0.015 + (i % 5) * 0.006,
      phase: i * 1.13
    });
  }

  /* -----------------------------------------------------------------------
     1. PIXELATED ROOM BACKGROUND (low-res offscreen buffer scaled crisp)
        Gives the whole room cohesive pixel-art matching Mascot Ri's sprite.
     ----------------------------------------------------------------------- */
  var _roomCanvas = null;
  var _roomCtx = null;

  function drawRoom(ctx, w, h, panX, glowPulse, t) {
    var rw = 240;
    var rh = 135;
    if (!_roomCanvas) {
      _roomCanvas = document.createElement('canvas');
      _roomCanvas.width = rw;
      _roomCanvas.height = rh;
      _roomCtx = _roomCanvas.getContext('2d');
    }
    var rctx = _roomCtx;
    rctx.imageSmoothingEnabled = false;
    var unit = Math.min(rw / 1280, rh / 720);
    var offsetX = panX * rw * 0.42;

    // Stepped pixel-friendly blue wall bands (no muddy smooth gradients)
    rctx.fillStyle = '#071c33';
    rctx.fillRect(0, 0, rw, rh);
    rctx.fillStyle = '#0c2f54';
    rctx.fillRect(Math.round(rw * 0.05), Math.round(rh * 0.05), Math.round(rw * 0.9), Math.round(rh * 0.9));
    rctx.fillStyle = '#124b80';
    rctx.fillRect(Math.round(rw * 0.14), Math.round(rh * 0.10), Math.round(rw * 0.72), Math.round(rh * 0.80));
    rctx.fillStyle = '#1862a1';
    rctx.fillRect(Math.round(rw * 0.24), Math.round(rh * 0.16), Math.round(rw * 0.52), Math.round(rh * 0.68));
    rctx.fillStyle = glowPulse > 0.55 ? '#2076bf' : '#1b6bb0';
    rctx.fillRect(Math.round(rw * 0.34), Math.round(rh * 0.26), Math.round(rw * 0.32), Math.round(rh * 0.50));

    rctx.save();
    rctx.translate(Math.round(offsetX), 0);

    var cornerX = Math.round(rw * 0.69);
    rctx.fillStyle = 'rgba(4, 15, 30, 0.38)';
    rctx.fillRect(cornerX, 0, rw, rh);
    rctx.fillStyle = '#081b30';
    rctx.fillRect(cornerX, 0, 1, rh);

    // Left: White paneled door with wood trim
    var doorX = Math.round(rw * 0.015);
    var doorY = Math.round(rh * 0.095);
    var doorW = Math.round(rw * 0.19);
    var doorH = Math.round(rh * 0.88);
    rctx.fillStyle = '#251c17';
    rctx.fillRect(doorX - 2, doorY - 2, doorW + 4, doorH + 2);
    rctx.fillStyle = '#3d74a3';
    rctx.fillRect(doorX, doorY, doorW, doorH);
    rctx.fillStyle = '#4f8bbf';
    rctx.fillRect(doorX + 3, doorY, doorW - 6, doorH);

    var pCols = [0.16, 0.56];
    var pRows = [0.06, 0.28, 0.58];
    var pH = [0.17, 0.25, 0.24];
    for (var pr = 0; pr < 3; pr++) {
      for (var pc = 0; pc < 2; pc++) {
        var px = Math.round(doorX + doorW * pCols[pc]);
        var py = Math.round(doorY + doorH * pRows[pr]);
        var pw = Math.round(doorW * 0.28);
        var ph = Math.round(doorH * pH[pr]);
        rctx.fillStyle = '#285175';
        rctx.fillRect(px, py, pw, ph);
        rctx.fillStyle = '#4177a6';
        rctx.fillRect(px + 1, py + 1, pw - 2, ph - 2);
      }
    }
    rctx.fillStyle = '#182638';
    rctx.fillRect(doorX + 4, Math.round(doorY + doorH * 0.53), 3, 3);
    rctx.fillStyle = '#7bb8e6';
    rctx.fillRect(doorX + 4, Math.round(doorY + doorH * 0.58), 5, 2);

    // Art above door
    rctx.fillStyle = '#18202c';
    rctx.fillRect(doorX + 2, 0, Math.round(doorW * 0.65), 10);
    rctx.fillStyle = '#3e6e99';
    rctx.fillRect(doorX + 3, 1, Math.round(doorW * 0.65) - 2, 8);

    // Center wall framed artworks (chunky pixel rectangles)
    var catX = Math.round(rw * 0.382);
    var catY = Math.round(rh * 0.13);
    rctx.fillStyle = '#171d29';
    rctx.fillRect(catX - 1, catY - 1, 14, 17);
    rctx.fillStyle = '#2a5680';
    rctx.fillRect(catX, catY, 12, 15);
    rctx.fillStyle = '#6e3240';
    rctx.fillRect(catX + 1, catY + 9, 10, 4);
    rctx.fillStyle = '#0c101a';
    rctx.fillRect(catX + 3, catY + 4, 6, 5);
    rctx.fillRect(catX + 3, catY + 2, 2, 2);
    rctx.fillRect(catX + 7, catY + 2, 2, 2);

    var portX = Math.round(rw * 0.325);
    var portY = Math.round(rh * 0.255);
    rctx.fillStyle = '#0e1e30';
    rctx.fillRect(portX - 1, portY - 1, 12, 15);
    rctx.fillStyle = '#346391';
    rctx.fillRect(portX, portY, 10, 13);
    rctx.fillStyle = '#132438';
    rctx.fillRect(portX + 3, portY + 3, 4, 4);
    rctx.fillRect(portX + 2, portY + 7, 6, 5);

    var absX = Math.round(rw * 0.382);
    var absY = Math.round(rh * 0.29);
    rctx.fillStyle = '#1c1840';
    rctx.fillRect(absX, absY, 14, 20);
    rctx.fillStyle = '#2a3e80';
    rctx.fillRect(absX + 1, absY + 1, 12, 9);
    rctx.fillStyle = '#472a8a';
    rctx.fillRect(absX + 1, absY + 10, 12, 9);

    rctx.fillStyle = '#121a3b';
    rctx.fillRect(Math.round(rw * 0.452), Math.round(rh * 0.295), 14, 16);
    rctx.fillStyle = '#2a225e';
    rctx.fillRect(Math.round(rw * 0.452) + 2, Math.round(rh * 0.295) + 3, 10, 5);

    for (var tc = 0; tc < 2; tc++) {
      var tx = Math.round(rw * (0.318 + tc * 0.036));
      var ty = Math.round(rh * 0.37);
      rctx.fillStyle = '#3c719e';
      rctx.fillRect(tx, ty, 4, 7);
      rctx.fillStyle = '#0e1d30';
      rctx.fillRect(tx + 1, ty + 1, 2, 5);
    }

    // Tall dark cabinet right-center
    var cabX = Math.round(rw * 0.57);
    var cabY = Math.round(rh * 0.315);
    var cabW = Math.round(rw * 0.145);
    var cabH = Math.round(rh * 0.65);
    rctx.fillStyle = '#070f1c';
    rctx.fillRect(cabX, cabY, cabW, cabH);
    rctx.fillStyle = '#102238';
    rctx.fillRect(cabX + 2, cabY + 3, cabW - 4, Math.round(cabH * 0.42));
    rctx.fillStyle = '#538ec2';
    rctx.fillRect(cabX + Math.round(cabW * 0.44), cabY - 14, 1, 14);
    rctx.fillRect(cabX + Math.round(cabW * 0.56), cabY - 11, 1, 11);
    rctx.fillStyle = '#89bfe8';
    rctx.fillRect(cabX + Math.round(cabW * 0.74), cabY - 5, 4, 4);
    rctx.fillStyle = '#152538';
    rctx.fillRect(cabX + Math.round(cabW * 0.76), cabY - 4, 1, 1);

    // Right wall angled whiteboard (stepped pixel parallelogram)
    for (var wb = 0; wb < 18; wb++) {
      var wyTop = Math.round(rh * 0.245 - wb * 0.55);
      var wbx = Math.round(rw * 0.725) + wb;
      var wbH = Math.round(rh * 0.49) - wyTop;
      rctx.fillStyle = (wb === 0 || wb === 17) ? '#162536' : '#4b86b8';
      rctx.fillRect(wbx, wyTop, 1, wbH);
      if (wb > 0 && wb < 17) {
        rctx.fillStyle = '#162536';
        rctx.fillRect(wbx, wyTop, 1, 1);
        rctx.fillRect(wbx, wyTop + wbH - 1, 1, 1);
      }
    }

    var sqCoords = [[0.73, 0.585], [0.768, 0.535], [0.752, 0.69]];
    for (var sq = 0; sq < sqCoords.length; sq++) {
      rctx.fillStyle = '#2a5680';
      rctx.fillRect(Math.round(rw * sqCoords[sq][0]), Math.round(rh * sqCoords[sq][1]), 5, 6);
      rctx.fillStyle = '#091422';
      rctx.fillRect(Math.round(rw * sqCoords[sq][0]) + 1, Math.round(rh * sqCoords[sq][1]) + 1, 3, 4);
    }

    // Far right window + yellow toy car on sill
    var winX = Math.round(rw * 0.84);
    var winY = Math.round(rh * 0.05);
    var winW = Math.round(rw * 0.19);
    var winH = Math.round(rh * 0.72);
    rctx.fillStyle = '#2b2016';
    rctx.fillRect(winX - 2, winY, winW + 4, winH);
    rctx.fillStyle = '#060c14';
    rctx.fillRect(winX, winY + 3, winW, winH - 7);
    rctx.fillStyle = '#c8b832';
    rctx.fillRect(winX + 8, winY + winH - 6, 6, 2);
    rctx.fillStyle = '#73681c';
    rctx.fillRect(winX + 9, winY + winH - 7, 3, 1);
    rctx.fillStyle = '#384654';
    rctx.fillRect(winX + 17, winY + winH - 11, 8, 7);

    rctx.restore();

    // Floating pixel dust motes
    rctx.fillStyle = '#a8ddff';
    for (var m = 0; m < DUST_MOTES.length; m++) {
      var mote = DUST_MOTES[m];
      var mx = Math.round((((mote.x + Math.sin(t * 0.4 + mote.phase) * 0.03) * rw + offsetX * 0.5 + rw) % rw));
      var my = Math.round((((mote.y - t * mote.speed) % 1 + 1) % 1) * rh);
      rctx.globalAlpha = 0.25 + 0.2 * (0.5 + 0.5 * Math.sin(t * 2 + mote.phase));
      rctx.fillRect(mx, my, 1, 1);
    }
    rctx.globalAlpha = 1;
    void unit;

    // Blit low-res pixel buffer crisply using aspect-preserving cover scaling
    // so the room never stretches tall/skinny on mobile portrait viewports
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    var roomAspect = rw / rh;
    var viewAspect = w / h;
    var drawW = w;
    var drawH = h;
    var drawX = 0;
    var drawY = 0;
    if (viewAspect < roomAspect) {
      // Portrait / narrower viewport: match height, crop sides symmetrically
      drawH = h;
      drawW = h * roomAspect;
      drawX = (w - drawW) * 0.5;
    } else {
      // Wider viewport: match width, crop top/bottom symmetrically
      drawW = w;
      drawH = w / roomAspect;
      drawY = (h - drawH) * 0.5;
    }
    ctx.drawImage(_roomCanvas, Math.round(drawX), Math.round(drawY), Math.round(drawW), Math.round(drawH));
    ctx.restore();
  }

  /* -----------------------------------------------------------------------
     2. EXACT PIXEL-ART MASCOT RI (from apps/system/mascot/sprites.js)
        + matching pixel-art gaming headset, mic boom, and cord
     ----------------------------------------------------------------------- */
  function drawPixelRect(ctx, ox, oy, col, row, cw, ch, px, color) {
    ctx.fillStyle = color;
    ctx.fillRect(
      Math.round(ox + col * px),
      Math.round(oy + row * px),
      Math.round(cw * px),
      Math.round(ch * px)
    );
  }

  function drawPixelRi(ctx, cx, bottomY, px, opts) {
    var o = opts || {};
    var palette = getPalette();
    var frame = getFrame(o.animName || 'idle', o.frameIdx || 0);
    if (!frame) return;

    var cols = 24;
    var rows = frame.length;
    var drawW = cols * px;
    var drawH = rows * px;
    var ox = Math.round(cx - drawW / 2);
    var oy = Math.round(bottomY - drawH + (o.bobY || 0));
    var spinScaleX = typeof o.spinScaleX === 'number' ? o.spinScaleX : 1;
    var isProfessor = Boolean(o.isProfessor);

    ctx.save();
    ctx.imageSmoothingEnabled = false;
    if (Math.abs(spinScaleX - 1) > 0.001) {
      ctx.translate(cx, oy + drawH * 0.5);
      ctx.scale(spinScaleX, 1);
      ctx.translate(-cx, -(oy + drawH * 0.5));
    }

    // 1. Pixel-art headset headband arcing behind/over top of Ri's hexagon head
    if (!isProfessor) {
      drawPixelRect(ctx, ox, oy, 6, 0, 12, 1, px, '#121218');
      drawPixelRect(ctx, ox, oy, 7, 0, 10, 0.45, px, '#33465c');
      drawPixelRect(ctx, ox, oy, 4, 1, 2, 1, px, '#121218');
      drawPixelRect(ctx, ox, oy, 18, 1, 2, 1, px, '#121218');
      drawPixelRect(ctx, ox, oy, 3, 2, 2, 2, px, '#121218');
      drawPixelRect(ctx, ox, oy, 19, 2, 2, 2, px, '#121218');
      drawPixelRect(ctx, ox, oy, 2, 4, 1, 1, px, '#121218');
      drawPixelRect(ctx, ox, oy, 21, 4, 1, 1, px, '#121218');
    }

    // 2. Main exact 24x32 sprite from sprites.js (with optional right-arm hide when reaching)
    var hideRightArm = Boolean(o.hideRightArm);
    var hideTypingArms = Boolean(o.showTypingHands);
    for (var r = 0; r < rows; r++) {
      var line = frame[r];
      for (var c = 0; c < line.length; c++) {
        // Hide the entire right arm & white glove (including BODY_HOLD_MIC extended arm)
        if (hideRightArm && r >= 16 && r <= 23 && c >= 15) continue;
        // While seated typing, hide lower dangling arm/hand pixels so hands rest on keyboard
        if (hideTypingArms && r >= 19 && r <= 23 && (c <= 8 || c >= 15)) continue;
        var ch = line.charAt(c);
        var color = palette[ch];
        if (!color) continue;
        ctx.fillStyle = color;
        ctx.fillRect(Math.round(ox + c * px), Math.round(oy + r * px), Math.ceil(px), Math.ceil(px));
      }
    }

    if (isProfessor) {
      // --- Professor Ri academic teaching robes, mortarboard cap, glasses & pointer ---
      drawPixelRect(ctx, ox, oy, 5, 14, 14, 13, px, '#1a162b');
      drawPixelRect(ctx, ox, oy, 6, 15, 12, 12, px, '#241e3d');
      drawPixelRect(ctx, ox, oy, 9, 13, 6, 2, px, '#f4f4f8');
      drawPixelRect(ctx, ox, oy, 10, 14, 4, 12, px, '#7f1d1d');
      drawPixelRect(ctx, ox, oy, 11, 14, 2, 12, px, '#f6df8c');
      drawPixelRect(ctx, ox, oy, 3, 15, 3, 7, px, '#1a162b');
      drawPixelRect(ctx, ox, oy, 18, 15, 3, 7, px, '#1a162b');
      // Chalk pointer
      drawPixelRect(ctx, ox, oy, 19, 20, 2, 2, px, '#f4f4f8');
      drawPixelRect(ctx, ox, oy, 21, 16, 1, 5, px, '#d6b47c');
      drawPixelRect(ctx, ox, oy, 22, 13, 1, 4, px, '#e8cfa0');
      drawPixelRect(ctx, ox, oy, 23, 11, 0.8, 2.5, px, '#f4f4f8');

      // Pixel reading glasses over Ri's eyes
      drawPixelRect(ctx, ox, oy, 5, 5, 6, 0.7, px, '#15151c');
      drawPixelRect(ctx, ox, oy, 5, 7.2, 6, 0.7, px, '#15151c');
      drawPixelRect(ctx, ox, oy, 5, 5, 0.7, 2.8, px, '#15151c');
      drawPixelRect(ctx, ox, oy, 10.3, 5, 0.7, 2.8, px, '#15151c');
      drawPixelRect(ctx, ox, oy, 11, 5.9, 2, 0.7, px, '#15151c');
      drawPixelRect(ctx, ox, oy, 13, 5, 6, 0.7, px, '#15151c');
      drawPixelRect(ctx, ox, oy, 13, 7.2, 6, 0.7, px, '#15151c');
      drawPixelRect(ctx, ox, oy, 13, 5, 0.7, 2.8, px, '#15151c');
      drawPixelRect(ctx, ox, oy, 18.3, 5, 0.7, 2.8, px, '#15151c');

      // Mortarboard graduation cap with gold tassel
      drawPixelRect(ctx, ox, oy, 6, 0, 12, 2, px, '#11111a');
      drawPixelRect(ctx, ox, oy, 3, -1.2, 18, 1.5, px, '#1c1c2b');
      drawPixelRect(ctx, ox, oy, 4, -1.6, 16, 0.8, px, '#2b2b40');
      drawPixelRect(ctx, ox, oy, 11.2, -1.5, 1.6, 0.8, px, '#f6df8c');
      drawPixelRect(ctx, ox, oy, 12.8, -1.2, 6, 0.6, px, '#f6df8c');
      drawPixelRect(ctx, ox, oy, 18.8, -0.6, 0.8, 3.8, px, '#f6df8c');
      drawPixelRect(ctx, ox, oy, 18.4, 3.2, 1.6, 1.2, px, '#e6b84c');
    } else {
      // 3. Pixel-art headset earcups aligned cleanly to the hexagon sides
      drawPixelRect(ctx, ox, oy, 1, 4, 2, 5, px, '#0e0e14');
      drawPixelRect(ctx, ox, oy, 1, 5, 1, 3, px, '#2b4057');
      drawPixelRect(ctx, ox, oy, 2, 4, 1, 5, px, '#1c1c26');
      drawPixelRect(ctx, ox, oy, 21, 4, 2, 5, px, '#0e0e14');
      drawPixelRect(ctx, ox, oy, 22, 5, 1, 3, px, '#355678');
      drawPixelRect(ctx, ox, oy, 21, 4, 1, 5, px, '#1c1c26');

      // Pixel mic boom curving from right earcup toward mouth
      drawPixelRect(ctx, ox, oy, 20, 8, 2, 1, px, '#181822');
      drawPixelRect(ctx, ox, oy, 17, 9, 3, 1, px, '#181822');
      drawPixelRect(ctx, ox, oy, 15, 9, 2, 1, px, '#364a61');

      // Hanging pixel headset cable on right shoulder
      drawPixelRect(ctx, ox, oy, 21, 9, 0.7, 5, px, '#0a0a0f');
      drawPixelRect(ctx, ox, oy, 20, 14, 0.7, 5, px, '#0a0a0f');
      drawPixelRect(ctx, ox, oy, 19, 19, 0.7, 6, px, '#0a0a0f');
    }

    // 4. Optional subtle cool blue monitor rim light across the lower face & shirt
    if (o.glowPulse > 0) {
      ctx.globalAlpha = 0.08 + o.glowPulse * 0.08;
      ctx.fillStyle = '#7dd3fc';
      drawPixelRect(ctx, ox, oy, 5, 9, 14, 2, px, '#7dd3fc');
      drawPixelRect(ctx, ox, oy, 8, 13, 8, 2, px, '#7dd3fc');
      ctx.globalAlpha = 1;
    }

    // 5. Pixel-art gloved hands tapping directly on the keyboard (drawn in drawForegroundDesk)
    ctx.restore();

    // Return exact shoulder anchor tucked cleanly inside Ri's right shoulder joint
    return {
      ox: ox,
      oy: oy,
      px: px,
      shoulderX: ox + 15.0 * px,
      shoulderY: oy + 16.5 * px
    };
  }

  /* -----------------------------------------------------------------------
     3. FOREGROUND PIXEL DESK, KEYBOARD, MOUSE & RI'S TYPING HANDS (Shots 1-2)
     ----------------------------------------------------------------------- */
  function drawForegroundDesk(ctx, w, h, alpha, glowPulse, typingPhase, isTyping, riPx) {
    if (alpha <= 0.01) return;
    var unit = Math.min(w / 1280, h / 720);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.imageSmoothingEnabled = false;

    var deskY = Math.round(h * 0.77);
    var deskH = h - deskY;

    // Stepped pixel wood/slate desk surface
    ctx.fillStyle = '#0d1826';
    ctx.fillRect(0, deskY, w, deskH);
    ctx.fillStyle = '#15283d';
    ctx.fillRect(0, deskY, w, Math.round(deskH * 0.36));
    // Crisp glowing monitor-lit top edge of the desk
    ctx.fillStyle = glowPulse > 0.5 ? '#5cb8f5' : '#3a88c2';
    ctx.fillRect(0, deskY, w, Math.max(3, Math.round(4 * unit)));
    // Darker front apron lip
    ctx.fillStyle = '#070e18';
    ctx.fillRect(0, Math.round(deskY + deskH * 0.42), w, deskH);

    // Pixel desk mat under keyboard & mouse
    var matW = Math.round(Math.min(540 * unit, w * 0.74));
    var matH = Math.round(deskH * 0.38);
    var matX = Math.round((w - matW) * 0.5);
    var matY = Math.round(deskY + 10 * unit);
    ctx.fillStyle = '#09121e';
    ctx.fillRect(matX, matY, matW, matH);
    ctx.strokeStyle = '#254261';
    ctx.lineWidth = Math.max(2, Math.round(2 * unit));
    ctx.strokeRect(matX, matY, matW, matH);

    // Chunky 1990s off-white/beige CRT box keyboard centered in front of Ri
    var kbW = Math.round(Math.min(340 * unit, w * 0.48));
    var kbH = Math.round(Math.max(40 * unit, deskH * 0.28));
    var kbX = Math.round((w - kbW) * 0.5 - 18 * unit);
    var kbY = Math.round(deskY + 18 * unit);

    // Classic beige keyboard chassis with 3D retro bevel
    ctx.fillStyle = '#5c5749';
    ctx.fillRect(kbX - 3, kbY + 3, kbW + 6, kbH + 2);
    ctx.fillStyle = '#dcd7c6';
    ctx.fillRect(kbX, kbY, kbW, kbH);
    ctx.fillStyle = '#f5f2e8';
    ctx.fillRect(kbX, kbY, kbW, Math.max(2, Math.round(3 * unit)));
    ctx.fillStyle = '#a39d8b';
    ctx.fillRect(kbX, kbY + kbH - Math.max(2, Math.round(3 * unit)), kbW, Math.max(2, Math.round(3 * unit)));

    // Keycaps grid (classic cream/grey 1990s keycaps with active press flashes)
    var rows = 3;
    var cols = 12;
    var padX = Math.round(10 * unit);
    var padY = Math.round(7 * unit);
    var keyGap = Math.max(2, Math.round(3 * unit));
    var keyW = Math.floor((kbW - padX * 2 - keyGap * (cols - 1)) / cols);
    var keyH = Math.floor((kbH - padY * 2 - keyGap * (rows - 1)) / rows);
    var activeL = Math.floor((typingPhase || 0) * 6.5) % 5;
    var activeR = 7 + (Math.floor((typingPhase || 0) * 7.2 + 2) % 5);

    for (var kr = 0; kr < rows; kr++) {
      for (var kc = 0; kc < cols; kc++) {
        var kx = kbX + padX + kc * (keyW + keyGap);
        var ky = kbY + padY + kr * (keyH + keyGap);
        var lit = isTyping && ((kr === 1 && kc === activeL) || (kr === 2 && kc === activeR));
        var isMod = kc === 0 || kc === 11;
        ctx.fillStyle = lit ? '#7dd3fc' : (isMod ? '#b8b2a0' : '#cfc9b8');
        ctx.fillRect(kx, ky, keyW, keyH);
        ctx.fillStyle = lit ? '#e0f2fe' : (isMod ? '#d6d1c0' : '#f2efe4');
        ctx.fillRect(kx, ky, keyW, Math.max(1, Math.floor(keyH * 0.55)));
      }
    }

    // Classic 1990s beige mouse on right side of desk mat (buttons facing down toward viewer)
    var msW = Math.round(28 * unit);
    var msH = Math.round(38 * unit);
    var msX = kbX + kbW + Math.round(22 * unit);
    var msY = kbY + Math.round(6 * unit);
    var btnH = Math.round(msH * 0.42);
    ctx.fillStyle = '#dcd7c6';
    ctx.fillRect(msX, msY, msW, msH);
    ctx.fillStyle = '#f5f2e8';
    ctx.fillRect(msX + 2, msY + msH - btnH - 2, msW - 4, btnH);
    ctx.fillStyle = '#9c9684';
    ctx.fillRect(Math.round(msX + msW * 0.5 - 1), msY + msH - btnH - 2, 2, btnH);

    // Ri's two white-gloved hands splitting into elongated articulated robot fingers
    // fanning out across the keyboard (Ghost in the Shell style rapid typing!)
    if (isTyping) {
      var p = Math.max(4, Math.round((riPx || 12) * 0.82));
      var tp = typingPhase || 0;
      var lTap = Math.round(Math.sin(tp * 15) * 2.5 * unit);
      var rTap = Math.round(Math.sin(tp * 15 + Math.PI * 0.85) * 2.5 * unit);
      var lhx = kbX + Math.round(kbW * 0.23);
      var lhy = kbY - Math.round(6 * unit) + lTap;
      var rhx = kbX + Math.round(kbW * 0.64);
      var rhy = kbY - Math.round(6 * unit) + rTap;

      function drawRobotHand(hx, hy, handSeed, sideDir) {
        var palmW = Math.round(p * 3.4);
        var palmH = Math.round(p * 1.45);
        // Dark tuxedo sleeve connecting from Ri's shoulder behind desk
        ctx.fillStyle = '#15151c';
        ctx.fillRect(hx + Math.round(palmW * 0.12), deskY - 2, Math.round(palmW * 0.78), Math.max(4, hy - deskY + 4));

        // Main palm / knuckle housing
        ctx.fillStyle = '#2a1745';
        ctx.fillRect(hx - 2, hy - 2, palmW + 4, palmH + 4);
        ctx.fillStyle = '#f4f4f8';
        ctx.fillRect(hx, hy, palmW, palmH);

        // 4 splayed main fingers, each splitting into 2 delicate mechanical tips!
        var baseOffsets = [0.1, 0.36, 0.64, 0.9];
        for (var fi = 0; fi < 4; fi++) {
          var kx0 = hx + Math.round(palmW * baseOffsets[fi]);
          var ky0 = hy + palmH;
          var spreadX = (fi - 1.5) * (kbW * 0.052) + sideDir * (2 * unit);
          var wave = Math.sin(tp * (22 + fi * 3.1) + handSeed + fi * 1.7);
          var midX = kx0 + spreadX * 0.55;
          var midY = ky0 + kbH * (0.28 + 0.06 * Math.abs(fi - 1.5));

          // Upper bone/glove segment
          ctx.strokeStyle = '#2a1745';
          ctx.lineWidth = Math.max(3, Math.round(4.5 * unit));
          ctx.beginPath();
          ctx.moveTo(kx0, ky0);
          ctx.lineTo(midX, midY);
          ctx.stroke();

          ctx.strokeStyle = '#e4dfd0';
          ctx.lineWidth = Math.max(2, Math.round(2.8 * unit));
          ctx.beginPath();
          ctx.moveTo(kx0, ky0);
          ctx.lineTo(midX, midY);
          ctx.stroke();

          // Knuckle joint pin
          ctx.fillStyle = '#64748b';
          ctx.fillRect(Math.round(midX - 2.5 * unit), Math.round(midY - 2 * unit), Math.round(5 * unit), Math.round(4 * unit));

          // Each main finger splits into 2 elongated articulated robot tips
          // angled strictly downward between 30° and 70° from horizontal
          for (var sub = -1; sub <= 1; sub += 2) {
            var tipPhase = Math.sin(tp * (26 + fi * 4.2 + sub * 5) + handSeed * 2 + fi);
            var tipDown = tipPhase > 0.25;
            var rawDx = spreadX * 0.42 + sub * (7.5 * unit) + wave * (1.4 * unit);
            var rawDy = Math.max(8 * unit, kbH * (tipDown ? 0.56 : 0.44));
            var minAng = 30 * (Math.PI / 180);
            var maxAng = 70 * (Math.PI / 180);
            var segLen = Math.hypot(rawDx, rawDy);
            var dirX = rawDx < 0 ? -1 : 1;
            var absAng = Math.atan2(rawDy, Math.abs(rawDx));
            var clampedAng = Math.max(minAng, Math.min(maxAng, absAng));
            var tipX = midX + dirX * Math.cos(clampedAng) * segLen;
            var tipY = midY + Math.sin(clampedAng) * segLen;

            // Metallic lower strut
            ctx.strokeStyle = '#475569';
            ctx.lineWidth = Math.max(2, Math.round(2.4 * unit));
            ctx.beginPath();
            ctx.moveTo(midX, midY);
            ctx.lineTo(tipX, tipY);
            ctx.stroke();

            ctx.strokeStyle = '#cbd5e1';
            ctx.lineWidth = Math.max(1, Math.round(1.2 * unit));
            ctx.beginPath();
            ctx.moveTo(midX, midY);
            ctx.lineTo(tipX, tipY);
            ctx.stroke();

            // Glowing electric cyan keycap flash right under pressing fingertip!
            if (tipDown) {
              ctx.fillStyle = 'rgba(125, 211, 252, 0.72)';
              ctx.fillRect(Math.round(tipX - 6 * unit), Math.round(tipY - 4 * unit), Math.round(12 * unit), Math.round(8 * unit));
              ctx.fillStyle = '#e0f2fe';
              ctx.fillRect(Math.round(tipX - 2 * unit), Math.round(tipY - 2 * unit), Math.round(4 * unit), Math.round(4 * unit));
            }
          }
        }
      }

      drawRobotHand(lhx, lhy, 0.0, -1);
      drawRobotHand(rhx, rhy, 3.1, 1);
    }

    ctx.restore();
  }

  /* -----------------------------------------------------------------------
     4. LIVE MONITOR CUTOUT + SUBTLE GLASS FRAME
        Punches a real transparent hole through the canvas so the live,
        real-time rendered apps/index.html appears directly inside the
        monitor bezel (zero mismatch, real icons, real dogs/Ri, real clock).
     ----------------------------------------------------------------------- */
  function drawLiveMonitorFrame(ctx, x, y, mw, mh, bezel) {
    // 1. Cut a crystal-clear transparent hole right through the canvas
    //    so the live apps/index.html underneath renders in real time!
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = '#000000';
    ctx.fillRect(x, y, mw, mh);
    ctx.restore();

    // 2. Classic 1990s chunky off-white/beige CRT box monitor bezel framing the live cutout
    var thick = Math.max(14, bezel * 1.45);
    ctx.save();
    // Main beige outer CRT casing
    ctx.strokeStyle = '#e4dfd0';
    ctx.lineWidth = thick * 2;
    ctx.strokeRect(x - thick, y - thick, mw + thick * 2, mh + thick * 2);

    // Top/left bright retro highlight edge
    ctx.strokeStyle = '#f7f4eb';
    ctx.lineWidth = Math.max(2, thick * 0.16);
    ctx.beginPath();
    ctx.moveTo(x - thick * 2, y + mh + thick * 2);
    ctx.lineTo(x - thick * 2, y - thick * 2);
    ctx.lineTo(x + mw + thick * 2, y - thick * 2);
    ctx.stroke();

    // Bottom/right shaded plastic edge
    ctx.strokeStyle = '#a69f8c';
    ctx.lineWidth = Math.max(2, thick * 0.2);
    ctx.beginPath();
    ctx.moveTo(x + mw + thick * 2, y - thick * 2);
    ctx.lineTo(x + mw + thick * 2, y + mh + thick * 2);
    ctx.lineTo(x - thick * 2, y + mh + thick * 2);
    ctx.stroke();

    // Dark outer outline & deep recessed inner CRT glass lip
    ctx.strokeStyle = '#3d392e';
    ctx.lineWidth = 2;
    ctx.strokeRect(x - thick * 2, y - thick * 2, mw + thick * 4, mh + thick * 4);
    ctx.strokeStyle = '#78715f';
    ctx.lineWidth = Math.max(3, thick * 0.24);
    ctx.strokeRect(x - 1, y - 1, mw + 2, mh + 2);

    // Chunky bottom-right beige power button + green LED power light + tiny vent slots
    var ledY = y + mh + thick * 0.85;
    ctx.fillStyle = '#c2bcab';
    ctx.fillRect(x + mw - thick * 1.4, ledY - thick * 0.18, thick * 0.72, thick * 0.56);
    ctx.strokeStyle = '#78715f';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x + mw - thick * 1.4, ledY - thick * 0.18, thick * 0.72, thick * 0.56);

    ctx.fillStyle = '#22c55e';
    ctx.fillRect(x + mw - thick * 2.15, ledY, Math.max(5, thick * 0.34), Math.max(4, thick * 0.22));
    ctx.fillStyle = '#9c9684';
    for (var vs = 0; vs < 4; vs++) {
      ctx.fillRect(x + thick * (0.2 + vs * 0.45), ledY, Math.max(4, thick * 0.24), Math.max(3, thick * 0.22));
    }
    ctx.restore();
  }

  /* -----------------------------------------------------------------------
     5. SPEECH BUBBLE (top-right of Ri's avatar, supports multi-line wrap)
     ----------------------------------------------------------------------- */
  function wrapLines(ctx, text, maxWidth) {
    if (!maxWidth || ctx.measureText(text).width <= maxWidth) return [text];
    var words = text.split(' ');
    var lines = [];
    var cur = '';
    for (var i = 0; i < words.length; i++) {
      var test = cur ? (cur + ' ' + words[i]) : words[i];
      if (ctx.measureText(test).width > maxWidth && cur) {
        lines.push(cur);
        cur = words[i];
      } else {
        cur = test;
      }
    }
    if (cur) lines.push(cur);
    return lines;
  }

  function drawSpeechBubble(ctx, bx, by, text, popScale, unit, maxWidth) {
    if (popScale <= 0.01 || !text) return;
    ctx.save();
    ctx.translate(bx, by);
    ctx.scale(popScale, popScale);

    var fontSize = Math.max(12, Math.round(18 * unit));
    var lineHeight = Math.round(fontSize * 1.32);
    ctx.font = 'bold ' + fontSize + 'px "JetBrains Mono", ui-monospace, SFMono-Regular, monospace';
    var padX = 16 * unit;
    var padY = 11 * unit;
    var lines = wrapLines(ctx, text, maxWidth ? (maxWidth - padX * 2) : 0);
    var maxLineW = 0;
    for (var li = 0; li < lines.length; li++) {
      var lw = ctx.measureText(lines[li]).width;
      if (lw > maxLineW) maxLineW = lw;
    }
    var bw = Math.max(120 * unit, maxLineW + padX * 2);
    var bh = lines.length * lineHeight + padY * 1.7;
    var rx = 10 * unit;
    var ry = -bh - 12 * unit;

    // Hard retro pixel shadow
    ctx.fillStyle = '#2a1745';
    ctx.fillRect(rx + 4 * unit, ry + 4 * unit, bw, bh);

    // Sharp tail pointing down-left toward Ri
    ctx.fillStyle = '#2a1745';
    ctx.beginPath();
    ctx.moveTo(rx + 18 * unit, ry + bh - 2 * unit);
    ctx.lineTo(rx - 12 * unit, ry + bh + 18 * unit);
    ctx.lineTo(rx + 42 * unit, ry + bh - 2 * unit);
    ctx.closePath();
    ctx.fill();

    // Box
    ctx.fillStyle = '#f4f4f8';
    ctx.fillRect(rx, ry, bw, bh);
    ctx.lineWidth = Math.max(2, 4 * unit);
    ctx.strokeStyle = '#2a1745';
    ctx.strokeRect(rx, ry, bw, bh);

    // Inner tail fill
    ctx.fillStyle = '#f4f4f8';
    ctx.beginPath();
    ctx.moveTo(rx + 21 * unit, ry + bh - 4 * unit);
    ctx.lineTo(rx - 4 * unit, ry + bh + 12 * unit);
    ctx.lineTo(rx + 37 * unit, ry + bh - 4 * unit);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#15151c';
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    for (var ti = 0; ti < lines.length; ti++) {
      ctx.fillText(lines[ti], rx + padX, ry + padY + ti * lineHeight);
    }

    ctx.restore();
  }

  /* -----------------------------------------------------------------------
     6. RI'S RIGHT ARM REACHING OUT FROM RIGHT SHOULDER -> GRABBING BOTTOM
        OF WINDOW & PULLING THE VIEWER INTO THE BROWSER (no white hand!)
     ----------------------------------------------------------------------- */
  function drawRightShoulderReach(ctx, w, h, anchor, reachT, pullDownT, unit) {
    if (reachT <= 0.005 || !anchor) return;

    var sx = anchor.shoulderX;
    var sy = anchor.shoulderY;

    // Step 1: arm extends cleanly out from right shoulder toward the bottom edge of the window
    var grabX = w * 0.50;
    var grabY = h * 0.96;
    // Step 2: pulls downward past the bottom of the window while zooming into the browser!
    var endX = w * 0.50;
    var endY = h * 1.18;

    var hx = pullDownT > 0.001
      ? lerp(grabX, endX, easeInOutCubic(pullDownT))
      : lerp(sx, grabX, easeOutCubic(reachT));
    var hy = pullDownT > 0.001
      ? lerp(grabY, endY, easeInQuart(pullDownT))
      : lerp(sy, grabY, easeOutCubic(reachT));

    var dx = hx - sx;
    var dy = hy - sy;
    var angle = Math.atan2(dy, dx);
    var dist = Math.hypot(dx, dy);

    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(angle);

    // Sleek dark tuxedo sleeve connected seamlessly inside Ri's right shoulder
    var sleeveThick = Math.max(18 * unit, anchor.px * 2.8);
    // Solid shoulder cap directly inside the right shoulder joint (eliminates any gap!)
    ctx.fillStyle = '#15151c';
    ctx.beginPath();
    ctx.arc(0, 0, sleeveThick * 0.52, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#0e0e14';
    ctx.fillRect(-anchor.px * 0.2, -sleeveThick * 0.55, dist + anchor.px * 0.5, sleeveThick * 1.1);
    ctx.fillStyle = '#15151c';
    ctx.fillRect(-anchor.px * 0.2, -sleeveThick * 0.45, dist + anchor.px * 0.4, sleeveThick * 0.9);
    ctx.fillStyle = '#343444';
    ctx.fillRect(0, -sleeveThick * 0.42, dist, sleeveThick * 0.2);
    ctx.restore();

    // Subtle dark pixel grip ripple along the bottom window edge when grabbing it
    if (reachT > 0.85 && pullDownT < 0.85) {
      var gripAlpha = Math.sin(clamp01((reachT - 0.85) / 0.15) * Math.PI * 0.5) * (1 - pullDownT);
      ctx.save();
      ctx.globalAlpha = gripAlpha * 0.7;
      ctx.fillStyle = '#7dd3fc';
      ctx.fillRect(Math.round(grabX - 48 * unit), Math.round(h - 6 * unit), Math.round(96 * unit), Math.round(6 * unit));
      ctx.fillStyle = '#8a5cc4';
      ctx.fillRect(Math.round(grabX - 30 * unit), Math.round(h - 10 * unit), Math.round(60 * unit), Math.round(4 * unit));
      ctx.restore();
    }
  }

  /* -----------------------------------------------------------------------
     7. MAIN ANIMATION CONTROLLER
     ----------------------------------------------------------------------- */
  var activeCleanup = null;

  function playIntro(opts) {
    if (activeCleanup) activeCleanup();

    var onDone = opts && typeof opts.onComplete === 'function' ? opts.onComplete : null;
    var overlay = document.createElement('div');
    overlay.id = 'ri-intro-overlay';
    overlay.className = 'ri-intro-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Welcome animation with mascot Ri');

    var canvas = document.createElement('canvas');
    canvas.className = 'ri-intro-canvas';
    overlay.appendChild(canvas);

    var curtain = document.createElement('div');
    curtain.className = 'ri-intro-curtain';
    document.body.appendChild(curtain);

    document.body.appendChild(overlay);

    var ctx = canvas.getContext('2d');
    var rafId = 0;
    var finished = false;
    var paintedFirstFrame = false;
    var startTime = performance.now();
    var vw = 1280;
    var vh = 720;

    function resize() {
      var dpr = Math.min(root.devicePixelRatio || 1, 2);
      vw = Math.max(320, root.innerWidth || 1280);
      vh = Math.max(240, root.innerHeight || 720);
      canvas.width = Math.round(vw * dpr);
      canvas.height = Math.round(vh * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function removeCurtain() {
      if (curtain && curtain.parentNode) {
        curtain.parentNode.removeChild(curtain);
      }
      curtain = null;
    }

    function finishImmediate() {
      if (finished) return;
      finished = true;
      if (rafId) root.cancelAnimationFrame(rafId);
      root.removeEventListener('resize', resize);
      removeCurtain();
      if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
      if (activeCleanup === finishImmediate) activeCleanup = null;
      if (onDone) onDone();
    }

    root.addEventListener('resize', resize);
    resize();
    activeCleanup = finishImmediate;

    function render(now) {
      if (finished) return;
      try {
        // Hold a solid black frame for a single frame before revealing the animation
        if (!paintedFirstFrame) {
          paintedFirstFrame = true;
          ctx.fillStyle = '#000000';
          ctx.fillRect(0, 0, vw, vh);
          rafId = root.requestAnimationFrame(function (nextNow) {
            removeCurtain();
            startTime = nextNow;
            render(nextNow);
          });
          return;
        }
        var elapsed = now - startTime;
      var t = elapsed / 1000;
      var unit = Math.min(vw / 1280, vh / 720);
      var isPortrait = vh > vw;

      /* Timeline (seconds):
         0.0 - 0.45: Crisp fade-in with Ri typing on keyboard
         0.45 - 1.95: "Hello World!"
         1.95 - 3.55: "Technology is constantly evolving,"
         3.55 - 4.12: Camera rotates smoothly to reveal the live site monitor cutout (3x faster)
         4.12 - 4.32: Ri spins into Professor Ri teaching robes (3x faster)
         4.32 - 7.92: Professor Ri speaks learning message
         7.92 - 8.52: Professor Ri spins back into regular Ri
         8.52 - 9.52: Ri's right arm reaches out & grabs bottom of window
         9.52 - 10.57: Pulls viewer straight down into the live site
         10.57 - 11.5: Monitor fills viewport -> immediate handoff to apps/index.html
      */
      var fadeIn = smoothstep(0.0, 0.15, t);
      var rotP = easeInOutCubic(smoothstep(3.55, 4.12, t));
      var spinInP = smoothstep(4.12, 4.32, t);
      var spinOutP = smoothstep(7.92, 8.52, t);
      var isProfessor = t >= 4.22 && t < 8.22;
      var spinScaleX = 1;
      if (t >= 4.12 && t < 4.32) {
        spinScaleX = Math.cos(spinInP * Math.PI);
        if (Math.abs(spinScaleX) < 0.08) spinScaleX = spinScaleX < 0 ? -0.08 : 0.08;
      } else if (t >= 7.92 && t < 8.52) {
        spinScaleX = Math.cos(spinOutP * Math.PI);
        if (Math.abs(spinScaleX) < 0.08) spinScaleX = spinScaleX < 0 ? -0.08 : 0.08;
      }
      var reachP = smoothstep(8.52, 9.52, t);
      var pullDownP = smoothstep(9.52, 10.57, t);
      var zoomInP = easeInQuart(smoothstep(9.82, 11.5, t));
      var glowPulse = 0.5 + 0.5 * Math.sin(t * 4.2);

      var baseZoom = lerp(1.0, 1.06, smoothstep(0.0, 3.55, t));

      ctx.clearRect(0, 0, vw, vh);
      ctx.save();
      ctx.translate(vw * 0.5, vh * 0.5);
      ctx.scale(baseZoom, baseZoom);
      ctx.translate(-vw * 0.5, -vh * 0.5);

      // 1. Blue-lit room background
      drawRoom(ctx, vw, vh, rotP, glowPulse, t);

      // 2. Monitor replica swinging into view during rotation
      var monBaseW = isPortrait ? vw * 0.78 : Math.min(vw * 0.58, vh * 0.80 * 1.48);
      var monBaseH = monBaseW / 1.48;
      var monX = lerp(vw * 1.2, isPortrait ? vw * 0.52 : vw * 0.58, rotP);
      var monY = lerp(vh * 0.54, isPortrait ? vh * 0.43 : vh * 0.48, rotP);
      var monScaleX = lerp(0.18, 1.0, rotP);
      var monZoom = lerp(1.0, Math.max(vw / monBaseW, vh / monBaseH) * 1.15, zoomInP);

      var finalMonX = lerp(monX, vw * 0.5, zoomInP);
      var finalMonY = lerp(monY, vh * 0.5, zoomInP);

      // 3. Punch transparent cutout for the real-time rendered apps/index.html monitor
      if (rotP > 0.02) {
        var mw = monBaseW * monScaleX * monZoom;
        var mh = monBaseH * monZoom;
        var bezel = Math.max(8, Math.min(monBaseW * 0.024, 18)) * (1 + zoomInP * 0.4);
        var mx = finalMonX - mw * 0.5;
        var my = finalMonY - mh * 0.5;

        if (zoomInP < 0.5) {
          ctx.save();
          ctx.globalAlpha = 1 - smoothstep(0.05, 0.5, zoomInP);
          // Classic 1990s off-white/beige CRT swivel pedestal stand
          ctx.fillStyle = '#b5ae9a';
          ctx.fillRect(finalMonX - mw * 0.08, finalMonY + mh * 0.5 + bezel * 2.1, mw * 0.16, mh * 0.14);
          ctx.fillStyle = '#e4dfd0';
          ctx.fillRect(finalMonX - mw * 0.22, finalMonY + mh * 0.62 + bezel * 2.1, mw * 0.44, mh * 0.06);
          ctx.strokeStyle = '#78715f';
          ctx.lineWidth = 2;
          ctx.strokeRect(finalMonX - mw * 0.22, finalMonY + mh * 0.62 + bezel * 2.1, mw * 0.44, mh * 0.06);
          ctx.restore();
        }

        drawLiveMonitorFrame(ctx, mx, my, mw, mh, bezel);
      }

      // 4. Pixel-art Mascot Ri (seated behind the desk during Shots 1-2!)
      var riBasePx = isPortrait
        ? Math.max(7, Math.round(Math.min(vw / 24, vh / 52) * 0.88))
        : Math.max(6, Math.round(unit * 12.5));
      var riPx = Math.max(5, Math.round(lerp(riBasePx, riBasePx * (isPortrait ? 0.72 : 0.82), rotP)));
      var riX = lerp(vw * 0.50, isPortrait ? vw * 0.22 : vw * 0.21, rotP) - zoomInP * vw * 0.38;
      var riBottomY = lerp(
        isPortrait ? vh * 0.77 + 12 * riPx : vh * 1.04,
        isPortrait ? vh * 0.96 : vh * 1.02,
        rotP
      ) + zoomInP * vh * 0.22;
      var isTyping = t < 3.4;
      var speaking = (t >= 0.48 && t < 3.5) || (t >= 4.32 && t < 7.82) || (t >= 8.57 && t < 9.67);
      var blink = (t % 3.2) > 3.05 && (t % 3.2) < 3.18;
      var animName = 'idle';
      var frameIdx = 0;
      if (speaking) {
        animName = 'sing';
        frameIdx = Math.floor(t * 7) % 4;
      } else if (isTyping && t < 0.42) {
        animName = 'lookD';
      } else if (rotP > 0.35 && !isProfessor && reachP < 0.15) {
        animName = 'lookR';
      } else if (blink) {
        animName = 'idle';
        frameIdx = 1;
      }
      var bobY = isTyping ? Math.sin(t * 7.5) * 3 * unit : Math.sin(t * 2.4) * 2.5 * unit;

      var anchor = drawPixelRi(ctx, riX, riBottomY, riPx, {
        animName: animName,
        frameIdx: frameIdx,
        bobY: bobY,
        glowPulse: glowPulse,
        typingPhase: t,
        showTypingHands: t < 3.5,
        hideRightArm: reachP > 0.02,
        isProfessor: isProfessor,
        spinScaleX: spinScaleX
      });

      // Gold/purple sparkle burst during professor robe spin transformations
      if ((t >= 4.12 && t < 4.37) || (t >= 7.97 && t < 8.57)) {
        var spT = t < 6 ? smoothstep(4.12, 4.37, t) : smoothstep(7.97, 8.57, t);
        var spR = (28 + spT * 85) * unit;
        ctx.save();
        ctx.globalAlpha = Math.sin(spT * Math.PI);
        ctx.strokeStyle = t < 6 ? '#f6df8c' : '#7dd3fc';
        ctx.lineWidth = Math.max(2, 4 * unit);
        ctx.beginPath();
        ctx.arc(riX, riBottomY - 16 * riPx, spR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // 5. Foreground pixel desk, keyboard, mouse & typing hands IN FRONT of Ri (Shots 1-2)
      if (rotP < 0.99) {
        drawForegroundDesk(ctx, vw, vh, 1 - smoothstep(3.35, 3.85, t), glowPulse, t, isTyping, riPx);
      }

      // 6. Welcome, Professor & pull-in speech bubbles (top-right of Ri's avatar)
      var bubbleUnit = isPortrait ? Math.max(0.62, unit) : unit;
      var bubbleYBase = isPortrait
        ? Math.max(84, (anchor ? anchor.oy : riBottomY - 32 * riPx) + 1 * riPx)
        : (anchor ? anchor.oy : riBottomY - 32 * riPx) + 5.5 * riPx;

      if (t >= 0.42 && t < 3.65) {
        var popIn = easeOutBack(smoothstep(0.42, 0.65, t));
        var popOut = 1 - smoothstep(3.35, 3.62, t);
        var fullMsg = t < 1.9 ? 'Hello World!' : 'Technology is constantly evolving,';
        var msgStart = t < 1.9 ? 0.45 : 1.9;
        var msgDur = t < 1.9 ? 0.45 : 0.85;
        var chars = Math.max(1, Math.floor(((t - msgStart) / msgDur) * fullMsg.length));
        var shownMsg = fullMsg.slice(0, Math.min(fullMsg.length, chars));
        var bx = isPortrait ? Math.min(vw * 0.22, riX - 3 * riPx) : Math.min(vw * 0.58, riX + 10.5 * riPx);
        drawSpeechBubble(ctx, bx, bubbleYBase, shownMsg, popIn * popOut, bubbleUnit, isPortrait ? vw * 0.72 : vw * 0.42);
      } else if (t >= 4.32 && t < 7.92) {
        var profIn = easeOutBack(smoothstep(4.32, 4.6, t));
        var profOut = 1 - smoothstep(7.57, 7.87, t);
        var profMsg = 'and its critical to stay ontop of trends within mathematics, programming, and Information Technology!';
        var profChars = Math.max(1, Math.floor(((t - 4.37) / 2.2) * profMsg.length));
        var shownProf = profMsg.slice(0, Math.min(profMsg.length, profChars));
        var pbx = isPortrait ? Math.max(16, vw * 0.08) : riX + 10 * riPx;
        var pby = isPortrait ? Math.max(145, bubbleYBase) : bubbleYBase - 4 * unit;
        drawSpeechBubble(ctx, pbx, pby, shownProf, profIn * profOut, bubbleUnit, isPortrait ? vw * 0.84 : Math.min(460 * unit, vw * 0.52));
      } else if (t >= 8.57 && t < 9.77) {
        var popIn2 = easeOutBack(smoothstep(8.57, 8.8, t));
        var popOut2 = 1 - smoothstep(9.5, 9.74, t);
        drawSpeechBubble(
          ctx,
          riX + (isPortrait ? 4 : 10) * riPx,
          bubbleYBase,
          'All are welcome :))',
          popIn2 * popOut2,
          bubbleUnit
        );
      }

      // 7. Right shoulder reaches out to the viewer & disappears down past bottom of window
      drawRightShoulderReach(ctx, vw, vh, anchor, reachP, pullDownP, unit);

      ctx.restore();

      // Fade in from black at very beginning
      if (fadeIn < 1) {
        ctx.fillStyle = 'rgba(4, 11, 20, ' + (1 - fadeIn).toFixed(3) + ')';
        ctx.fillRect(0, 0, vw, vh);
      }

      // Immediately hand off straight to the live website apps — no white flash delay
      if (elapsed >= TOTAL_DURATION_MS) {
        finishImmediate();
        return;
      }

      rafId = root.requestAnimationFrame(render);
      } catch (_err) {
        finishImmediate();
      }
    }

    rafId = root.requestAnimationFrame(render);
    return finishImmediate;
  }

  root.RCRiIntro = {
    play: playIntro,
    hasSeen: hasSeenIntro,
    reset: function () {
      try {
        root.localStorage.removeItem(SEEN_KEY);
      } catch (_e) {
        /* ignore */
      }
    }
  };

  if (!isIframe()) {
    var pendingTs = consumePendingTimestamp();
    var now = Date.now();
    var validPending = Boolean(
      pendingTs &&
      now - pendingTs <= MAX_PENDING_AGE_MS &&
      now - pendingTs >= -5000
    );
    if (validPending && !hasSeenIntro() && !prefersReducedMotion()) {
      markIntroSeen();
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function () { playIntro(); }, { once: true });
      } else {
        playIntro();
      }
    }
  }
})(window);
