import assert from 'node:assert/strict';
import { BALL_RADIUS, FIXED_DT, GAME_STATES, MAX_SPEED, PLUNGER_MIN_SPEED } from '../assets/js/config.js';
import { PinballGame } from '../assets/js/game.js';
import {
  createBall,
  createFlipperStates,
  gravityFromDeg,
  isBallOnPlunger,
  stepPhysics,
  updateFlippers
} from '../assets/js/physics.js';

function test(name, fn) {
  fn();
  console.log('PASS:', name);
}

test('wall reflection reverses normal velocity and loses energy', () => {
  const table = {
    gravityDeg: 0,
    walls: [{ type: 'line', x1: 50, y1: 300, x2: 350, y2: 300 }],
    posts: [], bumpers: [], slings: [], targets: [], rollovers: [], kickers: [], spinners: [], ramps: []
  };
  const ball = createBall(200, 292, 100, 400);
  const events = [];
  stepPhysics([ball], table, null, FIXED_DT, events);
  assert.ok(ball.vy < 0, `Expected upward rebound, got vy=${ball.vy}`);
  assert.ok(Math.abs(ball.vy) < 400, `Expected energy loss, got vy=${ball.vy}`);
  assert.ok(ball.y <= 300 - BALL_RADIUS + 0.01, 'Ball should not penetrate wall');
});

test('substep anti-tunnelling prevents passing through thin wall at MAX_SPEED', () => {
  const table = {
    gravityDeg: 0,
    walls: [{ type: 'line', x1: 50, y1: 300, x2: 350, y2: 300 }],
    posts: [], bumpers: [], slings: [], targets: [], rollovers: [], kickers: [], spinners: [], ramps: []
  };
  const ball = createBall(200, 286, 0, MAX_SPEED);
  for (let i = 0; i < 6; i += 1) {
    stepPhysics([ball], table, null, FIXED_DT, []);
  }
  assert.ok(ball.y < 300, `Ball tunnelled through wall! y=${ball.y}`);
});

test('bumper adds outward radial kick and emits bumperHit', () => {
  const table = {
    gravityDeg: 0,
    walls: [],
    posts: [],
    bumpers: [{ id: 'b1', x: 200, y: 200, r: 22, kick: 450, score: 500 }],
    slings: [], targets: [], rollovers: [], kickers: [], spinners: [], ramps: []
  };
  const ball = createBall(200, 170, 0, 120);
  const events = [];
  stepPhysics([ball], table, null, FIXED_DT, events);
  const hits = events.filter((e) => e.type === 'bumperHit');
  assert.equal(hits.length, 1, 'Expected one bumperHit event');
  assert.ok(ball.vy <= -400, `Expected strong upward kick, got vy=${ball.vy}`);
});

test('flipper upward impulse increases with distance from pivot', () => {
  const table = {
    gravityDeg: 0,
    walls: [],
    posts: [], bumpers: [], slings: [], targets: [], rollovers: [], kickers: [], spinners: [], ramps: []
  };
  const flipCfg = {
    left: { x: 100, y: 695, length: 60, r: 7, restAngle: 0.48, activeAngle: -0.50 },
    right: { x: 260, y: 695, length: 60, r: 7, restAngle: Math.PI - 0.48, activeAngle: Math.PI + 0.50 }
  };

  const nearFlippers = createFlipperStates(flipCfg);
  const farFlippers = createFlipperStates(flipCfg);
  const nearBall = createBall(112, 682, 0, 40);
  const farBall = createBall(150, 700, 0, 40);

  for (let i = 0; i < 6; i += 1) {
    updateFlippers(nearFlippers, { left: true, right: false }, FIXED_DT, false);
    stepPhysics([nearBall], table, nearFlippers, FIXED_DT, []);
    updateFlippers(farFlippers, { left: true, right: false }, FIXED_DT, false);
    stepPhysics([farBall], table, farFlippers, FIXED_DT, []);
  }

  assert.ok(farBall.vy < nearBall.vy, `Expected stronger upward speed near tip (far=${farBall.vy}, near=${nearBall.vy})`);
});

test('one-way gate allows upward exit and blocks downward return', () => {
  const table = {
    gravityDeg: 0,
    walls: [
      { type: 'line', x1: 348, y1: 215, x2: 384, y2: 202, oneWay: true, blockNormal: { x: -0.34, y: -0.94 } }
    ],
    posts: [], bumpers: [], slings: [], targets: [], rollovers: [], kickers: [], spinners: [], ramps: []
  };

  // Upward pass
  const upBall = createBall(366, 224, 0, -600);
  for (let i = 0; i < 10; i += 1) {
    stepPhysics([upBall], table, null, FIXED_DT, []);
  }
  assert.ok(upBall.y < 190, `Expected ball to pass upward through gate, y=${upBall.y}`);

  // Downward block
  const downBall = createBall(366, 190, 0, 300);
  for (let i = 0; i < 10; i += 1) {
    stepPhysics([downBall], table, null, FIXED_DT, []);
  }
  assert.ok(downBall.y < 215, `Expected gate to block downward return, y=${downBall.y}`);
});

test('multiball steps 3 balls independently and respects gravityFromDeg ordering', () => {
  assert.ok(gravityFromDeg(7.5) > gravityFromDeg(7.0));
  assert.ok(gravityFromDeg(7.0) > gravityFromDeg(6.5));

  const table = {
    gravityDeg: 7.5,
    walls: [],
    posts: [], bumpers: [], slings: [], targets: [], rollovers: [], kickers: [], spinners: [], ramps: [],
    drain: { y: 778 }
  };
  const b1 = createBall(120, 200, 10, 0, 1);
  const b2 = createBall(180, 200, -10, 0, 2);
  const b3 = createBall(240, 200, 0, 0, 3);
  stepPhysics([b1, b2, b3], table, null, FIXED_DT, []);
  assert.ok(b1.vy > 0 && b2.vy > 0 && b3.vy > 0, 'All 3 balls should accelerate under gravity');
  assert.ok(b1.x > 120 && b2.x < 180, 'Balls should move independently');
});

