/* ==========================================================================
   apps/system/mascot/ri-intro.js
   One-time welcome animation played once after transitioning from
   start-up/index.html (desktop) or index.html (mobile) to apps/index.html.

   Sequence:
     1. Mascot Ri sits typing at a blue-lit desk setup (matching reference room)
     2. Ri speaks a welcome chat bubble at the top-right of the avatar
     3. Camera rotates smoothly around to reveal the monitor running carn.si/apps
     4. Ri reaches out, grabs the user's hand
     5. User is pulled into the monitor screen -> seamless reveal of apps/index.html
   ========================================================================== */
(function (root) {
  'use strict';

  var PENDING_KEY = 'carnsi_ri_intro_pending';
  var NAME_PREFIX = PENDING_KEY + ':';
  var SEEN_KEY = 'carnsi_ri_intro_seen_v1';
  var MAX_PENDING_AGE_MS = 15000;
  var TOTAL_DURATION_MS = 10400;

  /* Exact Mascot Ri palette from sprites.js */
  var RI = {
    outline: '#2a1745',
    hex: '#6b3fa0',
    shade: '#4f2d7a',
    hi: '#8a5cc4',
    suit: '#15151c',
    lapel: '#343444',
    white: '#f4f4f8',
    bow: '#c0392b',
    bowShade: '#922b21'
  };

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

  /* Seeded floating dust motes & pull-in speed lines */
  var DUST_MOTES = [];
  for (var i = 0; i < 28; i++) {
    DUST_MOTES.push({
      x: ((i * 73) % 100) / 100,
      y: ((i * 41) % 100) / 100,
      r: 1 + (i % 3),
      speed: 0.015 + (i % 5) * 0.006,
      phase: i * 1.13
    });
  }

  var SPARKS = [];
  for (var s = 0; s < 14; s++) {
    var ang = (s / 14) * Math.PI * 2;
    SPARKS.push({
      dx: Math.cos(ang),
      dy: Math.sin(ang),
      speed: 60 + (s % 4) * 38,
      color: s % 3 === 0 ? '#ffffff' : (s % 2 === 0 ? '#7dd3fc' : '#b48cf0'),
      size: 4 + (s % 3) * 2
    });
  }

  var APP_TILES = [
    { name: 'Notes', color: '#f2cf66', accent: '#c9972c' },
    { name: 'Paint', color: '#f472b6', accent: '#be185d' },
    { name: 'Music', color: '#38bdf8', accent: '#0369a1' },
    { name: 'SQL', color: '#a78bfa', accent: '#6d28d9' },
    { name: 'Files', color: '#fbbf24', accent: '#b45309' },
    { name: 'Travel', color: '#4ade80', accent: '#15803d' },
    { name: 'Typing', color: '#60a5fa', accent: '#1d4ed8' },
    { name: 'Pinball', color: '#fb7185', accent: '#be123c' },
    { name: 'Vault', color: '#94a3b8', accent: '#475569' }
  ];

  function createRoundedPath(ctx, x, y, w, h, r) {
    var rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  }

  /* -----------------------------------------------------------------------
     1. ROOM BACKGROUND (inspired by the blue-lit bedroom/office reference)
     ----------------------------------------------------------------------- */
  function drawRoom(ctx, w, h, panX, glowPulse, t) {
    var unit = Math.min(w / 1280, h / 720);
    var offsetX = panX * w * 0.42;

    // Base blue-lit wall gradient
    var wallGrad = ctx.createRadialGradient(
      w * 0.48 + offsetX * 0.2, h * 0.48, unit * 40,
      w * 0.5 + offsetX * 0.1, h * 0.5, Math.max(w, h) * 0.85
    );
    wallGrad.addColorStop(0, '#1f7ec4');
    wallGrad.addColorStop(0.45, '#13558c');
    wallGrad.addColorStop(0.85, '#0b2c4f');
    wallGrad.addColorStop(1, '#051526');
    ctx.fillStyle = wallGrad;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.translate(offsetX, 0);

    // Subtle vertical corner seam between back wall and right wall
    var cornerX = w * 0.69;
    ctx.fillStyle = 'rgba(4, 15, 30, 0.35)';
    ctx.fillRect(cornerX, 0, w * 0.5, h);
    ctx.strokeStyle = 'rgba(5, 18, 34, 0.45)';
    ctx.lineWidth = Math.max(1, 2 * unit);
    ctx.beginPath();
    ctx.moveTo(cornerX, 0);
    ctx.lineTo(cornerX, h);
    ctx.stroke();

    // --- Left: White paneled door with wood trim ---
    var doorX = w * 0.015;
    var doorY = h * 0.095;
    var doorW = w * 0.19;
    var doorH = h * 0.88;
    // Wood frame
    ctx.fillStyle = '#251c17';
    ctx.fillRect(doorX - 10 * unit, doorY - 10 * unit, doorW + 20 * unit, doorH + 10 * unit);
    // Door surface (cool blue lit white)
    var doorGrad = ctx.createLinearGradient(doorX, doorY, doorX + doorW, doorY);
    doorGrad.addColorStop(0, '#3a6e9c');
    doorGrad.addColorStop(0.65, '#4d87b8');
    doorGrad.addColorStop(1, '#315e87');
    ctx.fillStyle = doorGrad;
    ctx.fillRect(doorX, doorY, doorW, doorH);

    // 6 recessed door panels
    var pCols = [0.16, 0.56];
    var pRows = [0.06, 0.28, 0.58];
    var pH = [0.17, 0.25, 0.24];
    for (var pr = 0; pr < 3; pr++) {
      for (var pc = 0; pc < 2; pc++) {
        var px = doorX + doorW * pCols[pc];
        var py = doorY + doorH * pRows[pr];
        var pw = doorW * 0.28;
        var ph = doorH * pH[pr];
        ctx.fillStyle = '#2c577d';
        ctx.fillRect(px, py, pw, ph);
        ctx.fillStyle = '#4074a2';
        ctx.fillRect(px + 3 * unit, py + 3 * unit, pw - 6 * unit, ph - 6 * unit);
        ctx.strokeStyle = 'rgba(130, 195, 245, 0.35)';
        ctx.lineWidth = Math.max(1, 1.5 * unit);
        ctx.strokeRect(px + 3 * unit, py + 3 * unit, pw - 6 * unit, ph - 6 * unit);
      }
    }
    // Door handle & deadbolt
    ctx.fillStyle = '#182638';
    ctx.beginPath();
    ctx.arc(doorX + doorW * 0.11, doorY + doorH * 0.54, 7 * unit, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#6da6d4';
    ctx.fillRect(doorX + doorW * 0.09, doorY + doorH * 0.59, 26 * unit, 6 * unit);
    // Framed art high above door
    ctx.fillStyle = '#18202c';
    ctx.fillRect(doorX + 10 * unit, -8 * unit, doorW * 0.65, h * 0.075);
    ctx.fillStyle = '#3e6e99';
    ctx.fillRect(doorX + 14 * unit, -4 * unit, doorW * 0.65 - 8 * unit, h * 0.075 - 8 * unit);

    // --- Center back wall: Cluster of framed artworks ---
    // Top center cat-in-bowl print
    var catX = w * 0.382;
    var catY = h * 0.13;
    var catW = 62 * unit;
    var catH = 82 * unit;
    ctx.fillStyle = '#171d29';
    ctx.fillRect(catX - 4 * unit, catY - 4 * unit, catW + 8 * unit, catH + 8 * unit);
    ctx.fillStyle = '#244b70';
    ctx.fillRect(catX, catY, catW, catH);
    ctx.fillStyle = '#5c2c38';
    ctx.fillRect(catX + 6 * unit, catY + 46 * unit, catW - 12 * unit, 22 * unit);
    ctx.fillStyle = '#0c101a';
    ctx.fillRect(catX + 18 * unit, catY + 20 * unit, 24 * unit, 28 * unit);
    ctx.fillRect(catX + 16 * unit, catY + 12 * unit, 7 * unit, 10 * unit);
    ctx.fillRect(catX + 37 * unit, catY + 12 * unit, 7 * unit, 10 * unit);

    // Left portrait frame
    var portX = w * 0.325;
    var portY = h * 0.255;
    var portW = 54 * unit;
    var portH = 68 * unit;
    ctx.fillStyle = '#0e1e30';
    ctx.fillRect(portX - 3 * unit, portY - 3 * unit, portW + 6 * unit, portH + 6 * unit);
    ctx.fillStyle = '#2c547d';
    ctx.fillRect(portX, portY, portW, portH);
    ctx.fillStyle = '#132438';
    ctx.beginPath();
    ctx.arc(portX + portW * 0.5, portY + portH * 0.38, 12 * unit, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(portX + portW * 0.24, portY + portH * 0.54, portW * 0.52, portH * 0.38);

    // Center-right blue/purple abstract painting
    var absX = w * 0.382;
    var absY = h * 0.29;
    var absW = 74 * unit;
    var absH = 104 * unit;
    ctx.fillStyle = '#1c1840';
    ctx.fillRect(absX, absY, absW, absH);
    var absGrad = ctx.createLinearGradient(absX, absY, absX + absW, absY + absH);
    absGrad.addColorStop(0, '#1e3570');
    absGrad.addColorStop(0.5, '#3b2478');
    absGrad.addColorStop(1, '#121836');
    ctx.fillStyle = absGrad;
    ctx.fillRect(absX + 4 * unit, absY + 4 * unit, absW - 8 * unit, absH - 8 * unit);

    // Far center-right darker canvas
    ctx.fillStyle = '#121a3b';
    ctx.fillRect(w * 0.452, h * 0.295, 76 * unit, 86 * unit);
    ctx.fillStyle = '#241e52';
    ctx.fillRect(w * 0.452 + 8 * unit, h * 0.295 + 14 * unit, 56 * unit, 26 * unit);

    // Two tiny vertical framed cards below portrait
    for (var tc = 0; tc < 2; tc++) {
      var tx = w * (0.318 + tc * 0.036);
      var ty = h * 0.37;
      ctx.fillStyle = '#3c719e';
      ctx.fillRect(tx, ty, 22 * unit, 36 * unit);
      ctx.fillStyle = '#0e1d30';
      ctx.fillRect(tx + 3 * unit, ty + 4 * unit, 16 * unit, 28 * unit);
    }

    // --- Right-center: Tall dark cabinet / shelf ---
    var cabX = w * 0.57;
    var cabY = h * 0.315;
    var cabW = w * 0.145;
    var cabH = h * 0.65;
    ctx.fillStyle = '#070f1c';
    ctx.fillRect(cabX, cabY, cabW, cabH);
    ctx.fillStyle = '#0e1d30';
    ctx.fillRect(cabX + 8 * unit, cabY + 12 * unit, cabW - 16 * unit, cabH * 0.42);
    // Candlesticks & small white camera/figurine on top of cabinet
    ctx.fillStyle = '#477eab';
    ctx.fillRect(cabX + cabW * 0.44, cabY - 76 * unit, 4 * unit, 76 * unit);
    ctx.fillRect(cabX + cabW * 0.56, cabY - 62 * unit, 4 * unit, 62 * unit);
    ctx.fillStyle = '#89bfe8';
    ctx.beginPath();
    ctx.arc(cabX + cabW * 0.8, cabY - 18 * unit, 12 * unit, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#152538';
    ctx.beginPath();
    ctx.arc(cabX + cabW * 0.8, cabY - 18 * unit, 4 * unit, 0, Math.PI * 2);
    ctx.fill();

    // --- Right wall: Perspective whiteboard ---
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(w * 0.725, h * 0.245);
    ctx.lineTo(w * 0.798, h * 0.17);
    ctx.lineTo(w * 0.798, h * 0.49);
    ctx.lineTo(w * 0.725, h * 0.49);
    ctx.closePath();
    ctx.fillStyle = '#4b86b8';
    ctx.fill();
    ctx.lineWidth = Math.max(2, 5 * unit);
    ctx.strokeStyle = '#162536';
    ctx.stroke();
    ctx.restore();

    // Small square framed photos lower on right wall
    var sqCoords = [
      [0.73, 0.585], [0.768, 0.535], [0.752, 0.69]
    ];
    for (var sq = 0; sq < sqCoords.length; sq++) {
      var sx = w * sqCoords[sq][0];
      var sy = h * sqCoords[sq][1];
      ctx.fillStyle = '#254a70';
      ctx.fillRect(sx, sy, 26 * unit, 30 * unit);
      ctx.fillStyle = '#091422';
      ctx.fillRect(sx + 4 * unit, sy + 4 * unit, 18 * unit, 22 * unit);
    }

    // --- Far right: Wood-framed window ---
    var winX = w * 0.84;
    var winY = h * 0.05;
    var winW = w * 0.19;
    var winH = h * 0.72;
    ctx.fillStyle = '#2b2016';
    ctx.fillRect(winX - 12 * unit, winY, winW + 20 * unit, winH);
    ctx.fillStyle = '#060c14';
    ctx.fillRect(winX, winY + 14 * unit, winW, winH - 36 * unit);
    // Tiny yellow toy car on windowsill
    ctx.fillStyle = '#c8b832';
    ctx.fillRect(winX + 46 * unit, winY + winH - 32 * unit, 28 * unit, 10 * unit);
    ctx.fillStyle = '#73681c';
    ctx.fillRect(winX + 52 * unit, winY + winH - 38 * unit, 16 * unit, 7 * unit);
    // Small box on windowsill
    ctx.fillStyle = '#384654';
    ctx.fillRect(winX + 94 * unit, winY + winH - 58 * unit, 44 * unit, 38 * unit);

    ctx.restore();

    // Ambient blue monitor light wash pulsing softly
    var washAlpha = 0.08 + glowPulse * 0.06;
    var wash = ctx.createRadialGradient(w * 0.5, h * 0.75, 20 * unit, w * 0.5, h * 0.65, w * 0.55);
    wash.addColorStop(0, 'rgba(110, 205, 255, ' + washAlpha.toFixed(3) + ')');
    wash.addColorStop(1, 'rgba(10, 30, 55, 0)');
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, w, h);

    // Floating dust motes in the monitor beam
    ctx.fillStyle = 'rgba(170, 225, 255, 0.35)';
    for (var m = 0; m < DUST_MOTES.length; m++) {
      var mote = DUST_MOTES[m];
      var mx = ((mote.x + Math.sin(t * 0.4 + mote.phase) * 0.03) * w + offsetX * 0.5 + w) % w;
      var my = ((mote.y - t * mote.speed) % 1 + 1) % 1 * h;
      ctx.globalAlpha = 0.14 + 0.18 * (0.5 + 0.5 * Math.sin(t * 2 + mote.phase));
      ctx.fillRect(mx, my, mote.r * unit, mote.r * unit);
    }
    ctx.globalAlpha = 1;
  }

  /* -----------------------------------------------------------------------
     2. MASCOT RI (Purple hexagon head + tuxedo + bowtie + gaming headset)
     ----------------------------------------------------------------------- */
  function drawRiAvatar(ctx, cx, cy, scale, opts) {
    var o = opts || {};
    var bobY = o.bobY || 0;
    var lookX = o.lookX || 0;
    var lookY = o.lookY || 0;
    var blink = Boolean(o.blink);
    var speaking = Boolean(o.speaking);
    var speakPhase = o.speakPhase || 0;
    var typingPhase = o.typingPhase || 0;
    var glowPulse = o.glowPulse || 0;
    var sideTurn = o.sideTurn || 0; // 0 = front, 1 = 3/4 facing right (monitor)

    ctx.save();
    ctx.translate(cx, cy + bobY);
    ctx.scale(scale, scale);

    // Subtle dark silhouette aura / shadow behind Ri
    ctx.fillStyle = 'rgba(5, 10, 24, 0.4)';
    ctx.beginPath();
    ctx.ellipse(0, 125, 125, 110, 0, 0, Math.PI * 2);
    ctx.fill();

    // --- Tuxedo body / shoulders ---
    ctx.save();
    // Shoulders
    ctx.fillStyle = RI.suit;
    ctx.beginPath();
    ctx.moveTo(-118, 220);
    ctx.quadraticCurveTo(-112, 85, -52, 66);
    ctx.lineTo(52, 66);
    ctx.quadraticCurveTo(112, 85, 118, 220);
    ctx.closePath();
    ctx.fill();

    // Subtle cool blue monitor rim lighting on front chest & shoulders
    var chestGrad = ctx.createLinearGradient(0, 66, 0, 210);
    chestGrad.addColorStop(0, 'rgba(95, 185, 255, ' + (0.14 + glowPulse * 0.08).toFixed(3) + ')');
    chestGrad.addColorStop(0.55, 'rgba(65, 130, 210, 0.04)');
    chestGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = chestGrad;
    ctx.fill();

    // Crisp lapels
    ctx.fillStyle = RI.lapel;
    ctx.beginPath();
    ctx.moveTo(-36, 68);
    ctx.lineTo(-10, 148);
    ctx.lineTo(-28, 138);
    ctx.lineTo(-48, 76);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(36, 68);
    ctx.lineTo(10, 148);
    ctx.lineTo(28, 138);
    ctx.lineTo(48, 76);
    ctx.closePath();
    ctx.fill();

    // White dress shirt V
    ctx.fillStyle = RI.white;
    ctx.beginPath();
    ctx.moveTo(-26, 68);
    ctx.lineTo(26, 68);
    ctx.lineTo(0, 138);
    ctx.closePath();
    ctx.fill();

    // Iconic red bowtie
    ctx.fillStyle = RI.bow;
    ctx.beginPath();
    ctx.moveTo(0, 82);
    ctx.lineTo(-22, 70);
    ctx.lineTo(-22, 94);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0, 82);
    ctx.lineTo(22, 70);
    ctx.lineTo(22, 94);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = RI.bowShade;
    ctx.fillRect(-5, 76, 10, 12);

    // Headset cable hanging down over chest like in the photo
    ctx.strokeStyle = '#09090d';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(74 - sideTurn * 18, 22);
    ctx.bezierCurveTo(66 - sideTurn * 16, 90, 56 - sideTurn * 12, 150, 48 - sideTurn * 10, 220);
    ctx.stroke();

    // --- Neck ---
    ctx.fillStyle = RI.outline;
    ctx.fillRect(-16, 54, 32, 20);

    // --- Flat-top purple hexagon head ---
    var headShiftX = sideTurn * 8;
    ctx.save();
    ctx.translate(headShiftX, 0);

    // Outer hex border
    function traceHex(rX, rY, offY) {
      ctx.beginPath();
      ctx.moveTo(-rX * 0.56, -rY + offY);
      ctx.lineTo(rX * 0.56, -rY + offY);
      ctx.lineTo(rX, offY);
      ctx.lineTo(rX * 0.56, rY + offY);
      ctx.lineTo(-rX * 0.56, rY + offY);
      ctx.lineTo(-rX, offY);
      ctx.closePath();
    }

    // Gaming headset headband arc behind top of head
    ctx.strokeStyle = '#121218';
    ctx.lineWidth = 16;
    ctx.beginPath();
    ctx.arc(0, -14, 78, Math.PI * 1.08, Math.PI * 1.92);
    ctx.stroke();
    ctx.strokeStyle = '#2d3b4d';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, -14, 83, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();

    // Left earcup
    ctx.fillStyle = '#0d0d13';
    createRoundedPath(ctx, -96, -34, 24, 58, 9);
    ctx.fill();
    ctx.fillStyle = '#28384a';
    createRoundedPath(ctx, -91, -24, 7, 38, 3);
    ctx.fill();

    // Right earcup
    ctx.fillStyle = '#0d0d13';
    createRoundedPath(ctx, 72, -34, 24, 58, 9);
    ctx.fill();
    ctx.fillStyle = '#2d4761';
    createRoundedPath(ctx, 84, -24, 7, 38, 3);
    ctx.fill();

    // Hexagon outline
    traceHex(80, 68, -6);
    ctx.fillStyle = RI.outline;
    ctx.fill();

    // Hexagon main purple fill
    traceHex(73, 61, -6);
    ctx.fillStyle = RI.hex;
    ctx.fill();

    // Hexagon top highlight facet
    ctx.save();
    traceHex(73, 61, -6);
    ctx.clip();
    ctx.fillStyle = RI.hi;
    ctx.fillRect(-80, -70, 160, 28);
    // Lower shade facet
    ctx.fillStyle = RI.shade;
    ctx.fillRect(-80, 28, 160, 34);
    // Cool blue monitor glow reflection on front/bottom of face
    var faceGlow = ctx.createLinearGradient(0, -40, 0, 56);
    faceGlow.addColorStop(0, 'rgba(130, 210, 255, 0)');
    faceGlow.addColorStop(1, 'rgba(115, 210, 255, ' + (0.22 + glowPulse * 0.14).toFixed(3) + ')');
    ctx.fillStyle = faceGlow;
    ctx.fillRect(-80, -70, 160, 140);
    ctx.restore();

    // --- Eyes ---
    var eyeShiftX = lookX * 7 + sideTurn * 16;
    var eyeShiftY = lookY * 5;
    var eyePositions = [-24 + eyeShiftX, 24 + eyeShiftX];
    for (var ei = 0; ei < 2; ei++) {
      var ex = eyePositions[ei];
      var ey = -8 + eyeShiftY;
      if (blink) {
        ctx.fillStyle = RI.suit;
        ctx.fillRect(ex - 11, ey + 2, 22, 5);
      } else {
        // White sclera
        ctx.fillStyle = RI.white;
        ctx.fillRect(ex - 11, ey - 8, 22, 20);
        // Dark pupil
        var px = ex - 5 + lookX * 3 + sideTurn * 3;
        var py = ey - 2 + lookY * 3;
        ctx.fillStyle = RI.suit;
        ctx.fillRect(px, py, 11, 12);
        // Tiny bright monitor glint in pupil
        ctx.fillStyle = '#c2ecff';
        ctx.fillRect(px + 2, py + 2, 3, 3);
      }
    }

    // --- Mouth (animated while speaking) ---
    if (speaking) {
      var mouthOpen = 0.5 + 0.5 * Math.sin(speakPhase * 18);
      var mh = mouthOpen > 0.4 ? 14 : 6;
      ctx.fillStyle = RI.outline;
      ctx.fillRect(-14 + eyeShiftX * 0.6, 20, 28, mh);
      if (mouthOpen > 0.4) {
        ctx.fillStyle = RI.suit;
        ctx.fillRect(-10 + eyeShiftX * 0.6, 23, 20, mh - 5);
      }
    }

    // Mic boom curving from right earcup
    ctx.strokeStyle = '#181822';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(82, 12);
    ctx.quadraticCurveTo(68, 38, 32 + sideTurn * 6, 36);
    ctx.stroke();
    ctx.fillStyle = '#314254';
    ctx.beginPath();
    ctx.arc(32 + sideTurn * 6, 36, 5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore(); // end head

    // --- White-gloved typing hands in foreground (when not reaching) ---
    if (o.showTypingHands) {
      var leftTap = Math.sin(typingPhase * 13) * 5;
      var rightTap = Math.sin(typingPhase * 13 + Math.PI * 0.9) * 5;

      // Left arm & glove
      ctx.fillStyle = RI.suit;
      ctx.fillRect(-86, 155 + leftTap * 0.3, 32, 60);
      ctx.fillStyle = RI.white;
      createRoundedPath(ctx, -76, 174 + leftTap, 32, 22, 6);
      ctx.fill();
      ctx.strokeStyle = RI.outline;
      ctx.lineWidth = 2;
      ctx.stroke();

      // Right arm & glove
      ctx.fillStyle = RI.suit;
      ctx.fillRect(54, 155 + rightTap * 0.3, 32, 60);
      ctx.fillStyle = RI.white;
      createRoundedPath(ctx, 44, 174 + rightTap, 32, 22, 6);
      ctx.fill();
      ctx.strokeStyle = RI.outline;
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    ctx.restore(); // end body
    ctx.restore();
  }

  /* -----------------------------------------------------------------------
     3. FOREGROUND DESK & GLOWING KEYBOARD (during Shots 1-2)
     ----------------------------------------------------------------------- */
  function drawForegroundDesk(ctx, w, h, alpha, glowPulse) {
    if (alpha <= 0.01) return;
    var unit = Math.min(w / 1280, h / 720);
    ctx.save();
    ctx.globalAlpha = alpha;

    var deskY = h * 0.88;
    ctx.fillStyle = '#070e18';
    ctx.fillRect(0, deskY, w, h - deskY);
    ctx.fillStyle = 'rgba(95, 190, 255, ' + (0.28 + glowPulse * 0.14).toFixed(3) + ')';
    ctx.fillRect(0, deskY, w, 3 * unit);

    // Subtle mechanical keyboard silhouette with soft cyan backlit keys
    var kbW = Math.min(360 * unit, w * 0.56);
    var kbH = 38 * unit;
    var kbX = (w - kbW) * 0.5;
    var kbY = deskY + 12 * unit;
    ctx.fillStyle = '#111a28';
    createRoundedPath(ctx, kbX, kbY, kbW, kbH, 5 * unit);
    ctx.fill();
    ctx.fillStyle = 'rgba(115, 205, 255, 0.38)';
    for (var kr = 0; kr < 3; kr++) {
      for (var kc = 0; kc < 12; kc++) {
        ctx.fillRect(
          kbX + 12 * unit + kc * ((kbW - 24 * unit) / 12),
          kbY + 6 * unit + kr * 9 * unit,
          (kbW - 24 * unit) / 12 - 4 * unit,
          6 * unit
        );
      }
    }

    ctx.restore();
  }

  /* -----------------------------------------------------------------------
     4. EMULATED CARN.SI/APPS MONITOR SCREEN
     ----------------------------------------------------------------------- */
  function drawEmulatedWebsite(ctx, x, y, mw, mh, t) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, mw, mh);
    ctx.clip();

    // Desktop background (matches carn.si/apps retro teal/indigo aesthetic)
    var bgGrad = ctx.createLinearGradient(x, y, x + mw, y + mh);
    bgGrad.addColorStop(0, '#132440');
    bgGrad.addColorStop(0.55, '#1d3258');
    bgGrad.addColorStop(1, '#261b47');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(x, y, mw, mh);

    // Subtle grid lines
    ctx.strokeStyle = 'rgba(130, 175, 235, 0.08)';
    ctx.lineWidth = Math.max(0.5, mw * 0.0018);
    var gridStep = Math.max(14, mw * 0.06);
    for (var gx = x; gx < x + mw; gx += gridStep) {
      ctx.beginPath();
      ctx.moveTo(gx, y);
      ctx.lineTo(gx, y + mh);
      ctx.stroke();
    }

    // Left column desktop shortcut icons
    var iconSize = mw * 0.042;
    var iconX = x + mw * 0.032;
    var iconLabels = ['apps', 'Discord', 'Files', 'Stats', 'Log'];
    var iconColors = ['#8a5cc4', '#5865F2', '#f2cf66', '#38bdf8', '#94a3b8'];
    for (var ic = 0; ic < iconLabels.length; ic++) {
      var iy = y + mh * 0.065 + ic * (iconSize + mh * 0.075);
      ctx.fillStyle = iconColors[ic];
      ctx.fillRect(iconX, iy, iconSize, iconSize);
      ctx.fillStyle = 'rgba(240, 246, 255, 0.85)';
      ctx.fillRect(iconX - iconSize * 0.12, iy + iconSize + mh * 0.015, iconSize * 1.24, Math.max(2, mh * 0.014));
    }

    // Main retro APPS.EXE window
    var winX = x + mw * 0.14;
    var winY = y + mh * 0.07;
    var winW = mw * 0.80;
    var winH = mh * 0.78;
    // Drop shadow
    ctx.fillStyle = 'rgba(4, 8, 18, 0.55)';
    ctx.fillRect(winX + mw * 0.012, winY + mh * 0.018, winW, winH);
    // Window frame
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(winX, winY, winW, winH);
    ctx.strokeStyle = '#7b5cb8';
    ctx.lineWidth = Math.max(1, mw * 0.004);
    ctx.strokeRect(winX, winY, winW, winH);

    // Titlebar
    var tbH = mh * 0.085;
    var tbGrad = ctx.createLinearGradient(winX, winY, winX + winW, winY);
    tbGrad.addColorStop(0, '#4f2d7a');
    tbGrad.addColorStop(1, '#2563eb');
    ctx.fillStyle = tbGrad;
    ctx.fillRect(winX + 1, winY + 1, winW - 2, tbH);

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold ' + Math.max(7, Math.round(mh * 0.042)) + 'px "JetBrains Mono", ui-monospace, monospace';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText('APPS.EXE — carn.si/apps/', winX + mw * 0.02, winY + tbH * 0.52);

    // Window buttons
    var btnS = tbH * 0.54;
    for (var b = 0; b < 3; b++) {
      ctx.fillStyle = b === 2 ? '#e05252' : '#cbd5e1';
      ctx.fillRect(winX + winW - (3 - b) * (btnS + mw * 0.012) - mw * 0.01, winY + (tbH - btnS) * 0.5, btnS, btnS);
    }

    // App cards 3x3 grid inside window
    var padX = winW * 0.045;
    var padY = tbH + winH * 0.07;
    var cols = 3;
    var rows = 3;
    var gapX = winW * 0.035;
    var gapY = winH * 0.045;
    var cardW = (winW - padX * 2 - gapX * (cols - 1)) / cols;
    var cardH = (winH - padY - winH * 0.07 - gapY * (rows - 1)) / rows;

    for (var idx = 0; idx < APP_TILES.length; idx++) {
      var col = idx % cols;
      var row = Math.floor(idx / cols);
      var cx = winX + padX + col * (cardW + gapX);
      var cy = winY + padY + row * (cardH + gapY);
      var tile = APP_TILES[idx];
      var shimmer = (Math.floor(t * 2.5) % APP_TILES.length) === idx;

      ctx.fillStyle = shimmer ? '#243554' : '#18243c';
      ctx.fillRect(cx, cy, cardW, cardH);
      ctx.strokeStyle = shimmer ? '#7dd3fc' : '#334155';
      ctx.lineWidth = Math.max(0.75, mw * 0.0025);
      ctx.strokeRect(cx, cy, cardW, cardH);

      // Tiny app preview swatch
      ctx.fillStyle = tile.color;
      ctx.fillRect(cx + cardW * 0.1, cy + cardH * 0.16, cardW * 0.28, cardH * 0.44);
      ctx.fillStyle = tile.accent;
      ctx.fillRect(cx + cardW * 0.1, cy + cardH * 0.5, cardW * 0.28, cardH * 0.12);

      // Label lines
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(cx + cardW * 0.45, cy + cardH * 0.24, cardW * 0.44, Math.max(2, cardH * 0.12));
      ctx.fillStyle = '#64748b';
      ctx.fillRect(cx + cardW * 0.45, cy + cardH * 0.44, cardW * 0.34, Math.max(1.5, cardH * 0.09));
    }

    // Bottom taskbar
    var taskH = mh * 0.088;
    var taskY = y + mh - taskH;
    ctx.fillStyle = '#0c1322';
    ctx.fillRect(x, taskY, mw, taskH);
    ctx.fillStyle = '#6b3fa0';
    ctx.fillRect(x, taskY, mw, Math.max(1, mh * 0.006));

    // Start button
    ctx.fillStyle = '#6b3fa0';
    ctx.fillRect(x + mw * 0.015, taskY + taskH * 0.18, mw * 0.11, taskH * 0.64);
    ctx.fillStyle = '#f4f4f8';
    ctx.fillRect(x + mw * 0.032, taskY + taskH * 0.4, mw * 0.075, Math.max(2, taskH * 0.2));

    // Active tab
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(x + mw * 0.145, taskY + taskH * 0.18, mw * 0.22, taskH * 0.64);
    ctx.fillStyle = '#7dd3fc';
    ctx.fillRect(x + mw * 0.16, taskY + taskH * 0.42, mw * 0.16, Math.max(1.5, taskH * 0.16));

    // Clock
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(x + mw * 0.89, taskY + taskH * 0.38, mw * 0.08, Math.max(2, taskH * 0.22));

    // Subtle glass sheen & CRT scanlines
    var sheen = ctx.createLinearGradient(x, y, x + mw * 0.7, y + mh * 0.9);
    sheen.addColorStop(0, 'rgba(255, 255, 255, 0.07)');
    sheen.addColorStop(0.4, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = sheen;
    ctx.fillRect(x, y, mw, mh);

    ctx.fillStyle = 'rgba(0, 0, 0, 0.08)';
    for (var sy = y; sy < y + mh; sy += Math.max(3, mh * 0.018)) {
      ctx.fillRect(x, sy, mw, 1);
    }

    ctx.restore();
  }

  /* -----------------------------------------------------------------------
     5. SPEECH BUBBLE (top-right of Ri's avatar)
     ----------------------------------------------------------------------- */
  function drawSpeechBubble(ctx, bx, by, text, popScale, unit) {
    if (popScale <= 0.01 || !text) return;
    ctx.save();
    ctx.translate(bx, by);
    ctx.scale(popScale, popScale);

    var fontSize = Math.max(13, Math.round(21 * unit));
    ctx.font = 'bold ' + fontSize + 'px "JetBrains Mono", ui-monospace, SFMono-Regular, monospace';
    var padX = 18 * unit;
    var padY = 12 * unit;
    var textW = ctx.measureText(text).width;
    var bw = Math.max(120 * unit, textW + padX * 2);
    var bh = fontSize + padY * 2;

    // Offset so (bx, by) anchors near the bottom-left tail
    var rx = 10 * unit;
    var ry = -bh - 14 * unit;

    // Pixel shadow
    ctx.fillStyle = 'rgba(22, 10, 42, 0.55)';
    ctx.fillRect(rx + 5 * unit, ry + 5 * unit, bw, bh);

    // Bubble tail pointing down-left to Ri
    ctx.fillStyle = RI.outline;
    ctx.beginPath();
    ctx.moveTo(rx + 18 * unit, ry + bh - 2 * unit);
    ctx.lineTo(rx - 10 * unit, ry + bh + 18 * unit);
    ctx.lineTo(rx + 42 * unit, ry + bh - 2 * unit);
    ctx.closePath();
    ctx.fill();

    // Main bubble box
    ctx.fillStyle = '#f4f7fb';
    createRoundedPath(ctx, rx, ry, bw, bh, 8 * unit);
    ctx.fill();
    ctx.lineWidth = Math.max(2, 4 * unit);
    ctx.strokeStyle = RI.outline;
    ctx.stroke();

    // Inner tail fill
    ctx.fillStyle = '#f4f7fb';
    ctx.beginPath();
    ctx.moveTo(rx + 21 * unit, ry + bh - 4 * unit);
    ctx.lineTo(rx - 3 * unit, ry + bh + 12 * unit);
    ctx.lineTo(rx + 38 * unit, ry + bh - 4 * unit);
    ctx.closePath();
    ctx.fill();

    // Text
    ctx.fillStyle = '#1e1633';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(text, rx + padX, ry + bh * 0.52);

    ctx.restore();
  }

  /* -----------------------------------------------------------------------
     6. REACH OUT & GRAB USER HAND
     ----------------------------------------------------------------------- */
  function drawReachAndGrab(ctx, w, h, reachT, grabT, pullT, unit) {
    if (reachT <= 0.005) return;

    var startX = w * 0.25;
    var startY = h * 0.60;
    var meetX = w * 0.56;
    var meetY = h * 0.66;

    // During pull-in, both hands sweep toward center/off bottom edge
    var targetX = lerp(meetX, w * 0.50, pullT);
    var targetY = lerp(meetY, h * 0.85, pullT);

    // --- User's first-person hand rising from bottom-right ---
    var userStartX = w * 0.86;
    var userStartY = h * 1.12;
    var userX = lerp(userStartX, targetX + 18 * unit, easeOutCubic(reachT));
    var userY = lerp(userStartY, targetY + 18 * unit, easeOutCubic(reachT));

    ctx.save();
    // Forearm
    ctx.strokeStyle = '#1c1824';
    ctx.lineWidth = 44 * unit * (1 + pullT * 0.8);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(w * 0.98, h * 1.2);
    ctx.lineTo(userX, userY);
    ctx.stroke();

    // Stylized warm hand silhouette
    ctx.translate(userX, userY);
    ctx.rotate(-0.55 - grabT * 0.12);
    ctx.scale(unit * (1 + pullT * 0.8), unit * (1 + pullT * 0.8));
    ctx.fillStyle = '#e8c4a6';
    createRoundedPath(ctx, -26, -24, 52, 48, 16);
    ctx.fill();
    ctx.strokeStyle = '#3b2820';
    ctx.lineWidth = 3;
    ctx.stroke();
    // Fingers
    for (var f = 0; f < 4; f++) {
      var fx = -20 + f * 12;
      var fh = grabT > 0.35 ? 18 : 28;
      ctx.fillStyle = '#e8c4a6';
      createRoundedPath(ctx, fx, -24 - fh * 0.65, 10, fh, 5);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();

    // --- Ri's white-gloved pixel hand reaching out from screen ---
    var riHandX = lerp(startX, targetX - 8 * unit, easeOutCubic(reachT));
    var riHandY = lerp(startY, targetY - 6 * unit, easeOutCubic(reachT));
    var armScale = lerp(0.55, 1.35, easeOutCubic(reachT)) * (1 + pullT * 0.9);

    ctx.save();
    // Shadow behind Ri's reaching arm
    ctx.strokeStyle = 'rgba(8, 5, 18, 0.35)';
    ctx.lineWidth = 38 * unit * armScale;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(startX - 40 * unit, startY + 26 * unit);
    ctx.lineTo(riHandX + 12 * unit, riHandY + 18 * unit);
    ctx.stroke();

    // Tuxedo sleeve
    ctx.strokeStyle = RI.suit;
    ctx.lineWidth = 36 * unit * armScale;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(startX - 40 * unit, startY + 16 * unit);
    ctx.lineTo(riHandX, riHandY);
    ctx.stroke();

    // White cuff
    var angle = Math.atan2(riHandY - (startY + 16 * unit), riHandX - (startX - 40 * unit));
    ctx.translate(riHandX, riHandY);
    ctx.rotate(angle);
    ctx.scale(unit * armScale, unit * armScale);

    ctx.fillStyle = RI.white;
    ctx.fillRect(-18, -17, 16, 34);
    ctx.strokeStyle = RI.outline;
    ctx.lineWidth = 2.5;
    ctx.strokeRect(-18, -17, 16, 34);

    // Gloved palm
    ctx.fillStyle = RI.white;
    createRoundedPath(ctx, -4, -22, 34, 44, 10);
    ctx.fill();
    ctx.stroke();

    // Fingers (curl when clasping user's hand)
    var curl = grabT > 0.3 ? 0.6 : 1;
    for (var rf = 0; rf < 3; rf++) {
      createRoundedPath(ctx, 22, -18 + rf * 13, 18 * curl + 6, 10, 4);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();

    // Spark burst on hand clasp!
    if (grabT > 0.02 && grabT < 0.98) {
      var bt = clamp01((grabT - 0.02) / 0.85);
      var fade = 1 - bt;
      ctx.save();
      ctx.translate(targetX + 6 * unit, targetY + 4 * unit);
      // Expanding ring
      ctx.strokeStyle = 'rgba(125, 211, 252, ' + (fade * 0.85).toFixed(3) + ')';
      ctx.lineWidth = Math.max(2, 5 * unit * fade);
      ctx.beginPath();
      ctx.arc(0, 0, (24 + bt * 115) * unit, 0, Math.PI * 2);
      ctx.stroke();

      // Pixel sparks
      for (var k = 0; k < SPARKS.length; k++) {
        var sp = SPARKS[k];
        var sx = sp.dx * sp.speed * bt * unit;
        var sy = sp.dy * sp.speed * bt * unit;
        ctx.globalAlpha = fade;
        ctx.fillStyle = sp.color;
        ctx.fillRect(sx, sy, sp.size * unit, sp.size * unit);
      }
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

    var skipBtn = document.createElement('button');
    skipBtn.type = 'button';
    skipBtn.className = 'ri-intro-skip';
    skipBtn.textContent = 'Skip intro [Esc]';
    skipBtn.setAttribute('aria-label', 'Skip welcome animation');
    overlay.appendChild(skipBtn);

    document.body.appendChild(overlay);

    var ctx = canvas.getContext('2d');
    var rafId = 0;
    var finished = false;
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

    function finish() {
      if (finished) return;
      finished = true;
      if (rafId) root.cancelAnimationFrame(rafId);
      root.removeEventListener('resize', resize);
      document.removeEventListener('keydown', onKeyDown);
      skipBtn.removeEventListener('click', onSkip);
      overlay.classList.add('is-fading-out');
      root.setTimeout(function () {
        if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
        if (activeCleanup === finish) activeCleanup = null;
        if (onDone) onDone();
      }, 480);
    }

    function onSkip(e) {
      e.preventDefault();
      finish();
    }

    function onKeyDown(e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        finish();
      }
    }

    skipBtn.addEventListener('click', onSkip);
    document.addEventListener('keydown', onKeyDown);
    root.addEventListener('resize', resize);
    resize();
    activeCleanup = finish;

    function render(now) {
      if (finished) return;
      var elapsed = now - startTime;
      var t = elapsed / 1000;
      var unit = Math.min(vw / 1280, vh / 720);
      var isPortrait = vh > vw;

      /* Timeline phases (seconds):
         0.0 - 2.0: Sitting & typing in the blue-lit room
         2.0 - 4.4: Welcome chat bubble pops in top-right of Ri
         4.4 - 6.6: Camera rotates smoothly to reveal the monitor screen
         6.6 - 8.4: Ri reaches out and grabs the user's hand
         8.4 - 10.1: Pulled into the monitor screen (zoom warp)
         10.1 - 10.4: Soft cyan/white flash fade-out into apps/index.html
      */
      var fadeIn = smoothstep(0.0, 0.55, t);
      var rotP = easeInOutCubic(smoothstep(4.4, 6.5, t));
      var reachP = smoothstep(6.6, 7.5, t);
      var grabP = smoothstep(7.45, 8.35, t);
      var pullP = easeInQuart(smoothstep(8.25, 10.1, t));
      var flashP = smoothstep(9.75, 10.2, t);
      var glowPulse = 0.5 + 0.5 * Math.sin(t * 4.2);

      // Gentle camera push-in during typing + micro-bounce on hand clasp
      var baseZoom = lerp(1.0, 1.07, smoothstep(0.0, 4.4, t));
      var claspBounce = grabP > 0.05 && grabP < 0.45 ? Math.sin(((grabP - 0.05) / 0.4) * Math.PI) * 5 * unit : 0;

      ctx.clearRect(0, 0, vw, vh);
      ctx.save();
      ctx.translate(vw * 0.5, vh * 0.5 + claspBounce);
      ctx.scale(baseZoom, baseZoom);
      ctx.translate(-vw * 0.5, -vh * 0.5);

      // 1. Room background with parallax orbit shift
      drawRoom(ctx, vw, vh, rotP, glowPulse, t);

      // 2. Monitor swinging into view as the camera rotates
      var monBaseW = isPortrait ? vw * 0.72 : Math.min(vw * 0.54, vh * 0.78 * 1.48);
      var monBaseH = monBaseW / 1.48;
      var monTargetX = isPortrait ? vw * 0.52 : vw * 0.57;
      var monTargetY = isPortrait ? vh * 0.44 : vh * 0.47;

      var monX = lerp(vw * 1.18, monTargetX, rotP);
      var monY = lerp(vh * 0.54, monTargetY, rotP);
      var monScaleX = lerp(0.18, 1.0, rotP);
      var monZoom = lerp(1.0, Math.max(vw / monBaseW, vh / monBaseH) * 1.28, pullP);

      // Smoothly pull monitor center to viewport center during dive-in
      var finalMonX = lerp(monX, vw * 0.5, pullP);
      var finalMonY = lerp(monY, vh * 0.5, pullP);

      // 3. Mascot Ri (moves smoothly to left-side over-the-shoulder during rotation)
      var riTargetX = isPortrait ? vw * 0.24 : vw * 0.24;
      var riTargetY = isPortrait ? vh * 0.62 : vh * 0.62;
      var riX = lerp(vw * 0.50, riTargetX, rotP) - pullP * vw * 0.35;
      var riY = lerp(isPortrait ? vh * 0.58 : vh * 0.63, riTargetY, rotP) + pullP * vh * 0.14;
      var riScale = unit * lerp(isPortrait ? 1.55 : 1.38, isPortrait ? 1.15 : 1.12, rotP);

      var isTyping = t < 4.3;
      var speaking = (t >= 2.0 && t < 4.25) || (t >= 6.95 && t < 8.15);
      var blink = (t % 3.4) > 3.24 && (t % 3.4) < 3.38;
      var lookX = rotP > 0.35 && reachP < 0.15 ? 0.8 : (t > 1.8 && t < 4.5 ? 0 : Math.sin(t * 1.7) * 0.35);
      var lookY = isTyping && t < 1.85 ? 0.45 : (rotP > 0.35 && reachP < 0.15 ? -0.1 : -0.05);
      var bobY = isTyping ? Math.sin(t * 6.5) * 2.5 * unit : Math.sin(t * 2.2) * 3 * unit;

      // Draw Ri behind monitor edge only slightly? Actually over-the-shoulder puts Ri in foreground left
      if (rotP < 0.99) {
        // Draw subtle foreground desk edge during shots 1-2
        drawForegroundDesk(ctx, vw, vh, 1 - smoothstep(4.2, 5.4, t), glowPulse);
      }

      // Draw the monitor behind Ri during rotation, expanding to cover viewport during pull-in
      if (rotP > 0.02) {
        ctx.save();
        ctx.translate(finalMonX, finalMonY);
        ctx.scale(monScaleX * monZoom, monZoom);

        var mw = monBaseW;
        var mh = monBaseH;
        var bezel = Math.max(8, mw * 0.028);

        // Monitor stand (fades as we dive into the glass)
        if (pullP < 0.45) {
          ctx.globalAlpha = 1 - smoothstep(0.05, 0.45, pullP);
          ctx.fillStyle = '#0d141f';
          ctx.fillRect(-mw * 0.06, mh * 0.5 + bezel, mw * 0.12, mh * 0.18);
          ctx.fillRect(-mw * 0.2, mh * 0.66 + bezel, mw * 0.4, mh * 0.05);
          ctx.globalAlpha = 1;
        }

        // Glow behind monitor
        if (pullP < 0.7) {
          var mg = ctx.createRadialGradient(0, 0, mw * 0.2, 0, 0, mw * 0.78);
          mg.addColorStop(0, 'rgba(95, 195, 255, 0.42)');
          mg.addColorStop(1, 'rgba(20, 60, 120, 0)');
          ctx.fillStyle = mg;
          ctx.fillRect(-mw * 0.9, -mh * 0.9, mw * 1.8, mh * 1.8);
        }

        // Outer monitor bezel
        ctx.fillStyle = '#0b0e16';
        createRoundedPath(ctx, -mw * 0.5 - bezel, -mh * 0.5 - bezel, mw + bezel * 2, mh + bezel * 2, bezel * 0.7);
        ctx.fill();
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = Math.max(1.5, bezel * 0.16);
        ctx.stroke();

        // Emulated carn.si/apps website inside the monitor
        drawEmulatedWebsite(ctx, -mw * 0.5, -mh * 0.5, mw, mh, t);
        ctx.restore();
      }

      // Draw Ri
      drawRiAvatar(ctx, riX, riY, riScale, {
        bobY: bobY,
        lookX: lookX,
        lookY: lookY,
        blink: blink,
        speaking: speaking,
        speakPhase: t,
        typingPhase: t,
        glowPulse: glowPulse,
        sideTurn: rotP * (1 - reachP * 0.85),
        showTypingHands: t < 4.5
      });

      // 4. Welcome speech bubble (top-right of Ri's avatar)
      if (t >= 1.9 && t < 4.75) {
        var popIn = easeOutBack(smoothstep(1.9, 2.25, t));
        var popOut = 1 - smoothstep(4.35, 4.7, t);
        var fullMsg = t < 3.25 ? 'Hey! Welcome to carn.si!' : 'Let me show you around!';
        var msgStart = t < 3.25 ? 2.0 : 3.25;
        var chars = Math.max(1, Math.floor(((t - msgStart) / 0.85) * fullMsg.length));
        var shownMsg = fullMsg.slice(0, Math.min(fullMsg.length, chars));
        var bx = Math.min(vw * 0.62, riX + 68 * riScale);
        var by = riY - 42 * riScale;
        drawSpeechBubble(ctx, bx, by, shownMsg, popIn * popOut, unit);
      } else if (t >= 6.95 && t < 8.4) {
        var popIn2 = easeOutBack(smoothstep(6.95, 7.2, t));
        var popOut2 = 1 - smoothstep(8.1, 8.38, t);
        drawSpeechBubble(ctx, riX + 66 * riScale, riY - 44 * riScale, 'Come on in!', popIn2 * popOut2, unit);
      }

      // 5. Ri reaches out & grabs the user's hand
      drawReachAndGrab(ctx, vw, vh, reachP, grabP, pullP, unit);

      // 6. Radial speedlines while being pulled into the monitor
      if (pullP > 0.08) {
        var speedAlpha = smoothstep(0.08, 0.45, pullP) * (1 - flashP * 0.6);
        ctx.save();
        ctx.translate(vw * 0.5, vh * 0.5);
        for (var sl = 0; sl < 22; sl++) {
          var a = (sl / 22) * Math.PI * 2 + t * 0.6;
          var r0 = Math.max(vw, vh) * lerp(0.55, 0.14, pullP);
          var r1 = Math.max(vw, vh) * 0.9;
          ctx.strokeStyle = sl % 2 === 0
            ? 'rgba(125, 211, 252, ' + (speedAlpha * 0.42).toFixed(3) + ')'
            : 'rgba(138, 92, 196, ' + (speedAlpha * 0.48).toFixed(3) + ')';
          ctx.lineWidth = Math.max(2, (sl % 3 + 1) * 2.2 * unit);
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
          ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
          ctx.stroke();
        }
        ctx.restore();
      }

      ctx.restore(); // end base camera zoom

      // Initial fade-in from black
      if (fadeIn < 1) {
        ctx.fillStyle = 'rgba(4, 11, 20, ' + (1 - fadeIn).toFixed(3) + ')';
        ctx.fillRect(0, 0, vw, vh);
      }

      // Final screen-glass flash into apps/index.html
      if (flashP > 0.005) {
        ctx.fillStyle = 'rgba(215, 240, 255, ' + (flashP * 0.92).toFixed(3) + ')';
        ctx.fillRect(0, 0, vw, vh);
      }

      if (elapsed >= TOTAL_DURATION_MS) {
        finish();
        return;
      }

      rafId = root.requestAnimationFrame(render);
    }

    rafId = root.requestAnimationFrame(render);
    return finish;
  }

  /* Public API for testing / manual replay */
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

  /* Auto-launch once if transitioned from start-up/ (desktop) or root/ (mobile) */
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
