/* ==========================================================================
   apps/system/mascot/ri-karaoke.js
   "Karaoke" animation module for Ri:
     - Shines a warm theatrical spotlight cone onto Ri at his current spot.
     - Rolls down a glowing pixel projector screen beside him with scrolling
       karaoke lyrics and a bouncing beat-synced highlight ball.
     - Draws a held microphone, floating pixel music notes, and beat sway.
   ========================================================================== */
(function (root) {
  'use strict';

  var DURATION_S = 14.0;
  var SCREEN_SKEW = 14;
  var STAND_HEIGHT = 28;

  var LYRICS = [
    'Never gonna drop a hold',
    'Climb up high into the glow',
    'Tuxedo sharp, hex head bright',
    'Bouldering through the neon night'
  ];

  var NOTE_COLORS = ['#ff6b9d', '#ffd93d', '#6bcb77', '#4d96ff', '#c77dff'];

  function createSession(opts) {
    var o = opts || {};
    var vw = Number(o.viewportWidth) || 1024;
    var vh = Number(o.viewportHeight) || 768;
    var sw = Number(o.spriteWidth) || 72;
    var sh = Number(o.spriteHeight) || 96;
    var x = Number(o.x) || 200;
    var y = Number(o.y) || (vh - sh - 38);

    // Compact angled projector screen facing Ri (placed on the side with more room)
    var screenW = 112;
    var screenH = 74;
    var floorLimit = typeof o.floorBottom === 'number' && isFinite(o.floorBottom)
      ? o.floorBottom
      : (y + sh);
    var placeLeft = (x + sw / 2) > vw * 0.55;
    var screenX = placeLeft
      ? Math.max(16, x - screenW - 22)
      : Math.min(vw - screenW - 16, x + sw + 22);
    // Keep the tilted screen and its stand base cleanly above the floor / mobile dock.
    var maxScreenY = floorLimit - screenH - SCREEN_SKEW / 2 - STAND_HEIGHT;
    var screenY = Math.max(40, Math.min(maxScreenY, y + 4));

    return {
      x: x,
      y: y,
      floorBottom: floorLimit,
      elapsed: 0,
      duration: DURATION_S,
      screenX: screenX,
      screenY: screenY,
      screenW: screenW,
      screenH: screenH,
      placeLeft: placeLeft,
      notes: [],
      noteTimer: 0,
      motes: Array.from({ length: 14 }, function (_, i) {
        return {
          px: (i / 14),
          py: ((i * 37) % 100) / 100,
          speed: 0.06 + (i % 4) * 0.025,
          size: 2 + (i % 2)
        };
      }),
      bgNotes: Array.from({ length: 10 }, function (_, i) {
        return {
          px: ((i * 19 + 7) % 94 + 3) / 100,
          py: ((i * 29) % 100) / 100,
          speed: 0.035 + (i % 3) * 0.015,
          glyph: i % 2 === 0 ? '\u266A' : '\u266B',
          color: NOTE_COLORS[i % NOTE_COLORS.length]
        };
      }),
      screenNotes: [],
      screenNoteTimer: 0
    };
  }

  function clamp01(v) {
    return Math.max(0, Math.min(1, v));
  }

  function easeOutCubic(t) {
    var u = 1 - clamp01(t);
    return 1 - u * u * u;
  }

  function easeInOutQuad(t) {
    var x = clamp01(t);
    return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
  }

  function step(session, dt) {
    if (!session) return false;
    session.elapsed += dt;
    if (session.elapsed >= session.duration) return false;

    // Wait briefly for the spotlight to settle before spawning music notes
    if (session.elapsed >= 0.45) {
      session.noteTimer += dt;
      if (session.noteTimer >= 0.28) {
        session.noteTimer = 0;
        var goRight = Math.random() < 0.65;
        session.notes.push({
          dx: goRight ? (6 + Math.random() * 14) : ((Math.random() - 0.3) * 16),
          dy: -Math.random() * 6,
          vx: goRight ? (16 + Math.random() * 24) : ((Math.random() - 0.2) * 18),
          vy: -38 - Math.random() * 24,
          life: 0,
          maxLife: 1.35 + Math.random() * 0.45,
          color: NOTE_COLORS[Math.floor(Math.random() * NOTE_COLORS.length)],
          glyph: Math.random() < 0.5 ? '\u266A' : '\u266B'
        });
      }
    }

    for (var i = session.notes.length - 1; i >= 0; i--) {
      var n = session.notes[i];
      n.life += dt;
      n.dx += n.vx * dt + Math.sin(n.life * 6) * 6 * dt;
      n.dy += n.vy * dt;
      if (n.life >= n.maxLife) session.notes.splice(i, 1);
    }

    for (var m = 0; m < session.motes.length; m++) {
      var mote = session.motes[m];
      mote.py += mote.speed * dt;
      if (mote.py > 1) mote.py = 0;
    }

    if (session.bgNotes) {
      for (var bn = 0; bn < session.bgNotes.length; bn++) {
        var bg = session.bgNotes[bn];
        bg.py -= bg.speed * dt;
        if (bg.py < -0.05) bg.py = 1.05;
      }
    }

    // Spawn random notes on the right edge of the projector screen scrolling right-to-left
    if (session.screenNotes) {
      session.screenNoteTimer += dt;
      if (session.screenNoteTimer >= 0.45) {
        session.screenNoteTimer = 0;
        session.screenNotes.push({
          t: 1.05, // normalized horizontal position (1 = right edge, 0 = left edge)
          row: Math.floor(Math.random() * 3),
          speed: 0.28 + Math.random() * 0.08,
          glyph: Math.random() < 0.5 ? '\u266A' : '\u266B',
          color: NOTE_COLORS[Math.floor(Math.random() * NOTE_COLORS.length)]
        });
      }
      for (var sn = session.screenNotes.length - 1; sn >= 0; sn--) {
        session.screenNotes[sn].t -= session.screenNotes[sn].speed * dt;
        if (session.screenNotes[sn].t < -0.08) session.screenNotes.splice(sn, 1);
      }
    }

    return true;
  }

  function drawSpotlight(ctx, session, vw, vh, sw, sh, fade) {
    var cx = session.x + sw / 2;
    var floorLimit = typeof session.floorBottom === 'number' && isFinite(session.floorBottom)
      ? session.floorBottom
      : (session.y + sh);
    var poolRy = Math.max(4, Math.min(11, Math.round(sh * 0.12)));
    var floorY = Math.min(session.y + sh - 4, floorLimit - poolRy);
    var topW = 46;
    var botW = sw * 1.45;

    ctx.save();
    ctx.globalAlpha = fade;

    // Subtle darkened stage mood behind the spotlight
    ctx.fillStyle = 'rgba(10, 6, 20, 0.32)';
    ctx.fillRect(0, 0, vw, vh);

    // Subtle floating music notes across the background
    if (session.bgNotes) {
      ctx.font = 'bold 16px monospace';
      ctx.textAlign = 'center';
      for (var bi = 0; bi < session.bgNotes.length; bi++) {
        var bn = session.bgNotes[bi];
        var bx = bn.px * vw + Math.sin(session.elapsed * 1.4 + bi) * 14;
        var by = bn.py * vh;
        ctx.globalAlpha = fade * 0.24;
        ctx.fillStyle = bn.color;
        ctx.fillText(bn.glyph, Math.round(bx), Math.round(by));
      }
      ctx.globalAlpha = fade;
    }

    // Conical spotlight beam
    var grad = ctx.createLinearGradient(cx, 0, cx, floorY);
    grad.addColorStop(0, 'rgba(255, 240, 175, 0.42)');
    grad.addColorStop(0.65, 'rgba(255, 232, 140, 0.22)');
    grad.addColorStop(1, 'rgba(255, 224, 120, 0.34)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(cx - topW, 0);
    ctx.lineTo(cx + topW, 0);
    ctx.lineTo(cx + botW, floorY);
    ctx.lineTo(cx - botW, floorY);
    ctx.closePath();
    ctx.fill();

    // Floor spotlight pool
    ctx.fillStyle = 'rgba(255, 238, 160, 0.42)';
    ctx.beginPath();
    ctx.ellipse(cx, floorY, botW * 0.92, poolRy, 0, 0, Math.PI * 2);
    ctx.fill();

    // Soft floating dust motes inside the beam
    ctx.fillStyle = 'rgba(255, 248, 200, 0.7)';
    for (var i = 0; i < session.motes.length; i++) {
      var mote = session.motes[i];
      var halfSpan = topW + (botW - topW) * mote.py;
      var mx = cx + (mote.px * 2 - 1) * halfSpan * 0.85;
      var my = mote.py * floorY;
      ctx.fillRect(Math.round(mx), Math.round(my), mote.size, mote.size);
    }

    ctx.restore();
  }

  function drawProjectorScreen(ctx, session, fade) {
    var openP = easeOutCubic((session.elapsed - 0.18) / 0.85);
    if (openP <= 0.01) return;
    var sx = Math.round(session.screenX);
    var sy = Math.round(session.screenY);
    var w = session.screenW;
    var h = Math.round(session.screenH * openP);
    var skew = SCREEN_SKEW; // perspective tilt so the screen angles toward Ri

    // Corners angled diagonally to face Ri
    // Near edge (facing Ri) is slightly taller; far edge is shorter/angled
    var x0 = sx;
    var x1 = sx + w;
    var y0Top = session.placeLeft ? sy + skew : sy;
    var y1Top = session.placeLeft ? sy : sy + skew;
    var y0Bot = y0Top + h;
    var y1Bot = y1Top + h;

    ctx.save();
    ctx.globalAlpha = fade;

    // Angled stand pole beneath screen center
    var cx = sx + w / 2;
    var botMid = (y0Bot + y1Bot) / 2;
    ctx.strokeStyle = '#333344';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx, botMid);
    ctx.lineTo(cx, botMid + STAND_HEIGHT - 2);
    ctx.moveTo(cx - 16, botMid + STAND_HEIGHT);
    ctx.lineTo(cx + 16, botMid + STAND_HEIGHT);
    ctx.stroke();

    // Tilted screen body (no text — pure glowing visual karaoke animation)
    ctx.beginPath();
    ctx.moveTo(x0, y0Top);
    ctx.lineTo(x1, y1Top);
    ctx.lineTo(x1, y1Bot);
    ctx.lineTo(x0, y0Bot);
    ctx.closePath();
    ctx.fillStyle = 'rgba(20, 14, 38, 0.94)';
    ctx.fill();
    ctx.strokeStyle = '#8a5cc4';
    ctx.lineWidth = 2;
    ctx.stroke();

    if (openP >= 0.85) {
      // Clip animated visuals inside the angled trapezoid
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(x0 + 3, y0Top + 3);
      ctx.lineTo(x1 - 3, y1Top + 3);
      ctx.lineTo(x1 - 3, y1Bot - 3);
      ctx.lineTo(x0 + 3, y0Bot - 3);
      ctx.closePath();
      ctx.clip();

      // Subtle glowing waveform lines (no text, no colored bottom bars)
      for (var row = 0; row < 3; row++) {
        var frac = 0.28 + row * 0.22;
        var ly0 = y0Top + (y0Bot - y0Top) * frac;
        var ly1 = y1Top + (y1Bot - y1Top) * frac;
        var sweep = ((session.elapsed * 0.28 + row * 0.35) % 1);
        ctx.strokeStyle = row === 0 ? '#ffe066' : 'rgba(180, 165, 220, 0.5)';
        ctx.lineWidth = row === 0 ? 3 : 2;
        ctx.beginPath();
        for (var k = 0; k <= 8; k++) {
          var t = k / 8;
          var px = x0 + 12 + (w - 24) * t;
          var py = ly0 + (ly1 - ly0) * t + Math.sin(session.elapsed * 4 + t * 5 + row) * 2.5;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();

        if (row === 0) {
          var bx = x0 + 12 + (w - 24) * sweep;
          var by = ly0 + (ly1 - ly0) * sweep - Math.abs(Math.sin(session.elapsed * 4.2)) * 5;
          ctx.fillStyle = '#ff6b9d';
          ctx.beginPath();
          ctx.arc(bx, by, 3.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Random notes scrolling from right to left across the projector screen
      if (session.screenNotes) {
        ctx.font = 'bold 13px monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (var si = 0; si < session.screenNotes.length; si++) {
          var snote = session.screenNotes[si];
          var sFrac = 0.28 + snote.row * 0.22;
          var sy0 = y0Top + (y0Bot - y0Top) * sFrac;
          var sy1 = y1Top + (y1Bot - y1Top) * sFrac;
          var snx = x0 + 10 + (w - 20) * snote.t;
          var sny = sy0 + (sy1 - sy0) * snote.t - Math.abs(Math.sin(session.elapsed * 4.2 + si)) * 3;
          ctx.fillStyle = snote.color;
          ctx.fillText(snote.glyph, snx, sny);
        }
      }

      ctx.restore();
    }

    ctx.restore();
  }

  function drawMicrophoneAndNotes(ctx, session, scale, sw, sh, fade) {
    var s = Math.max(2, Math.round(scale || 3));
    var faceLeft = session.placeLeft;
    // Anchored steadily right inside Ri's extended gloved hand
    var micX = Math.round(session.x + (faceLeft ? sw * 0.10 : sw * 0.80));
    var micY = Math.round(session.y + sh * 0.44);

    ctx.save();
    ctx.globalAlpha = fade;

    // Trailing mic cord
    ctx.strokeStyle = '#262633';
    ctx.lineWidth = Math.max(2, Math.floor(s * 0.6));
    ctx.beginPath();
    ctx.moveTo(micX + s, micY + s * 4);
    ctx.quadraticCurveTo(micX + (faceLeft ? -14 : 14), micY + sh * 0.35, micX + (faceLeft ? -6 : 6), session.y + sh - 4);
    ctx.stroke();

    // Mic handle
    ctx.fillStyle = '#2d2d3d';
    ctx.fillRect(micX, micY + s, s * 2, s * 4);
    // Mic grille head
    ctx.fillStyle = '#b8bec9';
    ctx.fillRect(micX - Math.floor(s * 0.5), micY - s, s * 3, s * 2.5);
    ctx.fillStyle = '#f4f4f8';
    ctx.fillRect(micX, micY - s, s, s);

    // Music notes floating to the TOP and RIGHT of Ri's head
    var originX = Math.round(session.x + sw * 0.68);
    var originY = Math.round(session.y + sh * 0.08);
    ctx.font = 'bold ' + Math.round(14 + s * 2) + 'px monospace';
    ctx.textAlign = 'center';
    for (var i = 0; i < session.notes.length; i++) {
      var n = session.notes[i];
      var a = Math.max(0, 1 - n.life / n.maxLife) * fade;
      ctx.globalAlpha = a;
      ctx.fillStyle = n.color;
      ctx.fillText(n.glyph, originX + n.dx, originY + n.dy);
    }

    ctx.restore();
  }

  function render(ctx, session, opts) {
    if (!ctx || !session) return;
    var o = opts || {};
    var vw = Number(o.viewportWidth) || 1024;
    var vh = Number(o.viewportHeight) || 768;
    var scale = Number(o.scale) || 3;
    var sw = Number(o.spriteWidth) || 72;
    var sh = Number(o.spriteHeight) || 96;
    var sprites = root.RCRiSprites;
    var renderer = root.RCRiRender;

    var fadeIn = easeInOutQuad(session.elapsed / 1.0);
    var fadeOut = easeInOutQuad((session.duration - session.elapsed) / 0.9);
    var stageFade = Math.max(0, Math.min(fadeIn, fadeOut));
    var micFade = Math.max(0, Math.min(easeOutCubic((session.elapsed - 0.15) / 0.55), fadeOut));

    drawSpotlight(ctx, session, vw, vh, sw, sh, stageFade);
    drawProjectorScreen(ctx, session, stageFade);

    // Gentle singing sway ramped in smoothly; keep Ri fully opaque so he never flickers
    var isIntro = session.elapsed < 0.4;
    var isBow = (session.duration - session.elapsed) < 1.2;
    var swayRamp = easeOutCubic((session.elapsed - 0.35) / 0.6) * fadeOut;
    var swayX = Math.sin(session.elapsed * 2.4) * 3 * swayRamp;
    var frame;
    if (sprites) {
      if (isIntro) {
        frame = sprites.ANIMATIONS.idle[0];
      } else if (isBow) {
        frame = sprites.ANIMATIONS.bow[1] || sprites.ANIMATIONS.idle[0];
      } else {
        var singSeq = sprites.ANIMATIONS.sing || [sprites.ANIMATIONS.idle[0]];
        frame = singSeq[Math.floor((session.elapsed - 0.4) * 5.5) % singSeq.length];
      }
      if (renderer) {
        renderer.drawFrame(
          ctx,
          frame,
          session.x + swayX,
          session.y,
          scale,
          session.placeLeft,
          1
        );
      }
    }

    if (!isBow && micFade > 0.01) {
      drawMicrophoneAndNotes(ctx, {
        x: session.x + swayX,
        y: session.y,
        elapsed: session.elapsed,
        placeLeft: session.placeLeft,
        notes: session.notes
      }, scale, sw, sh, micFade);
    }
  }

  function renderBackdrop(ctx, session, opts, fade) {
    if (!ctx || !session) return;
    var o = opts || {};
    var vw = Number(o.viewportWidth) || 1024;
    var vh = Number(o.viewportHeight) || 768;
    var sw = Number(o.spriteWidth) || 72;
    var sh = Number(o.spriteHeight) || 96;
    var a = Math.max(0, Math.min(1, typeof fade === 'number' ? fade : 1));
    if (a <= 0.005) return;
    drawSpotlight(ctx, session, vw, vh, sw, sh, a);
    drawProjectorScreen(ctx, session, a);
  }

  var RiKaraoke = Object.freeze({
    DURATION_S: DURATION_S,
    LYRICS: LYRICS,
    createSession: createSession,
    step: step,
    render: render,
    renderBackdrop: renderBackdrop
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = RiKaraoke;
  }
  if (root) {
    root.RCRiKaraoke = RiKaraoke;
  }
})(typeof window !== 'undefined' ? window : globalThis);
