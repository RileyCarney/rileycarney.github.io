'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const GS = require('../system/global-search.js');

function makeLocalStorage(entries) {
  const map = new Map(Object.entries(entries || {}));
  return {
    get length() { return map.size; },
    key(i) { return Array.from(map.keys())[i] !== undefined ? Array.from(map.keys())[i] : null; },
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(String(k), String(v)); }
  };
}

function makeMockIndexedDb(dbs) {
  // dbs: { dbName: { storeName: [records...] } }
  const dbMap = new Map(Object.entries(dbs || {}));
  return {
    async databases() {
      return Array.from(dbMap.keys()).map((name) => ({ name, version: 1 }));
    },
    open(name) {
      const req = {
        result: null,
        error: null,
        transaction: null,
        onsuccess: null,
        onerror: null,
        onupgradeneeded: null,
        onblocked: null
      };
      queueMicrotask(() => {
        if (!dbMap.has(name)) {
          const emptyDb = {
            objectStoreNames: { length: 0, contains: () => false },
            close() {}
          };
          req.result = emptyDb;
          let aborted = false;
          req.transaction = { abort() { aborted = true; } };
          if (req.onupgradeneeded) req.onupgradeneeded();
          if (aborted) {
            if (req.onerror) req.onerror();
          } else if (req.onsuccess) {
            req.onsuccess();
          }
          return;
        }
        const storesDef = dbMap.get(name);
        const storeNames = Object.keys(storesDef);
        const db = {
          objectStoreNames: Object.assign(storeNames.slice(), {
            length: storeNames.length,
            contains: (s) => storeNames.includes(s)
          }),
          close() {},
          transaction() {
            const tx = {
              onerror: null,
              objectStore(storeName) {
                const rows = storesDef[storeName] || [];
                return {
                  count() {
                    const r = { result: rows.length, onsuccess: null, onerror: null };
                    queueMicrotask(() => { if (r.onsuccess) r.onsuccess(); });
                    return r;
                  },
                  getAll(_q, limit) {
                    const sliced = typeof limit === 'number' ? rows.slice(0, limit) : rows.slice();
                    const r = { result: sliced, onsuccess: null, onerror: null };
                    queueMicrotask(() => { if (r.onsuccess) r.onsuccess(); });
                    return r;
                  }
                };
              }
            };
            return tx;
          }
        };
        req.result = db;
        if (req.onsuccess) req.onsuccess();
      });
      return req;
    }
  };
}

test('isSearchShortcut matches Alt+S (including macOS ß) and Cmd+S only', () => {
  assert.equal(GS.isSearchShortcut({ altKey: true, key: 's', code: 'KeyS' }), true);
  assert.equal(GS.isSearchShortcut({ altKey: true, key: 'S', code: 'KeyS' }), true);
  assert.equal(GS.isSearchShortcut({ altKey: true, key: 'ß', code: 'KeyS' }), true);
  assert.equal(GS.isSearchShortcut({ altKey: true, key: 'ß', code: '' }), true);
  assert.equal(GS.isSearchShortcut({ metaKey: true, key: 's', code: 'KeyS' }), true);
  assert.equal(GS.isSearchShortcut({ metaKey: true, key: 'S', code: 'KeyS' }), true);

  // Rejected combinations
  assert.equal(GS.isSearchShortcut({ ctrlKey: true, key: 's', code: 'KeyS' }), false);
  assert.equal(GS.isSearchShortcut({ altKey: true, shiftKey: true, key: 's', code: 'KeyS' }), false);
  assert.equal(GS.isSearchShortcut({ metaKey: true, ctrlKey: true, key: 's', code: 'KeyS' }), false);
  assert.equal(GS.isSearchShortcut({ altKey: true, metaKey: true, key: 's', code: 'KeyS' }), false);
  assert.equal(GS.isSearchShortcut({ altKey: true, key: 'f', code: 'KeyF' }), false);
  assert.equal(GS.isSearchShortcut({ key: 's', code: 'KeyS' }), false);
  assert.equal(GS.isSearchShortcut(null), false);
});

