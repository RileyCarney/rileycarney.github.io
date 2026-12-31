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

    // Left: Doorway with Memory NPC peeking in + warm hallway light -> closes smoothly!
    var doorX = Math.round(rw * 0.015);
    var doorY = Math.round(rh * 0.095);
    var doorW = Math.round(rw * 0.19);
    var doorH = Math.round(rh * 0.88);
    var doorOpen = 1 - easeInOutCubic(smoothstep(0.85, 1.85, t));

    // Warm hallway light spilling diagonally onto the floor through the cracked LEFT (handle) side
    var gapW = doorOpen > 0.01 ? Math.max(1, Math.round(doorW * 0.28 * doorOpen)) : 0;
    if (doorOpen > 0.01) {
      var beamAlpha = Math.min(1, doorOpen * 1.15);

      // Diagonal floor light trapezoid in front of the cracked LEFT side of the door
      rctx.save();
      rctx.globalAlpha = 0.42 * beamAlpha;
      rctx.fillStyle = '#f7d97e';
      rctx.beginPath();
      rctx.moveTo(doorX, doorY + doorH - 2);
      rctx.lineTo(doorX + gapW, doorY + doorH - 2);
      rctx.lineTo(doorX + gapW + Math.round(doorW * 0.65 * doorOpen), rh);
      rctx.lineTo(doorX + Math.round(gapW * 0.25), rh);
      rctx.closePath();
      rctx.fill();
      rctx.restore();

      // Warm lit hallway interior behind the cracked LEFT side
      rctx.fillStyle = '#5c3818';
      rctx.fillRect(doorX, doorY, doorW, doorH);
      rctx.fillStyle = '#9c6628';
      rctx.fillRect(doorX, doorY, gapW, doorH);
      rctx.fillStyle = '#d9a452';
      rctx.fillRect(doorX, doorY + 4, Math.round(gapW * 0.72), doorH - 6);
    }

    // White paneled door hinged on the RIGHT edge; opens/closes on the LEFT (handle) side
    var closedDoorW = doorW - gapW;
    var doorPanelX = doorX + gapW;
    rctx.fillStyle = '#251c17';
    rctx.fillRect(doorX - 2, doorY - 2, doorW + 4, 2);
    rctx.fillRect(doorX - 2, doorY - 2, 2, doorH + 2);
    rctx.fillRect(doorX + doorW, doorY - 2, 2, doorH + 2);
    rctx.fillStyle = '#3d74a3';
    rctx.fillRect(doorPanelX, doorY, closedDoorW, doorH);
    rctx.fillStyle = '#4f8bbf';
    rctx.fillRect(doorPanelX + 2, doorY, Math.max(1, closedDoorW - 4), doorH);

    var pCols = [0.16, 0.56];
    var pRows = [0.06, 0.28, 0.58];
    var pH = [0.17, 0.25, 0.24];
    for (var pr = 0; pr < 3; pr++) {
      for (var pc = 0; pc < 2; pc++) {
        var px = Math.round(doorPanelX + closedDoorW * pCols[pc]);
        var py = Math.round(doorY + doorH * pRows[pr]);
        var pw = Math.max(1, Math.round(closedDoorW * 0.28));
        var ph = Math.round(doorH * pH[pr]);
        rctx.fillStyle = '#285175';
        rctx.fillRect(px, py, pw, ph);
        rctx.fillStyle = '#4177a6';
        if (pw > 2) rctx.fillRect(px + 1, py + 1, pw - 2, ph - 2);
      }
    }
    // Doorknob & deadbolt stay on the LEFT (opening) edge of the door panel
    rctx.fillStyle = '#182638';
    rctx.fillRect(doorPanelX + 2, Math.round(doorY + doorH * 0.53), 3, 3);
    rctx.fillStyle = '#7bb8e6';
    rctx.fillRect(doorPanelX + 2, Math.round(doorY + doorH * 0.58), Math.min(5, Math.max(2, closedDoorW - 2)), 2);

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

    // Draw exact high-res pixel-art Memory NPC peeking past the open doorway
    // (cycling ORB_IDLE_A / ORB_IDLE_B with swaying side ponytails & moving hair!)
    if (doorOpen > 0.02 && root.RCRiMemory && root.RCRiMemory.ANIMATIONS && root.RCRiMemory.PALETTE) {
      var memFrames = root.RCRiMemory.ANIMATIONS.idle;
      var memFrameIdx = memFrames ? (Math.floor(t * 4.5) % memFrames.length) : 0;
      var memFrame = memFrames && memFrames[memFrameIdx];
      var memPal = root.RCRiMemory.PALETTE;
      if (memFrame) {
        var scaleX = drawW / rw;
        var scaleY = drawH / rh;
        var dLeft = drawX + (doorX + offsetX) * scaleX;
        var dTop = drawY + doorY * scaleY;
        var dWidth = doorW * scaleX;
        var dHeight = doorH * scaleY;
        var cDoorW = closedDoorW * scaleX;
        var gapLeft = dLeft;
        var gapWidth = Math.max(0, dWidth - (closedDoorW * scaleX));
        if (gapWidth > 2) {
          var mScale = Math.max(2, Math.round(Math.min(scaleX, scaleY) * 0.96));
          var mw = (root.RCRiMemory.WIDTH || 24) * mScale;
          var mh = memFrame.length * mScale;
          var pullBack = easeInOutCubic(smoothstep(0.75, 1.55, t));
          // Peek diagonally out of the LEFT (handle) crack, then retreat rightward behind the door
          var mx = Math.round(gapLeft + Math.max(-4, gapWidth - mw * 0.72) + pullBack * (mw * 0.75));
          var my = Math.round(dTop + dHeight * 0.37 + Math.sin(t * 6.0) * 2);
          var peekCx = mx + mw * 0.5;
          var peekCy = my + mh * 0.5;
          var hairSway = Math.round(Math.sin(t * 7.5) * 1.4) * mScale;
          ctx.save();
          ctx.beginPath();
          ctx.rect(gapLeft, dTop, gapWidth, dHeight);
          ctx.clip();
          ctx.translate(peekCx, peekCy);
          ctx.rotate(0.14 * (1 - pullBack * 0.5));
          ctx.translate(-peekCx, -peekCy);
          ctx.imageSmoothingEnabled = false;

          // Moving side ponytails / loose hair strands behind/beside Memory NPC's head
          // Right ponytail (clearly visible in the doorway crack!)
          ctx.fillStyle = '#0d0b10';
          ctx.fillRect(mx + 18 * mScale, my + 7 * mScale, 2 * mScale, 5 * mScale);
          ctx.fillRect(mx + 19 * mScale + hairSway * 0.5, my + 12 * mScale, 2 * mScale, 4 * mScale);
          ctx.fillRect(mx + 20 * mScale + hairSway, my + 15 * mScale, 2 * mScale, 4 * mScale);
          ctx.fillStyle = '#2e2636';
          ctx.fillRect(mx + 18 * mScale, my + 8 * mScale, mScale, 2 * mScale);

          // Left swaying ponytail strand
          ctx.fillStyle = '#0d0b10';
          ctx.fillRect(mx + 2 * mScale, my + 7 * mScale, 2 * mScale, 5 * mScale);
          ctx.fillRect(mx + 1 * mScale - hairSway * 0.5, my + 12 * mScale, 2 * mScale, 4 * mScale);
          ctx.fillRect(mx + 0 * mScale - hairSway, my + 15 * mScale, 2 * mScale, 4 * mScale);
          ctx.fillStyle = '#2e2636';
          ctx.fillRect(mx + 2 * mScale, my + 8 * mScale, mScale, 2 * mScale);

          // Exact Memory NPC sprite matrix from ri-memory.js
          for (var mr = 0; mr < memFrame.length; mr++) {
            var mline = memFrame[mr];
            for (var mc = 0; mc < mline.length; mc++) {
              var mcol = memPal[mline.charAt(mc)];
              if (!mcol) continue;
              ctx.fillStyle = mcol;
              ctx.fillRect(mx + mc * mScale, my + mr * mScale, mScale, mScale);
            }
          }
          ctx.restore();
        }
      }
    }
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

      // Hanging pixel headset cable extending past the bottom of the screen
      drawPixelRect(ctx, ox, oy, 21, 9, 0.7, 5, px, '#0a0a0f');
      drawPixelRect(ctx, ox, oy, 20, 14, 0.7, 5, px, '#0a0a0f');
      drawPixelRect(ctx, ox, oy, 19, 19, 0.7, 28, px, '#0a0a0f');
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
  function drawForegroundDesk(ctx, w, h, alpha, glowPulse, typingPhase, isTyping, riPx, riX) {
    if (alpha <= 0.01) return;
    var unit = Math.min(w / 1280, h / 720);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.imageSmoothingEnabled = false;

    var deskY = Math.round(h * 0.77);
    var deskH = h - deskY;

    // Warm brown wooden desk surface matching the monitor scene
    ctx.fillStyle = '#4a2e1a';
    ctx.fillRect(0, deskY, w, deskH);
    ctx.fillStyle = '#633e24';
    ctx.fillRect(0, deskY, w, Math.round(deskH * 0.36));
    // Warm lit top edge highlight
    ctx.fillStyle = glowPulse > 0.5 ? '#9c6b43' : '#855836';
    ctx.fillRect(0, deskY, w, Math.max(3, Math.round(4 * unit)));
    // Subtle wood grain planks
    ctx.fillStyle = '#3d2412';
    ctx.fillRect(0, Math.round(deskY + deskH * 0.42), w, deskH);
    ctx.fillStyle = '#4f311c';
    ctx.fillRect(0, Math.round(deskY + deskH * 0.54), w, Math.max(2, Math.round(3 * unit)));
    ctx.fillRect(0, Math.round(deskY + deskH * 0.72), w, Math.max(2, Math.round(3 * unit)));

    // Desk mat under keyboard & mouse
    var matW = Math.round(Math.min(540 * unit, w * 0.74));
    var matH = Math.round(deskH * 0.38);
    var matX = Math.round((w - matW) * 0.5);
    var matY = Math.round(deskY + 10 * unit);
    ctx.fillStyle = '#291a0f';
    ctx.fillRect(matX, matY, matW, matH);
    ctx.strokeStyle = '#6e4729';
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

    // Keycaps grid geometry
    var rows = 3;
    var cols = 12;
    var padX = Math.round(10 * unit);
    var padY = Math.round(7 * unit);
    var keyGap = Math.max(2, Math.round(3 * unit));
    var keyW = Math.floor((kbW - padX * 2 - keyGap * (cols - 1)) / cols);
    var keyH = Math.floor((kbH - padY * 2 - keyGap * (rows - 1)) / rows);

    // Precompute exact robot hand & fingertip poses FIRST so keys ONLY light up
    // when a pressed fingertip physically hits that exact keycap on desktop & mobile.
    var handPoses = [];
    var pressedTips = [];
    if (isTyping) {
      var p = Math.max(4, Math.round((riPx || 12) * 0.82));
      var tp = typingPhase || 0;
      var lTap = Math.round(Math.sin(tp * 15) * 2.5 * unit);
      var rTap = Math.round(Math.sin(tp * 15 + Math.PI * 0.85) * 2.5 * unit);
      var lShiftX = Math.round(Math.sin(tp * 4.2) * 14 * unit);
      var rShiftX = Math.round(Math.cos(tp * 3.8) * 14 * unit);
      var lhx = kbX + Math.round(kbW * 0.22) + lShiftX;
      var lhy = kbY - Math.round(14 * unit) + lTap;
      var rhx = kbX + Math.round(kbW * 0.62) + rShiftX;
      var rhy = kbY - Math.round(14 * unit) + rTap;

      function computeHandPose(hx, hy, handSeed, sideDir) {
        var palmW = Math.round(p * 3.4);
        var palmH = Math.round(p * 1.45);
        var baseOffsets = [0.1, 0.36, 0.64, 0.9];
        var fingers = [];
        for (var fi = 0; fi < 4; fi++) {
          var kx0 = hx + Math.round(palmW * baseOffsets[fi]);
          var ky0 = hy + palmH;
          var spreadX = (fi - 1.5) * (kbW * 0.052) + sideDir * (2 * unit);
          var wave = Math.sin(tp * (22 + fi * 3.1) + handSeed + fi * 1.7);
          var midX = kx0 + spreadX * 0.55;
          var midY = ky0 + kbH * (0.28 + 0.06 * Math.abs(fi - 1.5));
          var tips = [];
          for (var sub = -1; sub <= 1; sub += 2) {
            var tipPhase = Math.sin(tp * (26 + fi * 4.2 + sub * 5) + handSeed * 2 + fi);
            var tipDown = tipPhase > 0.25;
            var rawDx = spreadX * 0.48 + sub * (8.5 * unit) + wave * (3.6 * unit);
            var rawDy = Math.max(6 * unit, kbH * (tipDown ? 0.44 : 0.30));
            var minAng = 30 * (Math.PI / 180);
            var maxAng = 70 * (Math.PI / 180);
            var segLen = Math.hypot(rawDx, rawDy);
            var dirX = rawDx < 0 ? -1 : 1;
            var absAng = Math.atan2(rawDy, Math.abs(rawDx));
            var switchSeed = Math.sin(Math.floor(tp * 8 + fi * 2.7 + sub * 1.9 + handSeed) * 12.9898);
            var angleSwitch = ((fi + (sub > 0 ? 1 : 0)) % 2 === 0) ? (switchSeed * 12 * (Math.PI / 180)) : 0;
            var clampedAng = Math.max(minAng, Math.min(maxAng, absAng + angleSwitch));
            var tipX = midX + dirX * Math.cos(clampedAng) * segLen;
            var tipY = midY + Math.sin(clampedAng) * segLen;
            tips.push({ x: tipX, y: tipY, down: tipDown });
            if (tipDown) pressedTips.push({ x: tipX, y: tipY });
          }
          fingers.push({ kx0: kx0, ky0: ky0, midX: midX, midY: midY, tips: tips });
        }
        return { hx: hx, hy: hy, palmW: palmW, palmH: palmH, sideDir: sideDir, fingers: fingers };
      }

      handPoses.push(computeHandPose(lhx, lhy, 0.0, -1));
      handPoses.push(computeHandPose(rhx, rhy, 3.1, 1));
    }

    // Draw keycaps — light up ONLY when a pressed fingertip is inside that keycap
    for (var kr = 0; kr < rows; kr++) {
      for (var kc = 0; kc < cols; kc++) {
        var kx = kbX + padX + kc * (keyW + keyGap);
        var ky = kbY + padY + kr * (keyH + keyGap);
        var lit = false;
        for (var pt = 0; pt < pressedTips.length; pt++) {
          var tipPt = pressedTips[pt];
          if (tipPt.x >= kx && tipPt.x <= kx + keyW && tipPt.y >= ky && tipPt.y <= ky + keyH) {
            lit = true;
            break;
          }
        }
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

    // Draw both precomputed forearms, palms & articulated robot fingers on top
    if (isTyping) {
      for (var hp = 0; hp < handPoses.length; hp++) {
        var pose = handPoses[hp];
        var armBaseX = (typeof riX === 'number' ? riX : w * 0.5) + pose.sideDir * ((riPx || 12) * 5.2);
        var armBaseY = deskY - Math.round(14 * unit);
        var wristX = pose.hx + Math.round(pose.palmW * 0.5);
        var wristY = pose.hy + Math.round(pose.palmH * 0.25);
        var armThick = Math.max(10, Math.round(pose.palmW * 0.76));

        ctx.save();
        ctx.lineCap = 'square';
        ctx.strokeStyle = '#0e0e14';
        ctx.lineWidth = armThick + 4;
        ctx.beginPath();
        ctx.moveTo(armBaseX, armBaseY);
        ctx.lineTo(wristX, wristY);
        ctx.stroke();
        ctx.strokeStyle = '#15151c';
        ctx.lineWidth = armThick;
        ctx.beginPath();
        ctx.moveTo(armBaseX, armBaseY);
        ctx.lineTo(wristX, wristY);
        ctx.stroke();
        ctx.strokeStyle = '#343444';
        ctx.lineWidth = Math.max(2, Math.round(armThick * 0.18));
        ctx.beginPath();
        ctx.moveTo(armBaseX + pose.sideDir * Math.round(armThick * 0.26), armBaseY);
        ctx.lineTo(wristX + pose.sideDir * Math.round(armThick * 0.26), wristY);
        ctx.stroke();
        ctx.restore();

        // Main palm / knuckle housing
        ctx.fillStyle = '#2a1745';
        ctx.fillRect(pose.hx - 2, pose.hy - 2, pose.palmW + 4, pose.palmH + 4);
        ctx.fillStyle = '#f4f4f8';
        ctx.fillRect(pose.hx, pose.hy, pose.palmW, pose.palmH);

        // Fingers
        for (var fIdx = 0; fIdx < pose.fingers.length; fIdx++) {
          var fg = pose.fingers[fIdx];
          ctx.strokeStyle = '#2a1745';
          ctx.lineWidth = Math.max(3, Math.round(4.5 * unit));
          ctx.beginPath();
          ctx.moveTo(fg.kx0, fg.ky0);
          ctx.lineTo(fg.midX, fg.midY);
          ctx.stroke();
          ctx.strokeStyle = '#e4dfd0';
          ctx.lineWidth = Math.max(2, Math.round(2.8 * unit));
          ctx.beginPath();
          ctx.moveTo(fg.kx0, fg.ky0);
          ctx.lineTo(fg.midX, fg.midY);
          ctx.stroke();

          ctx.fillStyle = '#64748b';
          ctx.fillRect(Math.round(fg.midX - 2.5 * unit), Math.round(fg.midY - 2 * unit), Math.round(5 * unit), Math.round(4 * unit));

          for (var tIdx = 0; tIdx < fg.tips.length; tIdx++) {
            var tip = fg.tips[tIdx];
            ctx.strokeStyle = '#475569';
            ctx.lineWidth = Math.max(2, Math.round(2.4 * unit));
            ctx.beginPath();
            ctx.moveTo(fg.midX, fg.midY);
            ctx.lineTo(tip.x, tip.y);
            ctx.stroke();
            ctx.strokeStyle = '#cbd5e1';
            ctx.lineWidth = Math.max(1, Math.round(1.2 * unit));
            ctx.beginPath();
            ctx.moveTo(fg.midX, fg.midY);
            ctx.lineTo(tip.x, tip.y);
            ctx.stroke();
          }
        }
      }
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
    var interactedBeforeFinish = false;
    var startTime = performance.now();
    var vw = 1280;
    var vh = 720;

    function onEarlyInteract() {
      if (finished || interactedBeforeFinish) return;
      interactedBeforeFinish = true;
      removeInteractListeners();
    }

    function addInteractListeners() {
      overlay.addEventListener('pointerdown', onEarlyInteract, true);
      overlay.addEventListener('mousedown', onEarlyInteract, true);
      overlay.addEventListener('touchstart', onEarlyInteract, { capture: true, passive: true });
      root.addEventListener('keydown', onEarlyInteract, true);
    }

    function removeInteractListeners() {
      overlay.removeEventListener('pointerdown', onEarlyInteract, true);
      overlay.removeEventListener('mousedown', onEarlyInteract, true);
      overlay.removeEventListener('touchstart', onEarlyInteract, true);
      root.removeEventListener('keydown', onEarlyInteract, true);
    }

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
      removeInteractListeners();
      removeCurtain();
      if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
      if (activeCleanup === finishImmediate) activeCleanup = null;
      if (interactedBeforeFinish) {
        root.__carnsiIntroInteracted = true;
        try {
          root.dispatchEvent(new CustomEvent('carnsi:ri-intro-interacted'));
        } catch (_e) { /* ignore */ }
      }
      if (onDone) onDone();
    }

    root.addEventListener('resize', resize);
    addInteractListeners();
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
      var isProfessor = t >= 4.22 && t < 8.22;
      var spinScaleX = 1;
      if (t >= 4.12 && t < 4.32) {
        spinScaleX = Math.cos(spinInP * Math.PI);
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
      var monX = lerp(vw * 1.2, isPortrait ? vw * 0.50 : vw * 0.58, rotP);
      var monY = lerp(vh * 0.54, isPortrait ? vh * 0.37 : vh * 0.48, rotP);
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

          // Thick cable running into the computer from off the right edge of the screen
          var cableY = isPortrait
            ? (finalMonY + mh * 0.68 + bezel * 2.1 + Math.max(46, mh * 0.34) * 0.52)
            : (finalMonY + mh * 0.42);
          var cableTargetX = isPortrait ? (finalMonX + mw * 0.52) : (finalMonX + mw * 0.5 + bezel * 1.8);
          ctx.save();
          ctx.strokeStyle = '#181822';
          ctx.lineWidth = Math.max(5, 7 * unit);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(vw + 16, cableY + 42 * unit);
          ctx.bezierCurveTo(vw - 24 * unit, cableY + 58 * unit, cableTargetX + 36 * unit, cableY - 8 * unit, cableTargetX, cableY);
          ctx.stroke();
          ctx.strokeStyle = '#384152';
          ctx.lineWidth = Math.max(1.5, 2 * unit);
          ctx.beginPath();
          ctx.moveTo(vw + 16, cableY + 40 * unit);
          ctx.bezierCurveTo(vw - 24 * unit, cableY + 56 * unit, cableTargetX + 36 * unit, cableY - 10 * unit, cableTargetX, cableY - 2);
          ctx.stroke();
          ctx.restore();

          // Warm wooden desk that the computer & Mascot Ri stand on
          // On mobile portrait, raise the back edge past the top/back of the horizontal PC box!
          var pcBoxTopY = finalMonY + mh * 0.68 + bezel * 2.1;
          var woodDeskY = Math.round(isPortrait ? Math.min(vh * 0.54, pcBoxTopY - 12) : (vh * 0.90));
          var woodDeskH = vh - woodDeskY + 40;
          ctx.fillStyle = '#5c3a21';
          ctx.fillRect(-40, woodDeskY, vw + 80, woodDeskH);
          // Warm lit top edge highlight (back edge of desk)
          ctx.fillStyle = '#8a5a36';
          ctx.fillRect(-40, woodDeskY, vw + 80, Math.max(4, Math.round(5 * unit)));
          // Pixel wood grain planks across the desk surface
          ctx.fillStyle = '#472b17';
          var grainStep = Math.round(isPortrait ? 32 : 18 * unit);
          for (var wg = woodDeskY + grainStep; wg < vh + 20; wg += grainStep) {
            ctx.fillRect(-40, wg, vw + 80, Math.max(2, Math.round(2.5 * unit)));
          }
          ctx.fillStyle = '#6e4729';
          ctx.fillRect(Math.round(vw * 0.14), woodDeskY + Math.round(20 * unit), Math.round(vw * 0.24), Math.max(2, Math.round(3 * unit)));
          ctx.fillRect(Math.round(vw * 0.56), woodDeskY + Math.round(34 * unit), Math.round(vw * 0.28), Math.max(2, Math.round(3 * unit)));

          // Scattered pile of Magic: The Gathering cards across the wooden desk
          // (mix of face-up colored cards and iconic face-down MTG card backs!)
          var mtgCards = [
            { faceDown: true,  rot: -0.48, dx: -145, dy: 14 }, // Leftmost back
            { faceDown: false, color: '#1d4ed8', art: '#60a5fa', rot: 0.32,  dx: -112, dy: 2 },  // Blue
            { faceDown: true,  rot: 0.14,  dx: -78,  dy: 16 }, // Center-left back
            { faceDown: false, color: '#15803d', art: '#4ade80', rot: -0.26, dx: -44,  dy: 6 },  // Green
            { faceDown: true,  rot: -0.18, dx: -14,  dy: 12 }, // Center back
            { faceDown: false, color: '#b91c1c', art: '#fb7185', rot: 0.22,  dx: 12,   dy: 2 },  // Red
            { faceDown: false, color: '#581c87', art: '#c084fc', rot: -0.09, dx: 34,   dy: 14 }, // Black/Purple
            { faceDown: true,  rot: 0.42,  dx: 48,   dy: 4 }   // Top-right back
          ];
          var mtgBaseX = vw - Math.round((isPortrait ? 72 : 112) * Math.max(0.8, unit));
          var mtgBaseY = Math.round(isPortrait ? (vh * 0.90) : (woodDeskY + 22 * Math.max(0.75, unit)));
          var cardScale = Math.max(0.78, unit * (isPortrait ? 1.08 : 1.05));
          for (var mc = 0; mc < mtgCards.length; mc++) {
            var card = mtgCards[mc];
            ctx.save();
            ctx.translate(mtgBaseX + card.dx * cardScale, mtgBaseY + card.dy * cardScale);
            ctx.rotate(card.rot);
            ctx.scale(cardScale, cardScale);
            // Drop shadow & iconic thick black MTG border
            ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
            ctx.fillRect(-13, -19, 28, 40);
            ctx.fillStyle = '#0c0c10';
            ctx.fillRect(-14, -20, 28, 40);

            if (card.faceDown) {
              // Classic MTG card back: dark brown frame + copper oval + lavender rim
              ctx.fillStyle = '#5c3b20';
              ctx.fillRect(-12, -18, 24, 36);
              ctx.strokeStyle = '#9e7545';
              ctx.lineWidth = 1;
              ctx.strokeRect(-11.5, -17.5, 23, 35);

              // Copper/orange central oval with lavender border
              ctx.fillStyle = '#b86f3d';
              ctx.strokeStyle = '#8da2cf';
              ctx.lineWidth = 1.4;
              ctx.beginPath();
              ctx.ellipse(0, 0, 9.2, 15.2, 0, 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();

              // Stylized blue "MAGIC" crest across upper oval
              ctx.fillStyle = '#4c8cd4';
              ctx.fillRect(-8, -9.5, 16, 4);
              ctx.fillStyle = '#b5d6fa';
              ctx.fillRect(-7, -8.5, 14, 1.5);

              // 5-color mana pentagon dots (W, U, B, R, G)
              var manaDots = [
                { x: 0,    y: -1.5, c: '#f5e27a' }, // White/Yellow
                { x: 4.5,  y: 1.5,  c: '#38bdf8' }, // Blue
                { x: 2.8,  y: 6.2,  c: '#1c1917' }, // Black
                { x: -2.8, y: 6.2,  c: '#ef4444' }, // Red
                { x: -4.5, y: 1.5,  c: '#4ade80' }  // Green
              ];
              for (var md = 0; md < manaDots.length; md++) {
                ctx.fillStyle = manaDots[md].c;
                ctx.fillRect(manaDots[md].x - 1.3, manaDots[md].y - 1.3, 2.6, 2.6);
              }

              // Iconic teal DECKMASTER banner near bottom of oval
              ctx.fillStyle = '#6ec6c6';
              ctx.fillRect(-7.5, 11, 15, 3);
              ctx.fillStyle = '#1e3a3a';
              ctx.fillRect(-6, 12, 12, 1);
            } else {
              // Colored face-up mana frame
              ctx.fillStyle = card.color;
              ctx.fillRect(-12, -18, 24, 36);
              ctx.fillStyle = '#e7e5e4';
              ctx.fillRect(-10, -16, 20, 4);
              ctx.fillStyle = card.art;
              ctx.fillRect(-10, -10, 20, 14);
              ctx.fillStyle = '#f5f5f4';
              ctx.fillRect(-10, 6, 20, 10);
              ctx.fillStyle = '#57534e';
              ctx.fillRect(-8, 9, 14, 1.5);
              ctx.fillRect(-8, 12, 11, 1.5);
            }
            ctx.restore();
          }

          // Classic 1990s off-white/beige CRT swivel pedestal stand
          ctx.fillStyle = '#b5ae9a';
          ctx.fillRect(finalMonX - mw * 0.08, finalMonY + mh * 0.5 + bezel * 2.1, mw * 0.16, mh * 0.14);
          ctx.fillStyle = '#e4dfd0';
          ctx.fillRect(finalMonX - mw * 0.22, finalMonY + mh * 0.62 + bezel * 2.1, mw * 0.44, mh * 0.06);
          ctx.strokeStyle = '#78715f';
          ctx.lineWidth = 2;
          ctx.strokeRect(finalMonX - mw * 0.22, finalMonY + mh * 0.62 + bezel * 2.1, mw * 0.44, mh * 0.06);

          // On mobile portrait, sit the CRT monitor on top of a horizontal
          // 1990s white/beige desktop PC case with floppy drive & retro hardware!
          if (isPortrait) {
            var caseW = mw * 1.06;
            var caseH = Math.max(46, mh * 0.34);
            var caseX = finalMonX - caseW * 0.5;
            var caseY = finalMonY + mh * 0.68 + bezel * 2.1;

            // Drop shadow under desktop box
            ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
            ctx.fillRect(caseX + 4, caseY + 4, caseW, caseH);

            // Main off-white/beige chassis
            ctx.fillStyle = '#e4dfd0';
            ctx.fillRect(caseX, caseY, caseW, caseH);
            // Bright top highlight bevel
            ctx.fillStyle = '#f7f4eb';
            ctx.fillRect(caseX, caseY, caseW, 4);
            // Shaded bottom edge
            ctx.fillStyle = '#a69f8c';
            ctx.fillRect(caseX, caseY + caseH - 4, caseW, 4);
            // Crisp dark border
            ctx.strokeStyle = '#3d392e';
            ctx.lineWidth = 2;
            ctx.strokeRect(caseX, caseY, caseW, caseH);

            // Left side: horizontal cooling vent louvers
            var ventX = caseX + caseW * 0.05;
            var ventW = caseW * 0.22;
            ctx.fillStyle = '#78715f';
            for (var vi = 0; vi < 5; vi++) {
              ctx.fillRect(ventX, caseY + caseH * (0.24 + vi * 0.12), ventW, 2);
            }

            // Middle: 5.25" CD-ROM drive bay
            var cdX = caseX + caseW * 0.32;
            var cdY = caseY + caseH * 0.18;
            var cdW = caseW * 0.36;
            var cdH = caseH * 0.28;
            ctx.fillStyle = '#d4cebc';
            ctx.fillRect(cdX, cdY, cdW, cdH);
            ctx.strokeStyle = '#78715f';
            ctx.lineWidth = 1.5;
            ctx.strokeRect(cdX, cdY, cdW, cdH);
            ctx.fillStyle = '#5c5749';
            ctx.fillRect(cdX + 6, cdY + cdH * 0.42, cdW - 22, 2);
            // Eject button & tiny green CD LED
            ctx.fillStyle = '#b5ae9a';
            ctx.fillRect(cdX + cdW - 12, cdY + cdH * 0.3, 8, cdH * 0.4);
            ctx.fillStyle = '#22c55e';
            ctx.fillRect(cdX + 6, cdY + cdH * 0.72, 4, 2);

            // Lower middle: 3.5" Floppy disk drive
            var fdX = cdX + caseW * 0.03;
            var fdY = caseY + caseH * 0.56;
            var fdW = caseW * 0.28;
            var fdH = caseH * 0.26;
            ctx.fillStyle = '#cfc9b8';
            ctx.fillRect(fdX, fdY, fdW, fdH);
            ctx.strokeStyle = '#78715f';
            ctx.strokeRect(fdX, fdY, fdW, fdH);
            // Floppy slot
            ctx.fillStyle = '#26231d';
            ctx.fillRect(fdX + 5, fdY + fdH * 0.36, fdW - 16, Math.max(2, fdH * 0.22));
            // Eject button & amber activity LED
            ctx.fillStyle = '#9c9684';
            ctx.fillRect(fdX + fdW - 9, fdY + fdH * 0.32, 6, fdH * 0.36);
            ctx.fillStyle = '#f59e0b';
            ctx.fillRect(fdX + 5, fdY + fdH * 0.72, 4, 2);

            // Right side: old-school power switch, turbo & reset buttons, LEDs, keylock
            var pwrX = caseX + caseW * 0.76;
            var pwrY = caseY + caseH * 0.24;
            ctx.fillStyle = '#b5ae9a';
            ctx.fillRect(pwrX, pwrY, caseW * 0.14, caseH * 0.28);
            ctx.strokeStyle = '#5c5749';
            ctx.strokeRect(pwrX, pwrY, caseW * 0.14, caseH * 0.28);
            // Red turbo/power stripe
            ctx.fillStyle = '#c0392b';
            ctx.fillRect(pwrX + 4, pwrY + 4, caseW * 0.14 - 8, 3);
            // Small reset button & green/amber status LEDs
            ctx.fillStyle = '#9c9684';
            ctx.fillRect(pwrX, caseY + caseH * 0.62, 8, 6);
            ctx.fillStyle = '#22c55e';
            ctx.fillRect(pwrX + 14, caseY + caseH * 0.64, 4, 4);
            ctx.fillStyle = '#f59e0b';
            ctx.fillRect(pwrX + 22, caseY + caseH * 0.64, 4, 4);
          }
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
        drawForegroundDesk(ctx, vw, vh, 1 - smoothstep(3.35, 3.85, t), glowPulse, t, isTyping, riPx, riX);
      }

      // 6. Welcome, Professor & pull-in speech bubbles (top-right of Ri's avatar on desktop & mobile)
      var bubbleUnit = isPortrait ? Math.max(0.62, unit) : unit;
      var bubbleYBase = isPortrait
        ? Math.max(84, (anchor ? anchor.oy : riBottomY - 32 * riPx) + 3.5 * riPx)
        : (anchor ? anchor.oy : riBottomY - 32 * riPx) + 5.5 * riPx;
      var rightBubbleX = Math.min(vw - 150 * bubbleUnit, riX + (isPortrait ? 6.5 : 10.5) * riPx);
      var rightBubbleMaxW = Math.max(140 * bubbleUnit, vw - rightBubbleX - 18);

      if (t >= 0.42 && t < 3.65) {
        var popIn = easeOutBack(smoothstep(0.42, 0.65, t));
        var popOut = 1 - smoothstep(3.35, 3.62, t);
        var fullMsg = t < 1.9 ? 'Hello World!' : 'Technology is constantly evolving,';
        var msgStart = t < 1.9 ? 0.45 : 1.9;
        var msgDur = t < 1.9 ? 0.45 : 0.85;
        var chars = Math.max(1, Math.floor(((t - msgStart) / msgDur) * fullMsg.length));
        var shownMsg = fullMsg.slice(0, Math.min(fullMsg.length, chars));
        drawSpeechBubble(ctx, rightBubbleX, bubbleYBase, shownMsg, popIn * popOut, bubbleUnit, isPortrait ? rightBubbleMaxW : vw * 0.42);
      } else if (t >= 4.32 && t < 7.92) {
        var profIn = easeOutBack(smoothstep(4.32, 4.6, t));
        var profOut = 1 - smoothstep(7.57, 7.87, t);
        var profMsg = 'so we must always be learning!';
        var profChars = Math.max(1, Math.floor(((t - 4.37) / 1.2) * profMsg.length));
        var shownProf = profMsg.slice(0, Math.min(profMsg.length, profChars));
        var pby = isPortrait ? Math.max(130, bubbleYBase) : bubbleYBase - 4 * unit;
        drawSpeechBubble(ctx, rightBubbleX, pby, shownProf, profIn * profOut, bubbleUnit, isPortrait ? rightBubbleMaxW : Math.min(460 * unit, vw * 0.52));
      } else if (t >= 8.57 && t < 9.77) {
        var popIn2 = easeOutBack(smoothstep(8.57, 8.8, t));
        var popOut2 = 1 - smoothstep(9.5, 9.74, t);
        drawSpeechBubble(
          ctx,
          rightBubbleX,
          bubbleYBase,
          'All are welcome :))',
          popIn2 * popOut2,
          bubbleUnit,
          isPortrait ? rightBubbleMaxW : undefined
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
