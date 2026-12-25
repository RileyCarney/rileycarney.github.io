/* ==========================================================================
   apps/christmas-bg.js
   December 25th-only winter snow background for /apps/.
   Mounts a snowy landscape, snowman, and falling snow ONLY when the local
   date is December 25 (month === 11 && day === 25). Zero dependencies, CSP-safe.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.RCChristmasBg = api;
  }
  if (typeof window !== 'undefined' && typeof document !== 'undefined' && window === window.top) {
    const start = function () {
      const controller = api.createController({ window: window, document: document });
      root.RCChristmasBgController = controller;
      controller.sync();
      controller.startAutoCheck();
    };
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', start);
    } else {
      start();
    }
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const BG_ID = 'rc-christmas-bg';
  const BODY_CLASS = 'is-christmas-bg';
  const FALLBACK_CHECK_MS = 60 * 1000;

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
    const w = Math.max(1, width || 1280);
    const h = Math.max(1, height || 720);
    // Depth layer: 0 = distant small/slow, 1 = close large/fast
    const depth = rand();
    const r = 1.1 + depth * 3.2;
    const speedY = 18 + depth * 46;
    const driftAmp = 6 + depth * 18;
    const driftFreq = 0.4 + rand() * 0.85;
    const phase = rand() * Math.PI * 2;
    const opacity = 0.35 + depth * 0.6;
    return {
      x: rand() * w,
      y: randomY ? rand() * h : -r - rand() * 24,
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
    const w = Math.max(1, width || 1280);
    const h = Math.max(1, height || 720);
    const dt = Math.max(0, Math.min(0.1, Number.isFinite(dtSec) ? dtSec : 0));
    const t = Number.isFinite(timeSec) ? timeSec : 0;

    for (let i = 0; i < flakes.length; i++) {
      const f = flakes[i];
      f.y += f.speedY * dt;
      f.x += Math.sin(t * f.driftFreq + f.phase) * f.driftAmp * dt;

      if (f.y > h + f.r) {
        f.y = -f.r - rand() * 14;
        f.x = rand() * w;
      }
      if (f.x < -f.r - 4) {
        f.x = w + f.r;
      } else if (f.x > w + f.r + 4) {
        f.x = -f.r;
      }
    }
    return flakes;
  }

  function svgEl(doc, tag, attrs) {
    const el = doc.createElementNS(SVG_NS, tag);
    if (attrs) {
      const keys = Object.keys(attrs);
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        el.setAttribute(k, String(attrs[k]));
      }
    }
    return el;
  }

  function addPineTree(doc, parent, x, baseY, scale, shade) {
    const g = svgEl(doc, 'g', {
      transform: 'translate(' + x + ' ' + baseY + ') scale(' + scale + ')'
    });
    // Trunk
    g.appendChild(svgEl(doc, 'rect', {
      x: -5,
      y: -14,
      width: 10,
      height: 16,
      rx: 1,
      fill: '#5b4332'
    }));
    // Three evergreen tiers with soft snowy caps
    const tiers = [
      { d: 'M 0 -58 L -34 -12 L 34 -12 Z', cap: 'M 0 -58 L -18 -34 Q -8 -29 0 -33 Q 9 -29 18 -34 Z' },
      { d: 'M 0 -84 L -28 -36 L 28 -36 Z', cap: 'M 0 -84 L -16 -57 Q -7 -52 0 -56 Q 7 -52 16 -57 Z' },
      { d: 'M 0 -108 L -20 -62 L 20 -62 Z', cap: 'M 0 -108 L -13 -79 Q -6 -74 0 -78 Q 6 -74 13 -79 Z' }
    ];
    for (let i = 0; i < tiers.length; i++) {
      g.appendChild(svgEl(doc, 'path', { d: tiers[i].d, fill: shade }));
      g.appendChild(svgEl(doc, 'path', { d: tiers[i].cap, fill: '#f0f7fd', opacity: 0.92 }));
    }
    parent.appendChild(g);
  }

  function addSnowman(doc, parent) {
    // Perched on the right-center foreground snowbank, clear of left icons & taskbar
    const g = svgEl(doc, 'g', {
      class: 'rc-christmas-snowman',
      transform: 'translate(1080 810)'
    });

    // Ground shadow
    g.appendChild(svgEl(doc, 'ellipse', {
      cx: 8,
      cy: -4,
      rx: 96,
      ry: 16,
      fill: '#9abbd6',
      opacity: 0.55
    }));

    // Left twig arm
    g.appendChild(svgEl(doc, 'path', {
      d: 'M -52 -152 L -116 -196 M -90 -178 L -102 -208 M -96 -182 L -120 -178',
      stroke: '#5b3f2b',
      'stroke-width': 6,
      'stroke-linecap': 'round',
      fill: 'none'
    }));

    // Right twig arm (waving gently upward)
    g.appendChild(svgEl(doc, 'path', {
      d: 'M 52 -152 L 118 -204 M 90 -182 L 96 -214 M 98 -188 L 126 -190',
      stroke: '#5b3f2b',
      'stroke-width': 6,
      'stroke-linecap': 'round',
      fill: 'none'
    }));

    // Bottom snowball
    g.appendChild(svgEl(doc, 'circle', {
      cx: 0,
      cy: -68,
      r: 72,
      fill: 'url(#rc-snowball-grad)',
      stroke: '#c6dced',
      'stroke-width': 2
    }));

    // Middle snowball
    g.appendChild(svgEl(doc, 'circle', {
      cx: 0,
      cy: -162,
      r: 54,
      fill: 'url(#rc-snowball-grad)',
      stroke: '#c6dced',
      'stroke-width': 2
    }));

    // Subtle crisp snow highlights on body
    g.appendChild(svgEl(doc, 'ellipse', {
      cx: -26,
      cy: -92,
      rx: 18,
      ry: 24,
      fill: '#ffffff',
      opacity: 0.65,
      transform: 'rotate(-18 -26 -92)'
    }));
    g.appendChild(svgEl(doc, 'ellipse', {
      cx: -19,
      cy: -180,
      rx: 13,
      ry: 17,
      fill: '#ffffff',
      opacity: 0.65,
      transform: 'rotate(-18 -19 -180)'
    }));

    // Coal buttons
    const buttonYs = [-176, -152, -128];
    for (let i = 0; i < buttonYs.length; i++) {
      g.appendChild(svgEl(doc, 'circle', {
        cx: 0,
        cy: buttonYs[i],
        r: 5.2,
        fill: '#222b36'
      }));
    }

    // Scarf swaying tail (behind main neck wrap edge)
    const scarfTail = svgEl(doc, 'g', { class: 'rc-christmas-scarf-tail' });
    scarfTail.appendChild(svgEl(doc, 'path', {
      d: 'M 14 -202 L 42 -198 L 58 -124 L 30 -118 Z',
      fill: '#c82d35',
      stroke: '#961e24',
      'stroke-width': 1.5,
      'stroke-linejoin': 'round'
    }));
    scarfTail.appendChild(svgEl(doc, 'path', {
      d: 'M 20 -174 L 47 -170 L 49 -160 L 22 -164 Z',
      fill: '#f5f7fa'
    }));
    scarfTail.appendChild(svgEl(doc, 'path', {
      d: 'M 25 -144 L 53 -140 L 55 -130 L 27 -134 Z',
      fill: '#f5f7fa'
    }));
    // Fringe
    for (let i = 0; i < 4; i++) {
      const fx = 33 + i * 7;
      scarfTail.appendChild(svgEl(doc, 'line', {
        x1: fx,
        y1: -119 - i * 1.4,
        x2: fx + 2,
        y2: -108 - i * 1.4,
        stroke: '#c82d35',
        'stroke-width': 3,
        'stroke-linecap': 'round'
      }));
    }
    g.appendChild(scarfTail);

    // Scarf neck wrap
    g.appendChild(svgEl(doc, 'path', {
      d: 'M -40 -206 Q 0 -190 40 -206 Q 44 -195 36 -188 Q 0 -174 -36 -188 Q -44 -195 -40 -206 Z',
      fill: '#c82d35',
      stroke: '#961e24',
      'stroke-width': 1.5
    }));
    g.appendChild(svgEl(doc, 'path', {
      d: 'M -22 -194 Q -14 -190 -10 -182 L -18 -183 Q -22 -189 -28 -193 Z',
      fill: '#f5f7fa'
    }));
    g.appendChild(svgEl(doc, 'path', {
      d: 'M 4 -190 Q 12 -191 16 -182 L 8 -181 Q 4 -187 -2 -189 Z',
      fill: '#f5f7fa'
    }));

    // Head snowball
    g.appendChild(svgEl(doc, 'circle', {
      cx: 0,
      cy: -236,
      r: 40,
      fill: 'url(#rc-snowball-grad)',
      stroke: '#c6dced',
      'stroke-width': 2
    }));

    // Rosy cheeks
    g.appendChild(svgEl(doc, 'ellipse', {
      cx: -21,
      cy: -230,
      rx: 7,
      ry: 4.5,
      fill: '#f09aa2',
      opacity: 0.65
    }));
    g.appendChild(svgEl(doc, 'ellipse', {
      cx: 21,
      cy: -230,
      rx: 7,
      ry: 4.5,
      fill: '#f09aa2',
      opacity: 0.65
    }));

    // Coal eyes
    g.appendChild(svgEl(doc, 'circle', { cx: -14, cy: -246, r: 4.2, fill: '#1d2630' }));
    g.appendChild(svgEl(doc, 'circle', { cx: 14, cy: -246, r: 4.2, fill: '#1d2630' }));
    g.appendChild(svgEl(doc, 'circle', { cx: -15.3, cy: -247.4, r: 1.3, fill: '#ffffff' }));
    g.appendChild(svgEl(doc, 'circle', { cx: 12.7, cy: -247.4, r: 1.3, fill: '#ffffff' }));

    // Dotted coal smile
    const smilePts = [
      [-14, -220],
      [-7, -214.5],
      [0, -213],
      [7, -214.5],
      [14, -220]
    ];
    for (let i = 0; i < smilePts.length; i++) {
      g.appendChild(svgEl(doc, 'circle', {
        cx: smilePts[i][0],
        cy: smilePts[i][1],
        r: 2.8,
        fill: '#1d2630'
      }));
    }

    // Carrot nose
    g.appendChild(svgEl(doc, 'path', {
      d: 'M -2 -239 L 36 -231 L -2 -228 Q -6 -233 -2 -239 Z',
      fill: 'url(#rc-carrot-grad)',
      stroke: '#c95c17',
      'stroke-width': 1
    }));

    // Top hat
    const hat = svgEl(doc, 'g', { transform: 'rotate(-7 0 -266)' });
    hat.appendChild(svgEl(doc, 'ellipse', {
      cx: 0,
      cy: -268,
      rx: 44,
      ry: 8.5,
      fill: '#232a34'
    }));
    hat.appendChild(svgEl(doc, 'rect', {
      x: -26,
      y: -316,
      width: 52,
      height: 50,
      rx: 3,
      fill: '#262f3b',
      stroke: '#161c24',
      'stroke-width': 1.5
    }));
    // Red hatband
    hat.appendChild(svgEl(doc, 'rect', {
      x: -26,
      y: -282,
      width: 52,
      height: 11,
      fill: '#c82d35'
    }));
    // Snow cap on hat top & brim
    hat.appendChild(svgEl(doc, 'path', {
      d: 'M -27 -314 Q -10 -324 6 -318 Q 18 -324 27 -313 Q 16 -307 0 -309 Q -16 -307 -27 -314 Z',
      fill: '#f4f9fe'
    }));
    hat.appendChild(svgEl(doc, 'path', {
      d: 'M -36 -268 Q -24 -274 -14 -269 Q -28 -265 -36 -268 Z',
      fill: '#f4f9fe',
      opacity: 0.9
    }));
    g.appendChild(hat);

    // Extra snow puff nestled around base
    g.appendChild(svgEl(doc, 'path', {
      d: 'M -86 -2 Q -48 -18 -14 -4 Q 24 -18 68 -2 Q 82 4 74 10 L -78 10 Q -92 4 -86 -2 Z',
      fill: '#f7fbff'
    }));

    parent.appendChild(g);
  }

  function buildSceneSvg(doc) {
    const svg = svgEl(doc, 'svg', {
      class: 'rc-christmas-scene',
      viewBox: '0 0 1440 900',
      preserveAspectRatio: 'xMidYMax slice',
      'aria-hidden': 'true'
    });

    const defs = svgEl(doc, 'defs');

    // Snowball shading gradient
    const sbGrad = svgEl(doc, 'radialGradient', {
      id: 'rc-snowball-grad',
      cx: '34%',
      cy: '28%',
      r: '72%'
    });
    sbGrad.appendChild(svgEl(doc, 'stop', { offset: '0%', 'stop-color': '#ffffff' }));
    sbGrad.appendChild(svgEl(doc, 'stop', { offset: '62%', 'stop-color': '#ebf4fc' }));
    sbGrad.appendChild(svgEl(doc, 'stop', { offset: '100%', 'stop-color': '#c7dced' }));
    defs.appendChild(sbGrad);

    // Carrot nose gradient
    const carrotGrad = svgEl(doc, 'linearGradient', {
      id: 'rc-carrot-grad',
      x1: '0%',
      y1: '0%',
      x2: '100%',
      y2: '0%'
    });
    carrotGrad.appendChild(svgEl(doc, 'stop', { offset: '0%', 'stop-color': '#f58c2b' }));
    carrotGrad.appendChild(svgEl(doc, 'stop', { offset: '100%', 'stop-color': '#e05d1c' }));
    defs.appendChild(carrotGrad);

    // Moon soft glow gradient
    const moonGlow = svgEl(doc, 'radialGradient', {
      id: 'rc-moon-glow',
      cx: '50%',
      cy: '50%',
      r: '50%'
    });
    moonGlow.appendChild(svgEl(doc, 'stop', { offset: '0%', 'stop-color': '#eef6ff', 'stop-opacity': '0.55' }));
    moonGlow.appendChild(svgEl(doc, 'stop', { offset: '45%', 'stop-color': '#cfe4fb', 'stop-opacity': '0.2' }));
    moonGlow.appendChild(svgEl(doc, 'stop', { offset: '100%', 'stop-color': '#cfe4fb', 'stop-opacity': '0' }));
    defs.appendChild(moonGlow);

    svg.appendChild(defs);

    // Twinkling winter stars
    const stars = [
      [110, 82, 2.2, ''],
      [215, 148, 1.6, 'rc-christmas-star-b'],
      [320, 68, 2.5, 'rc-christmas-star-c'],
      [445, 122, 1.7, ''],
      [560, 74, 2.0, 'rc-christmas-star-b'],
      [690, 138, 1.8, 'rc-christmas-star-c'],
      [812, 58, 2.4, ''],
      [924, 160, 1.5, 'rc-christmas-star-b'],
      [1018, 92, 2.1, 'rc-christmas-star-c'],
      [1145, 56, 1.8, ''],
      [1290, 88, 2.2, 'rc-christmas-star-b'],
      [1370, 168, 1.6, 'rc-christmas-star-c'],
      [165, 224, 1.4, 'rc-christmas-star-c'],
      [615, 212, 1.5, ''],
      [1220, 214, 1.6, 'rc-christmas-star-b']
    ];
    for (let i = 0; i < stars.length; i++) {
      const s = stars[i];
      svg.appendChild(svgEl(doc, 'circle', {
        class: s[3] ? 'rc-christmas-star ' + s[3] : 'rc-christmas-star',
        cx: s[0],
        cy: s[1],
        r: s[2],
        fill: '#f5fbff'
      }));
    }

    // Soft winter moon
    svg.appendChild(svgEl(doc, 'circle', {
      cx: 1210,
      cy: 150,
      r: 120,
      fill: 'url(#rc-moon-glow)'
    }));
    svg.appendChild(svgEl(doc, 'circle', {
      cx: 1210,
      cy: 150,
      r: 44,
      fill: '#f4f8fd'
    }));
    svg.appendChild(svgEl(doc, 'circle', {
      cx: 1196,
      cy: 142,
      r: 8,
      fill: '#e3edf8',
      opacity: 0.75
    }));
    svg.appendChild(svgEl(doc, 'circle', {
      cx: 1226,
      cy: 164,
      r: 6,
      fill: '#e3edf8',
      opacity: 0.65
    }));

    // Distant snowy hill (#b9d4ea)
    svg.appendChild(svgEl(doc, 'path', {
      d: 'M -20 650 Q 240 560 540 620 T 1090 595 T 1460 635 L 1460 920 L -20 920 Z',
      fill: '#b9d4ea'
    }));

    // Pine trees on the distant hill
    addPineTree(doc, svg, 210, 622, 0.78, '#3f6a7d');
    addPineTree(doc, svg, 262, 628, 0.62, '#4a788b');
    addPineTree(doc, svg, 470, 628, 0.7, '#3f6a7d');
    addPineTree(doc, svg, 885, 622, 0.85, '#3b6476');
    addPineTree(doc, svg, 938, 626, 0.66, '#487587');
    addPineTree(doc, svg, 1300, 634, 0.82, '#3b6476');

    // Mid snowy hill (#d9ebf8)
    svg.appendChild(svgEl(doc, 'path', {
      d: 'M -20 715 Q 320 635 680 705 T 1460 675 L 1460 920 L -20 920 Z',
      fill: '#d9ebf8'
    }));

    // A couple of slightly closer pines on the mid hill
    addPineTree(doc, svg, 136, 708, 1.05, '#2f5866');
    addPineTree(doc, svg, 1368, 702, 1.12, '#2f5866');

    // Foreground snowbank (#f2f8fd)
    svg.appendChild(svgEl(doc, 'path', {
      d: 'M -20 778 Q 290 742 620 788 T 1180 760 Q 1340 748 1460 770 L 1460 920 L -20 920 Z',
      fill: '#f2f8fd'
    }));

    // Snowman on right-center foreground snowbank
    addSnowman(doc, svg);

    return svg;
  }

  function createController(opts) {
    const options = opts || {};
    const win = options.window || (typeof window !== 'undefined' ? window : null);
    const doc = options.document || (typeof document !== 'undefined' ? document : null);
    const getNow = typeof options.getNow === 'function'
      ? options.getNow
      : function () { return new Date(); };

    let mounted = false;
    let container = null;
    let canvas = null;
    let ctx = null;
    let flakes = [];
    let width = 0;
    let height = 0;
    let rafId = null;
    let lastFrameMs = 0;
    let elapsedSec = 0;
    let checkTimer = null;
    let checkInterval = null;

    function prefersReducedMotion() {
      if (!win || typeof win.matchMedia !== 'function') return false;
      try {
        return Boolean(win.matchMedia('(prefers-reduced-motion: reduce)').matches);
      } catch (_ignore) {
        return false;
      }
    }

    function sizeCanvas() {
      if (!canvas || !win) return;
      width = Math.max(1, win.innerWidth || 1280);
      height = Math.max(1, win.innerHeight || 720);
      const dpr = Math.min(2, Math.max(1, win.devicePixelRatio || 1));
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
      if (ctx && typeof ctx.setTransform === 'function') {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      const targetCount = Math.max(70, Math.min(140, Math.round(width / 12)));
      if (flakes.length === 0) {
        for (let i = 0; i < targetCount; i++) {
          flakes.push(createFlake(width, height, true));
        }
      } else if (flakes.length < targetCount) {
        while (flakes.length < targetCount) {
          flakes.push(createFlake(width, height, true));
        }
      } else if (flakes.length > targetCount) {
        flakes.length = targetCount;
      }
    }

    function drawFlakes() {
      if (!ctx) return;
      ctx.clearRect(0, 0, width, height);
      for (let i = 0; i < flakes.length; i++) {
        const f = flakes[i];
        ctx.globalAlpha = f.opacity;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    function stopLoop() {
      if (rafId !== null && win && typeof win.cancelAnimationFrame === 'function') {
        win.cancelAnimationFrame(rafId);
      }
      rafId = null;
      lastFrameMs = 0;
    }

    function frame(nowMs) {
      if (!mounted) return;
      if (doc && doc.hidden) {
        rafId = null;
        lastFrameMs = 0;
        return;
      }
      if (!lastFrameMs) lastFrameMs = nowMs;
      const dtSec = Math.min(0.05, Math.max(0, (nowMs - lastFrameMs) / 1000));
      lastFrameMs = nowMs;
      elapsedSec += dtSec;
      stepFlakes(flakes, width, height, dtSec, elapsedSec);
      drawFlakes();
      if (win && typeof win.requestAnimationFrame === 'function') {
        rafId = win.requestAnimationFrame(frame);
      }
    }

    function startLoop() {
      if (!mounted || rafId !== null) return;
      if (doc && doc.hidden) return;
      if (prefersReducedMotion()) {
        drawFlakes();
        return;
      }
      if (win && typeof win.requestAnimationFrame === 'function') {
        rafId = win.requestAnimationFrame(frame);
      }
    }

    function handleResize() {
      if (!mounted) return;
      sizeCanvas();
      drawFlakes();
    }

    function handleVisibilityChange() {
      if (!mounted) return;
      if (doc && doc.hidden) {
        stopLoop();
      } else {
        lastFrameMs = 0;
        startLoop();
      }
    }

    function mount() {
      if (mounted || !doc || !doc.body) return false;
      const existing = typeof doc.getElementById === 'function' ? doc.getElementById(BG_ID) : null;
      if (existing) {
        container = existing;
      } else {
        container = doc.createElement('div');
        container.id = BG_ID;
        container.className = 'rc-christmas-bg';
        container.setAttribute('aria-hidden', 'true');

        const svg = buildSceneSvg(doc);
        container.appendChild(svg);

        canvas = doc.createElement('canvas');
        canvas.className = 'rc-christmas-snow';
        container.appendChild(canvas);

        if (typeof doc.body.insertBefore === 'function' && doc.body.firstChild) {
          doc.body.insertBefore(container, doc.body.firstChild);
        } else if (typeof doc.body.appendChild === 'function') {
          doc.body.appendChild(container);
        }
      }

      if (doc.body.classList && typeof doc.body.classList.add === 'function') {
        doc.body.classList.add(BODY_CLASS);
      }

      mounted = true;
      flakes = [];
      elapsedSec = 0;
      sizeCanvas();
      drawFlakes();

      if (win && typeof win.addEventListener === 'function') {
        win.addEventListener('resize', handleResize);
      }
      if (doc && typeof doc.addEventListener === 'function') {
        doc.addEventListener('visibilitychange', handleVisibilityChange);
      }

      startLoop();
      return true;
    }

    function unmount() {
      if (!mounted && !container) {
        if (doc && doc.body && doc.body.classList && typeof doc.body.classList.remove === 'function') {
          doc.body.classList.remove(BODY_CLASS);
        }
        return false;
      }
      mounted = false;
      stopLoop();

      if (win && typeof win.removeEventListener === 'function') {
        win.removeEventListener('resize', handleResize);
      }
      if (doc && typeof doc.removeEventListener === 'function') {
        doc.removeEventListener('visibilitychange', handleVisibilityChange);
      }

      if (container && container.parentNode && typeof container.parentNode.removeChild === 'function') {
        container.parentNode.removeChild(container);
      }
      container = null;
      canvas = null;
      ctx = null;
      flakes = [];

      if (doc && doc.body && doc.body.classList && typeof doc.body.classList.remove === 'function') {
        doc.body.classList.remove(BODY_CLASS);
      }
      return true;
    }

    function sync(date) {
      const target = date === undefined ? getNow() : date;
      if (isChristmasDate(target)) {
        mount();
        return true;
      }
      unmount();
      return false;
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
      sync: sync,
      mount: mount,
      unmount: unmount,
      startAutoCheck: startAutoCheck,
      stopAutoCheck: stopAutoCheck,
      isMounted: function () { return mounted; }
    };
  }

  return {
    BG_ID: BG_ID,
    BODY_CLASS: BODY_CLASS,
    isChristmasDate: isChristmasDate,
    msUntilNextMidnight: msUntilNextMidnight,
    createFlake: createFlake,
    stepFlakes: stepFlakes,
    buildSceneSvg: buildSceneSvg,
    createController: createController
  };
});
