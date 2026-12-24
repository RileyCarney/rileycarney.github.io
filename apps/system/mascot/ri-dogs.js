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
      'c': '#c0392b'  // collar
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
        '..oo..obhhshhbo...',
        '.oho.obbbbsbbbo...',
        '..oobbbbbboobbo...',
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
        '.oo....obbsbbbo...',
        '.oho..obhhshhbo...',
        '..oo.obbbbsbbbo...',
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
        '.oo...obhhhhhhbo..',
        'oho..obbbbbbbbbo..',
        '.o..obhhbbbbbbbo..',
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
        '.oo....obccccbo...',
        'oho...obhhhhhhbo..',
        '.o...obbbbbbbbbo..',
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
      initialized: false
    };
  }

  function createState() {
    return {
      dogs: [
        makeDog('black', -1, 56, 78, 3.2),
        makeDog('golden', 1, 68, 54, 5.4)
      ]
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

  function step(state, ri, dt, opts) {
    if (!state || !state.dogs || !ri) return;
    var o = opts || {};
    var rng = typeof o.rng === 'function' ? o.rng : Math.random;
    var baseScale = Math.max(1, Math.round(ri.scale || 3));
    var vw = ri.vw || 1024;
    var riCenterX = ri.x + (ri.sw || 72) / 2;
    var isClimbing = Boolean(ri.isClimbing);

    for (var i = 0; i < state.dogs.length; i++) {
      var dog = state.dogs[i];
      var dogScale = getDogScale(dog, baseScale);
      var dogW = WIDTH * dogScale;
      var baseDogY = getDogY(ri.floorY || 0, baseScale, dogScale, 32);
      dog.animPhase += dt;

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

      if (dog.barkTimer > 0) {
        dog.barkTimer = Math.max(0, dog.barkTimer - dt);
      }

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
    var set = SPRITES[dog.id] || SPRITES.black;
    var fIdx = Math.floor(dog.animPhase * 6);
    if (isClimbing || dog.action === 'bark') {
      return set.bark[dog.barkTimer > 0.22 ? 0 : 1];
    }
    if (dog.action === 'sit') {
      return set.sit[fIdx % set.sit.length];
    }
    if (dog.action === 'sniff') {
      return set.sniff[0];
    }
    if (dog.action === 'zoomie' || dog.hopY < 0) {
      return set.walk[fIdx % set.walk.length];
    }
    return set.idle[Math.floor(dog.animPhase * 2.5) % set.idle.length];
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
        ctx.translate(drawX + WIDTH * s, drawY);
        ctx.scale(-1, 1);
      } else {
        ctx.translate(drawX, drawY);
      }
      for (var row = 0; row < frame.length; row++) {
        var line = frame[row];
        for (var col = 0; col < line.length; col++) {
          var ch = line.charAt(col);
          var color = pal[ch];
          if (!color) continue;
          ctx.fillStyle = color;
          ctx.fillRect(Math.floor(col * s), Math.floor(row * s), Math.ceil(s), Math.ceil(s));
        }
      }
      ctx.restore();

      if (dog.barkTimer > 0) {
        var snoutX = dog.facingLeft ? drawX + 1.5 * s : drawX + (WIDTH - 1.5) * s;
        var snoutY = drawY + 3.2 * s;
        drawBarkLines(ctx, snoutX, snoutY, s, dog.facingLeft, isClimbing, dog.barkTimer / 0.78);
      }
    }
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
  }

  var RiDogs = Object.freeze({
    WIDTH: WIDTH,
    HEIGHT: HEIGHT,
    SIZE_MULT: SIZE_MULT,
    PALETTES: PALETTES,
    SPRITES: SPRITES,
    createState: createState,
    createLoginState: createLoginState,
    startEntryDrop: startEntryDrop,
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