test('buildIndex indexes apps, site files, virtual /data, drives, localStorage (with redaction), and IndexedDB', async () => {
  const shell = {
    listApps: () => [
      { slug: 'to-do-list', title: 'To-Do List', description: 'Encrypted task manager', tags: ['tasks'], fileCount: 9, isOpen: true },
      { slug: 'music-player', title: 'Music Player', description: 'Audio player', tags: ['audio'], fileCount: 6, isOpen: false }
    ],
    getRepoFiles: async () => ({
      branch: 'main',
      source: 'builtin',
      items: [
        { path: 'apps/index.html', type: 'blob', size: 60000 },
        { path: 'apps/music-player/index.html', type: 'blob', size: 12000 },
        { path: 'portfolio/assets/avatar.png', type: 'blob', size: 4200 }
      ]
    })
  };

  const virtualFiles = {
    async listAll() {
      return [
        { path: '/data', type: 'dir', name: 'data' },
        { path: '/data/notes.md', type: 'file', name: 'notes.md', parent: '/data', size: 128, mimeType: 'text/markdown' },
        { path: '/data/music/track.mp3', type: 'file', name: 'track.mp3', parent: '/data/music', size: 4096, mimeType: 'audio/mpeg' }
      ];
    }
  };

  const encryptedDrives = {
    async listDrives() {
      return [
        { id: 'd1', name: 'WorkVault' },
        { id: 'd2', name: 'LockedVault' }
      ];
    },
    isUnlocked: (id) => id === 'd1',
    async listFiles(id) {
      if (id === 'd1') {
        return [{ path: 'docs/plan.txt', type: 'file', name: 'plan.txt', size: 512, mimeType: 'text/plain' }];
      }
      return [];
    }
  };

  const ls = makeLocalStorage({
    rc_calendar_events_v1: JSON.stringify([{ title: 'Dentist appointment', date: '2026-12-31' }]),
    rcpw_v1_vault: JSON.stringify({ ciphertext: 'SUPER_SECRET_CIPHERTEXT_XYZ' }),
    carnsi_ai_api_keys_v1: JSON.stringify({ openai: 'sk-secret-key-should-not-leak' }),
    'u:abc:ls:rc_calendar_events_v1': 'RAW_INTERNAL_SKIP'
  });

  const idb = makeMockIndexedDb({
    'amazon-returns': {
      items: [{ id: 1, title: 'USB-C Hub Return', status: 'Pending' }]
    },
    carnsi_virtual_files_v1: {
      entries: [{ path: '/data/ignored' }]
    }
  });

  const { items, meta } = await GS.buildIndex({
    shell,
    fetch: null,
    location: { protocol: 'file:', origin: 'null' },
    virtualFiles,
    encryptedDrives,
    localStorage: ls,
    indexedDB: idb
  });

  const counts = GS.computeCounts(items);
  assert.equal(counts.byCategory['app'], 2);
  assert.equal(counts.byCategory['site-file'], 3);
  assert.equal(counts.byCategory['virtual-file'], 2);
  assert.equal(counts.byCategory['drive'], 3); // 2 drive roots + 1 unlocked file
  assert.equal(counts.filesTotal, 6); // 3 site + 2 virtual + 1 unlocked drive file
  assert.equal(meta.virtualFolderCount, 1);

  // Raw internal u: key must be skipped
  assert.equal(items.some((i) => i.key === 'u:abc:ls:rc_calendar_events_v1'), false);

  // Sensitive vault keys must be listed with redacted snippet
  const pwVault = items.find((i) => i.key === 'rcpw_v1_vault');
  assert.ok(pwVault);
  assert.equal(pwVault.sensitive, true);
  assert.equal(pwVault.snippet.includes('SUPER_SECRET_CIPHERTEXT_XYZ'), false);

  const apiKeys = items.find((i) => i.key === 'carnsi_ai_api_keys_v1');
  assert.ok(apiKeys);
  assert.equal(apiKeys.sensitive, true);
  assert.equal(apiKeys.snippet.includes('sk-secret-key'), false);

  // Non-sensitive localStorage JSON values are searchable
  const calMatches = GS.filterAndRank(items, 'dentist', 'all');
  assert.equal(calMatches.length, 1);
  assert.equal(calMatches[0].key, 'rc_calendar_events_v1');

  // IndexedDB structured store records are searchable (and virtual_files DB is skipped)
  assert.equal(items.some((i) => i.dbName === 'carnsi_virtual_files_v1'), false);
  const retMatches = GS.filterAndRank(items, 'USB-C Hub', 'saved-data');
  assert.ok(retMatches.length >= 1);
  assert.ok(retMatches.some((i) => i.dbName === 'amazon-returns'));
});

