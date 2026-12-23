import assert from 'node:assert/strict';
import { FIXED_DT, TABLE_H, TABLE_W } from '../assets/js/config.js';
import { createBall, getFlipperTip, stepPhysics } from '../assets/js/physics.js';
import { TABLES } from '../assets/js/tables/index.js';

function test(name, fn) {
  fn();
  console.log('PASS:', name);
}

test('exactly 3 tables are registered with unique ids', () => {
  assert.equal(TABLES.length, 3);
  const ids = new Set(TABLES.map((t) => t.id));
  assert.equal(ids.size, 3);
  assert.deepEqual([...ids], ['cosmic', 'saloon', 'manor']);
});

for (const table of TABLES) {
  test(`table "${table.id}" satisfies schema and coordinate bounds`, () => {
    for (const field of ['id', 'name', 'difficulty', 'gravityDeg', 'ballSaveSec', 'extraBallScore', 'theme', 'walls', 'bumpers', 'slings', 'targets', 'rollovers', 'kickers', 'flippers', 'plunger', 'drain', 'rules']) {
      assert.ok(table[field] !== undefined, `Missing field: ${field}`);
    }
    assert.ok(table.gravityDeg >= 5 && table.gravityDeg <= 10);
    assert.ok(table.ballSaveSec >= 4 && table.ballSaveSec <= 15);
    assert.ok(table.drain.y > 700 && table.drain.y <= TABLE_H);

    // Walls in bounds
    for (const w of table.walls) {
      if (w.type === 'line') {
        assert.ok(w.x1 >= 0 && w.x1 <= TABLE_W && w.x2 >= 0 && w.x2 <= TABLE_W);
        assert.ok(w.y1 >= 0 && w.y1 <= TABLE_H && w.y2 >= 0 && w.y2 <= TABLE_H);
      } else if (w.type === 'arc') {
        assert.ok(w.cx >= 0 && w.cx <= TABLE_W && w.cy >= 0 && w.cy <= TABLE_H && w.r > 0);
      }
    }

    // Flippers positioned cleanly above drain with a playable gap
    const lTip = getFlipperTip({ ...table.flippers.left, angle: table.flippers.left.restAngle });
    const rTip = getFlipperTip({ ...table.flippers.right, angle: table.flippers.right.restAngle });
    const gap = rTip.x - lTip.x - table.flippers.left.r - table.flippers.right.r;
    assert.ok(lTip.y < table.drain.y && rTip.y < table.drain.y, 'Flippers must be above drain');
    assert.ok(gap >= 26 && gap <= 60, `Unexpected flipper gap: ${gap.toFixed(1)}px`);

    // Plunger lane launch simulation reaches main playfield (x < laneX)
    const b = createBall(table.plunger.ballX, table.plunger.restY - 10, 0, -1100);
    let enteredPlayfield = false;
    for (let i = 0; i < 180; i += 1) {
      stepPhysics([b], table, null, FIXED_DT, []);
      if (b.x < table.plunger.laneX - 12 && b.y < 300) {
        enteredPlayfield = true;
        break;
      }
    }
    assert.ok(enteredPlayfield, `Launched ball failed to enter playfield on ${table.id} (ended at x=${b.x.toFixed(1)}, y=${b.y.toFixed(1)})`);

    // rules() handles representative events without throwing
    const fakeState = { tableState: table.initState() };
    const sampleEvents = [
      { type: 'bumperHit', id: table.bumpers[0].id, score: 500, x: 180, y: 200 },
      { type: 'slingHit', id: table.slings[0].id, score: 100, x: 100, y: 600 },
      { type: 'targetHit', id: table.targets[0].id, score: 400, x: 150, y: 400 },
      { type: 'rolloverHit', id: table.rollovers[0].id, group: 'top', score: 300, x: 150, y: 120 },
      { type: 'kickerEnter', id: table.kickers[0].id, kicker: table.kickers[0], score: 2000, x: 182, y: 450 }
    ];
    if (table.spinners?.length) {
      sampleEvents.push({ type: 'spinnerHit', id: table.spinners[0].id, score: 250, x: 90, y: 345 });
    }
    if (table.ramps?.length) {
      sampleEvents.push({ type: 'rampHit', id: table.ramps[0].id, label: 'RAMP', score: 2000, x: 80, y: 345 });
    }
    for (const ev of sampleEvents) {
      const res = table.rules(fakeState, ev);
      assert.equal(typeof res.scoreDelta, 'number');
    }
  });
}

test('saloon vault jackpot grows on spinnerHit and pays out when open', () => {
  const saloon = TABLES.find((t) => t.id === 'saloon');
  const st = { tableState: saloon.initState() };
  saloon.rules(st, { type: 'spinnerHit', id: 'doors', score: 250 });
  saloon.rules(st, { type: 'spinnerHit', id: 'doors', score: 250 });
  assert.equal(st.tableState.jackpot, 11000);
  for (const id of ['w1', 'w2', 'w3', 'w4']) {
    saloon.rules(st, { type: 'targetHit', id, score: 400 });
  }
  assert.equal(st.tableState.vaultOpen, true);
  const jpRes = saloon.rules(st, { type: 'kickerEnter', id: 'vault', kicker: saloon.kickers[0], score: 1500 });
  assert.equal(jpRes.scoreDelta, 11000);
  assert.equal(st.tableState.vaultOpen, false);
  assert.equal(st.tableState.jackpot, 10000);
});

test('manor crypt locks 2 balls and triggers 3-ball multiball on 3rd lock', () => {
  const manor = TABLES.find((t) => t.id === 'manor');
  const st = { tableState: manor.initState() };
  const r1 = manor.rules(st, { type: 'kickerEnter', id: 'crypt', kicker: manor.kickers[0], score: 3000 });
  assert.equal(r1.lockBall, true);
  assert.equal(st.tableState.lockedBalls, 1);
  const r2 = manor.rules(st, { type: 'kickerEnter', id: 'crypt', kicker: manor.kickers[0], score: 3000 });
  assert.equal(r2.lockBall, true);
  assert.equal(st.tableState.lockedBalls, 2);
  const r3 = manor.rules(st, { type: 'kickerEnter', id: 'crypt', kicker: manor.kickers[0], score: 3000 });
  assert.equal(st.tableState.multiballActive, true);
  assert.equal(r3.startMultiball, 2);
  const bmp = manor.rules(st, { type: 'bumperHit', id: 'hb1', score: 650 });
  assert.equal(bmp.scoreDelta, 1300);
  manor.rules(st, { type: 'multiballEnded' });
  assert.equal(st.tableState.multiballActive, false);
});
