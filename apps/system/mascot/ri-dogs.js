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
      'e': '#f0f0f8', // eye glint
      'p': '#e07a8a', // tongue
      'c': '#4f86d6'  // collar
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

  /* ---- Mini black labradoodle (straight coat, sleek silhouette, 18x14) ---- */
  var BLACK_FRAMES = Object.freeze({
    idle: [
      [
        '..................',
        '..................',
        '...........oooo...',
        '..........ohhbbo..',
        '..........obhbeoo.',
        '..........odbbbboo',
        '.oo.......odbbbo..',
        '.obo...ooochccco..',
        '..oobooobbbbbbb...',
        '...obhhhhhhhhbo...',
        '...obbbbbbbbbbo...',
        '...ob.bo...ob.bo..',
        '...oo.oo...oo.oo..',
        '..................'
      ],
      [
        '..................',
        '..................',
        '...........oooo...',
        '..........ohhbbo..',
        '..........obhbeoo.',
        '..oo......odbbbboo',
        '.oho......odbbbo..',
        '..oob..ooochccco..',
        '...obooobbbbbbb...',
        '...obhhhhhhhhbo...',
        '...obbbbbbbbbbo...',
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
        '..........ohhbbo..',
        '..........obhbeoo.',
        '.oo.......odbbbboo',
        '.oho......odbbbo..',
        '..oob..ooochccco..',
        '...obooobbbbbbb...',
        '...obhhhhhhhhbo...',
        '...obbbbbbbbbbo...',
        '..ob.bo.....ob.bo.',
        '..oo.oo.....oo.oo.',
        '..................'
      ],
      [
        '..................',
        '..................',
        '...........oooo...',
        '..........ohhbbo..',
        '..........obhbeoo.',
        '..........odbbbboo',
        '.oo.......odbbbo..',
        '.obo...ooochccco..',
        '..oobooobbbbbbb...',
        '...obhhhhhhhhbo...',
        '...obbbbbbbbbbo...',
        '....ob.bo.ob.bo...',
        '....oo.oo.oo.oo...',
        '..................'
      ]
    ],
    bark: [
      [
        '..................',
        '...........oooo...',
        '..........ohhbbo..',
        '..........obhbeoo.',
        '..........odbbpboo',
        '..oo......odbbpp..',
        '.oho...ooochccco..',
        '..oobooobbbbbbb...',
        '...obhhhhhhhhbo...',
        '...obbbbbbbbbbo...',
        '...ob.bo...ob.bo..',
        '...oo.oo...oo.oo..',
        '..................',
        '..................'
      ],
      [
        '..................',
        '...........oooo...',
        '..........ohhbbo..',
        '..........obhbeoo.',
        '.oo.......odbbpboo',
        '.oho......odbbbo..',
        '..oob..ooochccco..',
        '...obooobbbbbbb...',
        '...obhhhhhhhhbo...',
        '...obbbbbbbbbbo...',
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
        '.........ohhbbo...',
        '.........obhbeoo..',
        '.........odbbbboo.',
        '.........odbbbo...',
        '........ochccco...',
        '.......obbbbbbo...',
        '..oo..obhhhhhbo...',
        '.oho.obbbbbbbbo...',
        '..oobbbbbboobbo...',
        '...oooooooo.ooo...',
        '..................'
      ],
      [
        '..................',
        '..................',
        '..........oooo....',
        '.........ohhbbo...',
        '.........obhbeoo..',
        '.........odbbbboo.',
        '.........odbbbo...',
        '........ochccco...',
        '.oo....obbbbbbo...',
        '.oho..obhhhhhbo...',
        '..oo.obbbbbbbbo...',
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
        '.obo...ooohhbbo...',
        '..oobooobhbbbeoo..',
        '...obhhbbodbbbboo.',
        '...obbbbbodbbbo...',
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

  var BARK_WORDS = ['WOOF!', 'BARK!', 'ARF!', 'YIP!'];
  var INTERACTIONS = ['hop', 'bark', 'sniff', 'sit', 'zoomie'];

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
      barkText: '',
      barkCooldown: 0.4 + Math.random() * 0.9,
      zoomieDir: preferredSide,
      animPhase: Math.random() * 6,
      hopY: 0,
      initialized: false
    };
  }

  function createState() {
    return {
      dogs: [
        makeDog('black', -1, 56, 78, 3.2),
        makeDog('golden', 1, 64, 54, 5.4)
      ]
    };
  }

  function triggerBark(dog, words, duration) {
    var list = words || BARK_WORDS;
    dog.barkText = list[Math.floor(Math.random() * list.length)];
    dog.barkTimer = duration || 0.72;
    dog.barkCooldown = 0.85 + Math.random() * 0.95;
  }

  function getDogY(riFloorY, scale, riHeight) {
    var riH = (riHeight || 32) * scale;
    return riFloorY + (riH - HEIGHT * scale);
  }

  function step(state, ri, dt, opts) {
    if (!state || !state.dogs || !ri) return;
    var o = opts || {};
    var rng = typeof o.rng === 'function' ? o.rng : Math.random;
    var scale = Math.max(1, Math.round(ri.scale || 3));
    var dogW = WIDTH * scale;
    var vw = ri.vw || 1024;
    var baseDogY = getDogY(ri.floorY || 0, scale, 32);
    var riCenterX = ri.x + (ri.sw || 72) / 2;
    var isClimbing = Boolean(ri.isClimbing);

    for (var i = 0; i < state.dogs.length; i++) {
      var dog = state.dogs[i];
      dog.animPhase += dt;

      if (!dog.initialized) {
        dog.x = Math.max(8, Math.min(vw - dogW - 8, riCenterX + dog.preferredSide * dog.offsetDist - dogW / 2));
        dog.y = baseDogY;
        dog.facingLeft = dog.x > riCenterX;
        dog.initialized = true;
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
          triggerBark(dog, BARK_WORDS, 0.78);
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

      var targetX = Math.max(
        8,
        Math.min(vw - dogW - 8, riCenterX + dog.preferredSide * dog.offsetDist - dogW / 2)
      );
      var dx = targetX - dog.x;

      if (dog.action !== 'follow') {
        dog.actionTimer -= dt;
        if (dog.action === 'hop') {
          dog.hopY = Math.abs(Math.sin(dog.animPhase * 14)) * -10;
          dog.facingLeft = (dog.x + dogW / 2) > riCenterX;
        } else if (dog.action === 'bark') {
          dog.hopY = dog.barkTimer > 0.3 ? Math.abs(Math.sin(dog.animPhase * 14)) * -5 : 0;
          dog.facingLeft = (dog.x + dogW / 2) > riCenterX;
        } else if (dog.action === 'zoomie') {
          var zTarget = Math.max(8, Math.min(vw - dogW - 8, riCenterX + dog.zoomieDir * 88 - dogW / 2));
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
          dog.facingLeft = (dog.x + dogW / 2) > riCenterX;
        }

        if (dog.actionTimer <= 0 || Math.abs(dx) > 170) {
          dog.action = 'follow';
          dog.hopY = 0;
          dog.cooldown = 3.5 + rng() * 5.5;
        }
        continue;
      }

      // Following Ri along the floor
      var moveSpeed = Math.abs(dx) > 130 ? dog.baseSpeed * 1.45 : dog.baseSpeed;
      if (Math.abs(dx) > moveSpeed * dt + 2) {
        dog.x += (dx > 0 ? 1 : -1) * moveSpeed * dt;
        dog.facingLeft = dx < 0;
        dog.hopY = Math.abs(Math.sin(dog.animPhase * 10)) * -2;
      } else {
        dog.x = targetX;
        dog.hopY = 0;
        dog.facingLeft = (dog.x + dogW / 2) > riCenterX;
        dog.cooldown -= dt;
        if (dog.cooldown <= 0) {
          // Randomly swap preferred side every so often
          if (rng() < 0.25) dog.preferredSide = -dog.preferredSide;
          var pick = INTERACTIONS[Math.floor(rng() * INTERACTIONS.length)];
          dog.action = pick;
          if (pick === 'hop') {
            dog.actionTimer = 1.0 + rng() * 0.6;
          } else if (pick === 'bark') {
            dog.actionTimer = 0.9 + rng() * 0.5;
            triggerBark(dog, BARK_WORDS, 0.72);
          } else if (pick === 'sniff') {
            dog.actionTimer = 1.4 + rng() * 1.0;
          } else if (pick === 'sit') {
            dog.actionTimer = 2.4 + rng() * 2.2;
          } else {
            dog.actionTimer = 1.8 + rng() * 0.8;
            dog.zoomieDir = -dog.preferredSide;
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

  function drawBarkBubble(ctx, x, y, text, scale, facingLeft) {
    if (!ctx || !text) return;
    ctx.save();
    ctx.font = 'bold ' + (scale <= 2 ? 9 : 11) + 'px "JetBrains Mono", monospace';
    var tw = Math.ceil(ctx.measureText(text).width);
    var padX = 5;
    var bw = tw + padX * 2;
    var bh = scale <= 2 ? 15 : 18;
    var bx = Math.round(x - bw / 2 + (facingLeft ? -4 : 4));
    var by = Math.round(y - bh - 4);

    ctx.fillStyle = '#f8f5ef';
    ctx.fillRect(bx, by, bw, bh);
    ctx.strokeStyle = '#1f1b29';
    ctx.lineWidth = 2;
    ctx.strokeRect(bx, by, bw, bh);
    // Tiny tail tick pointing down to the dog
    var tx = Math.round(x);
    ctx.fillStyle = '#f8f5ef';
    ctx.fillRect(tx - 2, by + bh - 1, 4, 4);
    ctx.fillStyle = '#1f1b29';
    ctx.fillRect(tx - 3, by + bh + 1, 2, 2);
    ctx.fillRect(tx + 2, by + bh + 1, 2, 2);

    ctx.fillStyle = '#1f1b29';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillText(text, bx + bw / 2, by + bh / 2 + 0.5);
    ctx.restore();
  }

  function draw(ctx, state, scale, opts) {
    if (!ctx || !state || !state.dogs) return;
    var s = Math.max(1, Math.round(scale || 3));
    var isClimbing = Boolean(opts && opts.isClimbing);

    for (var i = 0; i < state.dogs.length; i++) {
      var dog = state.dogs[i];
      if (!dog.initialized) continue;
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
          ctx.fillRect(col * s, row * s, s, s);
        }
      }
      ctx.restore();

      if (dog.barkTimer > 0 && dog.barkText) {
        var bubbleX = drawX + (WIDTH * s) / 2;
        var bubbleY = drawY - 2;
        drawBarkBubble(ctx, bubbleX, bubbleY, dog.barkText, s, dog.facingLeft);
      }
    }
  }

  var RiDogs = Object.freeze({
    WIDTH: WIDTH,
    HEIGHT: HEIGHT,
    PALETTES: PALETTES,
    SPRITES: SPRITES,
    BARK_WORDS: BARK_WORDS,
    createState: createState,
    step: step,
    draw: draw
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = RiDogs;
  }
  if (root) {
    root.RCRiDogs = RiDogs;
  }
})(typeof window !== 'undefined' ? window : globalThis);
