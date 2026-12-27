'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { toCsv, toTsv, toJson, toJsonl, toMarkdown, toSqlInserts } = require('../exporters.js');

const SAMPLE = {
  columns: ['name', 'formula', 'amount', 'note'],
  rows: [
    ['Alice', "=cmd|' /C calc'!A0", 42.5, 'hello, "world"'],
    ['Bob', '+SUM(A1:A2)', null, 'line1|line2']
  ]
};

test('toCsv neutralizes formula injection by default and escapes RFC 4180 quotes', () => {
  const safe = toCsv(SAMPLE);
  assert.ok(safe.includes("'=cmd|' /C calc'!A0"));
  assert.ok(safe.includes("'+SUM(A1:A2)"));
  assert.ok(safe.includes('"hello, ""world"""'));

  const raw = toCsv(SAMPLE, { neutralizeFormulas: false });
  assert.ok(raw.includes("=cmd|' /C calc'!A0"));
  assert.equal(raw.includes("'=cmd"), false);
});

test('toTsv, toJson, toJsonl, toMarkdown, and toSqlInserts produce valid outputs', () => {
  assert.ok(toTsv(SAMPLE).includes('\t'));

  const parsed = JSON.parse(toJson(SAMPLE));
  assert.equal(parsed.length, 2);
  assert.equal(parsed[1].amount, null);

  const lines = toJsonl(SAMPLE).split('\n');
  assert.equal(lines.length, 2);
  assert.equal(JSON.parse(lines[0]).name, 'Alice');

  const md = toMarkdown(SAMPLE);
  assert.ok(md.includes('line1\\|line2'));
  assert.ok(md.includes('NULL'));

  const sql = toSqlInserts(SAMPLE, { tableName: 'my "table"' });
  assert.ok(sql.includes('INSERT INTO "my ""table"""'));
  assert.ok(sql.includes("'=cmd|'' /C calc''!A0'"));
  assert.equal(sql.includes("''=cmd"), false);
  assert.ok(sql.includes('NULL'));
});

test('toJson preserves __proto__ column without mutating prototype', () => {
  const parsed = JSON.parse(toJson({ columns: ['__proto__', 'ok'], rows: [['safe', 1]] }));
  assert.equal(parsed[0].ok, 1);
  assert.equal(Object.prototype.hasOwnProperty.call(parsed[0], '__proto__'), true);
  assert.equal(parsed[0]['__proto__'], 'safe');
});
