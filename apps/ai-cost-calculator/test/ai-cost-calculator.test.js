'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Est = require('../estimate.js');
const Price = require('../pricing.js');
const Conv = require('../convert.js');
const Sc = require('../scenarios.js');
const Exp = require('../export.js');
const Data = require('../pricing-data.js');

test('estimate: empty is zero and band is ordered', () => {
  assert.equal(Est.estimateTokens('').expected, 0);
  const r = Est.estimateTokens('The quick brown fox jumps over the lazy dog. '.repeat(20));
  assert.ok(r.low <= r.expected && r.expected <= r.high && r.expected > 100);
});
test('estimate: code and CJK detection', () => {
  assert.equal(Est.detectKind('function a(){ return b[0] && c || d; }'.repeat(5)), 'code');
  assert.equal(Est.detectKind('你好世界你好世界你好世界'), 'cjk');
  assert.equal(Est.estimateTokens('你好世界').expected, 4);
});
test('estimate: huge input is capped', () => {
  const r = Est.estimateTokens('a'.repeat(Est.MAX_CHARS + 1000), { kind: 'prose' });
  assert.ok(Number.isFinite(r.expected));
});

const model = { inPerM: 2, outPerM: 10, cachedInPerM: 0.1, batch: 0.5, tiers: [{ overTokens: 100000, inPerM: 4, outPerM: 20 }], contextWindow: 200000 };
test('pricing: golden plain cost', () => {
  // 1M in * $2 + 0.5M out * $10 = $7
  assert.equal(Price.runCostMicro(model, { input: 1e6, output: 5e5, calls: 10 }), 7e6);
});
test('pricing: cached and batch', () => {
  // 1M in, 50% cached: 0.5*2 + 0.5*0.1 = 1.05 ; batch halves -> 0.525
  assert.equal(Price.runCostMicro(model, { input: 1e6, output: 0, calls: 10, cachedFraction: 0.5 }), 1.05e6);
  assert.equal(Price.runCostMicro(model, { input: 1e6, output: 0, calls: 10, cachedFraction: 0.5, batch: true }), 525000);
});
test('pricing: tier applies by input per call, fit check', () => {
  assert.equal(Price.runCostMicro(model, { input: 150000, output: 0, calls: 1 }), 600000);
  assert.equal(Price.fits(model, { input: 300000, calls: 1 }), false);
  assert.equal(Price.fits(model, { input: 300000, calls: 2 }), true);
});
test('pricing: rollup month = day * days', () => {
  const r = Price.rollup(model, { low: 0.85, expected: 1, high: 1.2 }, { input: 1e6, output: 0, calls: 10 }, { cachedFraction: 0, batch: false, runsPerDay: 3, daysPerMonth: 20 });
  assert.ok(Math.abs(r.expected.month - 2 * 3 * 20) < 1e-9);
  assert.ok(r.low.month < r.expected.month && r.expected.month < r.high.month);
});
test('scenarios: no NaN for zero params, chat history grows', () => {
  Sc.LIST.forEach((s) => {
    const zero = {}; s.fields.forEach((f) => { zero[f.id] = 0; });
    const z = s.shape(zero);
    assert.ok(Number.isFinite(z.input) && Number.isFinite(z.output) && z.calls >= 1, s.id);
    const d = s.shape(Sc.defaults(s));
    assert.ok(d.input > 0 && d.output >= 0, s.id);
  });
  const chat = Sc.get('chat');
  const a = chat.shape({ turns: 2, userTok: 10, replyTok: 10, sysTok: 0 });
  assert.equal(a.input, 10 + 30); // turn1: 10, turn2: 20+10
  assert.equal(a.output, 20);
});
test('convert: format, fallback and validation', () => {
  assert.equal(Conv.convert(10, 'EUR', { EUR: 0.9 }), 9);
  assert.equal(Conv.convert(10, 'EUR', {}), 10);
  assert.equal(Conv.convert(10, 'EUR', { EUR: -1 }), 10);
  const ok = { base: 'USD', date: '2026-12-29', rates: { EUR: 1, GBP: 1, JPY: 1, CAD: 1, AUD: 1, CHF: 1, CNY: 1, INR: 1, BRL: 1, MXN: 1, KRW: 1, SEK: 1 } };
  assert.ok(Conv.validateRates(ok));
  assert.equal(Conv.validateRates({ base: 'EUR', date: '2026-12-29', rates: ok.rates }), null);
  assert.equal(Conv.validateRates({ base: 'USD', date: '2026-12-29', rates: Object.assign({}, ok.rates, { EUR: 'x' }) }), null);
  assert.equal(Conv.validateRates(null), null);
  assert.match(Conv.formatMoney(1.5, 'USD', null), /1\.50/);
});
test('export: csv escapes and neutralises formulas', () => {
  const csv = Exp.toCsv([{ name: '=cmd, "x"', provider: 'p', run: 1, day: 2, month: 3, verified: false }]);
  assert.match(csv, /"'=cmd, ""x"""/);
});
test('data: complete, unique ids, valid date', () => {
  const ids = new Set();
  Data.models.forEach((m) => {
    assert.ok(!ids.has(m.id), m.id); ids.add(m.id);
    assert.ok(m.inPerM >= 0 && m.outPerM >= 0 && m.source, m.id);
  });
  assert.match(Data.asOf, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(Data.subscriptions.length > 10);
});