test('filterAndRank supports multi-token matching, category filter, and exact-match ranking', () => {
  const sample = [
    { id: '1', category: 'app', slug: 'paint', title: 'Paint', name: 'paint', path: '/apps/paint/', description: 'Drawing studio', tags: ['art'] },
    { id: '2', category: 'site-file', relPath: 'apps/paint/engine.js', path: '/apps/paint/engine.js', name: 'engine.js', title: 'engine.js' },
    { id: '3', category: 'site-file', relPath: 'apps/calendar/index.html', path: '/apps/calendar/index.html', name: 'index.html', title: 'index.html' },
    { id: '4', category: 'virtual-file', path: '/data/paint-notes.txt', name: 'paint-notes.txt', title: 'paint-notes.txt' }
  ];

  const exact = GS.filterAndRank(sample, 'paint', 'all');
  assert.equal(exact[0].id, '1');
  assert.equal(exact.length, 3);

  const multi = GS.filterAndRank(sample, 'paint engine', 'site-file');
  assert.equal(multi.length, 1);
  assert.equal(multi[0].id, '2');

  const onlyVirtual = GS.filterAndRank(sample, '', 'virtual-file');
  assert.equal(onlyVirtual.length, 1);
  assert.equal(onlyVirtual[0].id, '4');
});

test('openItem dispatches correctly for apps, site files, virtual files, drives, and saved data', async () => {
  const calls = [];
  const shell = {
    focusApp: (slug) => calls.push(['focusApp', slug]),
    openApp: (slug) => calls.push(['openApp', slug]),
    openCodeWindow: (p, c) => calls.push(['openCode', p, c]),
    openPreviewWindow: (p) => calls.push(['openPreview', p]),
    openFilesWindow: (_from, p) => calls.push(['openFiles', p]),
    readRepoFile: async (p) => 'content:' + p,
    isBinaryPath: (n) => /\.png$/i.test(n)
  };
  const virtualFiles = {
    isAudioFile: (name) => /\.mp3$/i.test(name),
    readFile: async (p) => ({ path: p, name: 'notes.md', mimeType: 'text/markdown', text: '# Hello' })
  };
  const encryptedDrives = {
    readFile: async (_id, p) => ({ path: p, name: 'plan.txt', mimeType: 'text/plain', text: 'secret plan' })
  };
  const viewed = [];
  const deps = {
    shell,
    virtualFiles,
    encryptedDrives,
    localStorage: makeLocalStorage({ rc_calendar_events_v1: '{"a":1}', rcpw_v1_vault: '{"s":"nope"}' }),
    onViewData: (_item, payload) => viewed.push(payload),
    onClose: () => calls.push(['close'])
  };

  await GS.openItem({ category: 'app', slug: 'calendar' }, 'open', deps);
  await GS.openItem({ category: 'site-file', relPath: 'apps/index.html', name: 'index.html', parentDir: '/apps' }, 'open', deps);
  await GS.openItem({ category: 'site-file', relPath: 'portfolio/a.png', name: 'a.png', parentDir: '/portfolio' }, 'open', deps);
  await GS.openItem({ category: 'site-file', relPath: 'apps/index.html', name: 'index.html', parentDir: '/apps' }, 'files', deps);
  await GS.openItem({ category: 'virtual-file', path: '/data/notes.md', name: 'notes.md', mimeType: 'text/markdown' }, 'open', deps);
  await GS.openItem({ category: 'virtual-file', path: '/data/music/a.mp3', name: 'a.mp3', mimeType: 'audio/mpeg' }, 'open', deps);
  await GS.openItem({ category: 'drive', kind: 'drive-file', unlocked: true, driveId: 'd1', driveName: 'Work', drivePath: 'plan.txt', path: 'Work:/plan.txt' }, 'open', deps);
  await GS.openItem({ category: 'drive', kind: 'drive-root', unlocked: false, driveId: 'd2', driveName: 'Lock' }, 'open', deps);
  await GS.openItem({ category: 'saved-data', storageType: 'localstorage', key: 'rc_calendar_events_v1', size: 7, sensitive: false }, 'open', deps);
  await GS.openItem({ category: 'saved-data', storageType: 'localstorage', key: 'rcpw_v1_vault', size: 12, sensitive: true }, 'open', deps);

  assert.deepEqual(calls.filter((c) => c[0] !== 'close'), [
    ['focusApp', 'calendar'],
    ['openCode', 'apps/index.html', 'content:apps/index.html'],
    ['openPreview', 'portfolio/a.png'],
    ['openFiles', '/apps'],
    ['openCode', '/data/notes.md', '# Hello'],
    ['openApp', 'music-player'],
    ['openCode', 'Work:/plan.txt', 'secret plan'],
    ['openFiles', undefined]
  ]);
  assert.equal(viewed.length, 2);
  assert.equal(viewed[0].redacted, undefined);
  assert.match(viewed[0].content, /"a": 1/);
  assert.equal(viewed[1].redacted, true);
  assert.equal(viewed[1].content.includes('nope'), false);
});

