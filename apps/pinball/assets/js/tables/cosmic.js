function drawCosmicArt(ctx, w, h) {
  // Deep-space navy/purple gradient
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#0a0d26');
  bg.addColorStop(0.45, '#13163d');
  bg.addColorStop(0.8, '#1a123a');
  bg.addColorStop(1, '#09091a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Nebula glow blobs
  const nebulae = [
    { x: 110, y: 180, r: 130, c0: 'rgba(130, 82, 235, 0.30)', c1: 'rgba(130, 82, 235, 0)' },
    { x: 265, y: 290, r: 120, c0: 'rgba(220, 74, 128, 0.22)', c1: 'rgba(220, 74, 128, 0)' },
    { x: 182, y: 470, r: 140, c0: 'rgba(62, 168, 255, 0.24)', c1: 'rgba(62, 168, 255, 0)' },
    { x: 182, y: 680, r: 130, c0: 'rgba(155, 92, 255, 0.28)', c1: 'rgba(155, 92, 255, 0)' }
  ];
  for (const n of nebulae) {
    const g = ctx.createRadialGradient(n.x, n.y, 10, n.x, n.y, n.r);
    g.addColorStop(0, n.c0);
    g.addColorStop(1, n.c1);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Deterministic starfield
  let seed = 4219;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 120; i += 1) {
    const sx = 20 + rand() * 324;
    const sy = 20 + rand() * 720;
    const sr = rand() > 0.85 ? 1.8 : 0.9;
    ctx.fillStyle = rand() > 0.7 ? 'rgba(170, 210, 255, 0.85)' : 'rgba(255, 255, 255, 0.6)';
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle circuit / crack lines radiating from central planet
  ctx.strokeStyle = 'rgba(102, 178, 255, 0.18)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 10; i += 1) {
    const a = (i / 10) * Math.PI * 2 + 0.2;
    ctx.beginPath();
    ctx.moveTo(182 + Math.cos(a) * 58, 470 + Math.sin(a) * 58);
    ctx.lineTo(182 + Math.cos(a) * 125, 470 + Math.sin(a) * 125);
    ctx.stroke();
  }

  // Central Space Cadet planet graphic
  const planetG = ctx.createRadialGradient(174, 460, 6, 182, 470, 56);
  planetG.addColorStop(0, '#59d2ff');
  planetG.addColorStop(0.55, '#1d568c');
  planetG.addColorStop(1, '#10244a');
  ctx.fillStyle = planetG;
  ctx.beginPath();
  ctx.arc(182, 470, 56, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#c48cff';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(182, 470, 56, 0, Math.PI * 2);
  ctx.stroke();

  // Ring dots around planet
  for (let i = 0; i < 16; i += 1) {
    const a = (i / 16) * Math.PI * 2;
    ctx.fillStyle = i % 4 === 0 ? '#ffdf73' : '#9c63e8';
    ctx.beginPath();
    ctx.arc(182 + Math.cos(a) * 44, 470 + Math.sin(a) * 44, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  // Purple rocket blast starburst at bottom
  ctx.fillStyle = 'rgba(148, 86, 214, 0.48)';
  ctx.beginPath();
  ctx.moveTo(182, 625);
  ctx.lineTo(198, 675);
  ctx.lineTo(234, 650);
  ctx.lineTo(208, 695);
  ctx.lineTo(255, 735);
  ctx.lineTo(182, 725);
  ctx.lineTo(109, 735);
  ctx.lineTo(156, 695);
  ctx.lineTo(130, 650);
  ctx.lineTo(166, 675);
  ctx.closePath();
  ctx.fill();

  // Ramp stripe decoration (left lane)
  ctx.fillStyle = 'rgba(154, 108, 224, 0.28)';
  ctx.beginPath();
  ctx.moveTo(52, 445);
  ctx.lineTo(94, 445);
  ctx.lineTo(118, 280);
  ctx.lineTo(74, 280);
  ctx.closePath();
  ctx.fill();

  // Subtle floor arrows pointing to ramp & orbit
  ctx.fillStyle = '#ffdf73';
  ctx.beginPath();
  ctx.moveTo(76, 405);
  ctx.lineTo(86, 422);
  ctx.lineTo(66, 422);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#5ed6ff';
  ctx.beginPath();
  ctx.moveTo(288, 390);
  ctx.lineTo(298, 407);
  ctx.lineTo(278, 407);
  ctx.closePath();
  ctx.fill();
}

const MISSIONS = [
  { id: 'ramp', text: 'Hit Left Ramp 3x', goal: 3, reward: 10000 },
  { id: 'rollovers', text: 'Light Top Rollovers', goal: 3, reward: 8000 },
  { id: 'targets', text: 'Clear Mission Targets', goal: 3, reward: 12000 }
];

const cosmic = {
  id: 'cosmic',
  name: 'Cosmic Cadet',
  shortName: 'Cosmic',
  difficulty: 'EASY',
  gravityDeg: 6.5,
  ballSaveSec: 10,
  extraBallScore: 100000,
  audioPalette: {
    wave: 'triangle',
    bumperBase: 320,
    slingBase: 190,
    targetBase: 520,
    rolloverBase: 740,
    scale: [1, 1.125, 1.25, 1.5, 1.667, 2]
  },
  theme: {
    cabinetBg: '#07081a',
    rail: '#c44b5b',
    railAccent: '#ffcf6e',
    panelTitle: '#d4b8ff',
    panelBg: '#0a0d26',
    accent: '#63b8ff',
    bumperPrimary: '#f2f4ff',
    bumperRing: '#e04856',
    flipper: '#a896ff',
    sling: '#ff6e9f',
    art: drawCosmicArt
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
    // One-way exit gate (allows ball upward out of plunger lane, blocks return)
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
    { type: 'line', x1: 155, y1: 92, x2: 155, y2: 142 },
    { type: 'line', x1: 209, y1: 92, x2: 209, y2: 142 },
    // Subtle left ramp side guide
    { type: 'line', x1: 52, y1: 315, x2: 64, y2: 440 },
    // Right orbit deflector
    { type: 'line', x1: 306, y1: 310, x2: 300, y2: 410 }
  ],
  posts: [
    { x: 46, y: 565, r: 5 },
    { x: 318, y: 565, r: 5 },
    { x: 182, y: 742, r: 5 }, // forgiving center post (Easy)
    { x: 155, y: 92, r: 4 },
    { x: 209, y: 92, r: 4 },
    { x: 155, y: 142, r: 4 },
    { x: 209, y: 142, r: 4 }
  ],
  bumpers: [
    { id: 'b1', x: 132, y: 230, r: 22, kick: 450, score: 500 },
    { id: 'b2', x: 232, y: 230, r: 22, kick: 450, score: 500 },
    { id: 'b3', x: 182, y: 310, r: 22, kick: 470, score: 500 }
  ],
  slings: [
    { id: 'sL', x1: 78, y1: 558, x2: 120, y2: 650, kick: 360, score: 100 },
    { id: 'sR', x1: 286, y1: 558, x2: 244, y2: 650, kick: 360, score: 100 }
  ],
  targets: [
    { id: 'm1', bank: 'mission', x1: 112, y1: 362, x2: 128, y2: 388, score: 500 },
    { id: 'm2', bank: 'mission', x1: 236, y1: 388, x2: 252, y2: 362, score: 500 },
    { id: 'm3', bank: 'mission', x1: 162, y1: 392, x2: 202, y2: 392, score: 500 }
  ],
  rollovers: [
    { id: 'r1', group: 'top', x: 128, y: 118, r: 10, score: 300, label: 'A' },
    { id: 'r2', group: 'top', x: 182, y: 118, r: 10, score: 300, label: 'B' },
    { id: 'r3', group: 'top', x: 236, y: 118, r: 10, score: 300, label: 'C' },
    { id: 'iL', group: 'inlane', x: 62, y: 615, r: 9, score: 250, label: 'L' },
    { id: 'iR', group: 'inlane', x: 302, y: 615, r: 9, score: 250, label: 'R' }
  ],
  ramps: [
    { id: 'leftRamp', label: 'LEFT RAMP', x1: 60, y1: 345, x2: 96, y2: 345, minUpSpeed: 120, score: 2000 },
    { id: 'rightOrbit', label: 'ORBIT', x1: 296, y1: 350, x2: 336, y2: 350, minUpSpeed: 100, score: 1000 }
  ],
  spinners: [],
  kickers: [
    { id: 'planet', label: 'PLANET', x: 182, y: 470, r: 17, holdSec: 1.0, score: 5000, ejectVx: 0, ejectVy: -520 }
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
      missionIndex: -1,
      missionProgress: 0,
      missionActive: false,
      targetsDown: {},
      litRollovers: {},
      specialText: 'HIT MISSION TARGETS'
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
      const cleared = ['m1', 'm2', 'm3'].every((id) => ts.targetsDown[id]);
      if (cleared) {
        ts.targetsDown = {};
        if (ts.missionActive && MISSIONS[ts.missionIndex].id === 'targets') {
          const reward = MISSIONS[ts.missionIndex].reward;
          out.scoreDelta += reward;
          out.messages.push(['Mission Complete!', MISSIONS[ts.missionIndex].text, `+${reward.toLocaleString()} PTS`]);
          out.sound = 'mission';
          out.popup = `MISSION +${reward}`;
          ts.missionActive = false;
          ts.missionProgress = 0;
          ts.specialText = 'SELECT NEXT MISSION';
        } else {
          ts.missionIndex = (ts.missionIndex + 1) % MISSIONS.length;
          ts.missionProgress = 0;
          ts.missionActive = true;
          const m = MISSIONS[ts.missionIndex];
          out.messages.push(['Mission Selected', m.text, `Reward: ${m.reward.toLocaleString()}`]);
          out.sound = 'mission';
          ts.specialText = `${m.text.toUpperCase()}`;
        }
      }
    } else if (event.type === 'rolloverHit') {
      out.scoreDelta += event.score;
      out.sound = 'rollover';
      if (event.group === 'top') {
        ts.litRollovers[event.id] = true;
        if (['r1', 'r2', 'r3'].every((id) => ts.litRollovers[id])) {
          ts.litRollovers = {};
          out.multDelta = 1;
          out.scoreDelta += 1500;
          out.messages.push(['Top Lanes Complete!', 'Bonus Multiplier UP', '+1,500 PTS']);
          out.popup = 'MULT UP!';
          if (ts.missionActive && MISSIONS[ts.missionIndex].id === 'rollovers') {
            const reward = MISSIONS[ts.missionIndex].reward;
            out.scoreDelta += reward;
            ts.missionActive = false;
            ts.specialText = 'MISSION COMPLETE!';
            out.sound = 'mission';
            out.messages.push(['Mission Complete!', 'Light Top Rollovers', `+${reward.toLocaleString()} PTS`]);
          }
        }
      }
    } else if (event.type === 'rampHit') {
      out.scoreDelta += event.score;
      out.sound = 'ramp';
      out.popup = `${event.label} +${event.score}`;
      if (event.id === 'leftRamp' && ts.missionActive && MISSIONS[ts.missionIndex].id === 'ramp') {
        ts.missionProgress += 1;
        const m = MISSIONS[ts.missionIndex];
        ts.specialText = `RAMP ${ts.missionProgress}/${m.goal}`;
        if (ts.missionProgress >= m.goal) {
          out.scoreDelta += m.reward;
          out.sound = 'mission';
          out.messages.push(['Mission Complete!', m.text, `+${m.reward.toLocaleString()} PTS`]);
          out.popup = `MISSION +${m.reward}`;
          ts.missionActive = false;
          ts.missionProgress = 0;
          ts.specialText = 'SELECT NEXT MISSION';
        } else {
          out.messages.push(['Ramp Hit!', `${ts.missionProgress}/${m.goal} complete`, `+${event.score.toLocaleString()} PTS`]);
        }
      } else {
        out.messages.push([event.label + '!', `+${event.score.toLocaleString()} PTS`, ts.specialText]);
      }
    } else if (event.type === 'kickerEnter' && event.id === 'planet') {
      out.scoreDelta += event.score;
      out.sound = 'kicker';
      out.popup = `PLANET +${event.score}`;
      out.messages.push(['Planet Core!', 'Warp Ejection', `+${event.score.toLocaleString()} PTS`]);
      const angle = (Math.random() - 0.5) * 0.65;
      out.hold = {
        kickerId: event.id,
        duration: event.kicker.holdSec,
        ejectVx: Math.sin(angle) * 540,
        ejectVy: -Math.cos(angle) * 540
      };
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

export default cosmic;
