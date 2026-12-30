/* ==========================================================================
   security/security-ri.js
   Standalone Ri mascot "Stop!" warning and 4-scene animated QR code safety
   tutorial using authentic 24x32 frames from apps/system/mascot/sprites.js.
   Pure Canvas 2D + textContent DOM updates (zero innerHTML, zero eval, CSP-safe).
   ========================================================================== */
(function (root, factory) {
  'use strict';
  var api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.RCSecurityRiTutorial = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  var STAGE_W = 560;
  var STAGE_H = 240;
  var FLOOR_Y = 204;

  var QR_PATTERN = [
    '1111111010101111111',
    '1000001001001000001',
    '1011101011001011101',
    '1011101000101011101',
    '1011101010101011101',
    '1000001001101000001',
    '1111111010101111111',
    '0000000011000000000',
    '1011011100110110101',
    '0100100011001001010',
    '1101011010101101011',
    '0000000010010110100',
    '1111111001101011011',
    '1000001010010100101',
    '1011101011011011001',
    '1011101000100101110',
    '1011101010111010011',
    '1000001001000101001',
    '1111111011101011101'
  ];

  var FAKE_QR_PATTERN = [
    '1111111001101111111',
    '1000001010001000001',
    '1011101001101011101',
    '1011101011001011101',
    '1011101000101011101',
    '1000001010101000001',
    '1111111010101111111',
    '0000000001100000000',
    '0110110110011011011',
    '1001001001100100101',
    '1010110101011010110',
    '0000000001101001011',
    '1111111010010110101',
    '1000001001101001010',
    '1011101010100110111',
    '1011101001011001001',
    '1011101011000110110',
    '1000001010111001011',
    '1111111001001110101'
  ];

  function clamp(v, minV, maxV) {
    return Math.max(minV, Math.min(maxV, v));
  }

  function easeOutCubic(t) {
    var x = clamp(t, 0, 1);
    return 1 - Math.pow(1 - x, 3);
  }

  function isDarkScheme() {
    return Boolean(
      root &&
      typeof root.matchMedia === 'function' &&
      root.matchMedia('(prefers-color-scheme: dark)').matches
    );
  }

  function getTheme() {
    if (isDarkScheme()) {
      return {
        bgTop: '#111827',
        bgBottom: '#0d1117',
        floor: '#1f2937',
        floorLine: '#374151',
        card: '#1b2434',
        cardBorder: '#3b4963',
        text: '#e6edf3',
        muted: '#9ca3af',
        bubbleBg: '#1f2937',
        bubbleBorder: '#e5e7eb',
        qrBg: '#f8fafc',
        qrInk: '#111827',
        danger: '#ef4444',
        dangerDark: '#991b1b',
        dangerSoft: '#3b151a',
        safe: '#22c55e',
        safeDark: '#166534',
        safeSoft: '#102a1d',
        amber: '#f59e0b'
      };
    }
    return {
      bgTop: '#f3f4f6',
      bgBottom: '#e5e7eb',
      floor: '#d1d5db',
      floorLine: '#9ca3af',
      card: '#ffffff',
      cardBorder: '#9ca3af',
      text: '#111827',
      muted: '#4b5563',
      bubbleBg: '#ffffff',
      bubbleBorder: '#111827',
      qrBg: '#ffffff',
      qrInk: '#111827',
      danger: '#dc2626',
      dangerDark: '#991b1b',
      dangerSoft: '#fee2e2',
      safe: '#16a34a',
      safeDark: '#166534',
      safeSoft: '#dcfce7',
      amber: '#d97706'
    };
  }

  function getSprites() {
    return root && root.RCRiSprites ? root.RCRiSprites : null;
  }

  function drawRiFrame(ctx, animName, frameIdx, x, y, scale, opts) {
    var sprites = getSprites();
    if (!sprites || !sprites.ANIMATIONS || !sprites.PALETTE) return;
    var list = sprites.ANIMATIONS[animName] || sprites.ANIMATIONS.idle;
    if (!list || !list.length) return;
    var frame = list[Math.abs(Math.floor(frameIdx)) % list.length];
    var palette = sprites.PALETTE;
    var options = opts || {};
    var flipX = Boolean(options.flipX);
    var professor = Boolean(options.professor);
    var s = Math.max(2, Math.round(scale));
    var w = sprites.WIDTH || 24;
    var h = sprites.HEIGHT || 32;

    ctx.save();
    ctx.translate(Math.round(x), Math.round(y));
    if (flipX) {
      ctx.translate(w * s, 0);
      ctx.scale(-1, 1);
    }

    // Subtle ground shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
    ctx.beginPath();
    ctx.ellipse((w * s) / 2, h * s - 1, w * s * 0.34, Math.max(3, s * 1.1), 0, 0, Math.PI * 2);
    ctx.fill();

    for (var row = 0; row < frame.length; row++) {
      var line = frame[row];
      for (var col = 0; col < line.length; col++) {
        var color = palette[line.charAt(col)];
        if (!color) continue;
        ctx.fillStyle = color;
        ctx.fillRect(col * s, row * s, s, s);
      }
    }

    if (professor) {
      // Teacher glasses
      ctx.fillStyle = '#0e0e15';
      ctx.fillRect(6 * s, 5 * s, 5 * s, s);
      ctx.fillRect(13 * s, 5 * s, 5 * s, s);
      ctx.fillRect(11 * s, 6 * s, 2 * s, s);
      ctx.fillRect(6 * s, 5 * s, s, 3 * s);
      ctx.fillRect(10 * s, 5 * s, s, 3 * s);
      ctx.fillRect(13 * s, 5 * s, s, 3 * s);
      ctx.fillRect(17 * s, 5 * s, s, 3 * s);
      ctx.fillRect(6 * s, 7 * s, 5 * s, s);
      ctx.fillRect(13 * s, 7 * s, 5 * s, s);
      ctx.fillStyle = '#a6e3ff';
      ctx.fillRect(7 * s, 6 * s, 3 * s, s);
      ctx.fillRect(14 * s, 6 * s, 3 * s, s);

      // Mortarboard cap
      ctx.fillStyle = '#0e0e15';
      ctx.fillRect(5 * s, -1 * s, 14 * s, 2 * s);
      ctx.fillRect(3 * s, -2 * s, 18 * s, 2 * s);
      ctx.fillRect(7 * s, 0, 10 * s, 2 * s);
      // Gold tassel
      ctx.fillStyle = '#f1c40f';
      ctx.fillRect(18 * s, 0, s, 4 * s);
      ctx.fillRect(17 * s, 4 * s, 2 * s, 2 * s);
    }

    ctx.restore();
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    var rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }

  function drawSpeechBubble(ctx, x, y, w, h, text, theme, opts) {
    var options = opts || {};
    var border = options.border || theme.bubbleBorder;
    var bg = options.bg || theme.bubbleBg;
    var fg = options.fg || theme.text;
    var tailLeft = options.tailLeft !== false;

    ctx.save();
    ctx.fillStyle = bg;
    ctx.strokeStyle = border;
    ctx.lineWidth = 3;
    drawRoundedRect(ctx, x, y, w, h, 10);
    ctx.fill();
    ctx.stroke();

    // Pointer tail
    var tx = tailLeft ? x + 22 : x + w - 28;
    ctx.beginPath();
    ctx.moveTo(tx, y + h - 2);
    ctx.lineTo(tx - 10, y + h + 14);
    ctx.lineTo(tx + 14, y + h - 2);
    ctx.closePath();
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(tx, y + h);
    ctx.lineTo(tx - 10, y + h + 14);
    ctx.lineTo(tx + 14, y + h);
    ctx.strokeStyle = border;
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = fg;
    ctx.font = options.font || 'bold 18px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + w / 2, y + h / 2 + 1);
    ctx.restore();
  }

  function drawQrMatrix(ctx, x, y, size, pattern, theme, opts) {
    var options = opts || {};
    var pad = Math.max(4, Math.round(size * 0.08));
    var inner = size - pad * 2;
    var cells = pattern.length;
    var cell = inner / cells;

    ctx.save();
    ctx.fillStyle = options.bg || theme.qrBg;
    ctx.strokeStyle = options.border || theme.cardBorder;
    ctx.lineWidth = 2;
    ctx.fillRect(x, y, size, size);
    ctx.strokeRect(x, y, size, size);

    ctx.fillStyle = options.ink || theme.qrInk;
    for (var r = 0; r < cells; r++) {
      var rowStr = pattern[r];
      for (var c = 0; c < cells; c++) {
        if (rowStr.charAt(c) === '1') {
          ctx.fillRect(
            Math.floor(x + pad + c * cell),
            Math.floor(y + pad + r * cell),
            Math.ceil(cell),
            Math.ceil(cell)
          );
        }
      }
    }
    ctx.restore();
  }

  function drawStopSign(ctx, cx, cy, r, theme) {
    ctx.save();
    // Wooden handle
    ctx.fillStyle = '#78350f';
    ctx.fillRect(cx - 4, cy + r - 4, 8, 56);
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(cx - 4, cy + r - 4, 8, 56);

    // Octagon
    ctx.beginPath();
    for (var i = 0; i < 8; i++) {
      var angle = (Math.PI / 8) + (i * Math.PI) / 4;
      var px = cx + Math.cos(angle) * r;
      var py = cy + Math.sin(angle) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = theme.danger;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 14px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('STOP', cx, cy + 1);
    ctx.restore();
  }

  function drawStageBackground(ctx, theme) {
    var grad = ctx.createLinearGradient(0, 0, 0, FLOOR_Y);
    grad.addColorStop(0, theme.bgTop);
    grad.addColorStop(1, theme.bgBottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, STAGE_W, FLOOR_Y);

    ctx.fillStyle = theme.floor;
    ctx.fillRect(0, FLOOR_Y, STAGE_W, STAGE_H - FLOOR_Y);
    ctx.strokeStyle = theme.floorLine;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, FLOOR_Y);
    ctx.lineTo(STAGE_W, FLOOR_Y);
    ctx.stroke();
  }

  function drawSceneStop(ctx, t, theme) {
    var entry = easeOutCubic(Math.min(1, t / 0.25));
    var riX = -20 + entry * 116;
    var walking = t < 0.25;
    var riAnim = walking ? 'walk' : 'wave';
    var riFrame = walking ? Math.floor(t * 14) : Math.floor(t * 4);
    var bounce = walking ? 0 : Math.sin(t * 5) * 2;

    // Unknown public poster with QR code
    ctx.save();
    ctx.fillStyle = theme.card;
    ctx.strokeStyle = theme.cardBorder;
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, 358, 42, 146, 152, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = theme.muted;
    ctx.font = 'bold 11px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('FREE WI-FI / PAY?', 431, 60);
    drawQrMatrix(ctx, 381, 70, 100, QR_PATTERN, theme);
    ctx.fillStyle = theme.danger;
    ctx.font = 'bold 12px ui-monospace, monospace';
    ctx.fillText('UNKNOWN SOURCE', 431, 184);
    ctx.restore();

    // Floating question marks around the poster
    var qPhase = t * Math.PI * 2;
    ctx.save();
    ctx.fillStyle = theme.amber;
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.fillText('?', 336, 74 + Math.sin(qPhase) * 6);
    ctx.fillText('?', 512, 92 + Math.cos(qPhase + 1) * 6);
    ctx.fillText('?', 514, 154 + Math.sin(qPhase + 2) * 5);
    ctx.restore();

    // Stop sign raised beside Ri
    var signY = walking ? 132 : 112 + Math.sin(t * 6) * 3;
    drawStopSign(ctx, riX + 104, signY, 28, theme);

    drawRiFrame(ctx, riAnim, riFrame, riX, FLOOR_Y - 128 + bounce, 4, { flipX: false, professor: false });

    // Big "STOP!" speech bubble
    var bubbleScale = easeOutCubic(clamp((t - 0.12) / 0.16, 0, 1));
    if (bubbleScale > 0.05) {
      ctx.save();
      ctx.translate(182, 48);
      ctx.scale(bubbleScale, bubbleScale);
      drawSpeechBubble(ctx, -64, -26, 128, 52, 'STOP!', theme, {
        bg: theme.dangerSoft,
        border: theme.danger,
        fg: theme.danger,
        font: '900 24px system-ui, -apple-system, sans-serif',
        tailLeft: true
      });
      ctx.restore();
    }
  }

  function drawSceneSticker(ctx, t, theme) {
    // Legit parking meter poster
    ctx.save();
    ctx.fillStyle = theme.card;
    ctx.strokeStyle = theme.cardBorder;
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, 290, 34, 178, 160, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = theme.text;
    ctx.font = 'bold 12px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('CITY PARKING', 379, 54);
    drawQrMatrix(ctx, 329, 64, 100, QR_PATTERN, theme, { border: theme.safe });
    ctx.fillStyle = theme.safeDark;
    ctx.font = 'bold 11px ui-monospace, monospace';
    ctx.fillText('ORIGINAL QR', 379, 180);
    ctx.restore();

    // Rogue sticker sliding down and slapping onto the original QR
    var slide = easeOutCubic(clamp((t - 0.18) / 0.36, 0, 1));
    var slapped = t >= 0.54;
    var jitterX = slapped && t < 0.62 ? Math.sin(t * 90) * 4 : 0;
    var stickerX = 480 + (323 - 480) * slide + jitterX;
    var stickerY = 12 + (58 - 12) * slide;

    ctx.save();
    ctx.translate(stickerX + 56, stickerY + 56);
    ctx.rotate((1 - slide) * 0.25 + (slapped ? -0.06 : 0));
    drawQrMatrix(ctx, -56, -56, 112, FAKE_QR_PATTERN, theme, {
      bg: theme.dangerSoft,
      border: theme.danger,
      ink: theme.dangerDark
    });
    if (slapped) {
      ctx.fillStyle = theme.danger;
      ctx.fillRect(-52, 34, 104, 18);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 10px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('FAKE STICKER', 0, 46);
    }
    ctx.restore();

    drawRiFrame(ctx, 'point', Math.floor(t * 3), 76, FLOOR_Y - 128, 4, { flipX: false, professor: true });
    drawSpeechBubble(ctx, 42, 22, 212, 42, 'Check for stickers!', theme, {
      font: 'bold 15px system-ui, -apple-system, sans-serif',
      tailLeft: true
    });
  }

  function drawSceneHiddenUrl(ctx, t, theme) {
    // QR source on left-center
    drawQrMatrix(ctx, 188, 72, 92, FAKE_QR_PATTERN, theme, { border: theme.danger });
    ctx.save();
    ctx.fillStyle = theme.danger;
    ctx.font = 'bold 11px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('MYSTERY QR', 234, 180);
    ctx.restore();

    // Animated scan beam sweeping QR
    var beamY = 76 + ((t * 180) % 84);
    ctx.save();
    ctx.strokeStyle = theme.danger;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(186, beamY);
    ctx.lineTo(282, beamY);
    ctx.stroke();

    // Arrow from QR to decoded fake URL box
    var reveal = easeOutCubic(clamp((t - 0.16) / 0.28, 0, 1));
    ctx.strokeStyle = theme.muted;
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(288, 118);
    ctx.lineTo(318, 118);
    ctx.stroke();
    ctx.setLineDash([]);

    // Phone preview card revealing a phishing URL
    ctx.globalAlpha = Math.max(0.15, reveal);
    ctx.fillStyle = theme.dangerSoft;
    ctx.strokeStyle = theme.danger;
    ctx.lineWidth = 2.5;
    drawRoundedRect(ctx, 322, 62, 208, 114, 12);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = theme.danger;
    ctx.font = 'bold 12px ui-monospace, monospace';
    ctx.textAlign = 'left';
    ctx.fillText('! PHISHING REDIRECT', 338, 88);

    ctx.fillStyle = theme.card;
    ctx.strokeStyle = theme.danger;
    ctx.lineWidth = 1.5;
    ctx.fillRect(336, 100, 180, 30);
    ctx.strokeRect(336, 100, 180, 30);
    ctx.fillStyle = theme.text;
    ctx.font = 'bold 11px ui-monospace, monospace';
    ctx.fillText('login-verify-pay.evil', 344, 119);

    ctx.fillStyle = theme.dangerDark;
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.fillText('Steals passwords & tokens', 338, 154);
    ctx.restore();

    var useCover = t > 0.55;
    drawRiFrame(ctx, useCover ? 'coverEyes' : 'shake', Math.floor(t * 6), 44, FLOOR_Y - 128, 4, {
      flipX: false,
      professor: true
    });
    drawSpeechBubble(ctx, 30, 20, 214, 42, 'Hidden URL trap!', theme, {
      border: theme.danger,
      fg: theme.danger,
      font: 'bold 15px system-ui, -apple-system, sans-serif',
      tailLeft: true
    });
  }

  function drawSceneSafe(ctx, t, theme) {
    // Safe typed URL preview card
    ctx.save();
    ctx.fillStyle = theme.safeSoft;
    ctx.strokeStyle = theme.safe;
    ctx.lineWidth = 2.5;
    drawRoundedRect(ctx, 212, 48, 302, 134, 12);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = theme.safeDark;
    ctx.font = 'bold 12px ui-monospace, monospace';
    ctx.textAlign = 'left';
    ctx.fillText('SAFE HABIT: VERIFY FIRST', 230, 74);

    // Simulated address bar with typing effect
    var url = 'https://official-site.example';
    var typedCount = Math.max(8, Math.min(url.length, Math.floor(8 + t * (url.length + 4))));
    ctx.fillStyle = theme.card;
    ctx.strokeStyle = theme.safe;
    ctx.lineWidth = 1.5;
    ctx.fillRect(228, 88, 270, 32);
    ctx.strokeRect(228, 88, 270, 32);

    ctx.fillStyle = theme.text;
    ctx.font = 'bold 12px ui-monospace, monospace';
    ctx.fillText(url.slice(0, typedCount), 238, 108);

    // Checklist bullets
    ctx.fillStyle = theme.safeDark;
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.fillText('[OK] Inspect the full domain', 230, 144);
    ctx.fillText('[OK] Or type the trusted URL yourself', 230, 166);

    // Check badge pops in
    var pop = easeOutCubic(clamp((t - 0.15) / 0.25, 0, 1));
    ctx.translate(494, 52);
    ctx.scale(pop, pop);
    ctx.beginPath();
    ctx.arc(0, 0, 18, 0, Math.PI * 2);
    ctx.fillStyle = theme.safe;
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(-8, 1);
    ctx.lineTo(-2, 7);
    ctx.lineTo(9, -6);
    ctx.stroke();
    ctx.restore();

    var useVictory = t > 0.52;
    drawRiFrame(ctx, useVictory ? 'victory' : 'nod', Math.floor(t * 4), 56, FLOOR_Y - 128, 4, {
      flipX: false,
      professor: true
    });
    drawSpeechBubble(ctx, 32, 20, 168, 42, 'Stay skeptical!', theme, {
      border: theme.safe,
      fg: theme.safeDark,
      font: 'bold 15px system-ui, -apple-system, sans-serif',
      tailLeft: true
    });
  }

  var STEPS = Object.freeze([
    {
      id: 'stop',
      badge: 'STOP',
      title: 'Stop! Do Not Scan Random QR Codes',
      caption: 'You cannot tell where a QR code leads just by looking at the squares.',
      durationMs: 4200,
      draw: drawSceneStop
    },
    {
      id: 'sticker',
      badge: 'QUISHING',
      title: 'Watch for Tampered Stickers',
      caption: 'Attackers slap fake QR stickers over parking meters, menus, and posters to hijack scans.',
      durationMs: 4600,
      draw: drawSceneSticker
    },
    {
      id: 'hidden-url',
      badge: 'TRAP',
      title: 'Hidden Destination URLs',
      caption: 'Scanning can reveal spoofed login pages, fake payment portals, or unwanted downloads.',
      durationMs: 4800,
      draw: drawSceneHiddenUrl
    },
    {
      id: 'verify',
      badge: 'SAFE',
      title: 'Inspect the Domain or Type It Yourself',
      caption: 'Only scan trusted codes, check the full previewed URL, or navigate directly by typing the address.',
      durationMs: 4800,
      draw: drawSceneSafe
    }
  ]);

  function renderStepFrame(ctx, stepIndex, progress) {
    var theme = getTheme();
    var idx = ((stepIndex % STEPS.length) + STEPS.length) % STEPS.length;
    drawStageBackground(ctx, theme);
    STEPS[idx].draw(ctx, clamp(progress, 0, 1), theme);

    // Subtle progress bar at bottom edge
    ctx.fillStyle = theme.floorLine;
    ctx.fillRect(0, STAGE_H - 4, STAGE_W, 4);
    ctx.fillStyle = idx === STEPS.length - 1 ? theme.safe : theme.danger;
    ctx.fillRect(0, STAGE_H - 4, Math.round(STAGE_W * clamp(progress, 0, 1)), 4);
  }

  function init() {
    if (typeof document === 'undefined') return null;
    var canvas = document.getElementById('qr-ri-stage');
    if (!canvas || typeof canvas.getContext !== 'function') return null;
    var ctx = canvas.getContext('2d');
    if (!ctx) return null;

    var prevBtn = document.getElementById('qr-ri-prev');
    var toggleBtn = document.getElementById('qr-ri-toggle');
    var nextBtn = document.getElementById('qr-ri-next');
    var numEl = document.getElementById('qr-ri-step-num');
    var titleEl = document.getElementById('qr-ri-step-title');
    var captionEl = document.getElementById('qr-ri-step-caption');
    var controlsEl = document.getElementById('qr-ri-controls');

    var prefersReduced = Boolean(
      root &&
      typeof root.matchMedia === 'function' &&
      root.matchMedia('(prefers-reduced-motion: reduce)').matches
    );

    var state = {
      stepIndex: 0,
      elapsedMs: 0,
      playing: !prefersReduced,
      lastTs: 0,
      rafId: null
    };

    function syncText() {
      var step = STEPS[state.stepIndex];
      if (numEl) numEl.textContent = (state.stepIndex + 1) + ' / ' + STEPS.length;
      if (titleEl) titleEl.textContent = step.title;
      if (captionEl) captionEl.textContent = step.caption;
      if (toggleBtn) {
        toggleBtn.textContent = state.playing ? 'Pause' : 'Play';
        toggleBtn.setAttribute('aria-pressed', state.playing ? 'false' : 'true');
      }
    }

    function drawCurrent() {
      var step = STEPS[state.stepIndex];
      var progress = state.playing
        ? clamp(state.elapsedMs / step.durationMs, 0, 1)
        : 0.72;
      renderStepFrame(ctx, state.stepIndex, progress);
    }

    function goToStep(nextIndex) {
      state.stepIndex = ((nextIndex % STEPS.length) + STEPS.length) % STEPS.length;
      state.elapsedMs = 0;
      state.lastTs = 0;
      syncText();
      drawCurrent();
    }

    function tick(ts) {
      if (!state.playing) {
        state.rafId = null;
        return;
      }
      if (!state.lastTs) state.lastTs = ts;
      var dt = Math.min(80, Math.max(0, ts - state.lastTs));
      state.lastTs = ts;
      state.elapsedMs += dt;

      var step = STEPS[state.stepIndex];
      if (state.elapsedMs >= step.durationMs) {
        state.stepIndex = (state.stepIndex + 1) % STEPS.length;
        state.elapsedMs = 0;
        syncText();
      }
      drawCurrent();
      state.rafId = root.requestAnimationFrame(tick);
    }

    function startLoop() {
      if (state.rafId !== null || typeof root.requestAnimationFrame !== 'function') return;
      state.lastTs = 0;
      state.rafId = root.requestAnimationFrame(tick);
    }

    function setPlaying(playing) {
      state.playing = Boolean(playing);
      if (!state.playing && state.rafId !== null && typeof root.cancelAnimationFrame === 'function') {
        root.cancelAnimationFrame(state.rafId);
        state.rafId = null;
      }
      syncText();
      drawCurrent();
      if (state.playing) startLoop();
    }

    if (prevBtn) {
      prevBtn.addEventListener('click', function () {
        goToStep(state.stepIndex - 1);
      });
    }
    if (nextBtn) {
      nextBtn.addEventListener('click', function () {
        goToStep(state.stepIndex + 1);
      });
    }
    if (toggleBtn) {
      toggleBtn.addEventListener('click', function () {
        setPlaying(!state.playing);
      });
    }
    if (controlsEl) {
      controlsEl.addEventListener('keydown', function (ev) {
        if (ev.key === 'ArrowLeft') {
          ev.preventDefault();
          goToStep(state.stepIndex - 1);
        } else if (ev.key === 'ArrowRight') {
          ev.preventDefault();
          goToStep(state.stepIndex + 1);
        }
      });
    }

    syncText();
    drawCurrent();
    if (state.playing) startLoop();

    return {
      goToStep: goToStep,
      setPlaying: setPlaying,
      getState: function () { return { stepIndex: state.stepIndex, playing: state.playing }; }
    };
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', init);
    } else {
      init();
    }
  }

  return {
    STEPS: STEPS,
    STAGE_W: STAGE_W,
    STAGE_H: STAGE_H,
    renderStepFrame: renderStepFrame,
    init: init
  };
});
