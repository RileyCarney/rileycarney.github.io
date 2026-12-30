'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const REPO_ROOT = path.resolve(__dirname, '../..');
const Interp = require(path.join(REPO_ROOT, 'apps/system/mascot/npc-script/interpreter.js'));

test('interpreter executes ES5 subset: closures, loops, arrays, objects, Math, JSON', () => {
  const log = [];
  const sb = Interp.createSandbox({
    emit: (v) => log.push(v)
  });
  sb.run(`
    function makeCounter(start) {
      var n = start;
      return function () { n += 1; return n; };
    }
    var c = makeCounter(10);
    var arr = [c(), c(), Math.max(3, 7)];
    var sum = 0;
    for (var i = 0; i < arr.length; i++) {
      sum += arr[i];
    }
    var parsed = JSON.parse('{"label":"ok"}');
    emit(parsed.label + ':' + sum);
    var doubled = arr.map(function (x) { return x * 2; });
    emit(doubled.join(','));
  `);
  assert.deepEqual(log, ['ok:30', '22,24,14']);
});

test('interpreter blocks host globals and prototype pollution vectors', () => {
  const sb = Interp.createSandbox({});
  const result = sb.run(`
    var seen = [typeof window, typeof document, typeof process, typeof require, typeof fetch, typeof globalThis, typeof eval, typeof Function];
    var out = seen.join(',');
    out;
  `);
  assert.equal(result, 'undefined,undefined,undefined,undefined,undefined,undefined,undefined,undefined');

  assert.throws(() => sb.run('var x = {}; x.__proto__;'), /forbidden/i);
  assert.throws(() => sb.run('var x = {}; x.constructor;'), /forbidden/i);
  assert.throws(() => sb.run('var x = {}; x.prototype;'), /forbidden/i);
  assert.throws(() => sb.run('var y = { __proto__: {} };'), /forbidden/i);
});

test('interpreter aborts infinite loops via step budget even inside try/catch', () => {
  const sb = Interp.createSandbox({}, { maxSteps: 500, maxMs: 500 });
  assert.throws(
    () => sb.run('try { while (true) {} } catch (e) {}'),
    (err) => err && err.code === 'STEP_BUDGET_EXCEEDED'
  );
  assert.ok(sb.getStats().steps > 500);
});

test('interpreter aborts deep recursion via call depth cap', () => {
  const sb = Interp.createSandbox({}, { maxCallDepth: 20, maxSteps: 5000 });
  assert.throws(
    () => sb.run('function boom() { return boom(); } boom();'),
    (err) => err && err.code === 'STACK_OVERFLOW'
  );
});

test('interpreter enforces allocation limit', () => {
  const sb = Interp.createSandbox({}, { maxAllocations: 50, maxSteps: 5000 });
  assert.throws(
    () => sb.run('var list = []; for (var i = 0; i < 100; i++) { list.push({ v: i }); }'),
    (err) => err && err.code === 'MEMORY_LIMIT_EXCEEDED'
  );
});

test('lint reports syntax error line and column accurately', () => {
  const ok = Interp.lint('var a = 1;\nfunction f() { return a + 2; }');
  assert.equal(ok.ok, true);

  const bad = Interp.lint('var a = 1;\nvar b = (\n');
  assert.equal(bad.ok, false);
  assert.ok(bad.line >= 2);
  assert.ok(typeof bad.col === 'number' && bad.col >= 1);
});
