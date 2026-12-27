/* ==========================================================================
   apps/bg.js
   Desktop background manager for /apps/.
   Supports the default tiled logo background, the pixelated Christmas winter
   snow scene (auto-active on Dec 25 unless overridden), and user-uploaded
   image backgrounds via the "Change background" popup window.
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
    Object.freeze({ id: 'christmas', name: 'Christmas Snow', type: 'christmas', removable: false })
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

  function isChristmasDate(date) {
    const d = date === undefined ? new Date() : date;
    return Boolean(
      d instanceof Date &&
      !Number.isNaN(d.getTime()) &&
      d.getMonth() === 11 &&
      d.getDate() === 25
    );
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
        // Right-side shadow
        if (half >= 2) {
          px(ctx, ix + Math.floor(half * 0.35), y, Math.ceil(half * 0.65) + 1, 1, darkColor);
        }
        // Snow-dusted pixel cap near top of each tier
        if (row <= Math.max(1, Math.floor(span * 0.32))) {
          const capW = Math.max(1, half * 2 - 1);
          px(ctx, ix - Math.floor(capW / 2), y, capW, 1, '#eff7fe');
        } else if (row === Math.floor(span * 0.32) + 1) {
          // Scattered snow drips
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
    // Subtle dark-ice outline
    fillPixelCircle(ctx, ix, iy, ir + 1, '#8fb2ce');
    // Shadow base
    fillPixelCircle(ctx, ix, iy, ir, '#c2daec');
    // Crisp white lit side shifted up-left
    fillPixelCircle(ctx, ix - Math.max(1, Math.round(ir * 0.14)), iy - Math.max(1, Math.round(ir * 0.14)), Math.max(1, ir - 1), '#ffffff');
    // Soft highlight glint on upper-left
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

    // Elliptical pixel shadow on foreground snowbank
    fillPixelEllipse(ctx, cx + 1, baseY + 1, rBot + 4, Math.max(2, Math.round(2.5 * s)), '#a4c4de');

    // Twig arms (behind middle snowball edges)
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

    // Three stacked snowballs
    drawShadedSnowball(ctx, cx, botCy, rBot);
    drawShadedSnowball(ctx, cx, midCy, rMid);

    // 3 coal buttons on torso
    const btnSize = s >= 1.2 ? 2 : 1;
    px(ctx, cx, midCy - Math.round(3 * s), btnSize, btnSize, '#1f2833');
    px(ctx, cx, midCy, btnSize, btnSize, '#1f2833');
    px(ctx, cx, midCy + Math.round(3 * s), btnSize, btnSize, '#1f2833');

    // Red-and-white striped scarf
    const scarfY = headCy + rHead - Math.max(1, Math.round(1.5 * s));
    const scarfHalf = Math.max(4, rHead);
    const scarfH = Math.max(2, Math.round(2.5 * s));
    px(ctx, cx - scarfHalf - 1, scarfY, scarfHalf * 2 + 2, scarfH, '#c42c33');
    // Outline edge
    px(ctx, cx - scarfHalf - 1, scarfY + scarfH, scarfHalf * 2 + 2, 1, '#8c1b20');
    // White stripes along neck wrap
    for (let sx = -scarfHalf + 1; sx < scarfHalf; sx += 4) {
      px(ctx, cx + sx, scarfY, 2, scarfH, '#f5f8fc');
    }
    // Trailing scarf tail on right side
    const tailX = cx + Math.max(2, Math.round(2.5 * s));
    const tailW = Math.max(3, Math.round(3.2 * s));
    const tailH = Math.max(6, Math.round(9 * s));
    px(ctx, tailX, scarfY + scarfH, tailW, tailH, '#c42c33');
    for (let ty = 2; ty < tailH - 1; ty += 4) {
      px(ctx, tailX, scarfY + scarfH + ty, tailW, Math.min(2, tailH - ty), '#f5f8fc');
    }
    // Fringe
    for (let fx = 0; fx < tailW; fx += 2) {
      px(ctx, tailX + fx, scarfY + scarfH + tailH, 1, 2, '#961e24');
    }

    // Head snowball
    drawShadedSnowball(ctx, cx, headCy, rHead);

    // Coal eyes with white glint
    const eyeOff = Math.max(2, Math.round(2.5 * s));
    const eyeY = headCy - Math.max(1, Math.round(1.6 * s));
    const eyeSize = s >= 1.2 ? 2 : 1;
    px(ctx, cx - eyeOff, eyeY, eyeSize, eyeSize, '#1c242e');
    px(ctx, cx + eyeOff - (eyeSize - 1), eyeY, eyeSize, eyeSize, '#1c242e');
    if (eyeSize >= 2) {
      px(ctx, cx - eyeOff, eyeY, 1, 1, '#e8f4ff');
      px(ctx, cx + eyeOff - 1, eyeY, 1, 1, '#e8f4ff');
    }

    // Rosy pink cheeks
    const cheekY = headCy + Math.round(0.4 * s);
    px(ctx, cx - Math.max(3, Math.round(4.2 * s)), cheekY, 2, 1, '#ee9aa2');
    px(ctx, cx + Math.max(2, Math.round(2.6 * s)), cheekY, 2, 1, '#ee9aa2');

    // Dotted coal smile
    const smileY = headCy + Math.max(2, Math.round(2.6 * s));
    px(ctx, cx - Math.max(2, Math.round(2.5 * s)), smileY - 1, 1, 1, '#1c242e');
    px(ctx, cx - 1, smileY, 1, 1, '#1c242e');
    px(ctx, cx + 1, smileY, 1, 1, '#1c242e');
    px(ctx, cx + Math.max(2, Math.round(2.5 * s)), smileY - 1, 1, 1, '#1c242e');

    // Orange pixel carrot nose pointing right
    const noseY = headCy;
    const noseLen = Math.max(4, Math.round(6 * s));
    px(ctx, cx, noseY, Math.max(2, Math.floor(noseLen * 0.5)), 2, '#f28529');
    px(ctx, cx + Math.max(2, Math.floor(noseLen * 0.5)), noseY, Math.max(1, Math.floor(noseLen * 0.35)), 1, '#e05b19');
    px(ctx, cx + noseLen - 1, noseY, 1, 1, '#c94c14');

    // Black pixel top hat with red band & snow cap
    const brimY = headCy - rHead + 1;
    const brimHalf = Math.max(5, Math.round(7.5 * s));
    const hatHalf = Math.max(3, Math.round(4.5 * s));
    const hatH = Math.max(5, Math.round(8.5 * s));
    px(ctx, cx - brimHalf, brimY, brimHalf * 2 + 1, 2, '#1c232b');
    px(ctx, cx - hatHalf, brimY - hatH, hatHalf * 2 + 1, hatH, '#262f3b');
    px(ctx, cx - hatHalf, brimY - hatH, 1, hatH, '#161c24');
    px(ctx, cx + hatHalf, brimY - hatH, 1, hatH, '#161c24');
    // Red hatband
    px(ctx, cx - hatHalf + 1, brimY - 2, hatHalf * 2 - 1, 2, '#c42c33');
    // Snow dusted on top and brim
    px(ctx, cx - hatHalf + 1, brimY - hatH - 1, hatHalf * 2 - 1, 1, '#f4f9fe');
    px(ctx, cx - hatHalf + 2, brimY - hatH - 2, Math.max(2, hatHalf * 2 - 5), 1, '#ffffff');
    px(ctx, cx - brimHalf + 1, brimY - 1, Math.max(2, Math.round(2.5 * s)), 1, '#eff7fe');

    // Snow puff nestled around base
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

    // 1. Dithered banded pixel sky
    const horizon = Math.ceil(h * 0.76);
    const bandH = Math.max(1, Math.ceil(horizon / SKY_BANDS.length));
    for (let i = 0; i < SKY_BANDS.length; i++) {
      const y0 = i * bandH;
      if (y0 >= h) break;
      const fillH = i === SKY_BANDS.length - 1 ? h - y0 : Math.min(bandH, h - y0);
      px(ctx, 0, y0, w, fillH, SKY_BANDS[i]);

      // 2px checkerboard dither seam into the next band
      if (i < SKY_BANDS.length - 1) {
        const seamY = y0 + fillH - 2;
        if (seamY >= 0 && seamY < h) {
          ctx.fillStyle = SKY_BANDS[i + 1];
          for (let dx = 0; dx < w; dx += 2) {
            ctx.fillRect(dx, seamY, 1, 1);
            if (dx + 1 < w && seamY + 1 < h) {
              ctx.fillRect(dx + 1, seamY + 1, 1, 1);
            }
          }
        }
      }
    }

    // 2. Pixel moon with dithered outer glow & pixel craters
    const moonX = Math.round(w * 0.84);
    const moonY = Math.round(h * 0.19);
    const moonR = Math.max(5, Math.round(Math.min(w, h) * 0.055));

    // Dithered outer glow ring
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

    // 3. Far snow hill (#9ec0dc) with crisp highlight ridge
    for (let x = 0; x < w; x++) {
      const y = farHillY(x, w, h);
      px(ctx, x, y, 1, h - y, '#9ec0dc');
      px(ctx, x, y, 1, 1, '#c3dcef');
    }

    // Pixel pine trees on the far hill
    const farTreeFracs = [0.14, 0.18, 0.33, 0.61, 0.65, 0.9];
    const farTreeScales = [0.14, 0.11, 0.13, 0.15, 0.12, 0.14];
    for (let i = 0; i < farTreeFracs.length; i++) {
      const tx = Math.round(w * farTreeFracs[i]);
      const ty = farHillY(tx, w, h) + 2;
      drawPixelPine(ctx, tx, ty, h * farTreeScales[i], '#3e6a7c', '#2c4f5e');
    }

    // 4. Mid snow hill (#cbe2f4) with crisp highlight ridge
    for (let x = 0; x < w; x++) {
      const y = midHillY(x, w, h);
      px(ctx, x, y, 1, h - y, '#cbe2f4');
      px(ctx, x, y, 1, 1, '#e6f2fc');
    }

    // Closer pixel pine trees on the mid hill
    const midTreeFracs = [0.08, 0.95];
    const midTreeScales = [0.19, 0.2];
    for (let i = 0; i < midTreeFracs.length; i++) {
      const tx = Math.round(w * midTreeFracs[i]);
      const ty = midHillY(tx, w, h) + 3;
      drawPixelPine(ctx, tx, ty, h * midTreeScales[i], '#2d5764', '#1f3f4a');
    }

    // 5. Foreground snowbank (#eff7fe) with bright top edge
    for (let x = 0; x < w; x++) {
      const y = foreHillY(x, w, h);
      px(ctx, x, y, 1, h - y, '#eff7fe');
      px(ctx, x, y, 1, 1, '#ffffff');
    }

    // 6. Pixel snowman perched on right-center foreground snowbank (clear of taskbar & left icons)
    const snowmanX = Math.round(w * 0.75);
    const bankY = foreHillY(snowmanX, w, h);
    const snowmanBaseY = Math.min(h - Math.max(10, Math.round(h * 0.1)), bankY + Math.max(4, Math.round(h * 0.055)));
    const snowmanScale = Math.max(0.75, Math.min(1.65, h / 145));
    drawPixelSnowman(ctx, snowmanX, snowmanBaseY, snowmanScale);
  }

  function buildStars(pw, ph) {
    // Deterministic star layout across the upper pixel sky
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

    // Helper draws pixel(s) in local coords oriented so +x is forward flight direction
    function lpx(lx, ly, lw, lh, color) {
      const rx = d > 0 ? cx + lx : cx - lx - lw;
      px(ctx, rx, cy + ly, lw, lh, color);
    }

    ctx.globalAlpha = 0.92;

    // Trailing subtle stardust pixels behind the sleigh
    const sparkPhase = Math.floor((timeSec || 0) * 5);
    const sparks = [
      [-15, 0, '#fff2b2'],
      [-19, -2 + (sparkPhase % 2), '#e8f4ff'],
      [-23, 1 - (sparkPhase % 2), '#f2d98d']
    ];
    for (let s = 0; s < sparks.length; s++) {
      lpx(sparks[s][0], sparks[s][1], 1, 1, sparks[s][2]);
    }

    // Thin 1px reins connecting sleigh to 3 tiny reindeer
    lpx(-2, -1, 21, 1, '#9ab2c8');

    // Sleigh runner (gold)
    lpx(-11, 2, 10, 1, '#d4a24c');
    lpx(-12, 1, 1, 1, '#d4a24c');
    lpx(-2, 1, 1, 1, '#d4a24c');
    // Sleigh runner struts
    lpx(-9, 1, 1, 1, '#b58438');
    lpx(-4, 1, 1, 1, '#b58438');

    // Sleigh body (dark red)
    lpx(-11, 0, 9, 1, '#a8242c');
    lpx(-11, -2, 2, 2, '#a8242c');
    lpx(-9, -1, 6, 1, '#8c1b20');
    lpx(-3, -2, 2, 2, '#a8242c');

    // Toy sack behind Santa
    lpx(-9, -4, 3, 3, '#7c5638');
    lpx(-8, -5, 1, 1, '#614128');

    // Tiny Santa (red coat/hat, white beard & pom-pom)
    lpx(-6, -3, 2, 2, '#d63038');
    lpx(-6, -5, 2, 2, '#f5d2b8');
    lpx(-5, -4, 2, 1, '#f5fbff'); // beard
    lpx(-6, -6, 2, 1, '#d63038'); // hat
    lpx(-7, -6, 1, 1, '#f5fbff'); // hat pom-pom

    // 3 tiny reindeer pulling ahead
    const deerOffsets = [4, 11, 18];
    for (let i = 0; i < deerOffsets.length; i++) {
      const ox = deerOffsets[i];
      const bob = ((i + gallop) % 2 === 0) ? 0 : -1;
      // Body
      lpx(ox, -1 + bob, 4, 2, '#6b4428');
      lpx(ox + 1, 0 + bob, 2, 1, '#4f311c');
      // Neck & head
      lpx(ox + 3, -3 + bob, 1, 2, '#6b4428');
      lpx(ox + 4, -3 + bob, 1, 1, '#6b4428');
      // Tiny antlers
      lpx(ox + 3, -4 + bob, 1, 1, '#3d2414');
      // 2-frame galloping legs
      if ((i + gallop) % 2 === 0) {
        lpx(ox - 1, 1 + bob, 1, 1, '#4f311c');
        lpx(ox + 3, 1 + bob, 1, 1, '#4f311c');
      } else {
        lpx(ox, 1 + bob, 1, 1, '#4f311c');
        lpx(ox + 2, 1 + bob, 1, 1, '#4f311c');
      }
      // Glowing red Rudolph nose on the lead reindeer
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
    // Deterministic static scatter of snowflakes for the preview thumbnail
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

    let mountedMode = 'none'; // 'none' | 'christmas' | 'image'
    let container = null;
    let sceneCanvas = null;
    let sceneCtx = null;
    let snowCanvas = null;
    let snowCtx = null;
    let imageEl = null;
    let flakes = [];
    let stars = [];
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
      return isChristmasDate(target) ? 'christmas' : 'default';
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
      renderPixelScene(sceneCtx, pw, ph);

      snowCanvas.width = pw;
      snowCanvas.height = ph;
      snowCtx = typeof snowCanvas.getContext === 'function' ? snowCanvas.getContext('2d') : null;
      if (snowCtx && 'imageSmoothingEnabled' in snowCtx) {
        snowCtx.imageSmoothingEnabled = false;
      }

      stars = buildStars(pw, ph);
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
    }

    function drawOverlay(timeSec) {
      if (!snowCtx) return;
      snowCtx.clearRect(0, 0, pw, ph);

      // Twinkling pixel stars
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

      // Distant Santa, sleigh & reindeer arching across the sky (behind foreground snow)
      if (santaFlight) {
        drawPixelSanta(snowCtx, santaFlight, timeSec);
      }

      // Crisp pixelated falling snowflakes
      for (let i = 0; i < flakes.length; i++) {
        const f = flakes[i];
        const fx = Math.floor(f.x);
        const fy = Math.floor(f.y);
        snowCtx.globalAlpha = f.opacity;
        snowCtx.fillStyle = '#ffffff';
        if (f.r >= 3) {
          // 3x3 pixel plus (+)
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
      if (mountedMode !== 'christmas') return;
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
      drawOverlay(elapsedSec);
      if (win && typeof win.requestAnimationFrame === 'function') {
        rafId = win.requestAnimationFrame(frame);
      }
    }

    function startLoop() {
      if (mountedMode !== 'christmas' || rafId !== null) return;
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
      if (mountedMode !== 'christmas') return;
      sizeCanvases();
      drawOverlay(elapsedSec);
    }

    function handleVisibilityChange() {
      if (mountedMode !== 'christmas') return;
      if (doc && doc.hidden) {
        stopLoop();
      } else {
        lastFrameMs = 0;
        startLoop();
      }
    }

    function teardownChristmasState() {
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

    function mountChristmas() {
      if (!doc || !doc.body) return false;
      if (mountedMode === 'christmas' && container) return true;

      const el = ensureContainer();
      if (!el) return false;
      clearChildren(el);
      imageEl = null;
      el.className = 'rc-bg is-christmas-bg';

      sceneCanvas = doc.createElement('canvas');
      sceneCanvas.className = 'rc-bg-scene';
      el.appendChild(sceneCanvas);

      snowCanvas = doc.createElement('canvas');
      snowCanvas.className = 'rc-bg-snow';
      el.appendChild(snowCanvas);

      if (doc.body.classList && typeof doc.body.classList.add === 'function') {
        doc.body.classList.add(BODY_CLASS);
      }

      mountedMode = 'christmas';
      flakes = [];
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

    function mountImage(item) {
      if (!doc || !doc.body || !item || !isValidImageDataUrl(item.dataUrl)) return false;

      if (mountedMode === 'christmas') {
        teardownChristmasState();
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
      teardownChristmasState();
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

      if (targetId === 'christmas') {
        const canvas = doc.createElement('canvas');
        canvas.className = 'bg-preview-canvas';
        canvas.width = 256;
        canvas.height = 144;
        const ctx = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
        if (ctx) {
          if ('imageSmoothingEnabled' in ctx) {
            ctx.imageSmoothingEnabled = false;
          }
          renderPixelScene(ctx, 256, 144);
          drawPreviewSnow(ctx, 256, 144);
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
    msUntilNextMidnight: msUntilNextMidnight,
    createFlake: createFlake,
    stepFlakes: stepFlakes,
    renderPixelScene: renderPixelScene,
    nextSantaDelay: nextSantaDelay,
    createSantaFlight: createSantaFlight,
    stepSantaFlight: stepSantaFlight,
    drawPixelSanta: drawPixelSanta,
    createController: createController
  };
});
