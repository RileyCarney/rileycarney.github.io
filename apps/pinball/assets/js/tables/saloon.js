function drawSaloonArt(ctx, w, h) {
  // Warm desert sunset + saloon wood plank backdrop
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#5a2314');
  bg.addColorStop(0.28, '#8c3c1b');
  bg.addColorStop(0.45, '#3b2113');
  bg.addColorStop(1, '#24130a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Setting sun glow near top arch
  const sun = ctx.createRadialGradient(182, 175, 16, 182, 175, 130);
  sun.addColorStop(0, 'rgba(255, 224, 118, 0.85)');
  sun.addColorStop(0.45, 'rgba(242, 138, 48, 0.45)');
  sun.addColorStop(1, 'rgba(242, 138, 48, 0)');
  ctx.fillStyle = sun;
  ctx.beginPath();
  ctx.arc(182, 175, 130, 0, Math.PI * 2);
  ctx.fill();

  // Horizontal wood plank lines
  ctx.strokeStyle = 'rgba(20, 9, 4, 0.35)';
  ctx.lineWidth = 2;
  for (let y = 260; y < h; y += 34) {
    ctx.beginPath();
    ctx.moveTo(16, y);
    ctx.lineTo(348, y);
    ctx.stroke();
  }

  // Subtle vertical wood grain
  ctx.strokeStyle = 'rgba(255, 198, 128, 0.06)';
  ctx.lineWidth = 1;
  for (let x = 32; x < 348; x += 28) {
    ctx.beginPath();
    ctx.moveTo(x, 260);
    ctx.lineTo(x + (x % 56 === 0 ? 4 : -4), h);
    ctx.stroke();
  }

  // Wanted poster graphic
  ctx.save();
  ctx.translate(182, 370);
  ctx.rotate(-0.04);
  ctx.fillStyle = 'rgba(227, 198, 140, 0.24)';
  ctx.strokeStyle = 'rgba(218, 168, 86, 0.45)';
  ctx.lineWidth = 2;
  ctx.fillRect(-52, -32, 104, 68);
  ctx.strokeRect(-52, -32, 104, 68);
  ctx.fillStyle = 'rgba(255, 223, 145, 0.42)';
  ctx.font = 'bold 14px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('WANTED', 0, -10);
  ctx.font = 'bold 11px monospace';
  ctx.fillText('VAULT JACKPOT', 0, 12);
  ctx.restore();

  // Sheriff star in the lower playfield
  ctx.save();
  ctx.translate(182, 560);
  ctx.fillStyle = 'rgba(224, 174, 72, 0.22)';
  ctx.strokeStyle = 'rgba(255, 212, 108, 0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i < 10; i += 1) {
    const r = i % 2 === 0 ? 50 : 22;
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Bank vault circle ring
  const vg = ctx.createRadialGradient(256, 290, 5, 256, 290, 34);
  vg.addColorStop(0, '#ffd470');
  vg.addColorStop(0.6, '#7a541b');
  vg.addColorStop(1, '#2b1b08');
  ctx.fillStyle = vg;
  ctx.beginPath();
  ctx.arc(256, 290, 30, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#ffdf8c';
  ctx.lineWidth = 3;
  ctx.stroke();
}

const MISSIONS = [
  { id: 'wanted', text: 'Hit 4 Wanted Targets', goal: 4, reward: 10000 }
];

const saloon = {
  id: 'saloon',
  name: 'Wild West Saloon',
  shortName: 'Saloon',
  difficulty: 'MEDIUM',
  gravityDeg: 7.0,
  ballSaveSec: 8,
  extraBallScore: 120000,
  audioPalette: {
    wave: 'sawtooth',
    bumperBase: 260,
    slingBase: 160,
    targetBase: 440,
    rolloverBase: 620,
    scale: [1, 1.125, 1.25, 1.498, 1.68, 2]
  },
  theme: {
    cabinetBg: '#1c0e06',
    rail: '#c48f3d',
    railAccent: '#ffe08a',
    panelTitle: '#ffdf8c',
    panelBg: '#4a1f10',
    accent: '#f5a93d',
    bumperPrimary: '#fff0cc',
    bumperRing: '#a84220',
    flipper: '#e0a943',
    sling: '#d96b38',
    art: drawSaloonArt
  },
  walls: [
    // Top outer arch
    { type: 'arc', cx: 200, cy: 200, r: 184, start: -Math.PI, end: 0, side: 'inner' },
    // Outer side walls
    { type: 'line', x1: 16, y1: 200, x2: 16, y2: 645 },
    { type: 'line', x1: 384, y1: 200, x2: 384, y2: 750 },
    // Plunger lane divider & floor
    { type: 'line', x1: 348, y1: 215, x2: 348, y2: 750 },
    { type: 'line', x1: 348, y1: 718, x2: 384, y2: 718 },
    // One-way exit gate
    { type: 'line', x1: 348, y1: 215, x2: 384, y2: 202, oneWay: true, blockNormal: { x: -0.34, y: -0.94 } },
    // Lower aprons toward drain
    { type: 'line', x1: 16, y1: 645, x2: 138, y2: 755 },
    { type: 'line', x1: 348, y1: 645, x2: 226, y2: 755 },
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
    { type: 'line', x1: 155, y1: 95, x2: 155, y2: 145 },
    { type: 'line', x1: 209, y1: 95, x2: 209, y2: 145 },
    // Saloon bar rail guiding the left spinner lane
    { type: 'line', x1: 64, y1: 280, x2: 64, y2: 410 },
    { type: 'line', x1: 118, y1: 300, x2: 118, y2: 410 }
  ],
  posts: [
    { x: 46, y: 565, r: 5 },
    { x: 318, y: 565, r: 5 },
    { x: 155, y: 95, r: 4 },
    { x: 209, y: 95, r: 4 },
    { x: 155, y: 145, r: 4 },
    { x: 209, y: 145, r: 4 },
    { x: 64, y: 410, r: 5 },
    { x: 118, y: 410, r: 5 }
  ],
  bumpers: [
    { id: 'sb1', x: 162, y: 222, r: 23, kick: 470, score: 600 },
    { id: 'sb2', x: 238, y: 206, r: 21, kick: 470, score: 600 }
  ],
  slings: [
    { id: 'ssL', x1: 78, y1: 558, x2: 120, y2: 650, kick: 390, score: 150 },
    { id: 'ssR', x1: 286, y1: 558, x2: 244, y2: 650, kick: 390, score: 150 }
  ],
  // 4-bank Wanted shootout drop targets
  targets: [
    { id: 'w1', bank: 'wanted', x1: 128, y1: 455, x2: 150, y2: 455, score: 400 },
    { id: 'w2', bank: 'wanted', x1: 157, y1: 455, x2: 179, y2: 455, score: 400 },
    { id: 'w3', bank: 'wanted', x1: 186, y1: 455, x2: 208, y2: 455, score: 400 },
    { id: 'w4', bank: 'wanted', x1: 215, y1: 455, x2: 237, y2: 455, score: 400 }
  ],
  rollovers: [
    { id: 'sr1', group: 'top', x: 128, y: 120, r: 10, score: 300, label: 'W' },
    { id: 'sr2', group: 'top', x: 182, y: 120, r: 10, score: 300, label: 'E' },
    { id: 'sr3', group: 'top', x: 236, y: 120, r: 10, score: 300, label: 'S' }
  ],
  spinners: [
    { id: 'doors', label: 'SALOON', x1: 66, y1: 345, x2: 116, y2: 345, score: 250 }
  ],
  ramps: [],
  kickers: [
    { id: 'vault', label: 'VAULT', x: 256, y: 290, r: 18, holdSec: 1.0, score: 1500, ejectVx: -260, ejectVy: 340 }
  ],
  flippers: {
    left: { x: 104, y: 695, length: 60, r: 7, restAngle: 0.48, activeAngle: -0.50 },
    right: { x: 260, y: 695, length: 60, r: 7, restAngle: Math.PI - 0.48, activeAngle: Math.PI + 0.50 }
  },
  plunger: { laneX: 348, ballX: 366, restY: 718, topY: 200 },
  drain: { y: 778 },
  missions: MISSIONS,

  initState() {
    return {
      targetsDown: {},
      litRollovers: {},
      vaultOpen: false,
      jackpot: 10000,
      specialText: 'WANTED 0/4'
    };
  },

  rules(state, event) {
    const out = { scoreDelta: 0, messages: [], sound: null, hold: null, multDelta: 0, popup: null };
    const ts = state.tableState;

    if (event.type === 'targetHit') {
      ts.targetsDown[event.id] = true;
      out.scoreDelta += event.score;
      out.sound = 'target';
      out.popup = `+${event.score}`;
      const hitCount = ['w1', 'w2', 'w3', 'w4'].filter((id) => ts.targetsDown[id]).length;
      if (hitCount === 4) {
        ts.vaultOpen = true;
        ts.specialText = `VAULT OPEN ${ts.jackpot.toLocaleString()}`;
        out.sound = 'mission';
        out.popup = 'VAULT OPEN!';
        out.messages.push(['Shootout Won!', 'Vault is OPEN!', `Jackpot: ${ts.jackpot.toLocaleString()}`]);
      } else {
        ts.specialText = `WANTED ${hitCount}/4`;
      }
    } else if (event.type === 'spinnerHit') {
      ts.jackpot += 500;
      out.scoreDelta += event.score;
      out.sound = 'spinner';
      out.popup = `JACKPOT +500`;
      if (ts.vaultOpen) {
        ts.specialText = `VAULT OPEN ${ts.jackpot.toLocaleString()}`;
      }
    } else if (event.type === 'kickerEnter' && event.id === 'vault') {
      if (ts.vaultOpen) {
        const jp = ts.jackpot;
        out.scoreDelta += jp;
        out.sound = 'mission';
        out.popup = `JACKPOT ${jp}!`;
        out.messages.push(['VAULT JACKPOT!', `+${jp.toLocaleString()} PTS`, 'Targets Reset']);
        ts.vaultOpen = false;
        ts.jackpot = 10000;
        ts.targetsDown = {};
        ts.specialText = 'WANTED 0/4';
      } else {
        out.scoreDelta += event.score;
        out.sound = 'kicker';
        out.popup = `+${event.score}`;
        out.messages.push(['Vault Locked!', 'Clear 4 Wanted Targets', `Jackpot: ${ts.jackpot.toLocaleString()}`]);
      }
      out.hold = {
        kickerId: event.id,
        duration: event.kicker.holdSec,
        ejectVx: -280 + (Math.random() - 0.5) * 90,
        ejectVy: 340
      };
    } else if (event.type === 'rolloverHit' && event.group === 'top') {
      out.scoreDelta += event.score;
      out.sound = 'rollover';
      ts.litRollovers[event.id] = true;
      if (['sr1', 'sr2', 'sr3'].every((id) => ts.litRollovers[id])) {
        ts.litRollovers = {};
        out.multDelta = 1;
        out.scoreDelta += 1500;
        out.popup = 'MULT UP!';
        out.messages.push(['West Complete!', 'Bonus Multiplier UP', '+1,500 PTS']);
      }
    } else if (event.type === 'bumperHit') {
      out.scoreDelta += event.score;
      out.sound = 'bumper';
    } else if (event.type === 'slingHit') {
      out.scoreDelta += event.score;
      out.sound = 'sling';
    }

    return out;
  }
};

export default saloon;