test('isBallOnPlunger only returns true when resting near the spring head', () => {
  const plunger = { laneX: 348, ballX: 366, restY: 718, topY: 200 };

  const resting = createBall(366, plunger.restY - BALL_RADIUS, 0, 0);
  resting.inPlunger = true;
  assert.equal(isBallOnPlunger(resting, plunger), true);

  const midLane = createBall(366, 500, 0, -400);
  midLane.inPlunger = true;
  assert.equal(isBallOnPlunger(midLane, plunger), false);

  const topLane = createBall(366, 220, 0, -800);
  topLane.inPlunger = true;
  assert.equal(isBallOnPlunger(topLane, plunger), false);

  const outOfLane = createBall(200, plunger.restY - BALL_RADIUS, 0, 0);
  outOfLane.inPlunger = false;
  assert.equal(isBallOnPlunger(outOfLane, plunger), false);
});

test('resolveArc outer side ignores balls far inside the arc radius', () => {
  const table = {
    gravityDeg: 0,
    walls: [{ type: 'arc', cx: 182, cy: 255, r: 106, start: -Math.PI * 0.86, end: -Math.PI * 0.62, side: 'outer' }],
    posts: [], bumpers: [], slings: [], targets: [], rollovers: [], kickers: [], spinners: [], ramps: []
  };
  const ball = createBall(136, 222, 0, 0); // dist ~= 56.6, well inside r=106
  stepPhysics([ball], table, null, FIXED_DT, []);
  assert.ok(Math.abs(ball.x - 136) < 1 && Math.abs(ball.y - 222) < 1, `Ball should not teleport: (${ball.x}, ${ball.y})`);
});

test('plunger can be pulled back and released anywhere without affecting balls off the spring head', () => {
  const sounds = [];
  const game = new PinballGame({ onSound: (name) => sounds.push(name) });
  const gravityStep = gravityFromDeg(game.table.gravityDeg) * FIXED_DT;

  // 1. Ball in main playfield (not in plunger lane)
  game.startGame();
  game.mode = GAME_STATES.PLAYING;
  const playfieldBall = game.balls[0];
  playfieldBall.x = 180;
  playfieldBall.y = 400;
  playfieldBall.vx = 0;
  playfieldBall.vy = 100;
  playfieldBall.inPlunger = false;

  for (let i = 0; i < 10; i += 1) {
    game.step(FIXED_DT, { left: false, right: false, plunger: true });
  }
  assert.equal(game.plungerCharging, true);
  assert.ok(game.plungerCharge > 0, `Expected plungerCharge > 0, got ${game.plungerCharge}`);

  const vyBeforePlayfieldRelease = playfieldBall.vy;
  game.step(FIXED_DT, { left: false, right: false, plunger: false });
  assert.equal(game.plungerCharging, false);
  assert.equal(game.plungerCharge, 0);
  assert.ok(
    Math.abs((playfieldBall.vy - vyBeforePlayfieldRelease) - gravityStep) < 1e-6,
    `Expected normal gravity only on playfield ball release, delta=${playfieldBall.vy - vyBeforePlayfieldRelease}, expected=${gravityStep}`
  );
  assert.equal(sounds.at(-1), 'plunger');

  // 2. Ball mid-way up the plunger lane (not resting at bottom)
  playfieldBall.x = game.table.plunger.ballX;
  playfieldBall.y = 500;
  playfieldBall.vx = 0;
  playfieldBall.vy = -200;
  playfieldBall.inPlunger = true;

  for (let i = 0; i < 10; i += 1) {
    game.step(FIXED_DT, { left: false, right: false, plunger: true });
  }
  assert.equal(game.plungerCharging, true);
  assert.ok(game.plungerCharge > 0, `Expected plungerCharge > 0 mid-lane, got ${game.plungerCharge}`);

  const vyBeforeMidLaneRelease = playfieldBall.vy;
  game.step(FIXED_DT, { left: false, right: false, plunger: false });
  assert.equal(game.plungerCharging, false);
  assert.equal(game.plungerCharge, 0);
  assert.ok(
    Math.abs((playfieldBall.vy - vyBeforeMidLaneRelease) - gravityStep) < 1e-6,
    `Expected normal gravity only on mid-lane ball release, delta=${playfieldBall.vy - vyBeforeMidLaneRelease}, expected=${gravityStep}`
  );

  // 3. Ball resting at the bottom of the plunger lane launches and transitions READY -> PLAYING
  game.startGame();
  assert.equal(game.mode, GAME_STATES.READY);
  const restingBall = game.balls[0];
  for (let i = 0; i < 10; i += 1) {
    game.step(FIXED_DT, { left: false, right: false, plunger: true });
  }
  assert.equal(game.plungerCharging, true);
  assert.ok(game.plungerCharge > 0);
  game.step(FIXED_DT, { left: false, right: false, plunger: false });
  assert.equal(game.plungerCharging, false);
  assert.equal(game.plungerCharge, 0);
  assert.equal(game.mode, GAME_STATES.PLAYING);
  assert.ok(restingBall.vy <= -PLUNGER_MIN_SPEED + 20, `Expected launch upward velocity, got vy=${restingBall.vy}`);
});
