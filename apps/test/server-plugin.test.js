'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const REPO_ROOT = path.resolve(__dirname, '../..');

test('server manager plugin lives under root /server/ outside /apps/', () => {
  for (const file of ['index.html', 'app.js', 'style.css', 'app.json', 'llms.txt']) {
    const p = path.join(REPO_ROOT, 'server', file);
    assert.equal(fs.existsSync(p), true, `Expected /server/${file} to exist`);
  }
  assert.equal(
    fs.existsSync(path.join(REPO_ROOT, 'apps', 'server')),
    false,
    '/apps/server must not exist — server manager is a root-level plugin'
  );
});

test('server/app.json declares a valid root plugin manifest', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'server', 'app.json'), 'utf8'));
  assert.equal(manifest.plugin, true);
  assert.equal(manifest.slug, 'server');
  assert.equal(manifest.rootPath, 'server');
  assert.equal(manifest.entry, 'index.html');
  assert.equal(manifest.url, '../server/index.html');
});

test('server/app.js and server/index.html contain no inline styles or unsafe innerHTML', () => {
  const jsSrc = fs.readFileSync(path.join(REPO_ROOT, 'server', 'app.js'), 'utf8');
  const htmlSrc = fs.readFileSync(path.join(REPO_ROOT, 'server', 'index.html'), 'utf8');

  assert.equal(/\.innerHTML\s*=/.test(jsSrc), false, 'server/app.js must not assign innerHTML');
  assert.equal(/\bstyle\s*=\s*["']/.test(jsSrc), false, 'server/app.js must not emit inline style attributes');
  assert.equal(/\bstyle\s*=\s*["']/.test(htmlSrc), false, 'server/index.html must not contain inline style attributes');
});

test('apps/apps-index.json registers the root server plugin', () => {
  const appsIndex = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'apps', 'apps-index.json'), 'utf8'));
  const entry = appsIndex.apps.find((a) => a.slug === 'server');
  assert.ok(entry, 'apps/apps-index.json must contain server plugin entry');
  assert.equal(entry.plugin, true);
  assert.equal(entry.url, '../server/index.html');
  assert.equal(entry.entry, 'index.html');
});

test('apps/apps.js supports safe relative plugin URLs in discovery and introspection', () => {
  const appsJs = fs.readFileSync(path.join(REPO_ROOT, 'apps', 'apps.js'), 'utf8');
  assert.ok(appsJs.includes('function isSafeRelativeAppUrl('), 'apps/apps.js must define isSafeRelativeAppUrl');
  assert.ok(appsJs.includes("url: '../server/index.html'"), 'OFFLINE_FALLBACK_APPS must include ../server/index.html');
  assert.ok(appsJs.includes('isSafeRelativeAppUrl(item.url)'), 'buildRecordFromIndexItem must honor plugin item.url');
  assert.ok(appsJs.includes('isSafeRelativeAppUrl(seed.url)'), 'introspectApp must honor plugin seed.url');
});