test('buildIndex handles file:// / offline mode gracefully when fetch fails', async () => {
  const { items } = await GS.buildIndex({
    shell: {
      listApps: () => [{ slug: 'solitaire', title: 'Solitaire' }],
      getRepoFiles: async () => ({ items: ['apps/solitaire/index.html'], source: 'builtin', branch: 'main' })
    },
    fetch: async () => { throw new Error('Network disabled on file://'); },
    location: { protocol: 'file:', origin: 'null' },
    virtualFiles: null,
    encryptedDrives: null,
    localStorage: makeLocalStorage({ 'solitaire:stats:v1': '{"wins":3}' }),
    indexedDB: null
  });

  const counts = GS.computeCounts(items);
  assert.equal(counts.byCategory['app'], 1);
  assert.equal(counts.byCategory['site-file'], 1);
  assert.equal(counts.byCategory['saved-data'], 1);
  assert.equal(counts.filesTotal, 1);
  assert.equal(counts.total, 3);
});

test('shouldTriggerSwipeDown matches vertical downward swipes on home screen and top edge', () => {
  // Home screen: downward swipe anywhere triggers search
  assert.equal(GS.shouldTriggerSwipeDown({ startX: 180, startY: 200, endX: 185, endY: 280, isHomeScreen: true }), true);
  // App open: top-edge downward swipe triggers search
  assert.equal(GS.shouldTriggerSwipeDown({ startX: 180, startY: 20, endX: 180, endY: 110, topOffset: 0, isHomeScreen: false }), true);
  // App open: mid-screen downward swipe does NOT trigger search
  assert.equal(GS.shouldTriggerSwipeDown({ startX: 180, startY: 300, endX: 180, endY: 420, topOffset: 0, isHomeScreen: false }), false);
  // Short drag or upward swipe does NOT trigger search
  assert.equal(GS.shouldTriggerSwipeDown({ startX: 180, startY: 200, endX: 180, endY: 230, isHomeScreen: true }), false);
  assert.equal(GS.shouldTriggerSwipeDown({ startX: 180, startY: 300, endX: 180, endY: 180, isHomeScreen: true }), false);
  // Horizontal pager swipe does NOT trigger search
  assert.equal(GS.shouldTriggerSwipeDown({ startX: 100, startY: 200, endX: 220, endY: 260, isHomeScreen: true }), false);
  assert.equal(GS.shouldTriggerSwipeDown(null), false);
});

test('global-search source binds both pointer and touch capture listeners for mobile swipe-down', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const src = fs.readFileSync(path.join(__dirname, '../system/global-search.js'), 'utf8');
  assert.match(src, /addEventListener\('pointerdown', onSwipeStart, \{ capture: true, passive: true \}\)/);
  assert.match(src, /addEventListener\('pointerup', onSwipeEnd, \{ capture: true, passive: true \}\)/);
  assert.match(src, /addEventListener\('touchstart', onSwipeStart, \{ capture: true, passive: true \}\)/);
  assert.match(src, /addEventListener\('touchend', onSwipeEnd, \{ capture: true, passive: true \}\)/);
  assert.match(src, /suppressClickUntil/);

  const css = fs.readFileSync(path.join(__dirname, '../apps.css'), 'utf8');
  assert.match(css, /overscroll-behavior-y:\s*none;/);
});

