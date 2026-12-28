/* ==========================================================================
   apps/system/mascot/ri-dogs.js
   Two non-interactable pixelated companion dogs that roam in the background
   alongside Ri:
     - "black": Mini black labradoodle with a straight, sleek coat.
     - "golden": Mini golden doodle that is a little chunky around the middle.
   They follow Ri, randomly interact with him (hop, sniff, sit, wag, zoomie,
   bark), and bark up at him from below whenever he is climbing.
   No external image assets (CSP-safe) and no hitboxes / pointer events.
   ========================================================================== */
(function (root) {
  'use strict';

  var WIDTH = 18;
  var HEIGHT = 14;

  var PALETTES = Object.freeze({
    black: Object.freeze({
      '.': null,
      'o': '#0a0a0f', // outline / nose
      'b': '#1e1e28', // straight black coat
      'h': '#3f3f54', // coat sheen
      'd': '#13131b', // floppy ear / shade
      's': '#6f6f7e', // grey coat specks
      'e': '#f0f0f8', // eye glint
      'p': '#e07a8a'  // tongue
    }),
    golden: Object.freeze({
      '.': null,
      'o': '#5c3c18', // warm outline
      'b': '#cf994e', // golden coat
      'h': '#ecc686', // fluffy highlight
      'd': '#a87434', // shade / floppy ear
      'e': '#24160b', // button eye
      'n': '#2a1b12', // nose
      'p': '#e07a8a', // tongue
      'c': '#cf994e'  // golden coat (no red collar)
    })
  });

  /* ---- Mini black labradoodle (straight coat, grey specks, no collar, 18x14) ---- */
  var BLACK_FRAMES = Object.freeze({
    idle: [
      [
        '..................',
        '..................',
        '...........oooo...',
        '..........ohsbbo..',
        '..........obhbeoo.',
        '..........odbbbboo',
        '.oo.......osbbbo..',
        '.obo...ooobhbbbo..',
        '..oobooobbsbbbb...',
        '...obhhshhhhbsbo..',
        '...obbsbbbbbbbbo..',
        '...ob.bo...ob.bo..',
        '...oo.oo...oo.oo..',
        '..................'
      ],
      [
        '..................',
        '..................',
        '...........oooo...',
        '..........ohsbbo..',
        '..........obhbeoo.',
        '..oo......odbbbboo',
        '.oho......osbbbo..',
        '..oob..ooobhbbbo..',
        '...obooobbsbbbb...',
        '...obhhshhhhbsbo..',
        '...obbsbbbbbbbbo..',
        '...ob.bo...ob.bo..',
        '...oo.oo...oo.oo..',
        '..................'
      ]
    ],
    walk: [
      [
        '..................',
        '..................',
        '...........oooo...',
        '..........ohsbbo..',
        '..........obhbeoo.',
        '.oo.......odbbbboo',
        '.oho......osbbbo..',
        '..oob..ooobhbbbo..',
        '...obooobbsbbbb...',
        '...obhhshhhhbsbo..',
        '...obbsbbbbbbbbo..',
        '..ob.bo.....ob.bo.',
        '..oo.oo.....oo.oo.',
        '..................'
      ],
      [
        '..................',
        '..................',
        '...........oooo...',
        '..........ohsbbo..',
        '..........obhbeoo.',
        '..........odbbbboo',
        '.oo.......osbbbo..',
        '.obo...ooobhbbbo..',
        '..oobooobbsbbbb...',
        '...obhhshhhhbsbo..',
        '...obbsbbbbbbbbo..',
        '....ob.bo.ob.bo...',
        '....oo.oo.oo.oo...',
        '..................'
      ]
    ],
    bark: [
      [
        '..................',
        '...........oooo...',
        '..........ohsbbo..',
        '..........obhbeoo.',
        '..........odbbpboo',
        '..oo......osbbpp..',
        '.oho...ooobhbbbo..',
        '..oobooobbsbbbb...',
        '...obhhshhhhbsbo..',
        '...obbsbbbbbbbbo..',
        '...ob.bo...ob.bo..',
        '...oo.oo...oo.oo..',
        '..................',
        '..................'
      ],
      [
        '..................',
        '...........oooo...',
        '..........ohsbbo..',
        '..........obhbeoo.',
        '.oo.......odbbpboo',
        '.oho......osbbbo..',
        '..oob..ooobhbbbo..',
        '...obooobbsbbbb...',
        '...obhhshhhhbsbo..',
        '...obbsbbbbbbbbo..',
        '...ob.bo...ob.bo..',
        '...oo.oo...oo.oo..',
        '..................',
        '..................'
      ]
    ],
    sit: [
      [
        '..................',
        '..................',
        '..........oooo....',
        '.........ohsbbo...',
        '.........obhbeoo..',
        '.........odbbbboo.',
        '.........osbbbo...',
        '........obhbbbo...',
        '.......obbsbbbo...',
        '...oo.obhhshhbo...',
        '..ohoobbbbsbbbo...',
        '...oobbbbboobbo...',
        '...oooooooo.ooo...',
        '..................'
      ],
      [
        '..................',
        '..................',
        '..........oooo....',
        '.........ohsbbo...',
        '.........obhbeoo..',
        '.........odbbbboo.',
        '.........osbbbo...',
        '........obhbbbo...',
        '..oo...obbsbbbo...',
        '..oho.obhhshhbo...',
        '...ooobbbbsbbbo...',
        '...oobbbbboobbo...',
        '...oooooooo.ooo...',
        '..................'
      ]
    ],
    sniff: [
      [
        '..................',
        '..................',
        '..................',
        '..................',
        '..................',
        '.oo.......oooo....',
        '.obo...ooohsbbo...',
        '..oobooobhbbbeoo..',
        '...obshbbodbbbboo.',
        '...obbbbsosbbbo...',
        '...ob.bo...ob.bo..',
        '...oo.oo...oo.oo..',
        '..................',
        '..................'
      ]
    ]
  });

  /* ---- Mini golden doodle (chunky midsection, fluffy coat, 18x14) ---- */
  var GOLDEN_FRAMES = Object.freeze({
    idle: [
      [
        '..................',
        '..................',
        '..........ooooo...',
        '.........ohhbhhbo.',
        '.........odhhbeno.',
        '.oo......odbbbbno.',
        'oho..oooobhbbbbo..',
        '.o.oobhhhhhhhhbo..',
        '..obbbccccccbbbo..',
        '..obhhbbbbbhbbbo..',
        '..obbbbbbbbbbbbo..',
        '...odbbodddobbo...',
        '...ooo..oo..ooo...',
        '..................'
      ],
      [
        '..................',
        '..................',
        '..........ooooo...',
        '.........ohhbhhbo.',
        '.oo......odhhbeno.',
        'oho......odbbbbno.',
        '.o...oooobhbbbbo..',
        '..ooobhhhhhhhhbo..',
        '..obbbccccccbbbo..',
        '..obhhbbbbbhbbbo..',
        '..obbbbbbbbbbbbo..',
        '...odbbodddobbo...',
        '...ooo..oo..ooo...',
        '..................'
      ]
    ],
    walk: [
      [
        '..................',
        '..................',
        '..........ooooo...',
        '.........ohhbhhbo.',
        '.oo......odhhbeno.',
        'oho......odbbbbno.',
        '.o...oooobhbbbbo..',
        '..ooobhhhhhhhhbo..',
        '..obbbccccccbbbo..',
        '..obhhbbbbbhbbbo..',
        '..obbbbbbbbbbbbo..',
        '..obbbodddobbbbo..',
        '..ooo..oo...ooo...',
        '..................'
      ],
      [
        '..................',
        '..................',
        '..........ooooo...',
        '.........ohhbhhbo.',
        '.........odhhbeno.',
        '.oo......odbbbbno.',
        'oho..oooobhbbbbo..',
        '.o.oobhhhhhhhhbo..',
        '..obbbccccccbbbo..',
        '..obhhbbbbbhbbbo..',
        '..obbbbbbbbbbbbo..',
        '....odbbddobbo....',
        '....ooo.oo.ooo....',
        '..................'
      ]
    ],
    bark: [
      [
        '..................',
        '..........ooooo...',
        '.........ohhbhhbo.',
        '.........odhhbeno.',
        '.........odbbppno.',
        '.oo......odbbpp...',
        'oho..oooobhbbbbo..',
        '.o.oobhhhhhhhhbo..',
        '..obbbccccccbbbo..',
        '..obhhbbbbbhbbbo..',
        '..obbbbbbbbbbbbo..',
        '...odbbodddobbo...',
        '...ooo..oo..ooo...',
        '..................'
      ],
      [
        '..................',
        '..........ooooo...',
        '.........ohhbhhbo.',
        '.........odhhbeno.',
        '.oo......odbbpno..',
        'oho......odbbbbno.',
        '.o...oooobhbbbbo..',
        '..ooobhhhhhhhhbo..',
        '..obbbccccccbbbo..',
        '..obhhbbbbbhbbbo..',
        '..obbbbbbbbbbbbo..',
        '...odbbodddobbo...',
        '...ooo..oo..ooo...',
        '..................'
      ]
    ],
    sit: [
      [
        '..................',
        '..................',
        '.........ooooo....',
        '........ohhbhhbo..',
        '........odhhbeno..',
        '........odbbbbno..',
        '........ohbbbbo...',
        '.......obccccbo...',
        '..oo..obhhhhhhbo..',
        '.oho.obbbbbbbbbo..',
        '..ooobhhbbbbbbbo..',
        '..ooodbbbbbbobbo..',
        '...ooooooooo.ooo..',
        '..................'
      ],
      [
        '..................',
        '..................',
        '.........ooooo....',
        '........ohhbhhbo..',
        '........odhhbeno..',
        '........odbbbbno..',
        '........ohbbbbo...',
        '..oo...obccccbo...',
        '.oho..obhhhhhhbo..',
        '..oo.obbbbbbbbbo..',
        '..ooobhhbbbbbbbo..',
        '...oodbbbbbbobbo..',
        '...ooooooooo.ooo..',
        '..................'
      ]
    ],
    sniff: [
      [
        '..................',
        '..................',
        '..................',
        '..................',
        '..................',
        '.oo......ooooo....',
        'oho..oooohhbhhbo..',
        '.o.oobhhodhhbeno..',
        '..obbbbbodbbbbno..',
        '..obhhbbbhbbbbbo..',
        '..obbbbbbbbbbbbo..',
        '...odbbodddobbo...',
        '...ooo..oo..ooo...',
        '..................'
      ]
    ]
  });

  var SPRITES = Object.freeze({
    black: BLACK_FRAMES,
    golden: GOLDEN_FRAMES
  });

  var SIZE_MULT = Object.freeze({
    black: 1,
    golden: 1.2
  });
  var GOLDEN_JUMP_CATCH_CHANCE = 0.25;
  var JUMP_GRAVITY = 980;
  var INTERACTIONS = ['hop', 'bark', 'sniff', 'sit', 'zoomie'];

  function getDogScale(dog, baseScale) {
    var s = Math.max(1, Math.round(baseScale || 3));
    var frac = typeof dog.scaleFrac === 'number' ? dog.scaleFrac : 1;
    return s * (SIZE_MULT[dog.id] || 1) * frac;
  }

  function makeDog(id, preferredSide, offsetDist, speed, firstCooldown) {
    return {
      id: id,
      x: 0,
      y: 0,
      facingLeft: preferredSide < 0,
      _lastFacingLeft: preferredSide < 0,
      _turnCooldownFrames: 0,
      _lastFrame: null,
      _frameCooldown: 0,
      preferredSide: preferredSide,
      offsetDist: offsetDist,
      baseSpeed: speed,
      action: 'follow', // 'follow' | 'hop' | 'bark' | 'sniff' | 'sit' | 'zoomie'
      actionTimer: 0,
      cooldown: firstCooldown,
      barkTimer: 0,
      barkCooldown: 0.4 + Math.random() * 0.9,
      zoomieDir: preferredSide,
      animPhase: Math.random() * 6,
      hopY: 0,
      scaleFrac: 1,
      drop: null,
      roamTargetX: null,
      npcState: null, // null | 'approach' | 'sniff' | 'sit'
      npcTimer: 0,
      npcCooldown: 10 + Math.random() * 10,
      initialized: false
    };
  }

  var TOY_COLORS = [
    { base: '#d9e036', hi: '#f7ff9c', sh: '#8f9619' }, // tennis ball
    { base: '#e04f5f', hi: '#ff96a1', sh: '#942433' }, // red ball
    { base: '#4ea8de', hi: '#a3dafc', sh: '#26618a' }  // blue ball
  ];

  function createState() {
    return {
      dogs: [
        makeDog('black', -1, 56, 78, 3.2),
        makeDog('golden', 1, 68, 54, 5.4)
      ],
      fetch: null,
      fetchCooldown: 28 + Math.random() * 28,
      play: null,
      playCooldown: 10 + Math.random() * 12
    };
  }

  function startPlaySession(state, ri, rng) {
    if (!state || !state.dogs || state.dogs.length < 2 || !ri) return false;
    var r = typeof rng === 'function' ? rng : Math.random;
    var kind = r() < 0.55 ? 'roughhouse' : 'playChase';
    var d0 = state.dogs[0];
    var d1 = state.dogs[1];
    var vw = ri.vw || 1024;
    var meetX = Math.max(80, Math.min(vw - 80, (d0.x + d1.x) / 2));
    state.play = {
      active: true,
      kind: kind,
      phase: kind === 'roughhouse' ? 'meet' : 'chase',
      timer: kind === 'roughhouse' ? 3.4 + r() * 1.4 : 3.8 + r() * 1.5,
      swapTimer: 1.6 + r() * 0.6,
      meetX: meetX,
      chaserIdx: r() < 0.5 ? 0 : 1,
      dir: r() < 0.5 ? -1 : 1,
      tusslePhase: 0
    };
    return true;
  }

  function stepPlay(state, ri, dt, rng) {
    var pl = state.play;
    if (!pl || state.dogs.length < 2) return false;
    var baseScale = Math.max(1, Math.round(ri.scale || 3));
    var vw = ri.vw || 1024;
    var d0 = state.dogs[0];
    var d1 = state.dogs[1];
    var s0 = getDogScale(d0, baseScale);
    var s1 = getDogScale(d1, baseScale);
    var w0 = WIDTH * s0;
    var w1 = WIDTH * s1;
    var y0 = getDogY(ri.floorY || 0, baseScale, s0, 32);
    var y1 = getDogY(ri.floorY || 0, baseScale, s1, 32);

    if (pl.kind === 'roughhouse') {
      if (pl.phase === 'meet') {
        var t0 = Math.max(8, Math.min(vw - w0 - 8, pl.meetX - w0 + 4));
        var t1 = Math.max(8, Math.min(vw - w1 - 8, pl.meetX - 4));
        var m0 = d0.baseSpeed * 1.65;
        var m1 = d1.baseSpeed * 1.65;
        var ok0 = Math.abs(t0 - d0.x) <= m0 * dt + 2;
        var ok1 = Math.abs(t1 - d1.x) <= m1 * dt + 2;
        d0.x = ok0 ? t0 : d0.x + (t0 > d0.x ? 1 : -1) * m0 * dt;
        d1.x = ok1 ? t1 : d1.x + (t1 > d1.x ? 1 : -1) * m1 * dt;
        d0.facingLeft = d0.x > t0;
        d1.facingLeft = d1.x > t1;
        d0.y = y0;
        d1.y = y1;
        d0.action = 'zoomie';
        d1.action = 'zoomie';
        d0.hopY = Math.abs(Math.sin(d0.animPhase * 15)) * -4;
        d1.hopY = Math.abs(Math.sin(d1.animPhase * 15)) * -4;
        if (ok0 && ok1) pl.phase = 'tussle';
        return true;
      }

      // Playful wrestling / hopping / barking at each other
      pl.timer -= dt;
      pl.tusslePhase += dt;
      var sway = Math.sin(pl.tusslePhase * 7.5) * 16;
      var swapSide = Math.sin(pl.tusslePhase * 2.1) > 0 ? 1 : -1;
      d0.x = Math.max(8, Math.min(vw - w0 - 8, pl.meetX + swapSide * (-20 + sway) - w0 / 2));
      d1.x = Math.max(8, Math.min(vw - w1 - 8, pl.meetX + swapSide * (20 - sway) - w1 / 2));
      d0.facingLeft = d0.x + w0 / 2 > d1.x + w1 / 2;
      d1.facingLeft = !d0.facingLeft;
      d0.y = y0;
      d1.y = y1;
      d0.hopY = Math.abs(Math.sin(pl.tusslePhase * 13)) * -9;
      d1.hopY = Math.abs(Math.sin(pl.tusslePhase * 13 + 1.4)) * -9;
      d0.action = Math.floor(pl.tusslePhase * 2) % 2 === 0 ? 'bark' : 'zoomie';
      d1.action = Math.floor(pl.tusslePhase * 2) % 2 === 0 ? 'zoomie' : 'bark';
      if (d0.barkTimer <= 0 && d1.barkTimer <= 0 && rng() < dt * 1.4) {
        triggerBark(rng() < 0.5 ? d0 : d1, 0.45);
      }
    } else {
      // Tag / chase back and forth
      pl.timer -= dt;
      pl.swapTimer -= dt;
      var runner = state.dogs[1 - pl.chaserIdx];
      var chaser = state.dogs[pl.chaserIdx];
      var rs = getDogScale(runner, baseScale);
      var cs = getDogScale(chaser, baseScale);
      var rw = WIDTH * rs;
      var cw = WIDTH * cs;
      var rSpeed = runner.baseSpeed * 1.85;
      var cSpeed = chaser.baseSpeed * 1.75;

      runner.x += pl.dir * rSpeed * dt;
      if (runner.x <= 12) { runner.x = 12; pl.dir = 1; }
      else if (runner.x >= vw - rw - 12) { runner.x = vw - rw - 12; pl.dir = -1; }
      runner.facingLeft = pl.dir < 0;
      runner.y = getDogY(ri.floorY || 0, baseScale, rs, 32);
      runner.action = 'zoomie';
      runner.hopY = Math.abs(Math.sin(runner.animPhase * 16)) * -4;

      var cTarget = Math.max(8, Math.min(vw - cw - 8, runner.x - pl.dir * 38));
      var cDx = cTarget - chaser.x;
      if (Math.abs(cDx) > cSpeed * dt + 2) {
        chaser.x += (cDx > 0 ? 1 : -1) * cSpeed * dt;
        chaser.facingLeft = cDx < 0;
      } else {
        chaser.x = cTarget;
        chaser.facingLeft = pl.dir < 0;
      }
      chaser.y = getDogY(ri.floorY || 0, baseScale, cs, 32);
      chaser.action = 'zoomie';
      chaser.hopY = Math.abs(Math.sin(chaser.animPhase * 16 + 0.8)) * -5;

      if (pl.swapTimer <= 0) {
        pl.swapTimer = 1.6 + rng() * 0.6;
        pl.chaserIdx = 1 - pl.chaserIdx;
        pl.dir = -pl.dir;
        triggerBark(state.dogs[pl.chaserIdx], 0.45);
      }
    }

    if (pl.timer <= 0) {
      state.play = null;
      state.playCooldown = 16 + rng() * 14;
      d0.action = 'follow';
      d1.action = 'follow';
      d0.hopY = 0;
      d1.hopY = 0;
      var riCenterX = ri.x + (ri.sw || 72) / 2;
      d0.roamTargetX = pickFloorTarget(d0, riCenterX, w0, vw, rng);
      d1.roamTargetX = pickFloorTarget(d1, riCenterX, w1, vw, rng);
    }
    return true;
  }

  function pickThrowDir(ri, rng) {
    var riCenterX = ri.x + (ri.sw || 72) / 2;
    var vw = ri.vw || 1024;
    var leftRoom = riCenterX - 60;
    var rightRoom = vw - riCenterX - 60;
    if (leftRoom < 140) return 1;
    if (rightRoom < 140) return -1;
    return rng() < 0.5 ? -1 : 1;
  }

  function startFetchSession(state, ri, rng) {
    if (!state || !ri) return false;
    var r = typeof rng === 'function' ? rng : Math.random;
    var throws = 2 + Math.floor(r() * 3); // 2 to 4 tosses in a row
    var toyColor = TOY_COLORS[Math.floor(r() * TOY_COLORS.length)];
    var throwDir = pickThrowDir(ri, r);
    state.fetch = {
      active: true,
      phase: 'windup',
      throwsLeft: throws,
      phaseTimer: 0.5,
      throwDir: throwDir,
      toyColor: toyColor,
      toyX: ri.x + (ri.sw || 72) / 2,
      toyY: (ri.floorY || 0) + 40,
      toyVx: 0,
      toyVy: 0,
      toyBounces: 0,
      catcherId: null,
      goldenJumpCatch: false,
      goldenJumpState: null,
      goldenJumpVy: 0,
      goldenMidAirCaught: false
    };
    return true;
  }

  function cancelFetch(state) {
    if (!state) return;
    state.fetch = null;
  }

  function getFetchRiHint(state) {
    if (!state || !state.fetch) return null;
    var f = state.fetch;
    return {
      active: true,
      phase: f.phase,
      toyX: f.toyX,
      facingLeft: f.throwDir < 0
    };
  }

  function triggerBark(dog, duration) {
    dog.barkTimer = duration || 0.72;
    dog.barkCooldown = 0.85 + Math.random() * 0.95;
  }

  function getDogY(riFloorY, baseScale, dogScale, riHeight) {
    var riH = (riHeight || 32) * baseScale;
    return riFloorY + (riH - HEIGHT * dogScale);
  }

  function startEntryDrop(state, drops, baseScale) {
    if (!state || !state.dogs || !Array.isArray(drops)) return;
    var startFrac = 1 / Math.max(1, Math.round(baseScale || 3));
    for (var i = 0; i < state.dogs.length; i++) {
      var dog = state.dogs[i];
      var match = null;
      for (var j = 0; j < drops.length; j++) {
        if (drops[j] && drops[j].id === dog.id) { match = drops[j]; break; }
      }
      if (!match) continue;
      dog.x = Number(match.x) || 0;
      dog.y = Number(match.y) || 0;
      dog.facingLeft = Boolean(match.facingLeft);
      dog.hopY = 0;
      dog.scaleFrac = startFrac;
      dog.action = 'zoomie';
      dog.drop = {
        vx: dog.id === 'black' ? -40 : 40,
        vy: -135 - i * 25,
        bounces: 0,
        elapsed: 0
      };
      dog.initialized = true;
    }
  }

  function pickFloorTarget(dog, riCenterX, dogW, vw, rng) {
    var minX = 8;
    var maxX = Math.max(minX, vw - dogW - 8);
    // ~60% explore freely across the desktop floor; ~40% swing by Ri to hang out
    if (rng() < 0.6) {
      return Math.round(minX + rng() * (maxX - minX));
    }
    var nearRi = riCenterX + dog.preferredSide * (dog.offsetDist + rng() * 34) - dogW / 2;
    return Math.max(minX, Math.min(maxX, Math.round(nearRi)));
  }

  function stepFetch(state, ri, dt, rng) {
    var f = state.fetch;
    if (!f) return false;
    var baseScale = Math.max(1, Math.round(ri.scale || 3));
    var vw = ri.vw || 1024;
    var riCenterX = ri.x + (ri.sw || 72) / 2;
    var floorY = (ri.floorY || 0) + 32 * baseScale;
    var handX = f.throwDir < 0 ? ri.x + 10 : ri.x + (ri.sw || 72) - 10;
    var handY = (ri.floorY || 0) + 14 * baseScale;

    if (f.phase === 'windup') {
      f.toyX = handX;
      f.toyY = handY - Math.sin((0.5 - f.phaseTimer) * 6) * 6;
      f.phaseTimer -= dt;
      // Dogs eagerly line up near Ri facing the throw direction
      for (var w = 0; w < state.dogs.length; w++) {
        var wd = state.dogs[w];
        var ws = getDogScale(wd, baseScale);
        var ww = WIDTH * ws;
        var wTarget = Math.max(8, Math.min(vw - ww - 8, riCenterX + f.throwDir * (38 + w * 28) - ww / 2));
        var wDx = wTarget - wd.x;
        var wSpeed = wd.baseSpeed * 1.4;
        if (Math.abs(wDx) > wSpeed * dt + 2) {
          wd.x += (wDx > 0 ? 1 : -1) * wSpeed * dt;
        }
        wd.y = getDogY(ri.floorY || 0, baseScale, ws, 32);
        wd.facingLeft = f.throwDir < 0;
        wd.action = 'hop';
        wd.hopY = Math.abs(Math.sin(wd.animPhase * 15)) * -6;
      }
      if (f.phaseTimer <= 0) {
        f.phase = 'thrown';
        f.catcherId = null;
        f.toyBounces = 0;
        f.goldenJumpCatch = rng() < GOLDEN_JUMP_CATCH_CHANCE;
        f.goldenJumpState = f.goldenJumpCatch ? 'waiting' : null;
        f.goldenJumpVy = 0;
        f.goldenMidAirCaught = false;
        var maxDist = f.throwDir < 0 ? Math.max(140, riCenterX - 50) : Math.max(140, vw - riCenterX - 50);
        var desiredDist = Math.min(maxDist, 180 + rng() * Math.max(120, maxDist * 0.65));
        f.toyVx = f.throwDir * (desiredDist / 0.85);
        f.toyVy = -(360 + rng() * 110);
      }
      return true;
    }

    if (f.phase === 'thrown') {
      // Parabolic flight & bouncing on the floor
      f.toyVy += 920 * dt;
      f.toyX += f.toyVx * dt;
      f.toyY += f.toyVy * dt;
      var ballFloor = floorY - 3 * baseScale;
      if (f.toyX < 18) { f.toyX = 18; f.toyVx = Math.abs(f.toyVx) * 0.5; }
      if (f.toyX > vw - 18) { f.toyX = vw - 18; f.toyVx = -Math.abs(f.toyVx) * 0.5; }
      if (f.toyY >= ballFloor) {
        f.toyY = ballFloor;
        if (f.toyBounces < 2 && Math.abs(f.toyVy) > 90) {
          f.toyBounces += 1;
          f.toyVy = -Math.abs(f.toyVy) * 0.45;
          f.toyVx *= 0.68;
        } else {
          f.toyVy = 0;
          f.toyVx *= Math.max(0, 1 - dt * 5);
        }
      }

      // Both dogs race after the toy
      for (var c = 0; c < state.dogs.length; c++) {
        var cd = state.dogs[c];
        var cs = getDogScale(cd, baseScale);
        var cw = WIDTH * cs;
        var cdCenter = cd.x + cw / 2;
        var cdTarget = Math.max(8, Math.min(vw - cw - 8, f.toyX - cw / 2));
        var cDx = cdTarget - cd.x;
        var chaseBoost = cd.id === 'black' ? 2.05 : 2.25;
        var isGoldenJumping = cd.id === 'golden' && f.goldenJumpCatch && f.goldenJumpState === 'jumping';
        var cSpeed = cd.baseSpeed * chaseBoost;
        if (isGoldenJumping) {
          // Match the ball's horizontal arc speed so the leap genuinely intercepts it in mid-air.
          cSpeed = Math.max(cd.baseSpeed * 3.2, Math.abs(f.toyVx) * 1.35);
        } else if (cd.id === 'golden' && f.goldenJumpCatch && f.goldenJumpState === 'waiting') {
          cSpeed = Math.max(cSpeed, Math.abs(f.toyVx) * 0.92);
        }
        if (Math.abs(cDx) > cSpeed * dt + 2) {
          cd.x += (cDx > 0 ? 1 : -1) * cSpeed * dt;
          cd.facingLeft = cDx < 0;
        } else {
          cd.x = cdTarget;
        }
        cd.y = getDogY(ri.floorY || 0, baseScale, cs, 32);
        var snoutX = cd.facingLeft ? cd.x + 2 * cs : cd.x + cw - 2 * cs;

        if (isGoldenJumping) {
          f.goldenJumpVy += JUMP_GRAVITY * dt;
          cd.hopY += f.goldenJumpVy * dt;
          cd.action = 'hop';
          if (cd.hopY >= 0) {
            cd.hopY = 0;
            f.goldenJumpVy = 0;
            f.goldenJumpState = 'missed';
          } else {
            var snoutY = cd.y + cd.hopY + 4 * cs;
            if (!f.catcherId && f.toyBounces === 0 &&
                Math.abs(snoutX - f.toyX) < 32 && Math.abs(snoutY - f.toyY) < 36) {
              f.catcherId = cd.id;
              f.goldenJumpState = 'caught';
              f.goldenMidAirCaught = true;
              f.phase = 'returning';
              triggerBark(cd, 0.55);
              break;
            }
          }
          continue;
        }

        cd.action = 'zoomie';
        cd.hopY = Math.abs(Math.sin(cd.animPhase * 17)) * -4;

        if (cd.id === 'golden' && f.goldenJumpCatch && f.goldenJumpState === 'waiting' &&
            !f.catcherId && f.toyBounces === 0 && f.toyVy >= -80) {
          var ballHeightAboveFloor = ballFloor - f.toyY;
          var nearArcX = Math.abs(snoutX - f.toyX) <= 95 || Math.abs(cdCenter - f.toyX) <= 100;
          if (ballHeightAboveFloor >= 28 && ballHeightAboveFloor <= 150 && nearArcX) {
            f.goldenJumpState = 'jumping';
            f.goldenJumpVy = -Math.max(320, Math.min(480, Math.sqrt(2 * JUMP_GRAVITY * ballHeightAboveFloor) * 0.85));
            cd.action = 'hop';
            cd.hopY = -4;
            continue;
          }
        }

        if (!f.catcherId && Math.abs(f.toyY - ballFloor) < 28 && (Math.abs(snoutX - f.toyX) < 20 || Math.abs(cdCenter - f.toyX) < 22)) {
          f.catcherId = cd.id;
          f.phase = 'returning';
          triggerBark(cd, 0.55);
          break;
        }
      }
      return true;
    }

    if (f.phase === 'returning') {
      var winnerArrived = false;
      for (var r = 0; r < state.dogs.length; r++) {
        var rd = state.dogs[r];
        var rs = getDogScale(rd, baseScale);
        var rw = WIDTH * rs;
        var isWinner = rd.id === f.catcherId;
        var rTarget = Math.max(
          8,
          Math.min(vw - rw - 8, riCenterX + f.throwDir * (isWinner ? 34 : 74) - rw / 2)
        );
        var rDx = rTarget - rd.x;
        var rSpeed = rd.baseSpeed * (isWinner ? 1.55 : 1.45);
        var isAirborneCatch = isWinner && rd.id === 'golden' && f.goldenJumpState === 'caught';
        if (isAirborneCatch) {
          f.goldenJumpVy += JUMP_GRAVITY * dt;
          rd.hopY += f.goldenJumpVy * dt;
          if (rd.hopY >= 0) {
            rd.hopY = 0;
            f.goldenJumpVy = 0;
            f.goldenJumpState = 'landed';
            isAirborneCatch = false;
          }
        }
        if (Math.abs(rDx) > rSpeed * dt + 2) {
          rd.x += (rDx > 0 ? 1 : -1) * rSpeed * dt;
          rd.facingLeft = rDx < 0;
          if (!isAirborneCatch) {
            rd.hopY = Math.abs(Math.sin(rd.animPhase * 13)) * -3;
          }
        } else {
          rd.x = rTarget;
          rd.facingLeft = (rd.x + rw / 2) > riCenterX;
          if (!isAirborneCatch) {
            rd.hopY = 0;
            if (isWinner) winnerArrived = true;
          }
        }
        rd.y = getDogY(ri.floorY || 0, baseScale, rs, 32);
        rd.action = isWinner ? 'zoomie' : 'follow';
        if (isWinner) {
          f.toyX = rd.facingLeft ? rd.x + 1.5 * rs : rd.x + rw - 1.5 * rs;
          f.toyY = rd.y + rd.hopY + 5 * rs;
        }
      }
      if (winnerArrived) {
        f.phase = 'celebrate';
        f.phaseTimer = 0.55;
        f.toyX = riCenterX + f.throwDir * 24;
        f.toyY = floorY - 3 * baseScale;
      }
      return true;
    }

    if (f.phase === 'celebrate') {
      f.phaseTimer -= dt;
      for (var k = 0; k < state.dogs.length; k++) {
        var kd = state.dogs[k];
        var ks = getDogScale(kd, baseScale);
        kd.y = getDogY(ri.floorY || 0, baseScale, ks, 32);
        kd.facingLeft = (kd.x + (WIDTH * ks) / 2) > riCenterX;
        kd.action = 'hop';
        kd.hopY = Math.abs(Math.sin(kd.animPhase * 14)) * -6;
      }
      if (f.phaseTimer <= 0) {
        f.throwsLeft -= 1;
        if (f.throwsLeft > 0) {
          f.phase = 'pickup';
          f.pickupTimer = 0;
          f.catcherId = null;
        } else {
          state.fetch = null;
          state.fetchCooldown = 40 + rng() * 40;
          for (var e = 0; e < state.dogs.length; e++) {
            state.dogs[e].action = 'follow';
            state.dogs[e].hopY = 0;
            state.dogs[e].roamTargetX = pickFloorTarget(state.dogs[e], riCenterX, WIDTH * getDogScale(state.dogs[e], baseScale), vw, rng);
          }
        }
      }
      return true;
    }

    if (f.phase === 'pickup') {
      // Keep the ball resting on the ground until Ri walks over to pick it up.
      f.pickupTimer = (f.pickupTimer || 0) + dt;
      f.toyY = floorY - 3 * baseScale;
      for (var m = 0; m < state.dogs.length; m++) {
        var md = state.dogs[m];
        var ms = getDogScale(md, baseScale);
        md.y = getDogY(ri.floorY || 0, baseScale, ms, 32);
        md.facingLeft = (md.x + (WIDTH * ms) / 2) > f.toyX;
        md.action = 'follow';
        md.hopY = 0;
      }
      if (Math.abs(riCenterX - f.toyX) <= 22 || f.pickupTimer >= 4.0) {
        f.throwDir = pickThrowDir(ri, rng);
        f.phase = 'windup';
        f.phaseTimer = 0.45;
      }
      return true;
    }
    return false;
  }

  function getNpcVisit(state) {
    if (!state || !state.dogs) return { active: false, dogId: null };
    for (var i = 0; i < state.dogs.length; i++) {
      var d = state.dogs[i];
      if (d && (d.npcState === 'sniff' || d.npcState === 'sit')) {
        return { active: true, dogId: d.id };
      }
    }
    return { active: false, dogId: null };
  }

  function stepNpc(dog, npc, dogW, vw, dt, rng) {
    var side = dog.id === 'black' ? -1 : 1;
    var standoff = Math.round(dogW + 6);
    var desiredX = Math.max(8, Math.min(vw - dogW - 8, npc.x + side * standoff - dogW / 2));

    if (npc.thinking) {
      dog.facingLeft = (dog.x + dogW / 2) > npc.x;
      dog.action = 'sit';
      dog.hopY = 0;
      dog.npcState = 'sit';
      return true;
    }

    if (npc.talking && dog.id === 'black') {
      var tdx = desiredX - dog.x;
      if (Math.abs(tdx) > 4) {
        var spd = dog.baseSpeed * 1.15;
        dog.x += (tdx > 0 ? 1 : -1) * Math.min(Math.abs(tdx), spd * dt);
        dog.facingLeft = tdx < 0;
        dog.hopY = Math.abs(Math.sin(dog.animPhase * 10)) * -2;
        dog.npcState = 'approach';
        dog.action = 'follow';
      } else {
        dog.x = desiredX;
        dog.facingLeft = (dog.x + dogW / 2) > npc.x;
        dog.hopY = 0;
        dog.npcState = 'sit';
        dog.action = 'sit';
      }
      return true;
    }

    if (npc.atDesk && dog.id === 'golden' && !dog.npcState) {
      dog.npcState = 'approach';
      dog.npcTimer = 6.0;
    }

    if (!dog.npcState) {
      dog.npcCooldown -= dt;
      if (dog.npcCooldown <= 0) {
        if (rng() < 0.55) {
          dog.npcState = 'approach';
          dog.npcTimer = 0;
        } else {
          dog.npcCooldown = 10 + rng() * 10;
        }
      }
      return false;
    }

    if (dog.npcState === 'approach') {
      var dx = desiredX - dog.x;
      if (Math.abs(dx) > 4) {
        var moveSpd = Math.abs(dx) > 160 ? dog.baseSpeed * 1.35 : dog.baseSpeed;
        dog.x += (dx > 0 ? 1 : -1) * Math.min(Math.abs(dx), moveSpd * dt);
        dog.facingLeft = dx < 0;
        dog.hopY = Math.abs(Math.sin(dog.animPhase * 10)) * -2;
        dog.action = 'follow';
      } else {
        dog.x = desiredX;
        dog.hopY = 0;
        dog.facingLeft = (dog.x + dogW / 2) > npc.x;
        dog.npcState = 'sniff';
        dog.npcTimer = 1.4 + rng() * 0.8;
        dog.action = 'sniff';
      }
      return true;
    }

    if (dog.npcState === 'sniff') {
      dog.npcTimer -= dt;
      dog.facingLeft = (dog.x + dogW / 2) > npc.x;
      dog.action = 'sniff';
      dog.hopY = 0;
      if (dog.npcTimer <= 0) {
        dog.npcState = 'sit';
        dog.npcTimer = 2.6 + rng() * 2.0;
        dog.action = 'sit';
        if (rng() < 0.35) triggerBark(dog, 0.55);
      }
      return true;
    }

    if (dog.npcState === 'sit') {
      dog.npcTimer -= dt;
      dog.facingLeft = (dog.x + dogW / 2) > npc.x;
      dog.action = 'sit';
      dog.hopY = 0;
      if (dog.npcTimer <= 0) {
        dog.npcState = null;
        dog.npcCooldown = 12 + rng() * 12;
        dog.action = 'follow';
      }
      return true;
    }
    return false;
  }

  function applyFacingLock(dogs) {
    if (!dogs) return;
    for (var i = 0; i < dogs.length; i++) {
      var d = dogs[i];
      if (typeof d._lastFacingLeft !== 'boolean') {
        d._lastFacingLeft = Boolean(d.facingLeft);
        d._turnCooldownFrames = 0;
        d._pendingTurnFrames = 0;
        continue;
      }
      var desired = Boolean(d.facingLeft);
      if (desired !== d._lastFacingLeft) {
        if (d._turnCooldownFrames > 0) {
          d.facingLeft = d._lastFacingLeft;
          d._turnCooldownFrames -= 1;
          d._pendingTurnFrames = 0;
        } else if ((d._pendingTurnFrames || 0) < 2) {
          // Wait 2 consecutive frames in the new direction before turning.
          d._pendingTurnFrames = (d._pendingTurnFrames || 0) + 1;
          d.facingLeft = d._lastFacingLeft;
        } else {
          d._lastFacingLeft = desired;
          d._turnCooldownFrames = 3;
          d._pendingTurnFrames = 0;
        }
      } else {
        d._pendingTurnFrames = 0;
        if (d._turnCooldownFrames > 0) {
          d._turnCooldownFrames -= 1;
        }
      }
    }
  }

  function step(state, ri, dt, opts) {
    stepInner(state, ri, dt, opts);
    if (state && state.dogs) applyFacingLock(state.dogs);
  }

  function stepInner(state, ri, dt, opts) {
    if (!state || !state.dogs || !ri) return;
    var o = opts || {};
    var rng = typeof o.rng === 'function' ? o.rng : Math.random;
    var baseScale = Math.max(1, Math.round(ri.scale || 3));
    var vw = ri.vw || 1024;
    var riCenterX = ri.x + (ri.sw || 72) / 2;
    var isClimbing = Boolean(ri.isClimbing);
    var treats = (ri && Array.isArray(ri.treats)) ? ri.treats : null;
    var hasActiveTreat = Boolean(treats && treats.some(function (t) { return t && !t.done; }));

    var anyDropping = false;
    for (var p = 0; p < state.dogs.length; p++) {
      var pd = state.dogs[p];
      pd.animPhase += dt;
      if (pd.barkTimer > 0) pd.barkTimer = Math.max(0, pd.barkTimer - dt);
      if (pd.drop) anyDropping = true;
    }

    if (isClimbing || ri.canFetch === false || hasActiveTreat) {
      if (!isClimbing && !hasActiveTreat && state.fetch && state.fetch.phase !== 'windup') {
        // Keep an already-thrown ball active on screen while Ri is dragged or busy.
        state.play = null;
        stepFetch(state, ri, dt, rng);
        return;
      }
      if (!hasActiveTreat) {
        state.fetch = null;
      }
      if (isClimbing) {
        state.play = null;
        for (var c = 0; c < state.dogs.length; c++) {
          state.dogs[c].npcState = null;
        }
      }
    } else if (!anyDropping) {
      if (state.fetch) {
        state.play = null;
        stepFetch(state, ri, dt, rng);
        return;
      }
      state.fetchCooldown -= dt;
      if (state.fetchCooldown <= 0) {
        state.play = null;
        startFetchSession(state, ri, rng);
        stepFetch(state, ri, dt, rng);
        return;
      }
    }

    if (!isClimbing && !anyDropping && !hasActiveTreat) {
      if (state.play) {
        stepPlay(state, ri, dt, rng);
        return;
      }
      state.playCooldown -= dt;
      if (state.playCooldown <= 0) {
        startPlaySession(state, ri, rng);
        stepPlay(state, ri, dt, rng);
        return;
      }
    }

    for (var i = 0; i < state.dogs.length; i++) {
      var dog = state.dogs[i];
      var dogScale = getDogScale(dog, baseScale);
      var dogW = WIDTH * dogScale;
      var baseDogY = getDogY(ri.floorY || 0, baseScale, dogScale, 32);

      if (!dog.initialized) {
        dog.x = Math.max(8, Math.min(vw - dogW - 8, riCenterX + dog.preferredSide * dog.offsetDist - dogW / 2));
        dog.y = baseDogY;
        dog.facingLeft = dog.x > riCenterX;
        dog.initialized = true;
      }

      if (dog.drop) {
        // Jump down from the Sign In window and grow smoothly from mini to full size
        dog.drop.elapsed += dt;
        var growT = Math.min(1, dog.drop.elapsed / 0.85);
        var minFrac = 1 / baseScale;
        dog.scaleFrac = minFrac + (1 - minFrac) * (1 - Math.pow(1 - growT, 2));
        dogScale = getDogScale(dog, baseScale);
        dogW = WIDTH * dogScale;
        baseDogY = getDogY(ri.floorY || 0, baseScale, dogScale, 32);

        dog.drop.vy += 1200 * dt;
        dog.x = Math.max(8, Math.min(vw - dogW - 8, dog.x + dog.drop.vx * dt));
        dog.y += dog.drop.vy * dt;
        if (dog.y >= baseDogY) {
          dog.y = baseDogY;
          if (dog.drop.bounces < 1 && Math.abs(dog.drop.vy) > 120) {
            dog.drop.bounces += 1;
            dog.drop.vy = -Math.abs(dog.drop.vy) * 0.32;
            dog.drop.vx *= 0.5;
          } else {
            dog.drop.vy = 0;
            dog.drop.vx = 0;
          }
        }
        dog.hopY = 0;
        if (growT >= 1 && dog.y >= baseDogY && dog.drop.vy === 0) {
          dog.scaleFrac = 1;
          dog.drop = null;
          dog.action = 'follow';
        }
        continue;
      }

      dog.y = baseDogY;

      if (isClimbing) {
        // Hurry directly beneath Ri and bark up at him from below
        dog.action = 'bark';
        var climbSpread = dog.id === 'black' ? -44 : 44;
        var climbTarget = Math.max(8, Math.min(vw - dogW - 8, riCenterX + climbSpread - dogW / 2));
        var cDx = climbTarget - dog.x;
        var cSpeed = dog.baseSpeed * 1.35;
        if (Math.abs(cDx) > cSpeed * dt + 2) {
          dog.x += (cDx > 0 ? 1 : -1) * cSpeed * dt;
          dog.facingLeft = cDx < 0;
        } else {
          dog.x = climbTarget;
          // Face inward toward Ri overhead
          dog.facingLeft = (dog.x + dogW / 2) > riCenterX;
        }
        dog.barkCooldown -= dt;
        if (dog.barkCooldown <= 0) {
          triggerBark(dog, 0.78);
        }
        dog.hopY = dog.barkTimer > 0.35
          ? Math.abs(Math.sin(dog.animPhase * 16)) * -7
          : 0;
        continue;
      }

      // Leaving climb state: stop forced barking smoothly
      if (dog.action === 'bark' && dog.actionTimer <= 0) {
        dog.action = 'follow';
      }

      if (hasActiveTreat) {
        var dogTreat = null;
        for (var ti = 0; ti < treats.length; ti++) {
          if (treats[ti] && !treats[ti].done && treats[ti].dogId === dog.id) {
            dogTreat = treats[ti];
            break;
          }
        }
        if (dogTreat) {
          var dogCenter = dog.x + dogW / 2;
          var stopX = (dogCenter > dogTreat.x)
            ? (dogTreat.x - 2 * dogScale)
            : (dogTreat.x - dogW + 2 * dogScale);
          stopX = Math.max(8, Math.min(vw - dogW - 8, stopX));
          var tDx = stopX - dog.x;
          var runSpeed = dog.baseSpeed * 1.65;
          var stepDist = runSpeed * dt;
          if (Math.abs(tDx) > stepDist + 2) {
            dog.x += (tDx > 0 ? 1 : -1) * stepDist;
            dog.facingLeft = tDx < 0;
            dog.action = 'follow';
            dog.hopY = -Math.abs(Math.sin(dog.animPhase * 14)) * 3;
            dog.npcState = null;
            dog.roamTargetX = null;
          } else {
            dog.x = stopX;
            dog.facingLeft = (dog.x + dogW / 2) > dogTreat.x;
            dog.action = dogTreat.landed ? 'sniff' : 'follow';
            dog.hopY = 0;
            dog.npcState = null;
            dog.roamTargetX = null;
          }
          continue;
        }
      }

      if (dog.roamTargetX === null) {
        dog.roamTargetX = pickFloorTarget(dog, riCenterX, dogW, vw, rng);
      }
      var targetX = Math.max(8, Math.min(vw - dogW - 8, dog.roamTargetX));
      var dx = targetX - dog.x;

      if (dog.action !== 'follow') {
        dog.actionTimer -= dt;
        var nearRi = Math.abs((dog.x + dogW / 2) - riCenterX) < 120;
        if (dog.action === 'hop') {
          dog.hopY = Math.abs(Math.sin(dog.animPhase * 14)) * -10;
          if (nearRi) dog.facingLeft = (dog.x + dogW / 2) > riCenterX;
        } else if (dog.action === 'bark') {
          dog.hopY = dog.barkTimer > 0.3 ? Math.abs(Math.sin(dog.animPhase * 14)) * -5 : 0;
          if (nearRi) dog.facingLeft = (dog.x + dogW / 2) > riCenterX;
        } else if (dog.action === 'zoomie') {
          var zAnchor = nearRi ? riCenterX : (dog.x + dogW / 2);
          var zTarget = Math.max(8, Math.min(vw - dogW - 8, zAnchor + dog.zoomieDir * 120 - dogW / 2));
          var zDx = zTarget - dog.x;
          var zSpeed = dog.baseSpeed * 1.9;
          if (Math.abs(zDx) <= zSpeed * dt + 2) {
            dog.zoomieDir = -dog.zoomieDir;
          } else {
            dog.x += (zDx > 0 ? 1 : -1) * zSpeed * dt;
            dog.facingLeft = zDx < 0;
          }
          dog.hopY = Math.abs(Math.sin(dog.animPhase * 14)) * -3;
        } else {
          dog.hopY = 0;
          if (nearRi) dog.facingLeft = (dog.x + dogW / 2) > riCenterX;
        }

        if (dog.actionTimer <= 0) {
          dog.action = 'follow';
          dog.hopY = 0;
          dog.roamTargetX = pickFloorTarget(dog, riCenterX, dogW, vw, rng);
          dog.cooldown = 1.6 + rng() * 3.4;
        }
        continue;
      }

      if (isClimbing) {
        dog.npcState = null;
      } else if (ri.npc && ri.npc.active) {
        if (stepNpc(dog, ri.npc, dogW, vw, dt, rng)) {
          dog.y = baseDogY;
          continue;
        }
      } else if (dog.npcState) {
        dog.npcState = null;
      }

      // Trot toward current independent target (either exploring or visiting Ri)
      var moveSpeed = Math.abs(dx) > 180 ? dog.baseSpeed * 1.45 : dog.baseSpeed;
      if (Math.abs(dx) > moveSpeed * dt + 2) {
        dog.x += (dx > 0 ? 1 : -1) * moveSpeed * dt;
        dog.facingLeft = dx < 0;
        dog.hopY = Math.abs(Math.sin(dog.animPhase * 10)) * -2;
      } else {
        dog.x = targetX;
        dog.hopY = 0;
        dog.cooldown -= dt;
        if (dog.cooldown <= 0) {
          // Randomly swap preferred side every so often
          if (rng() < 0.35) dog.preferredSide = -dog.preferredSide;
          // Either immediately dash off somewhere else or do an idle interaction
          if (rng() < 0.35) {
            dog.roamTargetX = pickFloorTarget(dog, riCenterX, dogW, vw, rng);
            dog.cooldown = 1.5 + rng() * 3.0;
          } else {
            var pick = INTERACTIONS[Math.floor(rng() * INTERACTIONS.length)];
            dog.action = pick;
            if (pick === 'hop') {
              dog.actionTimer = 1.0 + rng() * 0.6;
            } else if (pick === 'bark') {
              dog.actionTimer = 0.9 + rng() * 0.5;
              triggerBark(dog, 0.72);
            } else if (pick === 'sniff') {
              dog.actionTimer = 1.4 + rng() * 1.0;
            } else if (pick === 'sit') {
              dog.actionTimer = 2.0 + rng() * 2.0;
            } else {
              dog.actionTimer = 1.8 + rng() * 1.0;
              dog.zoomieDir = -dog.preferredSide;
            }
          }
        }
      }
    }
  }

  function pickFrame(dog, isClimbing) {
    // Delay animation frame evaluation by 3 rendered frames per step
    // so rapid state or phase changes cannot make the dogs jitter.
    if (dog._lastFrame) {
      if (typeof dog._frameCooldown !== 'number') dog._frameCooldown = 0;
      if (dog._frameCooldown > 0) {
        dog._frameCooldown -= 1;
        return dog._lastFrame;
      }
    }
    var set = SPRITES[dog.id] || SPRITES.black;
    var fIdx = Math.floor(dog.animPhase * 6);
    var desired;
    if (isClimbing || dog.action === 'bark') {
      desired = set.bark[dog.barkTimer > 0.22 ? 0 : 1];
    } else if (dog.action === 'sit') {
      desired = set.sit[Math.floor(dog.animPhase * 0.8) % set.sit.length];
    } else if (dog.action === 'sniff') {
      desired = set.sniff[0];
    } else if (dog.action === 'zoomie' || dog.hopY < 0) {
      desired = set.walk[fIdx % set.walk.length];
    } else {
      desired = set.idle[Math.floor(dog.animPhase * 2.5) % set.idle.length];
    }
    dog._lastFrame = desired;
    dog._frameCooldown = 3;
    return desired;
  }

  function drawBarkLines(ctx, x, y, s, facingLeft, isClimbing, progress) {
    if (!ctx) return;
    // Three radiating sound lines shooting out from the snout
    var dir = facingLeft ? -1 : 1;
    var baseAng = isClimbing ? -0.78 : -0.25;
    var spread = 0.48;
    var pulse = Math.max(0, Math.min(1, progress));
    var r0 = Math.round((1.8 + (1 - pulse) * 1.4) * s);
    var r1 = Math.round((4.6 + (1 - pulse) * 2.0) * s);
    var lineW = Math.max(2, Math.round(s * 0.75));

    ctx.save();
    ctx.translate(Math.round(x), Math.round(y));
    ctx.scale(dir, 1);
    ctx.strokeStyle = '#f8f5ef';
    ctx.lineCap = 'square';
    ctx.globalAlpha = Math.max(0.25, Math.min(1, pulse * 1.4));

    for (var i = -1; i <= 1; i++) {
      var ang = baseAng + i * spread;
      var sx = Math.round(Math.cos(ang) * r0);
      var sy = Math.round(Math.sin(ang) * r0);
      var ex = Math.round(Math.cos(ang) * r1);
      var ey = Math.round(Math.sin(ang) * r1);
      // Thin dark outline behind each line so it pops on light & dark wallpapers
      ctx.lineWidth = lineW + 2;
      ctx.strokeStyle = '#1f1b29';
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(ex, ey);
      ctx.stroke();

      ctx.lineWidth = lineW;
      ctx.strokeStyle = '#f8f5ef';
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(ex, ey);
      ctx.stroke();
    }
    ctx.restore();
  }

  function draw(ctx, state, scale, opts) {
    if (!ctx || !state || !state.dogs) return;
    var baseScale = Math.max(1, Math.round(scale || 3));
    var isClimbing = Boolean(opts && opts.isClimbing);

    for (var i = 0; i < state.dogs.length; i++) {
      var dog = state.dogs[i];
      if (!dog.initialized) continue;
      var s = getDogScale(dog, baseScale);
      var pal = PALETTES[dog.id] || PALETTES.black;
      var frame = pickFrame(dog, isClimbing);
      var drawX = Math.round(dog.x);
      var drawY = Math.round(dog.y + dog.hopY);

      ctx.save();
      if (dog.facingLeft) {
        ctx.translate(Math.round(drawX + WIDTH * s), drawY);
        ctx.scale(-1, 1);
      } else {
        ctx.translate(drawX, drawY);
      }
      for (var row = 0; row < frame.length; row++) {
        var line = frame[row];
        var y0 = Math.floor(row * s);
        var h = Math.max(1, Math.floor((row + 1) * s) - y0);
        var col = 0;
        while (col < line.length) {
          var ch = line.charAt(col);
          var color = pal[ch];
          if (!color) {
            col += 1;
            continue;
          }
          var runEnd = col + 1;
          while (runEnd < line.length && line.charAt(runEnd) === ch) {
            runEnd += 1;
          }
          var x0 = Math.floor(col * s);
          var w = Math.max(1, Math.floor(runEnd * s) - x0);
          ctx.fillStyle = color;
          ctx.fillRect(x0, y0, w, h);
          col = runEnd;
        }
      }
      ctx.restore();

      if (dog.barkTimer > 0) {
        var snoutX = dog.facingLeft ? drawX + 1.5 * s : drawX + (WIDTH - 1.5) * s;
        var snoutY = drawY + 3.2 * s;
        drawBarkLines(ctx, snoutX, snoutY, s, dog.facingLeft, isClimbing, dog.barkTimer / 0.78);
      }
    }

    if (state.fetch) {
      drawToy(ctx, state.fetch.toyX, state.fetch.toyY, baseScale, state.fetch.toyColor);
    }
  }

  function drawToy(ctx, x, y, scale, col) {
    var s = Math.max(2, Math.round(scale || 3));
    var c = col || TOY_COLORS[0];
    var ox = Math.round(x - 2.5 * s);
    var oy = Math.round(y - 2.5 * s);
    ctx.save();
    ctx.fillStyle = '#1f1b29';
    ctx.fillRect(ox + s, oy, 3 * s, 5 * s);
    ctx.fillRect(ox, oy + s, 5 * s, 3 * s);
    ctx.fillStyle = c.base;
    ctx.fillRect(ox + s, oy + s, 3 * s, 3 * s);
    ctx.fillStyle = c.hi;
    ctx.fillRect(ox + s, oy + s, s, s);
    ctx.fillStyle = c.sh;
    ctx.fillRect(ox + 3 * s, oy + 3 * s, s, s);
    ctx.restore();
  }

  function createLoginState() {
    var black = makeDog('black', 1, 0, 72, 999);
    var golden = makeDog('golden', -1, 0, 56, 999);
    black.dir = 1;
    golden.dir = -1;
    return { dogs: [black, golden] };
  }

  function stepLogin(state, width, baseScale, dt) {
    if (!state || !state.dogs) return;
    var s0 = Math.max(1, Math.round(baseScale || 1));
    var w = Math.max(40, width || 300);
    var maxH = HEIGHT * s0 * SIZE_MULT.golden;
    for (var i = 0; i < state.dogs.length; i++) {
      var dog = state.dogs[i];
      var s = getDogScale(dog, s0);
      var dogW = WIDTH * s;
      var maxX = Math.max(0, w - dogW - 4);
      var minX = 4;
      dog.animPhase += dt;
      if (!dog.initialized) {
        dog.x = dog.id === 'black' ? minX + 6 : Math.max(minX, maxX - 6);
        dog.facingLeft = dog.dir < 0;
        dog.initialized = true;
      }
      dog.y = maxH - HEIGHT * s;
      dog.x += dog.dir * dog.baseSpeed * dt;
      if (dog.x <= minX) {
        dog.x = minX;
        dog.dir = 1;
      } else if (dog.x >= maxX) {
        dog.x = maxX;
        dog.dir = -1;
      }
      dog.facingLeft = dog.dir < 0;
      dog.action = 'zoomie';
      dog.hopY = dt > 0 ? Math.abs(Math.sin(dog.animPhase * 13)) * -2 : 0;
    }
    applyFacingLock(state.dogs);
  }

  var RiDogs = Object.freeze({
    WIDTH: WIDTH,
    HEIGHT: HEIGHT,
    SIZE_MULT: SIZE_MULT,
    GOLDEN_JUMP_CATCH_CHANCE: GOLDEN_JUMP_CATCH_CHANCE,
    PALETTES: PALETTES,
    SPRITES: SPRITES,
    createState: createState,
    createLoginState: createLoginState,
    startEntryDrop: startEntryDrop,
    startFetchSession: startFetchSession,
    startPlaySession: startPlaySession,
    cancelFetch: cancelFetch,
    getFetchRiHint: getFetchRiHint,
    getNpcVisit: getNpcVisit,
    getDogScale: getDogScale,
    step: step,
    stepLogin: stepLogin,
    draw: draw
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = RiDogs;
  }
  if (root) {
    root.RCRiDogs = RiDogs;
  }
})(typeof window !== 'undefined' ? window : globalThis);
