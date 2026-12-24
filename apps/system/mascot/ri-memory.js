/* ==========================================================================
   apps/system/mascot/ri-memory.js
   Interactive pixel-art NPC "Memory" — a floating character with flowing
   black hair that sways with spring physics.

   Roams the desktop alongside Ri and the dogs, reacts to them, and
   occasionally sits at a small pixel workstation displaying generic
   decorative charts (never real user data).

   Pure 24x32 palette-indexed string grids (no image assets, CSP-safe).
   Exports window.RCRiMemory and module.exports for tests.
   ========================================================================== */
(function (root) {
  'use strict';

  var WIDTH = 24;
  var HEIGHT = 32;
  var COMP_WIDTH = 16;
  var COMP_HEIGHT = 16;

  /* Fixed palette — intentionally does NOT track theme CSS variables. */
  var PALETTE = Object.freeze({
    '.': null,         // transparent
    'o': '#180f10',    // kajal / outline / lashes / pupils
    'k': '#0d0b10',    // lustrous black hair
    'l': '#2e2636',    // soft hair sheen
    's': '#dfb08a',    // warm light-wheat South Asian skin
    't': '#bd8860',    // soft facial contour shade
    'p': '#e3908d',    // warm rosy cheek tint
    'q': '#b54d58',    // gentle smile / lip tint
    'r': '#c4161c',    // crimson trim & hover aura
    'e': '#8f0f14',    // deep crimson shade
    'f': '#e83d38',    // warm crimson highlight
    'y': '#e5b23a',    // gold hair & border trim
    'b': '#f7d97e',    // soft gold shimmer / hover sparkle
    'w': '#ffffff',    // eye catchlight
    'm': '#d4c4b4'     // pearl accent
  });

  /* Distinct Sign-In window palette — serene starlight variant (unused when hidden on login) */
  var LOGIN_PALETTE = Object.freeze({
    '.': null,
    'o': '#141021',
    'k': '#0d0b10',
    'l': '#312b45',
    's': '#dfb08a',
    't': '#bd8860',
    'p': '#e3908d',
    'q': '#b54d58',
    'r': '#6b3fa0',
    'e': '#452470',
    'f': '#a274e0',
    'y': '#e8c468',
    'b': '#88e8ff',
    'w': '#ffffff',
    'm': '#c8d2e6'
  });

  var COMPUTER_PALETTE = Object.freeze({
    '.': null,
    'o': '#14121b',    // dark outline
    'd': '#6e7684',    // cabinet metal body
    'u': '#4a515d',    // cabinet shadow / drawer recess
    'c': '#949eae',    // cabinet highlight / drawer rim
    'm': '#232833',    // open drawer interior
    'a': '#5ab8ff',    // blue file folder
    'g': '#5cd68d',    // green file folder
    'y': '#f0c954',    // manila / yellow file folder
    'k': '#dce3ed',    // metallic handle / label plate
    'r': '#ef6b6b'     // red file folder
  });

  function buildFrame(head, body) {
    return head.concat(body);
  }

  /* ---- HOVERING RED HALF-ORB WITH INTEGRATED FACE & BLACK HAIR (24x32) ---- */
  // Helper: 8 transparent top rows so Memory sits low, hovering above the ground.
  var AIR_8 = [
    '........................',
    '........................',
    '........................',
    '........................',
    '........................',
    '........................',
    '........................',
    '........................'
  ];

  // Bottom half-orb hover ring + thruster glow + floor air gap (rows 23..31)
  function buildOrbFrame(faceRows, thrusterRow, extraRows) {
    var base = AIR_8.concat(faceRows);
    if (extraRows) base = base.concat(extraRows);
    base.push(thrusterRow);
    while (base.length < HEIGHT) {
      base.push('........................');
    }
    return normalizeRows(base.slice(0, HEIGHT), WIDTH);
  }

  // Face + red orb shell with black hair cap (15 rows: rows 8..22)
  function makeOrbBody(eyeRowA, eyeRowB, mouthRow, glowKey) {
    var g = glowKey || 'b';
    return [
      '.......oooooooooo.......',
      '.....ookklkklkklkoo.....',
      '....okkkkklkklkkkkko....',
      '...okkkkkkkllkkkkkkko...',
      '..okkkkrssssssssrkkkko..',
      '..okkkrrssssssssrrkkko..',
      '..orrr' + eyeRowA + 'rrro..',
      '..orrr' + eyeRowB + 'rrro..',
      '..orrrsssss' + (mouthRow || 'ss') + 'sssssrrro..',
      '..oerrtsssssssssttrreo..',
      '...oerrrmm' + g + g + 'mmrrreo...',
      '....oeeerrffrrreeeo.....',
      '.....ooommyyyymmoo......',
      '.......ooe' + g + g + g + g + 'eoo.......',
      '.........oooooo.........'
    ];
  }

  // Floating character sprite (15 rows: rows 8..22)
  // Center-parted black hair with gold hair accent, dark-lined eyes,
  // rosy cheeks, gentle smile, and crimson & gold trim underneath.
  function makeOrb(eyeA, eyeB, mouth, glowKey, thrusterRow) {
    var g = glowKey || 'b';
    var m = mouth || 'qq';
    var rows = [
      '.......oooooooooo.......',
      '.....ookklkkykklkoo.....',
      '....okkkkklkyklkkkko....',
      '...okkkkkkklykkkkkkko...',
      '..okkkkksstymtsskkkko...',
      '..okkkkssoossssoosskko..',
      '..okkks' + eyeA + 'skko..'.replace('skko..', 'kko..'),
      '..okkks' + eyeB + 'skko..'.replace('skko..', 'kko..'),
      '..okkksssps' + m + 'pssskkko..'.replace('ssps', 'sps'),
      '..okkkttsssssstttkkko...',
      '...okkootsssssttookko...',
      '....okkkoottttookkko....',
      '.....ooyrrffrryyoo......',
      '......ooeeymyyeeoo......',
      '........o' + g + g + g + g + g + g + 'o........'
    ];
    return buildOrbFrame(rows, thrusterRow || '..........' + g + g + g + g + '..........');
  }

  // Clear blocky eye pixels in the grid; smooth circular eyes are drawn in draw()
  var EYE_OPEN_A   = 'ssssssssssss';
  var EYE_OPEN_B   = 'ssssssssssss';
  var EYE_BLINK_A  = 'ssssssssssss';
  var EYE_BLINK_B  = 'ssoossssooss';
  var EYE_HAPPY_A  = 'ssssssssssss';
  var EYE_HAPPY_B  = 'ssssssssssss';
  var EYE_UP_A     = 'ssssssssssss';
  var EYE_UP_B     = 'ssssssssssss';
  var EYE_SURP_A   = 'ssssssssssss';
  var EYE_SURP_B   = 'ssssssssssss';
  var EYE_TILT_A   = 'ssssssssssss';
  var EYE_TILT_B   = 'ssssssssssss';

  var ORB_IDLE_A = makeOrb(EYE_OPEN_A, EYE_OPEN_B, 'qq', 'y', '..........bbbb..........');
  var ORB_IDLE_B = makeOrb(EYE_OPEN_A, EYE_OPEN_B, 'qq', 'b', '..........yyyy..........');
  var ORB_BLINK  = makeOrb(EYE_BLINK_A, EYE_BLINK_B, 'qq', 'y', '..........bbbb..........');
  var ORB_TALK_A = makeOrb(EYE_OPEN_A, EYE_OPEN_B, 'qo', 'y', '..........bbbb..........');
  var ORB_TALK_B = makeOrb(EYE_OPEN_A, EYE_OPEN_B, 'qq', 'b', '..........yyyy..........');
  var ORB_HAPPY  = makeOrb(EYE_HAPPY_A, EYE_HAPPY_B, 'qq', 'b', '..........yyyy..........');
  var ORB_UP_A   = makeOrb(EYE_UP_A, EYE_UP_B, 'ss', 'y', '..........bbbb..........');
  var ORB_UP_B   = makeOrb(EYE_UP_A, EYE_UP_B, 'ss', 'b', '..........bbyy..........');
  var ORB_SURP   = makeOrb(EYE_SURP_A, EYE_SURP_B, 'qo', 'b', '..........yyyy..........');
  var ORB_TILT   = makeOrb(EYE_TILT_A, EYE_TILT_B, 'qq', 'y', '..........bbbb..........');

  var ANIMATIONS = Object.freeze({
    idle: [ORB_IDLE_A, ORB_IDLE_B],
    blink: [ORB_BLINK],
    talk: [ORB_TALK_A, ORB_TALK_B],
    wave: [ORB_HAPPY, ORB_IDLE_B],
    think: [ORB_UP_A, ORB_UP_B],
    pet: [ORB_HAPPY],
    present: [ORB_TALK_A],
    surprised: [ORB_SURP],
    clap: [ORB_HAPPY, ORB_TALK_B],
    walk: [ORB_IDLE_A, ORB_IDLE_B, ORB_IDLE_A, ORB_IDLE_B],
    sit_down: [ORB_IDLE_A, ORB_IDLE_B],
    stand_up: [ORB_IDLE_B, ORB_IDLE_A],
    type: [ORB_TILT, ORB_IDLE_A, ORB_BLINK, ORB_IDLE_B],
    read: [ORB_TILT, ORB_UP_A],
    chat: [ORB_TALK_A, ORB_HAPPY]
  });

  function normalizeRows(rows, w) {
    return rows.map(function (r) {
      if (r.length === w) return r;
      if (r.length > w) return r.slice(0, w);
      return r + new Array(w - r.length + 1).join('.');
    });
  }

  /* ---- FILING CABINET PROP (16x16, drawer opens, folders sift & lift up) ---- */
  var COMPUTER_FRAMES = Object.freeze([
    // 0: Filing cabinet closed (3 stacked drawers)
    normalizeRows([
      '................',
      '................',
      '................',
      '...ooooooooooo..',
      '...occccccccco..',
      '...odddddddddo..',
      '...odddkkkdddo..',
      '...ouuuuuuuuuo..',
      '...ooooooooooo..',
      '...odddddddddo..',
      '...odddkkkdddo..',
      '...ouuuuuuuuuo..',
      '...ooooooooooo..',
      '...odddddddddo..',
      '...odddkkkdddo..',
      '...ooooooooooo..'
    ], COMP_WIDTH),
    // 1: Top drawer slides open, revealing folders inside
    normalizeRows([
      '................',
      '................',
      '................',
      '...ooooooooooo..',
      '...occccccccco..',
      '.oommmyyyyyyyo..',
      '.occccccccccco..',
      '.ouuukkkkuuuuo..',
      '.ooooooooooooo..',
      '...odddddddddo..',
      '...odddkkkdddo..',
      '...ouuuuuuuuuo..',
      '...ooooooooooo..',
      '...odddddddddo..',
      '...odddkkkdddo..',
      '...ooooooooooo..'
    ], COMP_WIDTH),
    // 2: Folders are sifted through inside the open drawer
    normalizeRows([
      '................',
      '................',
      '................',
      '...ooooooooooo..',
      '...occyyooccco..',
      '.oomyyyyyyyyoo..',
      '.occccccccccco..',
      '.ouuukkkkuuuuo..',
      '.ooooooooooooo..',
      '...odddddddddo..',
      '...odddkkkdddo..',
      '...ouuuuuuuuuo..',
      '...ooooooooooo..',
      '...odddddddddo..',
      '...odddkkkdddo..',
      '...ooooooooooo..'
    ], COMP_WIDTH),
    // 3: A manila folder is lifted up out of the open drawer
    normalizeRows([
      '....ooooooo.....',
      '....oyyyyyo.....',
      '....oyykkko.....',
      '...ooyyyyyoooo..',
      '...ocyykyyccco..',
      '.oommyyyyyyymo..',
      '.occccccccccco..',
      '.ouuukkkkuuuuo..',
      '.ooooooooooooo..',
      '...odddddddddo..',
      '...odddkkkdddo..',
      '...ouuuuuuuuuo..',
      '...ooooooooooo..',
      '...odddddddddo..',
      '...odddkkkdddo..',
      '...ooooooooooo..'
    ], COMP_WIDTH)
  ]);

  var MOVE_SPEED = 42; // CSS px / s (slightly slower than Ri)

  function makeHairStrand(segments) {
    var arr = [];
    for (var i = 0; i < (segments || 4); i++) {
      arr.push({ ox: 0, vx: 0, oy: 0 });
    }
    return arr;
  }

  function stepHairPhysics(state, vx, dt, reduced) {
    if (!state.hair) return;
    if (reduced) {
      ['left', 'right'].forEach(function (side) {
        var chain = state.hair[side];
        for (var i = 0; i < chain.length; i++) {
          chain[i].ox = 0;
          chain[i].vx = 0;
        }
      });
      return;
    }
    var safeDt = Math.max(0, Math.min(0.08, dt || 0.016));
    var wind = Math.sin(state.t * 2.4) * 1.1;
    ['left', 'right'].forEach(function (side) {
      var chain = state.hair[side];
      var outBias = side === 'left' ? -0.5 : 0.5;
      for (var i = 0; i < chain.length; i++) {
        var node = chain[i];
        // Keep root segment anchored directly to the head at all times.
        if (i === 0) {
          node.ox = 0;
          node.vx = 0;
          continue;
        }
        var parentOx = chain[i - 1].ox;
        // Drag opposite to horizontal movement + soft spring back + gentle air sway
        var sway = outBias * 0.25 + wind * 0.35 - vx * 0.012;
        var maxStep = 1.4;
        var delta = Math.max(-maxStep, Math.min(maxStep, sway));
        var target = parentOx + delta;
        target = Math.max(-4.5, Math.min(4.5, target));
        var k = 22;
        var damp = 0.78;
        node.vx += (target - node.ox) * k * safeDt;
        node.vx *= damp;
        node.ox += node.vx * safeDt * 10;
        // Clamp each segment close to its parent so the ponytail stays connected.
        node.ox = Math.max(parentOx - maxStep, Math.min(parentOx + maxStep, node.ox));
        node.ox = Math.max(-4.5, Math.min(4.5, node.ox));
      }
    });
  }

  function drawHairStrands(ctx, state, drawX, drawY, s, flipX) {
    if (!state || !state.hair) return;
    ctx.save();
    ['left', 'right'].forEach(function (side) {
      var chain = state.hair[side];
      var baseCol = side === 'left' ? 1.5 : (WIDTH - 3.5);
      if (flipX) baseCol = (WIDTH - 2) - baseCol;
      var anchorX = drawX + baseCol * s;
      var anchorY = drawY + 11 * s;
      for (var i = 0; i < chain.length; i++) {
        var node = chain[i];
        var segW = Math.max(2, Math.round((2.6 - i * 0.35) * s));
        var segH = Math.max(2, Math.round(2.9 * s));
        var px = Math.round(anchorX + node.ox * s);
        var py = Math.round(anchorY + i * 2.5 * s);
        ctx.fillStyle = '#0d0b10';
        ctx.fillRect(px, py, segW, segH);
        if (i < 2) {
          ctx.fillStyle = '#2e2a3a';
          ctx.fillRect(px, py, Math.max(1, Math.round(segW * 0.45)), Math.max(1, Math.round(segH * 0.6)));
        }
      }
    });
    ctx.restore();
  }

  function createState(rng, opts) {
    var r = typeof rng === 'function' ? rng : Math.random;
    var o = opts || {};
    return {
      x: 0,
      y: 0,
      prevX: 0,
      vx: 0,
      variant: o.variant || 'desktop', // 'desktop' | 'login'
      initialized: false,
      mode: 'idle',         // 'idle' | 'walk' | 'visitRi' | 'visitDog' | 'toDesk' | 'work' | 'talk' | 'watchClimb' | 'standUp'
      anim: 'idle',
      frame: 0,
      t: 0,
      animTimer: 0,
      modeTimer: 4 + r() * 6,
      blinkTimer: 2.5 + r() * 3.5,
      blinkActive: 0,
      targetX: 0,
      deskCooldown: 30 + r() * 60,
      facingLeft: true,
      talking: false,
      thinking: false,
      petTimer: 0,
      surpriseTimer: 0,
      presentTimer: 0,
      waveTimer: 0,
      visible: true,
      talkCooldown: 0,
      hair: {
        left: makeHairStrand(4),
        right: makeHairStrand(4)
      },
      loginDir: 1,
      desk: {
        active: false,
        alpha: 0,
        x: 0,
        screenIdx: 0,
        screenTimer: 0
      },
      reducedMotion: false
    };
  }

  function stepLogin(state, width, baseScale, dt) {
    if (!state) return;
    var s = Math.max(1, Math.round(baseScale || 1));
    var w = Math.max(60, width || 300);
    var sw = WIDTH * s;
    var safeDt = Math.max(0, Math.min(0.1, dt || 0));
    state.t += safeDt;
    if (!state.initialized) {
      state.x = Math.round(Math.max(8, w * 0.22));
      state.prevX = state.x;
      state.y = Math.max(0, 14 * s - HEIGHT * s + 10 * s);
      state.initialized = true;
    }
    var prev = state.x;
    if (safeDt > 0) {
      var minX = 8;
      var maxX = Math.max(minX + 10, w - sw - 64);
      state.x += state.loginDir * 22 * safeDt;
      if (state.x <= minX) {
        state.x = minX;
        state.loginDir = 1;
        state.facingLeft = false;
      } else if (state.x >= maxX) {
        state.x = maxX;
        state.loginDir = -1;
        state.facingLeft = true;
      }
      state.vx = (state.x - prev) / safeDt;
    } else {
      state.vx = 0;
    }
    state.anim = 'idle';
    state.animTimer += safeDt;
    if (state.animTimer >= 0.45) {
      state.animTimer = 0;
      state.frame = (state.frame + 1) % ANIMATIONS.idle.length;
    }
    stepHairPhysics(state, state.vx, safeDt, safeDt === 0);
  }

  function clampX(x, sw, vw) {
    var margin = 12;
    return Math.max(margin, Math.min(Math.max(margin, vw - sw - margin), x));
  }

  function setTalking(state, talking) {
    if (!state) return;
    var next = Boolean(talking);
    state.talking = next;
    if (next) {
      state.mode = 'talk';
      state.anim = state.thinking ? 'think' : 'talk';
      state.frame = 0;
    } else if (state.mode === 'talk') {
      state.thinking = false;
      state.mode = 'idle';
      state.anim = 'idle';
      state.modeTimer = 3.5;
      state.talkCooldown = 2.0;
    }
  }

  function setThinking(state, thinking) {
    if (!state) return;
    state.thinking = Boolean(thinking);
    if (state.thinking) {
      state.anim = 'think';
      state.frame = 0;
    } else if (state.talking) {
      state.anim = 'talk';
    }
  }

  function setPetted(state, durationMs) {
    if (!state) return;
    state.petTimer = Math.max(state.petTimer, (durationMs || 1100) / 1000);
  }

  function setSurprised(state, durationMs) {
    if (!state) return;
    state.surpriseTimer = Math.max(state.surpriseTimer, (durationMs || 900) / 1000);
  }

  function setPresenting(state, durationMs) {
    if (!state) return;
    state.presentTimer = Math.max(state.presentTimer, (durationMs || 2600) / 1000);
  }

  function setWaving(state, durationMs) {
    if (!state) return;
    state.waveTimer = Math.max(state.waveTimer, (durationMs || 1800) / 1000);
  }

  function interrupt(state) {
    if (!state) return;
    if (state.mode === 'work' || state.desk.active) {
      state.desk.active = false;
      state.desk.alpha = 0;
    }
    state.mode = 'idle';
    state.anim = 'idle';
    state.frame = 0;
    state.modeTimer = 2.5;
  }

  function pickNextMode(state, ctx, rng, sw, vw) {
    // Chance to do random data work at workstation
    if (state.deskCooldown <= 0) {
      state.deskCooldown = 35 + rng() * 55;
      var deskX = clampX(vw - sw - 64 - Math.round(rng() * 140), sw, vw);
      state.desk.x = deskX;
      state.targetX = deskX;
      state.mode = 'toDesk';
      state.anim = 'walk';
      return;
    }

    var roll = rng();
    if (roll < 0.25 && ctx.ri && ctx.ri.active && !ctx.ri.climbing) {
      var riSpot = clampX(ctx.ri.x + (state.x < ctx.ri.x ? -sw - 10 : (ctx.ri.w || sw) + 10), sw, vw);
      state.targetX = riSpot;
      state.mode = 'visitRi';
      state.anim = 'walk';
      return;
    }
    if (roll < 0.42 && Array.isArray(ctx.dogs) && ctx.dogs.length > 0) {
      var dog = ctx.dogs[Math.floor(rng() * ctx.dogs.length)];
      if (dog && typeof dog.x === 'number') {
        state.targetX = clampX(dog.x - sw * 0.6, sw, vw);
        state.mode = 'visitDog';
        state.anim = 'walk';
        return;
      }
    }
    state.targetX = clampX(24 + rng() * Math.max(40, vw - sw - 48), sw, vw);
    state.mode = 'walk';
    state.anim = 'walk';
  }

  function step(state, ctx, dt, opts) {
    if (!state) return;
    var o = opts || {};
    var c = ctx || {};
    var rng = typeof o.rng === 'function' ? o.rng : Math.random;
    var scale = Math.max(1, Math.round(c.scale || 3));
    var sw = WIDTH * scale;
    var vw = c.vw || 1024;
    var floorY = typeof c.floorY === 'number' ? c.floorY : 600;
    var reduced = Boolean(c.reducedMotion || o.reducedMotion);
    state.reducedMotion = reduced;

    if (!state.initialized) {
      state.x = clampX(Math.round(vw * 0.78) - Math.round(sw / 2), sw, vw);
      state.y = floorY;
      state.targetX = state.x;
      state.desk.x = state.x;
      state.initialized = true;
    } else if (!o.floating) {
      state.y = floorY;
      state.x = clampX(state.x, sw, vw);
    } else {
      state.x = clampX(state.x, sw, vw);
    }

    if (reduced) {
      state.anim = 'idle';
      state.frame = 0;
      state.mode = 'idle';
      state.desk.alpha = state.desk.active ? 1 : 0;
      return;
    }

    if (o.floating) {
      var floatDt = Math.max(0, Math.min(0.2, dt || 0));
      state.t += floatDt;
      state.vx = floatDt > 0 ? (state.x - (state.prevX || state.x)) / floatDt : 0;
      state.prevX = state.x;
      state.anim = state.surprised ? 'surprised' : 'idle';
      stepHairPhysics(state, state.vx, floatDt, false);
      return;
    }

    var safeDt = Math.max(0, Math.min(0.2, dt || 0));
    state.t += safeDt;
    if (state.talkCooldown > 0) state.talkCooldown = Math.max(0, state.talkCooldown - safeDt);
    if (state.petTimer > 0) state.petTimer = Math.max(0, state.petTimer - safeDt);
    if (state.surpriseTimer > 0) state.surpriseTimer = Math.max(0, state.surpriseTimer - safeDt);
    if (state.presentTimer > 0) state.presentTimer = Math.max(0, state.presentTimer - safeDt);
    if (state.waveTimer > 0) state.waveTimer = Math.max(0, state.waveTimer - safeDt);
    if (state.blinkActive > 0) state.blinkActive = Math.max(0, state.blinkActive - safeDt);
    if (state.mode !== 'work' && state.mode !== 'toDesk') {
      state.deskCooldown -= safeDt;
    }

    // Fade desk prop in/out
    if (state.desk.active) {
      state.desk.alpha = Math.min(1, state.desk.alpha + safeDt * 2.5);
      state.desk.screenTimer += safeDt;
      if (state.desk.screenTimer >= 0.65) {
        state.desk.screenTimer = 0;
        state.desk.screenIdx = (state.desk.screenIdx + 1) % COMPUTER_FRAMES.length;
      }
    } else if (state.desk.alpha > 0) {
      state.desk.alpha = Math.max(0, state.desk.alpha - safeDt * 2.2);
    }

    // Temporary reaction overrides (outside active dialog)
    if (state.talking || state.mode === 'talk') {
      state.mode = 'talk';
      state.desk.active = false;
      state.anim = state.thinking ? 'think' : (state.presentTimer > 0 ? 'present' : 'talk');
    } else if (c.ri && c.ri.climbing && state.mode !== 'work') {
      state.mode = 'watchClimb';
      state.facingLeft = c.ri.x < state.x;
      state.anim = 'clap';
    } else if (state.surpriseTimer > 0) {
      state.anim = 'surprised';
    } else if (state.petTimer > 0) {
      state.anim = 'pet';
    } else if (state.waveTimer > 0) {
      state.anim = 'wave';
    } else if (state.presentTimer > 0) {
      state.anim = 'present';
    } else {
      // State machine
      if (state.mode === 'watchClimb' && !(c.ri && c.ri.climbing)) {
        state.mode = 'idle';
        state.modeTimer = 2 + rng() * 3;
      }

      if (state.mode === 'idle') {
        state.anim = 'idle';
        state.modeTimer -= safeDt;
        if (state.modeTimer <= 0) {
          pickNextMode(state, c, rng, sw, vw);
        }
      } else if (state.mode === 'walk' || state.mode === 'visitRi' || state.mode === 'visitDog' || state.mode === 'toDesk') {
        var dx = state.targetX - state.x;
        if (Math.abs(dx) <= 3) {
          state.x = state.targetX;
          if (state.mode === 'toDesk') {
            state.desk.active = true;
            state.desk.x = state.x;
            state.mode = 'sitDown';
            state.modeTimer = 0.6;
            state.anim = 'sit_down';
            state.facingLeft = false;
          } else if (state.mode === 'visitRi') {
            state.mode = 'chat';
            state.modeTimer = 3.2;
            state.anim = 'chat';
            if (c.ri) state.facingLeft = c.ri.x < state.x;
          } else if (state.mode === 'visitDog') {
            state.petTimer = 1.6;
            state.mode = 'idle';
            state.modeTimer = 3.0;
            state.anim = 'pet';
          } else {
            state.mode = 'idle';
            state.modeTimer = 4 + rng() * 6;
            state.anim = 'idle';
          }
        } else {
          var stepDist = MOVE_SPEED * safeDt;
          state.facingLeft = dx < 0;
          state.x += Math.sign(dx) * Math.min(Math.abs(dx), stepDist);
          state.anim = 'walk';
        }
      } else if (state.mode === 'sitDown') {
        state.modeTimer -= safeDt;
        state.anim = 'sit_down';
        if (state.modeTimer <= 0) {
          state.mode = 'work';
          state.modeTimer = 10 + rng() * 14;
          state.anim = 'type';
        }
      } else if (state.mode === 'work') {
        state.modeTimer -= safeDt;
        state.anim = (Math.floor(state.t / 3.2) % 3 === 0) ? 'read' : 'type';
        state.facingLeft = false;
        if (state.modeTimer <= 0) {
          state.mode = 'standUp';
          state.modeTimer = 0.6;
          state.anim = 'stand_up';
        }
      } else if (state.mode === 'standUp') {
        state.modeTimer -= safeDt;
        state.anim = 'stand_up';
        if (state.modeTimer <= 0) {
          state.desk.active = false;
          state.mode = 'idle';
          state.modeTimer = 4 + rng() * 5;
          state.anim = 'idle';
        }
      } else if (state.mode === 'chat') {
        state.modeTimer -= safeDt;
        state.anim = 'chat';
        if (state.modeTimer <= 0) {
          state.mode = 'idle';
          state.modeTimer = 3 + rng() * 5;
          state.anim = 'idle';
        }
      }
    }

    // Blink timer when idle
    if (state.anim === 'idle') {
      state.blinkTimer -= safeDt;
      if (state.blinkTimer <= 0) {
        state.blinkActive = 0.16;
        state.blinkTimer = 3 + rng() * 4;
      }
    }

    // Track horizontal velocity & update ragdoll black hair strands on both sides
    state.vx = safeDt > 0 ? (state.x - (state.prevX || state.x)) / safeDt : 0;
    state.prevX = state.x;
    stepHairPhysics(state, state.vx, safeDt, reduced);

    // Advance animation frame
    var activeAnim = (state.anim === 'idle' && state.blinkActive > 0) ? 'blink' : state.anim;
    var frames = ANIMATIONS[activeAnim] || ANIMATIONS.idle;
    var fps = (activeAnim === 'walk' || activeAnim === 'type') ? 6 : 3;
    state.animTimer += safeDt;
    if (state.animTimer >= 1 / fps) {
      state.animTimer = 0;
      state.frame = (state.frame + 1) % frames.length;
    } else if (state.frame >= frames.length) {
      state.frame = 0;
    }
  }

  function drawGrid(ctx, frame, pal, x, y, scale, flipX, alpha) {
    if (!ctx || !frame) return;
    var w = frame[0].length;
    var h = frame.length;
    var s = Math.max(1, Math.round(scale));
    ctx.save();
    if (typeof alpha === 'number' && alpha < 1) {
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    }
    var ox = Math.round(x);
    var oy = Math.round(y);
    for (var row = 0; row < h; row++) {
      var line = frame[row];
      for (var col = 0; col < w; col++) {
        var ch = line[col];
        var color = pal[ch];
        if (!color) continue;
        ctx.fillStyle = color;
        var drawCol = flipX ? (w - 1 - col) : col;
        ctx.fillRect(ox + drawCol * s, oy + row * s, s, s);
      }
    }
    ctx.restore();
  }

  function drawShadow(ctx, state, scale) {
    if (!ctx || !state || !state.visible) return;
    var s = Math.max(1, Math.round(scale || 3));
    var shadowY = Math.round(state.y + (HEIGHT - 3) * s);
    var shadowW = Math.round((12 + (state.reducedMotion ? 0 : Math.sin(state.t * 3.2) * 1.2)) * s);
    var shadowX = Math.round(state.x + (WIDTH * s - shadowW) / 2);
    ctx.save();
    ctx.fillStyle = state.variant === 'login' ? 'rgba(136, 232, 255, 0.20)' : 'rgba(0, 0, 0, 0.28)';
    ctx.fillRect(shadowX, shadowY, shadowW, Math.max(2, s));
    ctx.restore();
  }

  function draw(ctx, state, scale, opts) {
    if (!ctx || !state || !state.visible) return;
    var o = opts || {};
    var s = Math.max(1, Math.round(scale || 3));

    // Workstation prop drawn slightly to her right
    if (state.desk && state.desk.alpha > 0.01) {
      var compFrame = COMPUTER_FRAMES[state.desk.screenIdx % COMPUTER_FRAMES.length];
      var compX = Math.round(state.desk.x + (WIDTH - 2) * s);
      var compY = Math.round(state.y + (HEIGHT - COMP_HEIGHT) * s);
      drawGrid(ctx, compFrame, COMPUTER_PALETTE, compX, compY, s, false, state.desk.alpha);
    }

    var activeAnim = (state.anim === 'idle' && state.blinkActive > 0) ? 'blink' : state.anim;
    var frames = ANIMATIONS[activeAnim] || ANIMATIONS.idle;
    var frame = frames[state.frame % frames.length];
    var pal = state.variant === 'login' ? LOGIN_PALETTE : PALETTE;

    // Gentle hover bob above the ground + soft shadow underneath (drawn earlier when skipShadow is true)
    var hoverOffset = state.reducedMotion ? 0 : Math.round(Math.sin(state.t * 3.2) * 1.8 * s);
    var drawY = state.y + hoverOffset - 2 * s;
    if (!o.skipShadow) {
      drawShadow(ctx, state, s);
    }

    // Draw flowing ragdoll black hair strands behind/beside both sides of the orb
    drawHairStrands(ctx, state, state.x, drawY, s, state.facingLeft);
    drawGrid(ctx, frame, pal, state.x, drawY, s, state.facingLeft, 1);

    // Draw small circular eyes over the face (except while blinking)
    if (activeAnim !== 'blink' && typeof ctx.arc === 'function') {
      var eyeCols = state.facingLeft ? [WIDTH - 16, WIDTH - 10] : [10, 16];
      var eyeY = drawY + 15 * s;
      var eyeR = Math.max(1.8, 0.95 * s);
      var glintR = Math.max(0.7, 0.36 * s);
      var lookY = activeAnim === 'think' ? -0.35 * s : 0;
      ctx.save();
      for (var ei = 0; ei < eyeCols.length; ei++) {
        var ex = state.x + eyeCols[ei] * s;
        ctx.fillStyle = '#14121b';
        ctx.beginPath();
        ctx.arc(ex, eyeY, eyeR, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(ex - eyeR * 0.32, eyeY - eyeR * 0.32 + lookY, glintR, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Subtle "..." thinking indicator above her head when analyzing
    if (state.thinking) {
      var dotY = Math.round(state.y + hoverOffset + 1 * s);
      var dotX = Math.round(state.x + (WIDTH * s) / 2 - 4 * s);
      var pulse = Math.floor(state.t * 4) % 3;
      ctx.save();
      for (var i = 0; i < 3; i++) {
        ctx.fillStyle = i <= pulse ? '#e0a82e' : '#8f0f14';
        ctx.fillRect(dotX + i * 3 * s, dotY, s * 1.6, s * 1.6);
      }
      ctx.restore();
    }
  }

  function getBounds(state, scale) {
    var s = Math.max(1, Math.round(scale || 3));
    return {
      left: Math.round(state ? state.x : 0),
      top: Math.round(state ? state.y : 0),
      width: WIDTH * s,
      height: HEIGHT * s
    };
  }

  var RiMemory = Object.freeze({
    WIDTH: WIDTH,
    HEIGHT: HEIGHT,
    COMP_WIDTH: COMP_WIDTH,
    COMP_HEIGHT: COMP_HEIGHT,
    PALETTE: PALETTE,
    LOGIN_PALETTE: LOGIN_PALETTE,
    COMPUTER_PALETTE: COMPUTER_PALETTE,
    ANIMATIONS: ANIMATIONS,
    COMPUTER_FRAMES: COMPUTER_FRAMES,
    createState: createState,
    step: step,
    stepLogin: stepLogin,
    drawShadow: drawShadow,
    draw: draw,
    getBounds: getBounds,
    setTalking: setTalking,
    setThinking: setThinking,
    setPetted: setPetted,
    setSurprised: setSurprised,
    setPresenting: setPresenting,
    setWaving: setWaving,
    interrupt: interrupt
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = RiMemory;
  }
  if (root) {
    root.RCRiMemory = RiMemory;
  }
})(typeof window !== 'undefined' ? window : globalThis);