test('global-search mobile view anchors FIND bar at bottom, hides content until searching, and hides kbd badge', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const js = fs.readFileSync(path.join(__dirname, '../system/global-search.js'), 'utf8');
  assert.match(js, /ui\.overlay\.classList\.toggle\('is-searching', isSearching\)/);
  assert.match(js, /ui\.dialog\.classList\.toggle\('is-searching', isSearching\)/);

  const gcss = fs.readFileSync(path.join(__dirname, '../system/global-search.css'), 'utf8');
  const mobileIdx = gcss.indexOf('@media (max-width: 640px)');
  assert.ok(mobileIdx >= 0, 'mobile media query should exist');
  const mobileCss = gcss.slice(mobileIdx);
  assert.match(mobileCss, /\.rc-gsearch-kbd-badge\s*\{[^}]*display:\s*none;/);
  assert.match(mobileCss, /\.rc-gsearch-status\s*\{[^}]*display:\s*none;/);
  assert.match(mobileCss, /\.rc-gsearch-tabs\s*\{[^}]*grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\);/);
  assert.match(mobileCss, /\.rc-gsearch-tab\s*\{[^}]*flex-direction:\s*column;/);
  assert.match(mobileCss, /\.rc-gsearch-input-bar\s*\{[^}]*order:\s*4;/);
  assert.match(mobileCss, /\.rc-gsearch-input-bar\s*\{[^}]*margin-top:\s*auto;/);
  assert.doesNotMatch(mobileCss, /\.rc-gsearch-dialog:not\(\.is-searching\)\s*\.rc-gsearch-titlebar/);
  assert.match(mobileCss, /\.rc-gsearch-dialog:not\(\.is-searching\)\s*\.rc-gsearch-tabs/);
  assert.match(mobileCss, /\.rc-gsearch-dialog:not\(\.is-searching\)\s*\.rc-gsearch-body\s*\{[^}]*display:\s*none;/);
  assert.match(mobileCss, /\.rc-gsearch-clear-label\s*\{[^}]*display:\s*none;/);
  assert.match(mobileCss, /\.rc-gsearch-clear-icon\s*\{[^}]*display:\s*inline;/);
  assert.match(gcss, /\.rc-gsearch-input::-webkit-search-cancel-button/);
  assert.match(mobileCss, /\.rc-gsearch-recent\s*\{[^}]*order:\s*2;/);
  assert.match(mobileCss, /\.rc-gsearch-dialog\.is-searching\s*\.rc-gsearch-recent\s*\{[^}]*display:\s*none;/);
});

test('getRecentItems merges recorded files/apps and app stats sorted most recent first', () => {
  const ls = makeLocalStorage({
    carnsi_apps_stats_v1: JSON.stringify({
      calendar: { slug: 'calendar', title: 'Calendar', lastOpened: 1000 },
      apps: { slug: 'apps', title: 'carn.si/apps', lastOpened: 5000 }
    })
  });
  GS.recordRecentItem({
    category: 'site-file',
    relPath: 'apps/index.html',
    name: 'index.html',
    title: 'index.html',
    path: 'apps/index.html'
  }, ls);

  const indexItems = [
    { category: 'app', slug: 'calendar', title: 'Calendar Pro', path: 'apps/calendar/' }
  ];
  const recents = GS.getRecentItems(indexItems, ls, 10);
  assert.equal(recents.length, 2);
  assert.equal(recents[0].category, 'site-file');
  assert.equal(recents[0].relPath, 'apps/index.html');
  assert.equal(recents[1].category, 'app');
  assert.equal(recents[1].slug, 'calendar');
  assert.equal(recents[1].title, 'Calendar Pro');
});

