'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const BrowserCore = require('../browser/browser-core.js');

test('normalizeInput handles home, https, http, bare domains, localhost, and internal paths', () => {
  assert.deepEqual(BrowserCore.normalizeInput(''), {
    ok: true,
    type: 'home',
    url: 'about:home',
    display: ''
  });
  assert.equal(BrowserCore.normalizeInput('about:home').type, 'home');

  const wiki = BrowserCore.normalizeInput('wikipedia.org');
  assert.equal(wiki.ok, true);
  assert.equal(wiki.type, 'web');
  assert.equal(wiki.url, 'https://wikipedia.org/');

  const httpUrl = BrowserCore.normalizeInput('http://info.cern.ch/hypertext/WWW/TheProject.html');
  assert.equal(httpUrl.ok, true);
  assert.equal(httpUrl.url, 'http://info.cern.ch/hypertext/WWW/TheProject.html');

  const localDev = BrowserCore.normalizeInput('localhost:3000/test');
  assert.equal(localDev.ok, true);
  assert.equal(localDev.url, 'http://localhost:3000/test');

  const internal = BrowserCore.normalizeInput('../../index.html');
  assert.equal(internal.ok, true);
  assert.equal(internal.type, 'internal');
  assert.equal(internal.url, '../../index.html');
});

test('normalizeInput blocks dangerous schemes and treats plain text as search', () => {
  assert.equal(BrowserCore.normalizeInput('javascript:alert(1)').ok, false);
  assert.equal(BrowserCore.normalizeInput('data:text/html,<script>alert(1)</script>').ok, false);
  assert.equal(BrowserCore.normalizeInput('file:///etc/passwd').ok, false);

  const search = BrowserCore.normalizeInput('hello world', 'wikipedia');
  assert.equal(search.ok, true);
  assert.equal(search.type, 'search');
  assert.equal(search.engine, 'wikipedia');
  assert.equal(search.url, 'https://en.wikipedia.org/w/index.php?search=hello%20world');

  const fallbackEngine = BrowserCore.normalizeInput('cats', 'nonexistent');
  assert.equal(fallbackEngine.engine, 'wikipedia');
});

test('getSecurityState classifies URLs accurately', () => {
  assert.equal(BrowserCore.getSecurityState('about:home').level, 'home');
  assert.equal(BrowserCore.getSecurityState('../../index.html').level, 'local');
  assert.equal(BrowserCore.getSecurityState('https://example.com').level, 'https');
  assert.equal(BrowserCore.getSecurityState('http://example.com').level, 'http');
});

test('tab history navigation supports back, forward, and truncates forward stack on new nav', () => {
  let tab = BrowserCore.createTabState({ id: 't1', url: BrowserCore.HOME_URL });
  assert.equal(BrowserCore.canGoBack(tab), false);
  assert.equal(BrowserCore.canGoForward(tab), false);

  tab = BrowserCore.navigateTab(tab, 'https://example.com/');
  tab = BrowserCore.navigateTab(tab, 'https://en.wikipedia.org/wiki/Main_Page');
  assert.equal(BrowserCore.canGoBack(tab), true);
  assert.equal(BrowserCore.canGoForward(tab), false);

  tab = BrowserCore.goBack(tab);
  assert.equal(tab.url, 'https://example.com/');
  assert.equal(BrowserCore.canGoForward(tab), true);

  tab = BrowserCore.navigateTab(tab, 'https://info.cern.ch/');
  assert.equal(tab.url, 'https://info.cern.ch/');
  assert.equal(BrowserCore.canGoForward(tab), false);
  assert.equal(tab.history.length, 3);
});

test('bookmarks toggle and history deduplicates consecutive visits', () => {
  let bms = [];
  const added = BrowserCore.toggleBookmark(bms, { title: 'Example', url: 'https://example.com/' });
  assert.equal(added.added, true);
  assert.equal(BrowserCore.isBookmarked(added.bookmarks, 'https://example.com/'), true);

  const removed = BrowserCore.toggleBookmark(added.bookmarks, { url: 'https://example.com/' });
  assert.equal(removed.added, false);
  assert.equal(removed.bookmarks.length, 0);

  let hist = [];
  hist = BrowserCore.addHistoryEntry(hist, { title: 'A', url: 'https://a.test/', ts: 1 }, 2);
  hist = BrowserCore.addHistoryEntry(hist, { title: 'A2', url: 'https://a.test/', ts: 2 }, 2);
  assert.equal(hist.length, 1);
  assert.equal(hist[0].ts, 2);

  hist = BrowserCore.addHistoryEntry(hist, { title: 'B', url: 'https://b.test/', ts: 3 }, 2);
  hist = BrowserCore.addHistoryEntry(hist, { title: 'C', url: 'https://c.test/', ts: 4 }, 2);
  assert.equal(hist.length, 2);
  assert.equal(hist[0].url, 'https://c.test/');
});

test('default CERN First Web bookmark uses HTTP and CSS preserves [hidden]', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const cern = BrowserCore.DEFAULT_BOOKMARKS.find((b) => b.title === 'CERN First Web');
  assert.ok(cern);
  assert.equal(cern.url, 'http://info.cern.ch/hypertext/WWW/TheProject.html');

  const css = fs.readFileSync(path.join(__dirname, '..', 'browser', 'style.css'), 'utf8');
  assert.match(css, /\[hidden\]\s*\{\s*display\s*:\s*none\s*!important\s*;/);
});
