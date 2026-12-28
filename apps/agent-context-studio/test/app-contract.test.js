'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const App = require('../app.js');

const APP_DIR = path.resolve(__dirname, '..');
const EXPECTED_CSP = "default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' blob: data:; connect-src 'none'; object-src 'none'; base-uri 'self'; form-action 'none';";

function makeFakeDocument() {
  function makeNode(tag) {
    return {
      tagName: tag.toUpperCase(),
      attributes: {},
      children: [],
      firstChild: null,
      textContent: '',
      className: '',
      setAttribute(k, v) { this.attributes[k] = String(v); },
      getAttribute(k) { return this.attributes[k]; },
      appendChild(child) {
        this.children.push(child);
        this.firstChild = this.children[0];
        return child;
      },
      removeChild(child) {
        const idx = this.children.indexOf(child);
        if (idx !== -1) this.children.splice(idx, 1);
        this.firstChild = this.children[0] || null;
      }
    };
  }
  return {
    createElement: (tag) => makeNode(tag),
    createTextNode: (text) => ({ nodeType: 3, textContent: String(text) }),
    makeNode
  };
}

function collectText(node) {
  if (node.nodeType === 3) return node.textContent;
  return node.children.map(collectText).join('') || node.textContent || '';
}

function findTags(node, tag) {
  const out = [];
  if (node.tagName === tag.toUpperCase()) out.push(node);
  for (const c of (node.children || [])) out.push(...findTags(c, tag));
  return out;
}

test('index.html has exact strict CSP and zero external scripts', () => {
  const html = fs.readFileSync(path.join(APP_DIR, 'index.html'), 'utf8');
  assert.ok(html.includes(`content="${EXPECTED_CSP}"`), 'CSP meta tag must match plan verbatim');
  assert.ok(!/<script[^>]+src=["']https?:\/\//i.test(html), 'must have zero external <script> tags');
  assert.ok(!/<script\b(?![^>]*\bsrc=)[^>]*>/i.test(html), 'must have zero inline <script> blocks');
  assert.ok(!html.includes('id="btn-standalone-link"'), 'must not include standalone link');
  assert.ok(!html.includes('id="storage-mode-badge"'), 'must not include storage mode badge');
});

test('app.js never calls raw localStorage, innerHTML, eval, or new Function', () => {
  const src = fs.readFileSync(path.join(APP_DIR, 'app.js'), 'utf8');
  const codeOnly = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.ok(!/\bwindow\.localStorage\b/.test(codeOnly), 'must not access window.localStorage directly');
  assert.ok(!/\.innerHTML\b/.test(codeOnly), 'must not assign innerHTML');
  assert.ok(!/\.outerHTML\b/.test(codeOnly), 'must not assign outerHTML');
  assert.ok(!/\binsertAdjacentHTML\b/.test(codeOnly), 'must not call insertAdjacentHTML');
  assert.ok(!/\beval\s*\(/.test(codeOnly), 'must not call eval');
  assert.ok(!/\bnew\s+Function\b/.test(codeOnly), 'must not call new Function');
});

test('storage adapter uses RCSecureStore when unlocked and falls back to memory in guest mode', () => {
  const guestAdapter = App.createStorageAdapter({});
  assert.equal(guestAdapter.isPersistent(), false);
  const w1 = guestAdapter.writeRaw('{"ok":true}');
  assert.equal(w1.ok, true);
  assert.equal(w1.persistent, false);
  assert.equal(guestAdapter.readRaw(), '{"ok":true}');

  // Locked RCSecureStore stays in-memory
  const backed = new Map();
  const lockedStore = {
    isUnlocked: () => false,
    localStorage: {
      getItem: (k) => backed.get(k) || null,
      setItem: (k, v) => backed.set(k, v),
      removeItem: (k) => backed.delete(k)
    }
  };
  const lockedAdapter = App.createStorageAdapter({ RCSecureStore: lockedStore });
  assert.equal(lockedAdapter.isPersistent(), false);
  lockedAdapter.writeRaw('{"guest":1}');
  assert.equal(backed.size, 0);

  // Unlocked RCSecureStore persists under rc_agent_studio_v1
  const unlockedStore = {
    isUnlocked: () => true,
    localStorage: lockedStore.localStorage
  };
  const encAdapter = App.createStorageAdapter({ RCSecureStore: unlockedStore });
  assert.equal(encAdapter.isPersistent(), true);
  const w2 = encAdapter.writeRaw('{"saved":1}');
  assert.equal(w2.persistent, true);
  assert.equal(backed.get('rc_agent_studio_v1'), '{"saved":1}');

  // Enforces 512 KB cap
  const tooBig = encAdapter.writeRaw('x'.repeat(App.MAX_STORAGE_BYTES + 1));
  assert.equal(tooBig.ok, false);
});

test('renderSafeMarkdown escapes raw HTML scripts and blocks javascript: links', () => {
  const doc = makeFakeDocument();
  const root = doc.makeNode('div');
  const md = [
    '# Safe Title',
    '',
    '<script>alert(1)</script>',
    '',
    '[evil](javascript:alert(1)) and [ok](https://carn.si) and [rel](docs/a.md)'
  ].join('\n');

  App.renderSafeMarkdown(root, md, { format: 'agents', document: doc });
  assert.equal(findTags(root, 'script').length, 0);
  const allText = collectText(root);
  assert.ok(allText.includes('<script>alert(1)</script>'));
  assert.ok(allText.includes('[blocked-link: evil]'));

  const anchors = findTags(root, 'a');
  assert.equal(anchors.length, 2);
  assert.equal(anchors[0].getAttribute('href'), 'https://carn.si');
  assert.equal(anchors[1].getAttribute('href'), 'docs/a.md');
  assert.equal(App.isSafeMarkdownUrl('javascript:alert(1)'), false);
  assert.equal(App.isSafeMarkdownUrl('data:text/html,hi'), false);
  assert.equal(App.isSafeMarkdownUrl('//evil.example/x'), false);
  assert.equal(App.isSafeMarkdownUrl('https://carn.si/apps/'), true);
});
