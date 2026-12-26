'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { aggregateSeries, renderChartSvg } = require('../chart-canvas.js');

const APP_DIR = path.resolve(__dirname, '..');
const EXPECTED_CSP = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval' blob:; worker-src 'self' blob:; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' blob: data:; connect-src 'none'; object-src 'none'; base-uri 'self'; form-action 'none';";

test('chart SVG escapes XSS payloads cleanly and aggregates series', () => {
  const res = {
    columns: ['label', 'val'],
    rows: [
      ['<script>alert(1)</script>', 10],
      ['<script>alert(1)</script>', 15],
      ['Safe', 5]
    ]
  };
  const spec = aggregateSeries(res, { type: 'bar', xCol: 'label', yCol: 'val', agg: 'sum' });
  assert.equal(spec.points[0].value, 25);
  const svg = renderChartSvg(spec);
  assert.equal(svg.includes('<script>'), false);
  assert.ok(svg.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
});

test('index.html has exact strict CSP and zero external scripts', () => {
  const html = fs.readFileSync(path.join(APP_DIR, 'index.html'), 'utf8');
  assert.ok(html.includes(`content="${EXPECTED_CSP}"`), 'CSP meta tag must match plan exactly');
  const scriptRe = /<script\b[^>]*src=["'](https?:\/\/[^"']+)["'][^>]*>/gi;
  assert.equal(scriptRe.test(html), false, 'must have zero external <script> tags');
});

test('app JS files avoid raw localStorage/indexedDB/innerHTML calls', () => {
  const files = fs.readdirSync(APP_DIR).filter((f) => f.endsWith('.js'));
  for (const f of files) {
    const src = fs.readFileSync(path.join(APP_DIR, f), 'utf8');
    assert.equal(/\binnerHTML\b/.test(src), false, `${f} must not use innerHTML`);
    assert.equal(/\bindexedDB\b/.test(src), false, `${f} must not use indexedDB`);
    // Only window.RCSecureStore.localStorage is permitted
    const cleaned = src.replace(/RCSecureStore\.localStorage/g, '');
    assert.equal(/\blocalStorage\b/.test(cleaned), false, `${f} must not use raw localStorage`);
  }
});

test('all JS modules load as UMD and export functions/classes', () => {
  const modules = [
    'sql-engine.js',
    'opfs-store.js',
    'engine-adapter.js',
    'stream-ingest.js',
    'profiler.js',
    'chart-canvas.js',
    'nl-sql-adapter.js',
    'exporters.js'
  ];
  for (const m of modules) {
    const mod = require(path.join(APP_DIR, m));
    assert.equal(typeof mod, 'object', `${m} must export object`);
    assert.ok(Object.keys(mod).length > 0, `${m} must have exports`);
  }
});
