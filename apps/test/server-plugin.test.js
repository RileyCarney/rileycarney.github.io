'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const REPO_ROOT = path.resolve(__dirname, '../..');

test('server manager is a standalone root /server/ service, not in /apps/', () => {
  for (const file of ['index.html', 'app.js', 'style.css']) {
    assert.equal(fs.existsSync(path.join(REPO_ROOT, 'server', file)), true);
  }
  assert.equal(fs.existsSync(path.join(REPO_ROOT, 'apps', 'server')), false);
  assert.equal(fs.existsSync(path.join(REPO_ROOT, 'server', 'app.json')), false);
});

test('server manager is hidden from the /apps/ hub', () => {
  const idx = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'apps', 'apps-index.json'), 'utf8'));
  assert.equal(idx.apps.some((a) => a.slug === 'server'), false);
  for (const f of ['apps.js', 'apps.min.js']) {
    assert.equal(fs.readFileSync(path.join(REPO_ROOT, 'apps', f), 'utf8').includes('../server/index.html'), false);
  }
});

test('server/app.js and server/index.html contain no inline styles or unsafe innerHTML', () => {
  const js = fs.readFileSync(path.join(REPO_ROOT, 'server', 'app.js'), 'utf8');
  const html = fs.readFileSync(path.join(REPO_ROOT, 'server', 'index.html'), 'utf8');
  assert.equal(/\.innerHTML\s*=/.test(js), false);
  assert.equal(/\bstyle\s*=\s*["']/.test(js), false);
  assert.equal(/\bstyle\s*=\s*["']/.test(html), false);
});
