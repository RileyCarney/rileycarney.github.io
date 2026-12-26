'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  createCsvParser,
  createJsonlParser,
  inferColumnTypes,
  detectDelimiter,
  ingestStream,
  sanitizeTableName
} = require('../stream-ingest.js');
const { generateOrdersCsv } = require('./fixtures/generate-rows.js');

const FIXTURES = path.join(__dirname, 'fixtures');

function textToStream(text, chunkSize) {
  const enc = new TextEncoder().encode(text);
  const step = chunkSize || enc.length;
  let offset = 0;
  return new ReadableStream({
    pull(controller) {
      if (offset >= enc.length) {
        controller.close();
        return;
      }
      controller.enqueue(enc.slice(offset, offset + step));
      offset += step;
    }
  });
}

test('CSV parser handles UTF-8 BOM, escaped quotes, embedded newlines, and tiny chunk boundaries', () => {
  const raw = fs.readFileSync(path.join(FIXTURES, 'dirty-bom.csv'), 'utf8');
  const parser = createCsvParser({ delimiter: ',' });
  const rows = [];
  // Feed 5-char chunks to split right across quotes, CRLF, and delimiters
  for (let i = 0; i < raw.length; i += 5) {
    rows.push(...parser.push(raw.slice(i, i + 5)));
  }
  const end = parser.finish();
  rows.push(...end.rows);

  assert.equal(end.headers[0], 'id'); // BOM stripped!
  assert.equal(end.headers[2], 'company, name');
  assert.equal(end.headers[3], 'drop table; --');
  assert.equal(rows.length, 3);
  assert.equal(rows[0][1], '02138');
  assert.equal(rows[0][2], 'Northwind, "Cloud"');
  assert.equal(rows[0][3], 'line1\nline2');
});

test('CSV parser tracks ragged rows without aborting', () => {
  const parser = createCsvParser({ delimiter: ',' });
  const rows = parser.push('a,b,c\r\n1,2\r\n4,5,6,7\r\n');
  const end = parser.finish();
  rows.push(...end.rows);
  assert.equal(rows.length, 2);
  assert.equal(end.warnings.length, 2);
  assert.equal(rows[0][2], '');
});

test('type inference preserves leading-zero ZIP codes and supports allText toggle', () => {
  const headers = ['id', 'zip', 'price', 'active'];
  const rows = [
    ['1', '02138', '12.50', 'true'],
    ['2', '00118', '7.25', 'false']
  ];
  const inferred = inferColumnTypes(rows, headers);
  assert.deepEqual(inferred.map((c) => c.type), ['INTEGER', 'TEXT', 'REAL', 'BOOLEAN']);

  const allText = inferColumnTypes(rows, headers, { allText: true });
  assert.deepEqual(allText.map((c) => c.type), ['TEXT', 'TEXT', 'TEXT', 'TEXT']);
});

test('JSONL parser flattens nested objects across split chunks', () => {
  const raw = fs.readFileSync(path.join(FIXTURES, 'nested.jsonl'), 'utf8');
  const parser = createJsonlParser();
  const objs = [];
  for (let i = 0; i < raw.length; i += 11) {
    objs.push(...parser.push(raw.slice(i, i + 11)));
  }
  const end = parser.finish();
  objs.push(...end.objects);
  assert.equal(objs.length, 3);
  assert.equal(objs[0]['user.address.city'], 'Boston');
  assert.equal(objs[0]['user.address.zip'], '02138');
  assert.equal(objs[0].tags, '["sql","wasm"]');
});

test('ingestStream handles DecompressionStream("gzip") for .csv.gz', async () => {
  if (typeof CompressionStream !== 'function' || typeof DecompressionStream !== 'function') {
    return;
  }
  const csv = 'id,zip,amount\n1,02138,10.5\n2,00118,22.0\n';
  const compressed = textToStream(csv, 12).pipeThrough(new CompressionStream('gzip'));
  const ds = await ingestStream(compressed, { filename: 'logs.csv.gz' });
  assert.equal(ds.tableName, 'logs');
  assert.equal(ds.gzip, true);
  assert.equal(ds.rows.length, 2);
  assert.equal(ds.rows[0][1], '02138');
  assert.equal(ds.columns[2].type, 'REAL');
});

test('detectDelimiter and sanitizeTableName work reliably', () => {
  assert.equal(detectDelimiter('a\tb\tc\n1\t2\t3'), '\t');
  assert.equal(detectDelimiter('a;b;c\n1;2;3'), ';');
  assert.equal(sanitizeTableName('2025 Sales Report.csv.gz'), 't_2025_sales_report');
});

test('10k-row CSV streaming ingest finishes cleanly', async () => {
  const csv = generateOrdersCsv(10000);
  const ds = await ingestStream(textToStream(csv, 16384), { filename: 'orders.csv' });
  assert.equal(ds.rows.length, 10000);
  assert.equal(ds.columns.length, 5);
});
