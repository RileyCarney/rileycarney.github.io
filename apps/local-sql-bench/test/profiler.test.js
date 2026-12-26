'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { LocalSqlEngine } = require('../sql-engine.js');
const { profileValues, profileTable } = require('../profiler.js');

test('profileValues computes nulls, distinct, top values, numeric stats, and histogram bins', () => {
  const prof = profileValues([10, 20, 20, 30, null, 40, 100], 'amount', 'REAL', { bins: 4, topK: 3 });
  assert.equal(prof.rowCount, 7);
  assert.equal(prof.nullCount, 1);
  assert.equal(prof.nonNullCount, 6);
  assert.equal(prof.distinctCount, 5);
  assert.equal(prof.duplicateCount, 1);
  assert.equal(prof.min, 10);
  assert.equal(prof.max, 100);
  assert.equal(prof.topValues[0].value, '20');
  assert.equal(prof.topValues[0].count, 2);
  assert.ok(prof.numericStats);
  assert.equal(prof.numericStats.median, 25);
  assert.equal(prof.histogram.length, 4);
  const binSum = prof.histogram.reduce((a, b) => a + b.count, 0);
  assert.equal(binSum, 6);
});

test('profileTable runs SQL-driven profile across quoted table & columns', async () => {
  const db = new LocalSqlEngine();
  db.createTable('events log', [
    { name: 'event_type', type: 'TEXT' },
    { name: 'latency_ms', type: 'INTEGER' }
  ]);
  db.insertRows('events log', ['event_type', 'latency_ms'], [
    ['click', 12],
    ['click', 18],
    ['scroll', null],
    ['purchase', 95]
  ]);
  const res = await profileTable(db, 'events log');
  assert.equal(res.rowCount, 4);
  assert.equal(res.columnCount, 2);
  assert.equal(res.columns[0].topValues[0].value, 'click');
  assert.equal(res.columns[1].nullCount, 1);
  assert.equal(res.columns[1].nullPct, 25);
});
