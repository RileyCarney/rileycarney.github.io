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

    // Place projector screen on whichever side of Ri has more space
    var screenW = Math.min(280, Math.max(190, Math.floor(vw * 0.28)));
    var screenH = 112;
    var placeLeft = (x + sw / 2) > vw * 0.5;
    var screenX = placeLeft
      ? Math.max(16, x - screenW - 28)
      : Math.min(vw - screenW - 16, x + sw + 28);
    var screenY = Math.max(36, Math.min(vh - screenH - 120, y - screenH * 0.45));

    return {
      x: x,
      y: y,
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
      })
    };
  }

  function step(session, dt) {
    if (!session) return false;
    session.elapsed += dt;
    if (session.elapsed >= session.duration) return false;

    // Spawn floating pixel music notes
    session.noteTimer += dt;
    if (session.noteTimer >= 0.34) {
      session.noteTimer = 0;
      session.notes.push({
        dx: (Math.random() - 0.5) * 18,
        dy: 0,
        vx: (Math.random() - 0.5) * 28,
        vy: -38 - Math.random() * 24,
        life: 0,
        maxLife: 1.4 + Math.random() * 0.5,
        color: NOTE_COLORS[Math.floor(Math.random() * NOTE_COLORS.length)],
        glyph: Math.random() < 0.5 ? '\u266A' : '\u266B'
      });
    }

    for (var i = session.notes.length - 1; i >= 0; i--) {
      var n = session.notes[i];
      n.life += dt;
      n.dx += n.vx * dt + Math.sin(n.life * 6) * 8 * dt;
      n.dy += n.vy * dt;
      if (n.life >= n.maxLife) session.notes.splice(i, 1);
    }

    for (var m = 0; m < session.motes.length; m++) {
      var mote = session.motes[m];
      mote.py += mote.speed * dt;
      if (mote.py > 1) mote.py = 0;
    }

    return true;
  }

  function drawSpotlight(ctx, session, vw, vh, sw, sh, fade) {
    var cx = session.x + sw / 2;
    var floorY = session.y + sh - 4;
    var topW = 46;
    var botW = sw * 1.45;

    ctx.save();
    ctx.globalAlpha = fade;

    // Subtle darkened stage mood behind the spotlight
    ctx.fillStyle = 'rgba(10, 6, 20, 0.32)';
    ctx.fillRect(0, 0, vw, vh);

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
    ctx.ellipse(cx, floorY, botW * 0.92, 11, 0, 0, Math.PI * 2);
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
    var openP = Math.min(1, session.elapsed / 0.55);
    var sx = Math.round(session.screenX);
    var sy = Math.round(session.screenY);
    var sw = session.screenW;
    var sh = Math.round(session.screenH * openP);

    ctx.save();
    ctx.globalAlpha = fade;

    // Hanging mount rods
    ctx.fillStyle = '#333';
    ctx.fillRect(sx + 18, sy - 10, 4, 12);
    ctx.fillRect(sx + sw - 22, sy - 10, 4, 12);

    // Top housing bar
    ctx.fillStyle = '#22222e';
    ctx.fillRect(sx - 6, sy - 6, sw + 12, 10);
    ctx.fillStyle = '#6b3fa0';
    ctx.fillRect(sx - 4, sy - 4, sw + 8, 3);

    // Screen surface
    if (sh > 12) {
      ctx.fillStyle = 'rgba(18, 12, 34, 0.94)';
      ctx.fillRect(sx, sy + 4, sw, sh);
      ctx.strokeStyle = '#8a5cc4';
      ctx.lineWidth = 2;
      ctx.strokeRect(sx, sy + 4, sw, sh);

      if (openP >= 0.92) {
        var lineDur = DURATION_S / LYRICS.length;
        var idx = Math.min(LYRICS.length - 1, Math.floor(session.elapsed / lineDur));
        var lineProg = (session.elapsed % lineDur) / lineDur;
        var line = LYRICS[idx];
        var nextLine = LYRICS[(idx + 1) % LYRICS.length];

        // Title badge
        ctx.fillStyle = '#a882e0';
        ctx.font = 'bold 10px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('\u266B KARAOKE \u266B', sx + sw / 2, sy + 24);

        // Active lyric line (background dim + glowing progress highlight)
        var textY = sy + 58;
        ctx.font = 'bold 13px monospace';
        ctx.fillStyle = '#6e6485';
        ctx.fillText(line, sx + sw / 2, textY);

        var textW = ctx.measureText(line).width;
        var leftEdge = sx + sw / 2 - textW / 2;
        ctx.save();
        ctx.beginPath();
        ctx.rect(leftEdge, textY - 16, textW * lineProg, 22);
        ctx.clip();
        ctx.fillStyle = '#ffe066';
        ctx.fillText(line, sx + sw / 2, textY);
        ctx.restore();

        // Bouncing karaoke ball tracking highlight progress
        var ballX = leftEdge + textW * lineProg;
        var ballY = textY - 19 - Math.abs(Math.sin(session.elapsed * 9)) * 7;
        ctx.fillStyle = '#ff6b9d';
        ctx.beginPath();
        ctx.arc(ballX, ballY, 4, 0, Math.PI * 2);
        ctx.fill();

        // Next lyric preview
        ctx.font = '11px monospace';
        ctx.fillStyle = 'rgba(200, 190, 220, 0.55)';
        ctx.fillText(nextLine, sx + sw / 2, sy + 86);

        // Equalizer bars along bottom of screen
        for (var b = 0; b < 10; b++) {
          var bh = 4 + Math.abs(Math.sin(session.elapsed * 8 + b * 1.1)) * 12;
          ctx.fillStyle = NOTE_COLORS[b % NOTE_COLORS.length];
          ctx.fillRect(sx + 20 + b * ((sw - 40) / 10), sy + sh - bh, 12, bh);
        }
      }
    }

    // Bottom dowel bar
    ctx.fillStyle = '#3c3c4f';
    ctx.fillRect(sx - 4, sy + 4 + sh, sw + 8, 5);
    ctx.restore();
  }

  function drawMicrophoneAndNotes(ctx, session, scale, sw, sh, fade) {
    var s = Math.max(2, Math.round(scale || 3));
    var beatBob = Math.abs(Math.sin(session.elapsed * 7.5)) * -4;
    var faceLeft = session.placeLeft;
    var micX = Math.round(session.x + (faceLeft ? sw * 0.14 : sw * 0.78));
    var micY = Math.round(session.y + sh * 0.34 + beatBob);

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
    // Mic grille head (silver + highlight)
    ctx.fillStyle = '#b8bec9';
    ctx.fillRect(micX - Math.floor(s * 0.5), micY - s, s * 3, s * 2.5);
    ctx.fillStyle = '#f4f4f8';
    ctx.fillRect(micX, micY - s, s, s);

    // Floating pixel music notes
    ctx.font = 'bold ' + Math.round(14 + s * 2) + 'px monospace';
    ctx.textAlign = 'center';
    for (var i = 0; i < session.notes.length; i++) {
      var n = session.notes[i];
      var a = Math.max(0, 1 - n.life / n.maxLife) * fade;
      ctx.globalAlpha = a;
      ctx.fillStyle = n.color;
      ctx.fillText(n.glyph, micX + n.dx, micY - 8 + n.dy);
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

    var fadeIn = Math.min(1, session.elapsed / 0.4);
    var fadeOut = Math.min(1, (session.duration - session.elapsed) / 0.6);
    var fade = Math.max(0, Math.min(fadeIn, fadeOut));

    drawSpotlight(ctx, session, vw, vh, sw, sh, fade);
    drawProjectorScreen(ctx, session, fade);

    // Singing sway & mouth animation
    var swayX = Math.sin(session.elapsed * 3.8) * 5;
    var beatBob = Math.abs(Math.sin(session.elapsed * 7.5)) * -4;
    var isBow = (session.duration - session.elapsed) < 1.2;
    var frame;
    if (sprites) {
      if (isBow) {
        frame = sprites.ANIMATIONS.bow[1] || sprites.ANIMATIONS.idle[0];
      } else {
        var mouthOpen = Math.floor(session.elapsed * 6) % 2 === 0;
        frame = mouthOpen
          ? (sprites.ANIMATIONS.waveFromWall[0] || sprites.ANIMATIONS.wave[0])
          : (sprites.ANIMATIONS.idle[0]);
      }
      if (renderer) {
        renderer.drawFrame(
          ctx,
          frame,
          session.x + swayX,
          session.y + beatBob,
          scale,
          session.placeLeft,
          fade
        );
      }
    }

    if (!isBow) {
      drawMicrophoneAndNotes(ctx, {
        x: session.x + swayX,
        y: session.y,
        elapsed: session.elapsed,
        placeLeft: session.placeLeft,
        notes: session.notes
      }, scale, sw, sh, fade);
    }
  }

  var RiKaraoke = Object.freeze({
    DURATION_S: DURATION_S,
    LYRICS: LYRICS,
    createSession: createSession,
    step: step,
    render: render
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = RiKaraoke;
  }
  if (root) {
    root.RCRiKaraoke = RiKaraoke;
  }
})(typeof window !== 'undefined' ? window : globalThis);
