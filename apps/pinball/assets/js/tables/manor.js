function drawManorArt(ctx, w, h) {
  // Haunted night fog backdrop
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#0a0818');
  bg.addColorStop(0.35, '#19102e');
  bg.addColorStop(0.7, '#0f2021');
  bg.addColorStop(1, '#080710');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Glowing full moon
  const moonG = ctx.createRadialGradient(182, 165, 14, 182, 165, 115);
  moonG.addColorStop(0, 'rgba(205, 255, 215, 0.72)');
  moonG.addColorStop(0.4, 'rgba(98, 224, 150, 0.24)');
  moonG.addColorStop(1, 'rgba(98, 224, 150, 0)');
  ctx.fillStyle = moonG;
  ctx.beginPath();
  ctx.arc(182, 165, 115, 0, Math.PI * 2);
  ctx.fill();

  // Eerie purple fog pools
  const fogs = [
    { x: 96, y: 460, r: 120, c: 'rgba(130, 56, 200, 0.22)' },
    { x: 266, y: 480, r: 110, c: 'rgba(66, 214, 134, 0.18)' },
    { x: 182, y: 650, r: 140, c: 'rgba(110, 48, 178, 0.22)' }
  ];
  for (const f of fogs) {
    const g = ctx.createRadialGradient(f.x, f.y, 12, f.x, f.y, f.r);
    g.addColorStop(0, f.c);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Bat silhouettes
  const bats = [
    { x: 110, y: 175, s: 1.0 },
    { x: 256, y: 150, s: 0.85 },
    { x: 192, y: 372, s: 1.25 }
  ];
  ctx.fillStyle = 'rgba(12, 8, 22, 0.78)';
  for (const b of bats) {
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.scale(b.s, b.s);
    ctx.beginPath();
    ctx.moveTo(0, 4);
    ctx.quadraticCurveTo(-12, -10, -24, 0);
    ctx.quadraticCurveTo(-12, 2, -6, 9);
    ctx.lineTo(0, 5);
    ctx.lineTo(6, 9);
    ctx.quadraticCurveTo(12, 2, 24, 0);
    ctx.quadraticCurveTo(12, -10, 0, 4);
    ctx.fill();
    ctx.restore();
  }

  // Crypt trapdoor stone outline
  ctx.fillStyle = 'rgba(26, 22, 38, 0.9)';
  ctx.strokeStyle = '#53e68d';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(182, 435, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Floor gothic arches
  ctx.strokeStyle = 'rgba(148, 92, 214, 0.28)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(182, 610, 88, Math.PI, 0);
  ctx.stroke();
}

const MISSIONS = [
  { id: 'multiball', text: 'Lock 3 Balls in Crypt', goal: 3, reward: 15000 }
];

const manor = {
  id: 'manor',
  name: 'Haunted Manor',
  shortName: 'Manor',
  difficulty: 'HARD',
  gravityDeg: 7.5,
  ballSaveSec: 6,
  extraBallScore: 150000,
  audioPalette: {
    wave: 'square',
    bumperBase: 196,
    slingBase: 120,
    targetBase: 311,
    rolloverBase: 466,
    scale: [1, 1.06, 1.19, 1.33, 1.5, 1.59]
  },
  theme: {
    cabinetBg: '#08050f',
    rail: '#6d3fa0',
    railAccent: '#58eb96',
    panelTitle: '#87ffb3',
    panelBg: '#19102e',
    accent: '#58eb96',
    bumperPrimary: '#d9ffe8',
    bumperRing: '#7c34c4',
    flipper: '#58eb96',
    sling: '#9b52e8',
    art: drawManorArt
  },
  walls: [
    // Top outer arch
    { type: 'arc', cx: 200, cy: 200, r: 184, start: -Math.PI, end: 0, side: 'inner' },
    // Outer side walls
    { type: 'line', x1: 16, y1: 200, x2: 16, y2: 670 },
    { type: 'line', x1: 384, y1: 200, x2: 384, y2: 750 },
    // Plunger lane divider & floor
    { type: 'line', x1: 348, y1: 215, x2: 348, y2: 750 },
    { type: 'line', x1: 348, y1: 718, x2: 384, y2: 718 },
    // One-way exit gate
    { type: 'line', x1: 348, y1: 215, x2: 384, y2: 202, oneWay: true, blockNormal: { x: -0.34, y: -0.94 } },
    // Lower aprons toward drain
    { type: 'line', x1: 16, y1: 670, x2: 138, y2: 778 },
    { type: 'line', x1: 348, y1: 670, x2: 226, y2: 778 },
    // Inlane guides feeding flippers
    { type: 'line', x1: 46, y1: 565, x2: 46, y2: 646 },
    { type: 'line', x1: 46, y1: 646, x2: 104, y2: 695 },
    { type: 'line', x1: 318, y1: 565, x2: 318, y2: 646 },
    { type: 'line', x1: 318, y1: 646, x2: 260, y2: 695 },
    // Left slingshot backing walls
    { type: 'line', x1: 78, y1: 558, x2: 78, y2: 622 },
    { type: 'line', x1: 78, y1: 622, x2: 120, y2: 650 },
    // Right slingshot backing walls
    { type: 'line', x1: 286, y1: 558, x2: 286, y2: 622 },
    { type: 'line', x1: 286, y1: 622, x2: 244, y2: 650 },
    // Upper rollover dividers
    { type: 'line', x1: 155, y1: 92, x2: 155, y2: 140 },
    { type: 'line', x1: 209, y1: 92, x2: 209, y2: 140 },
    // Narrow upper loop guide
    { type: 'arc', cx: 182, cy: 255, r: 106, start: -Math.PI * 0.86, end: -Math.PI * 0.62, side: 'outer' },
    { type: 'arc', cx: 182, cy: 255, r: 106, start: -Math.PI * 0.38, end: -Math.PI * 0.14, side: 'outer' }
  ],
  posts: [
    { x: 46, y: 565, r: 5 },
    { x: 318, y: 565, r: 5 },
    { x: 155, y: 92, r: 4 },
    { x: 209, y: 92, r: 4 },
    { x: 155, y: 140, r: 4 },
    { x: 209, y: 140, r: 4 }
  ],
  // 4 smaller bumpers clustered tightly
  bumpers: [
    { id: 'hb1', x: 136, y: 222, r: 17, kick: 500, score: 650 },
    { id: 'hb2', x: 228, y: 222, r: 17, kick: 500, score: 650 },
    { id: 'hb3', x: 152, y: 294, r: 17, kick: 500, score: 650 },
    { id: 'hb4', x: 212, y: 294, r: 17, kick: 500, score: 650 }
  ],
  slings: [
    { id: 'hsL', x1: 78, y1: 558, x2: 120, y2: 650, kick: 420, score: 150 },
    { id: 'hsR', x1: 286, y1: 558, x2: 244, y2: 650, kick: 420, score: 150 }
  ],
  targets: [
    { id: 'ht1', bank: 'crypt', x1: 96, y1: 378, x2: 112, y2: 405, score: 500 },
    { id: 'ht2', bank: 'crypt', x1: 252, y1: 405, x2: 268, y2: 378, score: 500 },
    { id: 'ht3', bank: 'crypt', x1: 162, y1: 525, x2: 202, y2: 525, score: 500 }
  ],
  rollovers: [
    { id: 'hr1', group: 'top', x: 128, y: 116, r: 10, score: 350, label: 'B' },
    { id: 'hr2', group: 'top', x: 182, y: 116, r: 10, score: 350, label: 'O' },
    { id: 'hr3', group: 'top', x: 236, y: 116, r: 10, score: 350, label: 'O' }
  ],
  spinners: [],
  ramps: [
    { id: 'upperLoop', label: 'GHOST LOOP', x1: 68, y1: 255, x2: 112, y2: 255, minUpSpeed: 100, score: 2000 }
  ],
  kickers: [
    { id: 'crypt', label: 'CRYPT', x: 182, y: 435, r: 19, holdSec: 1.1, score: 3000, ejectVx: 0, ejectVy: -520 }
  ],
  // Shorter flippers -> wider, harder gap
  flippers: {
    left: { x: 104, y: 695, length: 55, r: 7, restAngle: 0.48, activeAngle: -0.50 },
    right: { x: 260, y: 695, length: 55, r: 7, restAngle: Math.PI - 0.48, activeAngle: Math.PI + 0.50 }
  },
  plunger: { laneX: 348, ballX: 366, restY: 718, topY: 200 },
  drain: { y: 778 },
  missions: MISSIONS,

  initState() {
    return {
      targetsDown: {},
      litRollovers: {},
      lockedBalls: 0,
      multiballActive: false,
      specialText: 'CRYPT LOCK 0/3'
    };
  },

  rules(state, event) {
    const out = {
      scoreDelta: 0,
      messages: [],
      sound: null,
      hold: null,
      multDelta: 0,
      popup: null,
      startMultiball: 0,
      lockBall: false
    };
    const ts = state.tableState;

    if (event.type === 'kickerEnter' && event.id === 'crypt') {
      if (ts.multiballActive) {
        out.scoreDelta += event.score * 2;
        out.sound = 'kicker';
        out.popup = `CRYPT +${event.score * 2}`;
        out.hold = {
          kickerId: event.id,
          duration: 0.7,
          ejectVx: (Math.random() - 0.5) * 320,
          ejectVy: -520
        };
      } else {
        ts.lockedBalls += 1;
        if (ts.lockedBalls >= 3) {
          ts.lockedBalls = 0;
          ts.multiballActive = true;
          ts.specialText = 'MULTIBALL x2!';
          out.scoreDelta += 10000;
          out.sound = 'mission';
          out.popup = 'MULTIBALL!';
          out.startMultiball = 2; // spawn 2 extra balls (total 3 in play)
          out.messages.push(['CRYPT OPENED!', '3-BALL MULTIBALL!', '2x Bumpers & 30s Save']);
          out.hold = {
            kickerId: event.id,
            duration: 0.8,
            ejectVx: -140,
            ejectVy: -560
          };
        } else {
          ts.specialText = `CRYPT LOCK ${ts.lockedBalls}/3`;
          out.scoreDelta += event.score;
          out.sound = 'mission';
          out.popup = `LOCK ${ts.lockedBalls}/3`;
          out.lockBall = true;
          out.messages.push([`Ball ${ts.lockedBalls} Locked!`, 'Lock 3 for Multiball', `+${event.score.toLocaleString()} PTS`]);
        }
      }
    } else if (event.type === 'bumperHit') {
      const mult = ts.multiballActive ? 2 : 1;
      out.scoreDelta += event.score * mult;
      out.sound = 'bumper';
      if (ts.multiballActive) out.popup = `+${event.score * mult}`;
    } else if (event.type === 'targetHit') {
      ts.targetsDown[event.id] = true;
      out.scoreDelta += event.score;
      out.sound = 'target';
      out.popup = `+${event.score}`;
      if (['ht1', 'ht2', 'ht3'].every((id) => ts.targetsDown[id])) {
        ts.targetsDown = {};
        out.scoreDelta += 3500;
        out.multDelta = 1;
        out.popup = 'CURSE +3500!';
        out.messages.push(['Crypt Seals Broken!', 'Bonus Multiplier UP', '+3,500 PTS']);
      }
    } else if (event.type === 'rolloverHit' && event.group === 'top') {
      out.scoreDelta += event.score;
      out.sound = 'rollover';
      ts.litRollovers[event.id] = true;
      if (['hr1', 'hr2', 'hr3'].every((id) => ts.litRollovers[id])) {
        ts.litRollovers = {};
        out.multDelta = 1;
        out.scoreDelta += 2000;
        out.popup = 'BOO! MULT UP';
        out.messages.push(['BOO! Lanes Lit', 'Bonus Multiplier UP', '+2,000 PTS']);
      }
    } else if (event.type === 'rampHit') {
      out.scoreDelta += event.score;
      out.sound = 'ramp';
      out.popup = `${event.label} +${event.score}`;
      out.messages.push(['Ghost Loop!', `+${event.score.toLocaleString()} PTS`, ts.specialText]);
    } else if (event.type === 'slingHit') {
      out.scoreDelta += event.score;
      out.sound = 'sling';
    } else if (event.type === 'multiballEnded') {
      ts.multiballActive = false;
      ts.specialText = `CRYPT LOCK ${ts.lockedBalls}/3`;
      out.messages.push(['Multiball Ended', 'Back to single ball', 'Lock 3 to restart']);
    }

    return out;
  }
};

export default manor;