test('buildIndex indexes text content of virtual /data and unlocked drive files', async () => {
  const virtualFiles = {
    async listAll() {
      return [
        { path: '/data/journal.md', type: 'file', name: 'journal.md', parent: '/data', size: 120, mimeType: 'text/markdown' },
        { path: '/data/secret-other.txt', type: 'file', name: 'secret-other.txt', parent: '/data', size: 80, mimeType: 'text/plain' },
        { path: '/data/photo.png', type: 'file', name: 'photo.png', parent: '/data', size: 500, mimeType: 'image/png' }
      ];
    },
    async readFile(p) {
      if (p === '/data/journal.md') {
        return { path: p, text: '# Morning Log\n\nMet with Eleanor about the quantum widget.' };
      }
      if (p === '/data/secret-other.txt') {
        throw new Error('ENCRYPTED_FOR_OTHER_USER');
      }
      throw new Error('should not read binary');
    }
  };

  const encryptedDrives = {
    async listDrives() {
      return [{ id: 'd1', name: 'WorkVault' }];
    },
    isUnlocked: () => true,
    async listFiles() {
      return [
        { path: 'docs/roadmap.txt', type: 'file', name: 'roadmap.txt', size: 90, mimeType: 'text/plain' },
        { path: 'assets/logo.png', type: 'file', name: 'logo.png', size: 400, mimeType: 'image/png' }
      ];
    },
    async readFile(_id, p) {
      if (p === 'docs/roadmap.txt') {
        return { path: p, text: 'Q4 milestone: ship zephyr migration toolkit.' };
      }
      throw new Error('should not read binary');
    }
  };

  const { items } = await GS.buildIndex({
    shell: null,
    fetch: null,
    location: { protocol: 'file:', origin: 'null' },
    virtualFiles,
    encryptedDrives,
    localStorage: null,
    indexedDB: null
  });

  const vMatches = GS.filterAndRank(items, 'quantum widget', 'all');
  assert.equal(vMatches.length, 1);
  assert.equal(vMatches[0].path, '/data/journal.md');

  const dMatches = GS.filterAndRank(items, 'zephyr', 'drive');
  assert.equal(dMatches.length, 1);
  assert.equal(dMatches[0].drivePath, 'docs/roadmap.txt');

  // buildMatchSnippet includes line number and matched text
  const snip = GS.buildMatchSnippet(vMatches[0], ['quantum'], 120);
  assert.match(snip, /^L3:/);
  assert.match(snip, /quantum widget/);
});

test('indexSiteFileContents fetches text site files, skips binaries/minified, and enables full-text search', async () => {
  const requested = [];
  const fileBodies = new Map([
    ['../apps/notes/readme.md', 'Line one\nLine two\nContains supernova needle here.\nLine four'],
    ['../apps/notes/app.js', 'function compute() { return "cobalt-falcon"; }']
  ]);

  const mockFetch = async (url) => {
    requested.push(url);
    if (fileBodies.has(url)) {
      return { ok: true, text: async () => fileBodies.get(url) };
    }
    return { ok: false, status: 404, text: async () => '' };
  };

  const { items } = await GS.buildIndex({
    shell: {
      listApps: () => [],
      getRepoFiles: async () => ({
        branch: 'main',
        source: 'builtin',
        items: [
          { path: 'apps/notes/readme.md', type: 'blob', size: 64 },
          { path: 'apps/notes/app.js', type: 'blob', size: 48 },
          { path: 'apps/notes/bundle.min.js', type: 'blob', size: 4000 },
          { path: 'apps/notes/icon.webp', type: 'blob', size: 2000 },
          { path: 'apps/notes/huge.js', type: 'blob', size: 2 * 1024 * 1024 }
        ]
      })
    },
    fetch: mockFetch,
    location: { protocol: 'https:', origin: 'https://carn.si' },
    includeSiteContent: true,
    cache: new Map(),
    virtualFiles: null,
    encryptedDrives: null,
    localStorage: null,
    indexedDB: null
  });

  // Minified, binary, and oversized files must not be fetched
  const fileFetches = requested.filter((u) => u.startsWith('../apps/')).sort();
  assert.deepEqual(fileFetches, ['../apps/notes/app.js', '../apps/notes/readme.md']);

  const mdMatches = GS.filterAndRank(items, 'supernova needle', 'site-file');
  assert.equal(mdMatches.length, 1);
  assert.equal(mdMatches[0].relPath, 'apps/notes/readme.md');
  assert.match(GS.buildMatchSnippet(mdMatches[0], ['supernova'], 120), /^L3:.*supernova needle/);

  const jsMatches = GS.filterAndRank(items, 'cobalt-falcon', 'all');
  assert.equal(jsMatches.length, 1);
  assert.equal(jsMatches[0].relPath, 'apps/notes/app.js');
});
