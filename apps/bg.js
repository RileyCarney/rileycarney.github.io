/* ==========================================================================
   apps/bg.js
   Desktop background manager for /apps/.
   Supports the default tiled logo background, the pixelated Christmas winter
   snow scene (auto-active on Dec 25 unless overridden), the pixelated
   New Year's 2027 fireworks scene (auto-active on Dec 31, 2026 & Jan 1, 2027
   unless overridden), and user-uploaded image backgrounds via the
   "Change background" popup window.
   Zero dependencies, CSP-safe.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.RCBg = api;
    root.RCChristmasBg = api;
  }
  if (typeof window !== 'undefined' && typeof document !== 'undefined' && window === window.top) {
    const start = function () {
      const controller = api.createController({ window: window, document: document });
      root.RCBgController = controller;
      root.RCChristmasBgController = controller;
      controller.sync();
      controller.startAutoCheck();
      controller.bindModal();
    };
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', start);
    } else {
      start();
    }
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const BG_ID = 'rc-bg';
  const BODY_CLASS = 'is-custom-bg';
  const FALLBACK_CHECK_MS = 60 * 1000;
  const SELECTED_STORAGE_KEY = 'carnsi_apps_bg_selected_v1';
  const CUSTOM_STORAGE_KEY = 'carnsi_apps_bg_custom_v1';

  const BUILTIN_BACKGROUNDS = Object.freeze([
    Object.freeze({ id: 'default', name: 'Default', type: 'default', removable: false }),
    Object.freeze({ id: 'christmas', name: 'Christmas Snow', type: 'christmas', removable: false }),
    Object.freeze({ id: 'newyears2027', name: "New Year's 2027", type: 'newyears2027', removable: false })
  ]);

  const SKY_BANDS = [
    '#142642',
    '#1d385c',
    '#294f7d',
    '#3a6c9e',
    '#568cb9',
    '#7db0d4',
    '#a9cde6'
  ];

  const NY_SKY_BANDS = [
    '#060816',
    '#0b0f26',
    '#121638',
    '#1b1e4c',
    '#26245e',
    '#34286b',
    '#452f75'
  ];

  const FIREWORK_PALETTES = [
    ['#fff8d6', '#ffd166', '#f4a261'], // champagne gold
    ['#ffe0f2', '#ff5ca8', '#c9184a'], // festive magenta
    ['#e0fbff', '#56cfe1', '#3a86ff'], // electric cyan
    ['#e3ffea', '#52e58e', '#2ec4b6'], // emerald
    ['#fff0e0', '#ff7b54', '#ff3b3b']  // coral red
  ];

  const DIGIT_BITMAPS = {
    '2': [
      '01110',
      '10001',
      '00001',
      '00110',
      '01000',
      '10000',
      '11111'
    ],
    '0': [
      '01110',
      '10001',
      '10011',
      '10101',
      '11001',
      '10001',
      '01110'
    ],
    '7': [
      '11111',
      '00001',
      '00010',
      '00100',
      '01000',
      '01000',
      '01000'
    ]
  };

  function isChristmasDate(date) {
    const d = date === undefined ? new Date() : date;
    return Boolean(
      d instanceof Date &&
      !Number.isNaN(d.getTime()) &&
      d.getMonth() === 11 &&
      d.getDate() === 25
    );
  }

  function isNewYears2027Date(date) {
    const d = date === undefined ? new Date() : date;
    if (!(d instanceof Date) || Number.isNaN(d.getTime())) return false;
    const y = d.getFullYear();
    const m = d.getMonth();
    const day = d.getDate();
    return (y === 2026 && m === 11 && day === 31) || (y === 2027 && m === 0 && day === 1);
  }

  function msUntilNextMidnight(date) {
    const d = date === undefined ? new Date() : date;
    const base = d instanceof Date && !Number.isNaN(d.getTime()) ? d : new Date();
    const next = new Date(
      base.getFullYear(),
      base.getMonth(),
      base.getDate() + 1,
      0,
      0,
      0,
      500
    );
    return Math.max(1000, next.getTime() - base.getTime());
  }

  function createFlake(width, height, randomY, rng) {
    const rand = typeof rng === 'function' ? rng : Math.random;
    const w = Math.max(1, width || 256);
    const h = Math.max(1, height || 144);
    // Depth layer: 0 = distant small/slow, 1 = close larger/faster
    const depth = rand();
    const r = depth < 0.55 ? 1 : (depth < 0.88 ? 2 : 3);
    const speedY = 5 + depth * 12;
    const driftAmp = 1.5 + depth * 4;
    const driftFreq = 0.45 + rand() * 0.9;
    const phase = rand() * Math.PI * 2;
    const opacity = 0.55 + depth * 0.45;
    return {
      x: rand() * w,
      y: randomY ? rand() * h : -r - rand() * 8,
      r: r,
      speedY: speedY,
      driftAmp: driftAmp,
      driftFreq: driftFreq,
      phase: phase,
      opacity: opacity
    };
  }

  function stepFlakes(flakes, width, height, dtSec, timeSec, rng) {
    const rand = typeof rng === 'function' ? rng : Math.random;
    const w = Math.max(1, width || 256);
    const h = Math.max(1, height || 144);
    const dt = Math.max(0, Math.min(0.1, Number.isFinite(dtSec) ? dtSec : 0));
    const t = Number.isFinite(timeSec) ? timeSec : 0;

    for (let i = 0; i < flakes.length; i++) {
      const f = flakes[i];
      f.y += f.speedY * dt;
      f.x += Math.sin(t * f.driftFreq + f.phase) * f.driftAmp * dt;

      if (f.y > h + f.r) {
        f.y = -f.r - rand() * 6;
        f.x = rand() * w;
      }
      if (f.x < -f.r - 1) {
        f.x = w + f.r;
      } else if (f.x > w + f.r + 1) {
        f.x = -f.r;
      }
    }
    return flakes;
  }

  function px(ctx, x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(Math.floor(x), Math.floor(y), Math.max(1, Math.floor(w)), Math.max(1, Math.floor(h)));
  }

  function fillPixelCircle(ctx, cx, cy, r, color) {
    ctx.fillStyle = color;
    const ix = Math.floor(cx);
    const iy = Math.floor(cy);
    const ir = Math.floor(r);
    const r2 = ir * ir + ir * 0.4;
    for (let dy = -ir; dy <= ir; dy++) {
      const half = Math.floor(Math.sqrt(Math.max(0, r2 - dy * dy)));
      if (dy * dy <= r2) {
        ctx.fillRect(ix - half, iy + dy, half * 2 + 1, 1);
      }
    }
  }

  function fillPixelEllipse(ctx, cx, cy, rx, ry, color) {
    ctx.fillStyle = color;
    const ix = Math.floor(cx);
    const iy = Math.floor(cy);
    const irx = Math.max(1, Math.floor(rx));
    const iry = Math.max(1, Math.floor(ry));
    for (let dy = -iry; dy <= iry; dy++) {
      const norm = 1 - (dy * dy) / (iry * iry + 0.25);
      if (norm <= 0) continue;
      const half = Math.floor(Math.sqrt(norm) * irx);
      ctx.fillRect(ix - half, iy + dy, half * 2 + 1, 1);
    }
  }

  function drawPixelLine(ctx, x0, y0, x1, y1, color) {
    ctx.fillStyle = color;
    let ix0 = Math.floor(x0);
    let iy0 = Math.floor(y0);
    const ix1 = Math.floor(x1);
    const iy1 = Math.floor(y1);
    const dx = Math.abs(ix1 - ix0);
    const dy = -Math.abs(iy1 - iy0);
    const sx = ix0 < ix1 ? 1 : -1;
    const sy = iy0 < iy1 ? 1 : -1;
    let err = dx + dy;
    let guard = 0;
    while (guard++ < 512) {
      ctx.fillRect(ix0, iy0, 1, 1);
      if (ix0 === ix1 && iy0 === iy1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; ix0 += sx; }
      if (e2 <= dx) { err += dx; iy0 += sy; }
    }
  }

  function drawDitheredSky(ctx, w, h, horizon, bands) {
    const bandH = Math.max(1, Math.ceil(horizon / bands.length));
    for (let i = 0; i < bands.length; i++) {
      const y0 = i * bandH;
      if (y0 >= h) break;
      const fillH = i === bands.length - 1 ? h - y0 : Math.min(bandH, h - y0);
      px(ctx, 0, y0, w, fillH, bands[i]);

      if (i < bands.length - 1) {
        const seamY = y0 + fillH - 2;
        if (seamY >= 0 && seamY < h) {
          ctx.fillStyle = bands[i + 1];
          for (let dx = 0; dx < w; dx += 2) {
            ctx.fillRect(dx, seamY, 1, 1);
            if (dx + 1 < w && seamY + 1 < h) {
              ctx.fillRect(dx + 1, seamY + 1, 1, 1);
            }
          }
        }
      }
    }
  }

  function drawPixelPine(ctx, cx, baseY, h, bodyColor, darkColor) {
    const ix = Math.floor(cx);
    const iy = Math.floor(baseY);
    const height = Math.max(12, Math.floor(h));
    const trunkH = Math.max(2, Math.floor(height * 0.16));
    const trunkW = Math.max(2, Math.floor(height * 0.12));
    px(ctx, ix - Math.floor(trunkW / 2), iy - trunkH, trunkW, trunkH + 2, '#4c3626');

    const tiers = 3;
    const foliageTop = iy - height;
    const foliageH = height - trunkH;
    for (let t = 0; t < tiers; t++) {
      const tTop = Math.floor(foliageTop + (t * foliageH) * 0.28);
      const tBot = Math.floor(foliageTop + ((t + 1) * foliageH) * 0.36 + foliageH * 0.16);
      const maxHalf = Math.max(3, Math.floor((0.26 + t * 0.12) * height));
      const span = Math.max(2, tBot - tTop);
      for (let row = 0; row <= span; row++) {
        const y = tTop + row;
        const frac = row / span;
        const half = Math.max(1, Math.round(frac * maxHalf));
        px(ctx, ix - half, y, half * 2 + 1, 1, bodyColor);
        if (half >= 2) {
          px(ctx, ix + Math.floor(half * 0.35), y, Math.ceil(half * 0.65) + 1, 1, darkColor);
        }
        if (row <= Math.max(1, Math.floor(span * 0.32))) {
          const capW = Math.max(1, half * 2 - 1);
          px(ctx, ix - Math.floor(capW / 2), y, capW, 1, '#eff7fe');
        } else if (row === Math.floor(span * 0.32) + 1) {
          for (let dx = -half + 1; dx < half; dx += 2) {
            px(ctx, ix + dx, y, 1, 1, '#d7eaf8');
          }
        }
      }
    }
  }

  function drawShadedSnowball(ctx, cx, cy, r) {
    const ix = Math.floor(cx);
    const iy = Math.floor(cy);
    const ir = Math.floor(r);
    fillPixelCircle(ctx, ix, iy, ir + 1, '#8fb2ce');
    fillPixelCircle(ctx, ix, iy, ir, '#c2daec');
    fillPixelCircle(ctx, ix - Math.max(1, Math.round(ir * 0.14)), iy - Math.max(1, Math.round(ir * 0.14)), Math.max(1, ir - 1), '#ffffff');
    if (ir >= 5) {
      px(ctx, ix - Math.floor(ir * 0.5), iy - Math.floor(ir * 0.5), 2, 2, '#ffffff');
      px(ctx, ix - Math.floor(ir * 0.5) - 1, iy - Math.floor(ir * 0.35), 1, 2, '#f7fbff');
    }
  }

  function drawPixelSnowman(ctx, baseX, baseY, unitScale) {
    const s = Math.max(1, unitScale);
    const rBot = Math.max(7, Math.round(13 * s));
    const rMid = Math.max(5, Math.round(9.5 * s));
    const rHead = Math.max(4, Math.round(7 * s));

    const botCy = Math.floor(baseY - rBot + 1);
    const midCy = Math.floor(botCy - rBot - rMid + Math.max(2, Math.round(3.5 * s)));
    const headCy = Math.floor(midCy - rMid - rHead + Math.max(1, Math.round(2.5 * s)));
    const cx = Math.floor(baseX);

    fillPixelEllipse(ctx, cx + 1, baseY + 1, rBot + 4, Math.max(2, Math.round(2.5 * s)), '#a4c4de');

    const armY = midCy - 1;
    const armLen = Math.round(10 * s);
    drawPixelLine(ctx, cx - rMid, armY, cx - rMid - armLen, armY - Math.round(6 * s), '#5a3c27');
    drawPixelLine(ctx, cx - rMid, armY + 1, cx - rMid - armLen, armY - Math.round(6 * s) + 1, '#442c1c');
    drawPixelLine(ctx, cx - rMid - Math.round(armLen * 0.65), armY - Math.round(4 * s), cx - rMid - Math.round(armLen * 0.8), armY - Math.round(9 * s), '#5a3c27');
    drawPixelLine(ctx, cx - rMid - Math.round(armLen * 0.72), armY - Math.round(4 * s), cx - rMid - armLen - 2, armY - Math.round(5 * s), '#5a3c27');

    drawPixelLine(ctx, cx + rMid, armY, cx + rMid + armLen, armY - Math.round(7 * s), '#5a3c27');
    drawPixelLine(ctx, cx + rMid, armY + 1, cx + rMid + armLen, armY - Math.round(7 * s) + 1, '#442c1c');
    drawPixelLine(ctx, cx + rMid + Math.round(armLen * 0.65), armY - Math.round(5 * s), cx + rMid + Math.round(armLen * 0.72), armY - Math.round(10 * s), '#5a3c27');
    drawPixelLine(ctx, cx + rMid + Math.round(armLen * 0.75), armY - Math.round(5 * s), cx + rMid + armLen + 2, armY - Math.round(5 * s), '#5a3c27');

    drawShadedSnowball(ctx, cx, botCy, rBot);
    drawShadedSnowball(ctx, cx, midCy, rMid);

    const btnSize = s >= 1.2 ? 2 : 1;
    px(ctx, cx, midCy - Math.round(3 * s), btnSize, btnSize, '#1f2833');
    px(ctx, cx, midCy, btnSize, btnSize, '#1f2833');
    px(ctx, cx, midCy + Math.round(3 * s), btnSize, btnSize, '#1f2833');

    const scarfY = headCy + rHead - Math.max(1, Math.round(1.5 * s));
    const scarfHalf = Math.max(4, rHead);
    const scarfH = Math.max(2, Math.round(2.5 * s));
    px(ctx, cx - scarfHalf - 1, scarfY, scarfHalf * 2 + 2, scarfH, '#c42c33');
    px(ctx, cx - scarfHalf - 1, scarfY + scarfH, scarfHalf * 2 + 2, 1, '#8c1b20');
    for (let sx = -scarfHalf + 1; sx < scarfHalf; sx += 4) {
      px(ctx, cx + sx, scarfY, 2, scarfH, '#f5f8fc');
    }
    const tailX = cx + Math.max(2, Math.round(2.5 * s));
    const tailW = Math.max(3, Math.round(3.2 * s));
    const tailH = Math.max(6, Math.round(9 * s));
    px(ctx, tailX, scarfY + scarfH, tailW, tailH, '#c42c33');
    for (let ty = 2; ty < tailH - 1; ty += 4) {
      px(ctx, tailX, scarfY + scarfH + ty, tailW, Math.min(2, tailH - ty), '#f5f8fc');
    }
    for (let fx = 0; fx < tailW; fx += 2) {
      px(ctx, tailX + fx, scarfY + scarfH + tailH, 1, 2, '#961e24');
    }

    drawShadedSnowball(ctx, cx, headCy, rHead);

    const eyeOff = Math.max(2, Math.round(2.5 * s));
    const eyeY = headCy - Math.max(1, Math.round(1.6 * s));
    const eyeSize = s >= 1.2 ? 2 : 1;
    px(ctx, cx - eyeOff, eyeY, eyeSize, eyeSize, '#1c242e');
    px(ctx, cx + eyeOff - (eyeSize - 1), eyeY, eyeSize, eyeSize, '#1c242e');
    if (eyeSize >= 2) {
      px(ctx, cx - eyeOff, eyeY, 1, 1, '#e8f4ff');
      px(ctx, cx + eyeOff - 1, eyeY, 1, 1, '#e8f4ff');
    }

    const cheekY = headCy + Math.round(0.4 * s);
    px(ctx, cx - Math.max(3, Math.round(4.2 * s)), cheekY, 2, 1, '#ee9aa2');
    px(ctx, cx + Math.max(2, Math.round(2.6 * s)), cheekY, 2, 1, '#ee9aa2');

    const smileY = headCy + Math.max(2, Math.round(2.6 * s));
    px(ctx, cx - Math.max(2, Math.round(2.5 * s)), smileY - 1, 1, 1, '#1c242e');
    px(ctx, cx - 1, smileY, 1, 1, '#1c242e');
    px(ctx, cx + 1, smileY, 1, 1, '#1c242e');
    px(ctx, cx + Math.max(2, Math.round(2.5 * s)), smileY - 1, 1, 1, '#1c242e');

    const noseY = headCy;
    const noseLen = Math.max(4, Math.round(6 * s));
    px(ctx, cx, noseY, Math.max(2, Math.floor(noseLen * 0.5)), 2, '#f28529');
    px(ctx, cx + Math.max(2, Math.floor(noseLen * 0.5)), noseY, Math.max(1, Math.floor(noseLen * 0.35)), 1, '#e05b19');
    px(ctx, cx + noseLen - 1, noseY, 1, 1, '#c94c14');

    const brimY = headCy - rHead + 1;
    const brimHalf = Math.max(5, Math.round(7.5 * s));
    const hatHalf = Math.max(3, Math.round(4.5 * s));
    const hatH = Math.max(5, Math.round(8.5 * s));
    px(ctx, cx - brimHalf, brimY, brimHalf * 2 + 1, 2, '#1c232b');
    px(ctx, cx - hatHalf, brimY - hatH, hatHalf * 2 + 1, hatH, '#262f3b');
    px(ctx, cx - hatHalf, brimY - hatH, 1, hatH, '#161c24');
    px(ctx, cx + hatHalf, brimY - hatH, 1, hatH, '#161c24');
    px(ctx, cx - hatHalf + 1, brimY - 2, hatHalf * 2 - 1, 2, '#c42c33');
    px(ctx, cx - hatHalf + 1, brimY - hatH - 1, hatHalf * 2 - 1, 1, '#f4f9fe');
    px(ctx, cx - hatHalf + 2, brimY - hatH - 2, Math.max(2, hatHalf * 2 - 5), 1, '#ffffff');
    px(ctx, cx - brimHalf + 1, brimY - 1, Math.max(2, Math.round(2.5 * s)), 1, '#eff7fe');

    fillPixelEllipse(ctx, cx - Math.floor(rBot * 0.7), baseY + 1, Math.max(3, Math.round(4 * s)), 2, '#f7fbff');
    fillPixelEllipse(ctx, cx + Math.floor(rBot * 0.65), baseY + 1, Math.max(3, Math.round(4 * s)), 2, '#f7fbff');
  }

  function farHillY(x, pw, ph) {
    const t = x / Math.max(1, pw);
    return Math.round(ph * (0.69 - 0.045 * Math.sin(t * Math.PI * 2.1 + 0.4) - 0.025 * Math.cos(t * Math.PI * 4.3)));
  }

  function midHillY(x, pw, ph) {
    const t = x / Math.max(1, pw);
    return Math.round(ph * (0.76 - 0.04 * Math.cos(t * Math.PI * 1.9 + 0.8) + 0.02 * Math.sin(t * Math.PI * 3.7)));
  }

  function foreHillY(x, pw, ph) {
    const t = x / Math.max(1, pw);
    return Math.round(ph * (0.835 + 0.022 * Math.sin(t * Math.PI * 2.4 - 0.5) - 0.015 * Math.cos(t * Math.PI * 4.0)));
  }

  function renderPixelScene(ctx, pw, ph) {
    if (!ctx) return;
    const w = Math.max(1, Math.floor(pw));
    const h = Math.max(1, Math.floor(ph));
    if ('imageSmoothingEnabled' in ctx) {
      ctx.imageSmoothingEnabled = false;
    }

    drawDitheredSky(ctx, w, h, Math.ceil(h * 0.76), SKY_BANDS);

    const moonX = Math.round(w * 0.84);
    const moonY = Math.round(h * 0.19);
    const moonR = Math.max(5, Math.round(Math.min(w, h) * 0.055));

    const glowR = moonR + Math.max(4, Math.round(moonR * 0.65));
    ctx.fillStyle = '#c5dff6';
    const g2 = glowR * glowR;
    const m2 = (moonR + 1) * (moonR + 1);
    for (let dy = -glowR; dy <= glowR; dy++) {
      for (let dx = -glowR; dx <= glowR; dx++) {
        const d2 = dx * dx + dy * dy;
        if (d2 <= g2 && d2 > m2) {
          if (((dx + dy) & 1) === 0 && (d2 <= (moonR + 3) * (moonR + 3) || ((dx & 1) === 0 && (dy & 1) === 0))) {
            ctx.fillRect(moonX + dx, moonY + dy, 1, 1);
          }
        }
      }
    }

    fillPixelCircle(ctx, moonX, moonY, moonR, '#eef6fd');
    fillPixelCircle(ctx, moonX - 1, moonY - 1, Math.max(1, moonR - 1), '#ffffff');
    if (moonR >= 6) {
      px(ctx, moonX - Math.floor(moonR * 0.35), moonY - Math.floor(moonR * 0.25), 2, 2, '#d8e7f6');
      px(ctx, moonX + Math.floor(moonR * 0.2), moonY + Math.floor(moonR * 0.25), 2, 1, '#d8e7f6');
    }

    for (let x = 0; x < w; x++) {
      const y = farHillY(x, w, h);
      px(ctx, x, y, 1, h - y, '#9ec0dc');
      px(ctx, x, y, 1, 1, '#c3dcef');
    }

    const farTreeFracs = [0.14, 0.18, 0.33, 0.61, 0.65, 0.9];
    const farTreeScales = [0.14, 0.11, 0.13, 0.15, 0.12, 0.14];
    for (let i = 0; i < farTreeFracs.length; i++) {
      const tx = Math.round(w * farTreeFracs[i]);
      const ty = farHillY(tx, w, h) + 2;
      drawPixelPine(ctx, tx, ty, h * farTreeScales[i], '#3e6a7c', '#2c4f5e');
    }

    for (let x = 0; x < w; x++) {
      const y = midHillY(x, w, h);
      px(ctx, x, y, 1, h - y, '#cbe2f4');
      px(ctx, x, y, 1, 1, '#e6f2fc');
    }

    const midTreeFracs = [0.08, 0.95];
    const midTreeScales = [0.19, 0.2];
    for (let i = 0; i < midTreeFracs.length; i++) {
      const tx = Math.round(w * midTreeFracs[i]);
      const ty = midHillY(tx, w, h) + 3;
      drawPixelPine(ctx, tx, ty, h * midTreeScales[i], '#2d5764', '#1f3f4a');
    }

    for (let x = 0; x < w; x++) {
      const y = foreHillY(x, w, h);
      px(ctx, x, y, 1, h - y, '#eff7fe');
      px(ctx, x, y, 1, 1, '#ffffff');
    }

    const snowmanX = Math.round(w * 0.75);
    const bankY = foreHillY(snowmanX, w, h);
    const snowmanBaseY = Math.min(h - Math.max(10, Math.round(h * 0.1)), bankY + Math.max(4, Math.round(h * 0.055)));
    const snowmanScale = Math.max(0.75, Math.min(1.65, h / 145));
    drawPixelSnowman(ctx, snowmanX, snowmanBaseY, snowmanScale);
  }

  /* ---- New Year's 2027 Pixel Scene & Fireworks ---- */

  function drawPixelYear2027(ctx, w, h) {
    const text = '2027';
    const cell = Math.max(2, Math.min(4, Math.floor(Math.min(w / 82, h / 46))));
    const charW = 5 * cell;
    const gap = Math.max(2, Math.round(cell * 1.4));
    const totalW = text.length * charW + (text.length - 1) * gap;
    const startX = Math.round(w * 0.71 - totalW / 2);
    const startY = Math.round(h * 0.22);

    // Subtle dark drop-shadow behind each lit pixel for crisp contrast
    for (let c = 0; c < text.length; c++) {
      const map = DIGIT_BITMAPS[text[c]];
      if (!map) continue;
      const ox = startX + c * (charW + gap);
      for (let row = 0; row < map.length; row++) {
        for (let col = 0; col < map[row].length; col++) {
          if (map[row][col] !== '1') continue;
          const x = ox + col * cell;
          const y = startY + row * cell;
          px(ctx, x + 1, y + 1, cell, cell, '#070919');
          // Shaded gold body: bright champagne on top rows, warm gold below
          const fillColor = row <= 2 ? '#fff0a8' : (row <= 4 ? '#ffd166' : '#e09f2b');
          px(ctx, x, y, cell, cell, fillColor);
          // Crisp highlight pixel on upper-left of each lit cell
          if (row <= 3 && cell >= 2) {
            px(ctx, x, y, 1, 1, '#ffffff');
          }
        }
      }
    }
  }

  function renderNewYearsScene(ctx, pw, ph) {
    if (!ctx) return;
    const w = Math.max(1, Math.floor(pw));
    const h = Math.max(1, Math.floor(ph));
    if ('imageSmoothingEnabled' in ctx) {
      ctx.imageSmoothingEnabled = false;
    }

    const waterY = Math.round(h * 0.79);

    // 1. Dithered midnight-to-violet pixel sky
    drawDitheredSky(ctx, w, h, waterY, NY_SKY_BANDS);

    // 2. Distant horizon glow band behind the skyline
    px(ctx, 0, waterY - 4, w, 4, '#563987');
    ctx.fillStyle = '#452f75';
    for (let dx = 0; dx < w; dx += 2) {
      ctx.fillRect(dx, waterY - 4, 1, 1);
    }

    // 3. Back skyline silhouette layer
    const backBuildings = [
      [0.00, 0.07, 0.14], [0.06, 0.06, 0.20], [0.11, 0.08, 0.12],
      [0.18, 0.06, 0.23], [0.24, 0.07, 0.16], [0.30, 0.06, 0.26],
      [0.36, 0.08, 0.15], [0.44, 0.06, 0.22], [0.50, 0.07, 0.18],
      [0.57, 0.08, 0.24], [0.65, 0.07, 0.15], [0.72, 0.06, 0.21],
      [0.78, 0.08, 0.17], [0.86, 0.07, 0.23], [0.93, 0.08, 0.14]
    ];
    for (let i = 0; i < backBuildings.length; i++) {
      const bx = Math.floor(backBuildings[i][0] * w);
      const bw = Math.max(5, Math.ceil(backBuildings[i][1] * w));
      const bh = Math.max(10, Math.round(backBuildings[i][2] * h));
      px(ctx, bx, waterY - bh, bw, bh, '#161433');
      px(ctx, bx, waterY - bh, bw, 1, '#2a2454');
    }

    // 4. Foreground skyline with lit pixel windows and rooftop spires
    const frontBuildings = [
      [0.01, 0.06, 0.13, false], [0.08, 0.07, 0.18, true],  [0.16, 0.06, 0.11, false],
      [0.23, 0.08, 0.21, true],  [0.32, 0.06, 0.15, false], [0.39, 0.07, 0.24, true],
      [0.47, 0.06, 0.14, false], [0.54, 0.08, 0.19, false], [0.63, 0.06, 0.22, true],
      [0.70, 0.07, 0.13, false], [0.78, 0.06, 0.19, false], [0.85, 0.08, 0.16, true],
      [0.94, 0.06, 0.12, false]
    ];

    let winSeed = 2027;
    const winRand = function () {
      winSeed = (winSeed * 16807) % 2147483647;
      return (winSeed - 1) / 2147483646;
    };

    for (let i = 0; i < frontBuildings.length; i++) {
      const bx = Math.floor(frontBuildings[i][0] * w);
      const bw = Math.max(6, Math.ceil(frontBuildings[i][1] * w));
      const bh = Math.max(10, Math.round(frontBuildings[i][2] * h));
      const hasSpire = frontBuildings[i][3];
      const topY = waterY - bh;

      px(ctx, bx, topY, bw, bh, '#0b0c20');
      px(ctx, bx, topY, bw, 1, '#23204a');
      if (hasSpire) {
        const midX = bx + Math.floor(bw / 2);
        px(ctx, midX, topY - 5, 1, 5, '#23204a');
        px(ctx, midX, topY - 6, 1, 1, '#ff5ca8');
      }

      // Deterministic lit pixel windows
      for (let wy = topY + 3; wy < waterY - 2; wy += 3) {
        for (let wx = bx + 2; wx < bx + bw - 2; wx += 3) {
          const r = winRand();
          if (r > 0.62) {
            const winCol = r > 0.9 ? '#8ce6ff' : (r > 0.76 ? '#fff0a8' : '#f4b958');
            px(ctx, wx, wy, 1, 1, winCol);
          }
        }
      }
    }

    // 5. Dark reflective water bay below skyline
    const waterH = h - waterY;
    px(ctx, 0, waterY, w, waterH, '#070a1c');
    px(ctx, 0, waterY, w, 1, '#2e2959');
    if (waterH > 6) {
      px(ctx, 0, waterY + Math.floor(waterH * 0.45), w, waterH - Math.floor(waterH * 0.45), '#050714');
    }

    // Subtle static reflections of city lights on the water
    for (let i = 0; i < 36; i++) {
      const rx = Math.floor(winRand() * w);
      const ry = waterY + 2 + Math.floor(winRand() * Math.max(2, waterH - 4));
      const rw = 2 + Math.floor(winRand() * 4);
      const col = winRand() > 0.75 ? '#355078' : '#4a3d66';
      px(ctx, rx, ry, rw, 1, col);
    }

    // 6. Glowing pixel "2027" in the upper-right sky
    drawPixelYear2027(ctx, w, h);
  }

  function createFirework(pw, ph, rng, preBurst) {
    const rand = typeof rng === 'function' ? rng : Math.random;
    const w = Math.max(1, pw || 256);
    const h = Math.max(1, ph || 144);
    const palette = FIREWORK_PALETTES[Math.floor(rand() * FIREWORK_PALETTES.length)];
    // Spread across the sky while keeping good visual balance
    const x = w * (0.12 + rand() * 0.76);
    const waterY = Math.round(h * 0.79);
    const targetY = h * (0.14 + rand() * 0.34);

    const fw = {
      phase: preBurst ? 'burst' : 'rocket',
      x: x,
      y: preBurst ? targetY : waterY - 2,
      targetY: targetY,
      vx: (rand() - 0.5) * 8,
      vy: -(52 + rand() * 26),
      palette: palette,
      trail: [],
      particles: [],
      age: 0
    };

    if (preBurst) {
      explodeFirework(fw, rand);
    }
    return fw;
  }

  function explodeFirework(fw, rng) {
    const rand = typeof rng === 'function' ? rng : Math.random;
    fw.phase = 'burst';
    fw.age = 0;
    const count = 18 + Math.floor(rand() * 12);
    const ringSpeed = 18 + rand() * 18;
    const doubleRing = rand() < 0.45;
    fw.particles = [];

    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + (rand() - 0.5) * 0.22;
      const speed = ringSpeed * (0.72 + rand() * 0.42);
      fw.particles.push({
        x: fw.x,
        y: fw.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0.95 + rand() * 0.55,
        age: 0,
        color: fw.palette[i % fw.palette.length],
        size: rand() < 0.3 ? 2 : 1
      });
    }

    if (doubleRing) {
      const innerCount = 10;
      const innerSpeed = ringSpeed * 0.45;
      for (let i = 0; i < innerCount; i++) {
        const angle = (i / innerCount) * Math.PI * 2;
        fw.particles.push({
          x: fw.x,
          y: fw.y,
          vx: Math.cos(angle) * innerSpeed,
          vy: Math.sin(angle) * innerSpeed,
          life: 0.75 + rand() * 0.35,
          age: 0,
          color: fw.palette[0],
          size: 1
        });
      }
    }
  }

  function stepFireworks(fireworks, dtSec, rng) {
    const rand = typeof rng === 'function' ? rng : Math.random;
    const dt = Math.max(0, Math.min(0.1, Number.isFinite(dtSec) ? dtSec : 0));

    for (let i = fireworks.length - 1; i >= 0; i--) {
      const fw = fireworks[i];
      if (fw.phase === 'rocket') {
        fw.trail.push({ x: fw.x, y: fw.y });
        if (fw.trail.length > 5) fw.trail.shift();
        fw.x += fw.vx * dt;
        fw.y += fw.vy * dt;
        fw.vy += 12 * dt;
        if (fw.y <= fw.targetY || fw.vy >= -8) {
          explodeFirework(fw, rand);
        }
      } else {
        fw.age += dt;
        let alive = 0;
        const drag = Math.pow(0.45, dt);
        for (let p = 0; p < fw.particles.length; p++) {
          const pt = fw.particles[p];
          pt.age += dt;
          if (pt.age >= pt.life) continue;
          alive++;
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
          pt.vx *= drag;
          pt.vy = pt.vy * drag + 16 * dt;
        }
        if (alive === 0) {
          fireworks.splice(i, 1);
        }
      }
    }
    return fireworks;
  }

  function drawFireworks(ctx, fireworks, pw, ph, timeSec) {
    if (!ctx) return;
    const waterY = Math.round(ph * 0.79);

    for (let i = 0; i < fireworks.length; i++) {
      const fw = fireworks[i];
      if (fw.phase === 'rocket') {
        for (let t = 0; t < fw.trail.length; t++) {
          ctx.globalAlpha = (t + 1) / (fw.trail.length + 1) * 0.75;
          ctx.fillStyle = '#ffd166';
          ctx.fillRect(Math.floor(fw.trail[t].x), Math.floor(fw.trail[t].y), 1, 1);
        }
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(Math.floor(fw.x), Math.floor(fw.y), 1, 2);
      } else {
        // Brief flash at burst origin
        if (fw.age < 0.14) {
          ctx.globalAlpha = 1 - fw.age / 0.14;
          ctx.fillStyle = '#ffffff';
          const fx = Math.floor(fw.x);
          const fy = Math.floor(fw.y);
          ctx.fillRect(fx - 1, fy, 3, 1);
          ctx.fillRect(fx, fy - 1, 1, 3);
        }

        for (let p = 0; p < fw.particles.length; p++) {
          const pt = fw.particles[p];
          if (pt.age >= pt.life) continue;
          const remaining = 1 - pt.age / pt.life;
          // Subtle twinkle near the end of each spark's life
          const twinkle = remaining < 0.35 && ((Math.floor((timeSec || 0) * 18) + p) % 2 === 0) ? 0.35 : 1;
          ctx.globalAlpha = Math.max(0, Math.min(1, remaining * 1.15 * twinkle));
          ctx.fillStyle = pt.color;
          const pxX = Math.floor(pt.x);
          const pxY = Math.floor(pt.y);
          if (pt.size >= 2 && remaining > 0.45) {
            ctx.fillRect(pxX, pxY, 2, 2);
          } else {
            ctx.fillRect(pxX, pxY, 1, 1);
          }
        }

        // Mirrored water shimmer beneath active firework burst
        if (fw.age < 1.1 && ph > waterY + 4) {
          const reflAlpha = Math.max(0, (1 - fw.age / 1.1) * 0.28);
          ctx.globalAlpha = reflAlpha;
          ctx.fillStyle = fw.palette[1];
          const baseX = Math.floor(fw.x);
          for (let r = 0; r < 4; r++) {
            const ry = waterY + 3 + r * 4;
            if (ry >= ph) break;
            const sway = Math.round(Math.sin((timeSec || 0) * 4 + r * 1.7 + i) * 2);
            const rw = Math.max(2, 8 - r * 2);
            ctx.fillRect(baseX - Math.floor(rw / 2) + sway, ry, rw, 1);
          }
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawPreviewNewYears(ctx, pw, ph) {
    if (!ctx) return;
    const stars = buildStars(pw, ph);
    for (let i = 0; i < stars.length; i++) {
      const s = stars[i];
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = '#f5fbff';
      if (s.size >= 2) {
        ctx.fillRect(s.x, s.y - 1, 1, 3);
        ctx.fillRect(s.x - 1, s.y, 3, 1);
      } else {
        ctx.fillRect(s.x, s.y, 1, 1);
      }
    }

    let seed = 20270101;
    const seededRand = function () {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    const specs = [
      [0.24, 0.28, 0, 0.35],
      [0.48, 0.20, 1, 0.42],
      [0.86, 0.34, 2, 0.30]
    ];
    const staticFireworks = [];
    for (let i = 0; i < specs.length; i++) {
      const fw = {
        phase: 'burst',
        x: pw * specs[i][0],
        y: ph * specs[i][1],
        palette: FIREWORK_PALETTES[specs[i][2]],
        particles: [],
        age: 0
      };
      explodeFirework(fw, seededRand);
      stepFireworks([fw], specs[i][3], seededRand);
      staticFireworks.push(fw);
    }
    drawFireworks(ctx, staticFireworks, pw, ph, 0.5);
  }

  function buildStars(pw, ph) {
    const raw = [
      [0.07, 0.09, 1], [0.15, 0.17, 2], [0.22, 0.07, 1], [0.31, 0.14, 1],
      [0.39, 0.08, 2], [0.47, 0.16, 1], [0.55, 0.07, 1], [0.63, 0.19, 1],
      [0.7, 0.1, 2], [0.76, 0.06, 1], [0.92, 0.11, 1], [0.95, 0.25, 1],
      [0.11, 0.27, 1], [0.43, 0.25, 1], [0.59, 0.28, 1], [0.27, 0.23, 1],
      [0.86, 0.34, 1], [0.04, 0.19, 1]
    ];
    const stars = [];
    for (let i = 0; i < raw.length; i++) {
      stars.push({
        x: Math.floor(raw[i][0] * pw),
        y: Math.floor(raw[i][1] * ph),
        size: raw[i][2],
        phase: i * 1.17
      });
    }
    return stars;
  }

  function nextSantaDelay(rng, isInitial) {
    const rand = typeof rng === 'function' ? rng : Math.random;
    return isInitial ? (4 + rand() * 8) : (14 + rand() * 24);
  }

  function createSantaFlight(pw, ph, rng) {
    const rand = typeof rng === 'function' ? rng : Math.random;
    const w = Math.max(1, pw || 256);
    const h = Math.max(1, ph || 144);
    const dir = rand() < 0.5 ? 1 : -1;
    const margin = 34;
    const startX = dir > 0 ? -margin : w + margin;
    const endX = dir > 0 ? w + margin : -margin;
    const duration = 11 + rand() * 5;
    const baseY = h * (0.24 + rand() * 0.14);
    const archHeight = h * (0.09 + rand() * 0.08);
    return {
      dir: dir,
      startX: startX,
      endX: endX,
      baseY: baseY,
      archHeight: archHeight,
      duration: duration,
      elapsed: 0,
      x: startX,
      y: baseY
    };
  }

  function stepSantaFlight(flight, dtSec) {
    if (!flight) return false;
    flight.elapsed += Math.max(0, Number.isFinite(dtSec) ? dtSec : 0);
    const p = flight.elapsed / Math.max(0.001, flight.duration);
    if (p >= 1) return false;
    flight.x = flight.startX + (flight.endX - flight.startX) * p;
    flight.y = flight.baseY - Math.sin(p * Math.PI) * flight.archHeight;
    return true;
  }

  function drawPixelSanta(ctx, flight, timeSec) {
    if (!ctx || !flight) return;
    const cx = Math.floor(flight.x);
    const cy = Math.floor(flight.y);
    const d = flight.dir >= 0 ? 1 : -1;
    const gallop = Math.floor((timeSec || 0) * 6) % 2;

    function lpx(lx, ly, lw, lh, color) {
      const rx = d > 0 ? cx + lx : cx - lx - lw;
      px(ctx, rx, cy + ly, lw, lh, color);
    }

    ctx.globalAlpha = 0.92;

    const sparkPhase = Math.floor((timeSec || 0) * 5);
    const sparks = [
      [-15, 0, '#fff2b2'],
      [-19, -2 + (sparkPhase % 2), '#e8f4ff'],
      [-23, 1 - (sparkPhase % 2), '#f2d98d']
    ];
    for (let s = 0; s < sparks.length; s++) {
      lpx(sparks[s][0], sparks[s][1], 1, 1, sparks[s][2]);
    }

    lpx(-2, -1, 21, 1, '#9ab2c8');

    lpx(-11, 2, 10, 1, '#d4a24c');
    lpx(-12, 1, 1, 1, '#d4a24c');
    lpx(-2, 1, 1, 1, '#d4a24c');
    lpx(-9, 1, 1, 1, '#b58438');
    lpx(-4, 1, 1, 1, '#b58438');

    lpx(-11, 0, 9, 1, '#a8242c');
    lpx(-11, -2, 2, 2, '#a8242c');
    lpx(-9, -1, 6, 1, '#8c1b20');
    lpx(-3, -2, 2, 2, '#a8242c');

    lpx(-9, -4, 3, 3, '#7c5638');
    lpx(-8, -5, 1, 1, '#614128');

    lpx(-6, -3, 2, 2, '#d63038');
    lpx(-6, -5, 2, 2, '#f5d2b8');
    lpx(-5, -4, 2, 1, '#f5fbff');
    lpx(-6, -6, 2, 1, '#d63038');
    lpx(-7, -6, 1, 1, '#f5fbff');

    const deerOffsets = [4, 11, 18];
    for (let i = 0; i < deerOffsets.length; i++) {
      const ox = deerOffsets[i];
      const bob = ((i + gallop) % 2 === 0) ? 0 : -1;
      lpx(ox, -1 + bob, 4, 2, '#6b4428');
      lpx(ox + 1, 0 + bob, 2, 1, '#4f311c');
      lpx(ox + 3, -3 + bob, 1, 2, '#6b4428');
      lpx(ox + 4, -3 + bob, 1, 1, '#6b4428');
      lpx(ox + 3, -4 + bob, 1, 1, '#3d2414');
      if ((i + gallop) % 2 === 0) {
        lpx(ox - 1, 1 + bob, 1, 1, '#4f311c');
        lpx(ox + 3, 1 + bob, 1, 1, '#4f311c');
      } else {
        lpx(ox, 1 + bob, 1, 1, '#4f311c');
        lpx(ox + 2, 1 + bob, 1, 1, '#4f311c');
      }
      if (i === deerOffsets.length - 1) {
        lpx(ox + 5, -3 + bob, 1, 1, '#ff3b3b');
      }
    }

    ctx.globalAlpha = 1;
  }

  function isValidImageDataUrl(url) {
    return typeof url === 'string' && url.startsWith('data:image/');
  }

  function stripExtension(filename) {
    const raw = typeof filename === 'string' ? filename.trim() : '';
    if (!raw) return 'Custom background';
    const stripped = raw.replace(/\.[^/.]+$/, '').trim();
    return stripped || raw;
  }

  function clearChildren(el) {
    if (!el) return;
    while (el.firstChild) {
      if (typeof el.removeChild === 'function') {
        el.removeChild(el.firstChild);
      } else {
        break;
      }
    }
  }

  function drawPreviewSnow(ctx, pw, ph) {
    if (!ctx) return;
    const stars = buildStars(pw, ph);
    for (let i = 0; i < stars.length; i++) {
      const s = stars[i];
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = '#f5fbff';
      if (s.size >= 2) {
        ctx.fillRect(s.x, s.y - 1, 1, 3);
        ctx.fillRect(s.x - 1, s.y, 3, 1);
      } else {
        ctx.fillRect(s.x, s.y, 1, 1);
      }
    }
    let seed = 1337;
    const seededRand = function () {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 42; i++) {
      const fx = Math.floor(seededRand() * pw);
      const fy = Math.floor(seededRand() * ph);
      const depth = seededRand();
      ctx.globalAlpha = 0.55 + depth * 0.45;
      if (depth >= 0.88) {
        ctx.fillRect(fx, fy - 1, 1, 3);
        ctx.fillRect(fx - 1, fy, 3, 1);
      } else if (depth >= 0.55) {
        ctx.fillRect(fx, fy, 2, 2);
      } else {
        ctx.fillRect(fx, fy, 1, 1);
      }
    }
    ctx.globalAlpha = 1;
  }

  function createController(opts) {
    const options = opts || {};
    const win = options.window || (typeof window !== 'undefined' ? window : null);
    const doc = options.document || (typeof document !== 'undefined' ? document : null);
    const getNow = typeof options.getNow === 'function'
      ? options.getNow
      : (typeof options.now === 'function' ? options.now : function () { return new Date(); });

    let storage = null;
    if (options.storage !== undefined) {
      storage = options.storage;
    } else if (win) {
      try {
        storage = win.localStorage || null;
      } catch (_ignore) {
        storage = null;
      }
    }

    function readStorage(key) {
      if (!storage || typeof storage.getItem !== 'function') return null;
      try {
        return storage.getItem(key);
      } catch (_ignore) {
        return null;
      }
    }

    function writeStorage(key, value) {
      if (!storage || typeof storage.setItem !== 'function') return false;
      try {
        storage.setItem(key, value);
        return true;
      } catch (_ignore) {
        return false;
      }
    }

    function loadCustomBackgrounds() {
      const raw = readStorage(CUSTOM_STORAGE_KEY);
      if (!raw) return [];
      try {
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        const valid = [];
        for (let i = 0; i < parsed.length; i++) {
          const item = parsed[i];
          if (
            item &&
            typeof item === 'object' &&
            typeof item.id === 'string' &&
            item.id.trim() &&
            typeof item.name === 'string' &&
            item.name.trim() &&
            item.type === 'image' &&
            isValidImageDataUrl(item.dataUrl)
          ) {
            valid.push({
              id: item.id,
              name: item.name,
              type: 'image',
              dataUrl: item.dataUrl,
              removable: true
            });
          }
        }
        return valid;
      } catch (_ignore) {
        return [];
      }
    }

    let customBackgrounds = loadCustomBackgrounds();
    let selectedId = readStorage(SELECTED_STORAGE_KEY) || null;
    let lastStorageError = false;

    let mountedMode = 'none'; // 'none' | 'christmas' | 'newyears2027' | 'image'
    let container = null;
    let sceneCanvas = null;
    let sceneCtx = null;
    let snowCanvas = null;
    let snowCtx = null;
    let imageEl = null;
    let flakes = [];
    let stars = [];
    let fireworks = [];
    let fireworkCooldown = 0;
    let santaFlight = null;
    let santaCooldown = nextSantaDelay(Math.random, true);
    let pw = 0;
    let ph = 0;
    let rafId = null;
    let lastFrameMs = 0;
    let elapsedSec = 0;
    let checkTimer = null;
    let checkInterval = null;
    let modalBound = false;
    let modalEls = null;

    function isAnimatedMode(mode) {
      return mode === 'christmas' || mode === 'newyears2027';
    }

    function getBackgrounds() {
      return BUILTIN_BACKGROUNDS.concat(customBackgrounds);
    }

    function findBackground(id) {
      if (typeof id !== 'string') return null;
      const list = getBackgrounds();
      for (let i = 0; i < list.length; i++) {
        if (list[i].id === id) return list[i];
      }
      return null;
    }

    function getActiveId(date) {
      if (selectedId && findBackground(selectedId)) {
        return selectedId;
      }
      const target = date === undefined ? getNow() : date;
      if (isChristmasDate(target)) return 'christmas';
      if (isNewYears2027Date(target)) return 'newyears2027';
      return 'default';
    }

    function saveCustomBackgrounds() {
      const serialized = customBackgrounds.map(function (item) {
        return {
          id: item.id,
          name: item.name,
          type: 'image',
          dataUrl: item.dataUrl
        };
      });
      const ok = writeStorage(CUSTOM_STORAGE_KEY, JSON.stringify(serialized));
      lastStorageError = !ok;
      return ok;
    }

    function prefersReducedMotion() {
      if (!win || typeof win.matchMedia !== 'function') return false;
      try {
        return Boolean(win.matchMedia('(prefers-reduced-motion: reduce)').matches);
      } catch (_ignore) {
        return false;
      }
    }

    function sizeCanvases() {
      if (!sceneCanvas || !snowCanvas || !win) return;
      const vw = Math.max(1, win.innerWidth || 1280);
      const vh = Math.max(1, win.innerHeight || 720);
      const pixelScale = vw <= 640 ? 4 : 5;
      pw = Math.max(160, Math.round(vw / pixelScale));
      ph = Math.max(100, Math.round(vh / pixelScale));

      sceneCanvas.width = pw;
      sceneCanvas.height = ph;
      sceneCtx = typeof sceneCanvas.getContext === 'function' ? sceneCanvas.getContext('2d') : null;
      if (sceneCtx && 'imageSmoothingEnabled' in sceneCtx) {
        sceneCtx.imageSmoothingEnabled = false;
      }

      if (mountedMode === 'newyears2027') {
        renderNewYearsScene(sceneCtx, pw, ph);
      } else {
        renderPixelScene(sceneCtx, pw, ph);
      }

      snowCanvas.width = pw;
      snowCanvas.height = ph;
      snowCtx = typeof snowCanvas.getContext === 'function' ? snowCanvas.getContext('2d') : null;
      if (snowCtx && 'imageSmoothingEnabled' in snowCtx) {
        snowCtx.imageSmoothingEnabled = false;
      }

      stars = buildStars(pw, ph);

      if (mountedMode === 'christmas') {
        const targetCount = Math.max(60, Math.min(130, Math.round(pw * 0.42)));
        if (flakes.length === 0) {
          for (let i = 0; i < targetCount; i++) {
            flakes.push(createFlake(pw, ph, true));
          }
        } else if (flakes.length < targetCount) {
          while (flakes.length < targetCount) {
            flakes.push(createFlake(pw, ph, true));
          }
        } else if (flakes.length > targetCount) {
          flakes.length = targetCount;
        }
      } else if (mountedMode === 'newyears2027' && fireworks.length === 0) {
        if (prefersReducedMotion()) {
          // Pre-populate static bursts for reduced motion
          fireworks = [
            createFirework(pw, ph, Math.random, true),
            createFirework(pw, ph, Math.random, true),
            createFirework(pw, ph, Math.random, true)
          ];
          stepFireworks(fireworks, 0.35, Math.random);
        } else {
          fireworks = [
            createFirework(pw, ph, Math.random, true),
            createFirework(pw, ph, Math.random, false)
          ];
          fireworkCooldown = 0.6;
        }
      }
    }

    function drawStarsOverlay(timeSec) {
      const reduced = prefersReducedMotion();
      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        const pulse = reduced ? 0.85 : 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(timeSec * 2.1 + s.phase));
        snowCtx.globalAlpha = pulse;
        snowCtx.fillStyle = '#f5fbff';
        if (s.size >= 2 && pulse > 0.72) {
          snowCtx.fillRect(s.x, s.y - 1, 1, 3);
          snowCtx.fillRect(s.x - 1, s.y, 3, 1);
        } else {
          snowCtx.fillRect(s.x, s.y, 1, 1);
        }
      }
      snowCtx.globalAlpha = 1;
    }

    function drawOverlay(timeSec) {
      if (!snowCtx) return;
      snowCtx.clearRect(0, 0, pw, ph);

      drawStarsOverlay(timeSec);

      if (mountedMode === 'newyears2027') {
        drawFireworks(snowCtx, fireworks, pw, ph, timeSec);
        return;
      }

      if (santaFlight) {
        drawPixelSanta(snowCtx, santaFlight, timeSec);
      }

      for (let i = 0; i < flakes.length; i++) {
        const f = flakes[i];
        const fx = Math.floor(f.x);
        const fy = Math.floor(f.y);
        snowCtx.globalAlpha = f.opacity;
        snowCtx.fillStyle = '#ffffff';
        if (f.r >= 3) {
          snowCtx.fillRect(fx, fy - 1, 1, 3);
          snowCtx.fillRect(fx - 1, fy, 3, 1);
        } else if (f.r === 2) {
          snowCtx.fillRect(fx, fy, 2, 2);
        } else {
          snowCtx.fillRect(fx, fy, 1, 1);
        }
      }
      snowCtx.globalAlpha = 1;
    }

    function stopLoop() {
      if (rafId !== null && win && typeof win.cancelAnimationFrame === 'function') {
        win.cancelAnimationFrame(rafId);
      }
      rafId = null;
      lastFrameMs = 0;
    }

    const FRAME_INTERVAL_MS = 42;

    function frame(nowMs) {
      if (!isAnimatedMode(mountedMode)) return;
      if (doc && doc.hidden) {
        rafId = null;
        lastFrameMs = 0;
        return;
      }
      if (lastFrameMs && (nowMs - lastFrameMs) < FRAME_INTERVAL_MS) {
        if (win && typeof win.requestAnimationFrame === 'function') {
          rafId = win.requestAnimationFrame(frame);
        }
        return;
      }
      if (!lastFrameMs) lastFrameMs = nowMs;
      const dtSec = Math.min(0.05, Math.max(0, (nowMs - lastFrameMs) / 1000));
      lastFrameMs = nowMs;
      elapsedSec += dtSec;

      if (mountedMode === 'christmas') {
        stepFlakes(flakes, pw, ph, dtSec, elapsedSec);
        if (!prefersReducedMotion()) {
          if (santaFlight) {
            if (!stepSantaFlight(santaFlight, dtSec)) {
              santaFlight = null;
              santaCooldown = nextSantaDelay(Math.random, false);
            }
          } else {
            santaCooldown -= dtSec;
            if (santaCooldown <= 0) {
              santaFlight = createSantaFlight(pw, ph);
            }
          }
        }
      } else if (mountedMode === 'newyears2027') {
        stepFireworks(fireworks, dtSec);
        if (!prefersReducedMotion()) {
          fireworkCooldown -= dtSec;
          if (fireworkCooldown <= 0 && fireworks.length < 5) {
            fireworks.push(createFirework(pw, ph, Math.random, false));
            fireworkCooldown = 0.55 + Math.random() * 1.1;
          }
        }
      }

      drawOverlay(elapsedSec);
      if (win && typeof win.requestAnimationFrame === 'function') {
        rafId = win.requestAnimationFrame(frame);
      }
    }

    function startLoop() {
      if (!isAnimatedMode(mountedMode) || rafId !== null) return;
      if (doc && doc.hidden) return;
      if (prefersReducedMotion()) {
        drawOverlay(elapsedSec);
        return;
      }
      if (win && typeof win.requestAnimationFrame === 'function') {
        rafId = win.requestAnimationFrame(frame);
      }
    }

    function handleResize() {
      if (!isAnimatedMode(mountedMode)) return;
      sizeCanvases();
      drawOverlay(elapsedSec);
    }

    function handleVisibilityChange() {
      if (!isAnimatedMode(mountedMode)) return;
      if (doc && doc.hidden) {
        stopLoop();
      } else {
        lastFrameMs = 0;
        startLoop();
      }
    }

    function teardownCanvasState() {
      stopLoop();
      if (win && typeof win.removeEventListener === 'function') {
        win.removeEventListener('resize', handleResize);
      }
      if (doc && typeof doc.removeEventListener === 'function') {
        doc.removeEventListener('visibilitychange', handleVisibilityChange);
      }
      sceneCanvas = null;
      sceneCtx = null;
      snowCanvas = null;
      snowCtx = null;
      flakes = [];
      stars = [];
      fireworks = [];
      santaFlight = null;
    }

    function ensureContainer() {
      if (!doc || !doc.body) return null;
      const existing = typeof doc.getElementById === 'function' ? doc.getElementById(BG_ID) : null;
      if (existing) {
        container = existing;
      } else if (!container) {
        container = doc.createElement('div');
        container.id = BG_ID;
        container.className = 'rc-bg';
        container.setAttribute('aria-hidden', 'true');
        if (typeof doc.body.insertBefore === 'function' && doc.body.firstChild) {
          doc.body.insertBefore(container, doc.body.firstChild);
        } else if (typeof doc.body.appendChild === 'function') {
          doc.body.appendChild(container);
        }
      }
      return container;
    }

    function mountAnimatedScene(mode) {
      if (!doc || !doc.body) return false;
      if (mountedMode === mode && container) return true;

      if (isAnimatedMode(mountedMode)) {
        teardownCanvasState();
      }

      const el = ensureContainer();
      if (!el) return false;
      clearChildren(el);
      imageEl = null;
      el.className = mode === 'newyears2027' ? 'rc-bg is-newyears-bg' : 'rc-bg is-christmas-bg';

      sceneCanvas = doc.createElement('canvas');
      sceneCanvas.className = 'rc-bg-scene';
      el.appendChild(sceneCanvas);

      snowCanvas = doc.createElement('canvas');
      snowCanvas.className = mode === 'newyears2027' ? 'rc-bg-fx' : 'rc-bg-snow';
      el.appendChild(snowCanvas);

      if (doc.body.classList && typeof doc.body.classList.add === 'function') {
        doc.body.classList.add(BODY_CLASS);
      }

      mountedMode = mode;
      flakes = [];
      fireworks = [];
      fireworkCooldown = 0.5;
      santaFlight = null;
      santaCooldown = nextSantaDelay(Math.random, true);
      elapsedSec = 0;
      sizeCanvases();
      drawOverlay(elapsedSec);

      if (win && typeof win.addEventListener === 'function') {
        win.addEventListener('resize', handleResize);
      }
      if (doc && typeof doc.addEventListener === 'function') {
        doc.addEventListener('visibilitychange', handleVisibilityChange);
      }

      startLoop();
      return true;
    }

    function mountChristmas() {
      return mountAnimatedScene('christmas');
    }

    function mountNewYears() {
      return mountAnimatedScene('newyears2027');
    }

    function mountImage(item) {
      if (!doc || !doc.body || !item || !isValidImageDataUrl(item.dataUrl)) return false;

      if (isAnimatedMode(mountedMode)) {
        teardownCanvasState();
      }

      const el = ensureContainer();
      if (!el) return false;
      el.className = 'rc-bg is-image-bg';

      if (mountedMode !== 'image' || !imageEl) {
        clearChildren(el);
        imageEl = doc.createElement('img');
        imageEl.className = 'rc-bg-image';
        imageEl.setAttribute('alt', '');
        el.appendChild(imageEl);
      }
      imageEl.src = item.dataUrl;

      if (doc.body.classList && typeof doc.body.classList.add === 'function') {
        doc.body.classList.add(BODY_CLASS);
      }

      mountedMode = 'image';
      return true;
    }

    function mount() {
      return mountChristmas();
    }

    function unmount() {
      if (mountedMode === 'none' && !container) {
        if (doc && doc.body && doc.body.classList && typeof doc.body.classList.remove === 'function') {
          doc.body.classList.remove(BODY_CLASS);
        }
        return false;
      }
      mountedMode = 'none';
      teardownCanvasState();
      imageEl = null;

      if (container && container.parentNode && typeof container.parentNode.removeChild === 'function') {
        container.parentNode.removeChild(container);
      }
      container = null;

      if (doc && doc.body && doc.body.classList && typeof doc.body.classList.remove === 'function') {
        doc.body.classList.remove(BODY_CLASS);
      }
      return true;
    }

    function sync(date) {
      const targetId = getActiveId(date);
      if (targetId === 'default') {
        unmount();
        return false;
      }
      if (targetId === 'christmas') {
        mountChristmas();
        return true;
      }
      if (targetId === 'newyears2027') {
        mountNewYears();
        return true;
      }
      const item = findBackground(targetId);
      if (item && item.type === 'image') {
        return mountImage(item);
      }
      unmount();
      return false;
    }

    function setBackground(id) {
      if (!findBackground(id)) return false;
      selectedId = id;
      lastStorageError = !writeStorage(SELECTED_STORAGE_KEY, id);
      sync();
      return true;
    }

    function addCustomBackground(entry) {
      if (!entry || typeof entry !== 'object' || !isValidImageDataUrl(entry.dataUrl)) {
        return null;
      }
      const nameRaw = typeof entry.name === 'string' ? entry.name.trim() : '';
      const name = nameRaw || 'Custom background';
      const id = 'custom-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7);
      const item = {
        id: id,
        name: name,
        type: 'image',
        dataUrl: entry.dataUrl,
        removable: true
      };
      customBackgrounds.push(item);
      saveCustomBackgrounds();
      return item;
    }

    function removeCustomBackground(id) {
      const idx = customBackgrounds.findIndex(function (item) {
        return item.id === id;
      });
      if (idx === -1) return false;
      customBackgrounds.splice(idx, 1);
      saveCustomBackgrounds();
      if (selectedId === id) {
        selectedId = 'default';
        writeStorage(SELECTED_STORAGE_KEY, 'default');
        sync();
      }
      return true;
    }

    function renderPreview(previewEl, id) {
      if (!previewEl || !doc) return false;
      clearChildren(previewEl);
      const targetId = id || getActiveId();

      if (targetId === 'default') {
        const defEl = doc.createElement('div');
        defEl.className = 'bg-preview-default';
        previewEl.appendChild(defEl);
        return true;
      }

      if (targetId === 'christmas' || targetId === 'newyears2027') {
        const canvas = doc.createElement('canvas');
        canvas.className = 'bg-preview-canvas';
        canvas.width = 256;
        canvas.height = 144;
        const ctx = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
        if (ctx) {
          if ('imageSmoothingEnabled' in ctx) {
            ctx.imageSmoothingEnabled = false;
          }
          if (targetId === 'newyears2027') {
            renderNewYearsScene(ctx, 256, 144);
            drawPreviewNewYears(ctx, 256, 144);
          } else {
            renderPixelScene(ctx, 256, 144);
            drawPreviewSnow(ctx, 256, 144);
          }
        }
        previewEl.appendChild(canvas);
        return true;
      }

      const item = findBackground(targetId);
      if (item && item.type === 'image') {
        const img = doc.createElement('img');
        img.className = 'bg-preview-img';
        img.setAttribute('alt', 'Background preview');
        img.src = item.dataUrl;
        previewEl.appendChild(img);
        return true;
      }

      return false;
    }

    function setStatusMessage(msg, isError) {
      if (!modalEls || !modalEls.status) return;
      if (!msg) {
        modalEls.status.textContent = '';
        modalEls.status.hidden = true;
        return;
      }
      modalEls.status.textContent = msg;
      modalEls.status.hidden = false;
      if (modalEls.status.style) {
        modalEls.status.style.color = isError ? '#b00020' : '';
      }
    }

    function updateSelectWidth(selectEl, label) {
      if (!selectEl || !selectEl.style) return;
      const len = typeof label === 'string' ? label.length : 0;
      selectEl.style.width = 'calc(' + Math.max(7, len) + 'ch + 40px)';
    }

    function syncModalUI(preferredId) {
      if (!modalEls || !doc) return;
      const list = getBackgrounds();
      clearChildren(modalEls.select);
      for (let i = 0; i < list.length; i++) {
        const opt = doc.createElement('option');
        opt.value = list[i].id;
        opt.textContent = list[i].name;
        modalEls.select.appendChild(opt);
      }
      const nextId = preferredId && findBackground(preferredId) ? preferredId : getActiveId();
      modalEls.select.value = nextId;
      const selected = findBackground(nextId);
      updateSelectWidth(modalEls.select, selected ? selected.name : '');
      if (modalEls.removeBtn) {
        modalEls.removeBtn.disabled = !selected || !selected.removable;
      }
      renderPreview(modalEls.preview, nextId);
    }

    function openModal() {
      if (!modalEls && !bindModal()) return false;
      if (!modalEls || !modalEls.panel) return false;
      setStatusMessage('', false);
      syncModalUI(getActiveId());
      modalEls.panel.hidden = false;
      if (modalEls.select && typeof modalEls.select.focus === 'function') {
        modalEls.select.focus();
      }
      return true;
    }

    function closeModal() {
      if (!modalEls || !modalEls.panel) return false;
      modalEls.panel.hidden = true;
      return true;
    }

    function bindModal() {
      if (modalBound || !doc || typeof doc.getElementById !== 'function') return modalBound;
      const panel = doc.getElementById('bg-panel');
      if (!panel) return false;

      modalEls = {
        panel: panel,
        closeBtn: doc.getElementById('close-bg-btn'),
        select: doc.getElementById('bg-select'),
        addBtn: doc.getElementById('bg-add-btn'),
        fileInput: doc.getElementById('bg-file-input'),
        removeBtn: doc.getElementById('bg-remove-btn'),
        applyBtn: doc.getElementById('bg-apply-btn'),
        preview: doc.getElementById('bg-preview'),
        status: doc.getElementById('bg-status')
      };

      if (modalEls.closeBtn && typeof modalEls.closeBtn.addEventListener === 'function') {
        modalEls.closeBtn.addEventListener('click', closeModal);
      }

      if (typeof panel.addEventListener === 'function') {
        panel.addEventListener('click', function (e) {
          if (e.target === panel) closeModal();
        });
      }

      if (typeof doc.addEventListener === 'function') {
        doc.addEventListener('keydown', function (e) {
          if (e.key === 'Escape' && modalEls && modalEls.panel && !modalEls.panel.hidden) {
            closeModal();
          }
        });
      }

      if (modalEls.select && typeof modalEls.select.addEventListener === 'function') {
        modalEls.select.addEventListener('change', function () {
          const val = modalEls.select.value;
          const item = findBackground(val);
          updateSelectWidth(modalEls.select, item ? item.name : '');
          if (modalEls.removeBtn) {
            modalEls.removeBtn.disabled = !item || !item.removable;
          }
          setStatusMessage('', false);
          renderPreview(modalEls.preview, val);
        });
      }

      if (modalEls.addBtn && modalEls.fileInput && typeof modalEls.addBtn.addEventListener === 'function') {
        modalEls.addBtn.addEventListener('click', function () {
          if (typeof modalEls.fileInput.click === 'function') {
            modalEls.fileInput.click();
          }
        });
      }

      if (modalEls.fileInput && typeof modalEls.fileInput.addEventListener === 'function') {
        modalEls.fileInput.addEventListener('change', function () {
          const files = modalEls.fileInput.files;
          const file = files && files[0];
          if (!file) return;
          if (!file.type || !file.type.startsWith('image/')) {
            setStatusMessage('Please select a valid image file.', true);
            modalEls.fileInput.value = '';
            return;
          }
          const ReaderCtor = (win && win.FileReader) || (typeof FileReader !== 'undefined' ? FileReader : null);
          if (!ReaderCtor) {
            setStatusMessage('File reader is unavailable in this browser.', true);
            modalEls.fileInput.value = '';
            return;
          }
          const reader = new ReaderCtor();
          reader.onload = function () {
            const rawDataUrl = typeof reader.result === 'string' ? reader.result : '';
            const commitDataUrl = function (finalDataUrl) {
              const added = addCustomBackground({
                name: stripExtension(file.name),
                dataUrl: finalDataUrl
              });
              if (!added) {
                setStatusMessage('Could not add the selected image.', true);
                return;
              }
              syncModalUI(added.id);
              if (lastStorageError) {
                setStatusMessage('Added for this session (storage quota exceeded).', false);
              } else {
                setStatusMessage('', false);
              }
            };

            const ImgCtor = (win && win.Image) || (typeof Image !== 'undefined' ? Image : null);
            const createEl = win && win.document && typeof win.document.createElement === 'function'
              ? function (tag) { return win.document.createElement(tag); }
              : null;
            if (!ImgCtor || !createEl || !rawDataUrl || file.type === 'image/svg+xml' || rawDataUrl.length < 250000) {
              commitDataUrl(rawDataUrl);
              return;
            }
            const img = new ImgCtor();
            img.onload = function () {
              try {
                const maxDim = 1920;
                const nw = img.naturalWidth || img.width || 0;
                const nh = img.naturalHeight || img.height || 0;
                if (!nw || !nh) {
                  commitDataUrl(rawDataUrl);
                  return;
                }
                const scale = Math.min(1, maxDim / Math.max(nw, nh));
                const canvas = createEl('canvas');
                canvas.width = Math.max(1, Math.round(nw * scale));
                canvas.height = Math.max(1, Math.round(nh * scale));
                const ctx = canvas.getContext && canvas.getContext('2d');
                if (!ctx) {
                  commitDataUrl(rawDataUrl);
                  return;
                }
                ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                const compressed = canvas.toDataURL('image/jpeg', 0.82);
                commitDataUrl(compressed && compressed.length < rawDataUrl.length ? compressed : rawDataUrl);
              } catch (_err) {
                commitDataUrl(rawDataUrl);
              }
            };
            img.onerror = function () {
              commitDataUrl(rawDataUrl);
            };
            img.src = rawDataUrl;
          };
          reader.onerror = function () {
            setStatusMessage('Failed to read the selected image file.', true);
          };
          reader.readAsDataURL(file);
          modalEls.fileInput.value = '';
        });
      }

      if (modalEls.removeBtn && typeof modalEls.removeBtn.addEventListener === 'function') {
        modalEls.removeBtn.addEventListener('click', function () {
          if (!modalEls.select) return;
          const removed = removeCustomBackground(modalEls.select.value);
          if (!removed) return;
          setStatusMessage('', false);
          syncModalUI(getActiveId());
        });
      }

      if (modalEls.applyBtn && typeof modalEls.applyBtn.addEventListener === 'function') {
        modalEls.applyBtn.addEventListener('click', function () {
          if (!modalEls.select) return;
          setBackground(modalEls.select.value);
          closeModal();
        });
      }

      modalBound = true;
      return true;
    }

    function scheduleNextMidnight() {
      if (!win || typeof win.setTimeout !== 'function') return;
      if (checkTimer !== null && typeof win.clearTimeout === 'function') {
        win.clearTimeout(checkTimer);
      }
      checkTimer = win.setTimeout(function () {
        checkTimer = null;
        sync();
        scheduleNextMidnight();
      }, msUntilNextMidnight(getNow()));
    }

    function startAutoCheck() {
      stopAutoCheck();
      scheduleNextMidnight();
      if (win && typeof win.setInterval === 'function') {
        checkInterval = win.setInterval(function () {
          sync();
        }, FALLBACK_CHECK_MS);
      }
    }

    function stopAutoCheck() {
      if (checkTimer !== null && win && typeof win.clearTimeout === 'function') {
        win.clearTimeout(checkTimer);
      }
      checkTimer = null;
      if (checkInterval !== null && win && typeof win.clearInterval === 'function') {
        win.clearInterval(checkInterval);
      }
      checkInterval = null;
    }

    return {
      getBackgrounds: getBackgrounds,
      getActiveId: getActiveId,
      setBackground: setBackground,
      addCustomBackground: addCustomBackground,
      removeCustomBackground: removeCustomBackground,
      getLastStorageError: function () { return lastStorageError; },
      renderPreview: renderPreview,
      bindModal: bindModal,
      openModal: openModal,
      closeModal: closeModal,
      sync: sync,
      mount: mount,
      mountNewYears: mountNewYears,
      unmount: unmount,
      startAutoCheck: startAutoCheck,
      stopAutoCheck: stopAutoCheck,
      isMounted: function () { return mountedMode !== 'none'; },
      getMountedMode: function () { return mountedMode; }
    };
  }

  return {
    BG_ID: BG_ID,
    BODY_CLASS: BODY_CLASS,
    SELECTED_STORAGE_KEY: SELECTED_STORAGE_KEY,
    CUSTOM_STORAGE_KEY: CUSTOM_STORAGE_KEY,
    BUILTIN_BACKGROUNDS: BUILTIN_BACKGROUNDS,
    isChristmasDate: isChristmasDate,
    isNewYears2027Date: isNewYears2027Date,
    msUntilNextMidnight: msUntilNextMidnight,
    createFlake: createFlake,
    stepFlakes: stepFlakes,
    renderPixelScene: renderPixelScene,
    renderNewYearsScene: renderNewYearsScene,
    createFirework: createFirework,
    stepFireworks: stepFireworks,
    drawFireworks: drawFireworks,
    nextSantaDelay: nextSantaDelay,
    createSantaFlight: createSantaFlight,
    stepSantaFlight: stepSantaFlight,
    drawPixelSanta: drawPixelSanta,
    createController: createController
  };
});