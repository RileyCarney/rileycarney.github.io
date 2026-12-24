'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('node:zlib');

const AppStore = require('../app-store.js');
const AppLoader = require('../app-loader.js');

/* --------------------------------------------------------------------------
   Minimal ZIP Builder Helper for Tests
   -------------------------------------------------------------------------- */

function buildZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const item of entries) {
    const nameBuf = Buffer.from(item.name, 'utf8');
    const rawData = Buffer.isBuffer(item.data)
      ? item.data
      : Buffer.from(item.data || '', 'utf8');

    const method = item.method !== undefined ? item.method : (item.isDir ? 0 : 8);
    const flags = item.flags || 0;
    const extAttr = item.extAttr || 0;
    const versionMadeBy = item.versionMadeBy !== undefined ? item.versionMadeBy : (3 << 8) | 20;

    let compData;
    if (item.isDir) {
      compData = Buffer.alloc(0);
    } else if (method === 0) {
      compData = rawData;
    } else if (method === 8) {
      compData = zlib.deflateRawSync(rawData);
    } else {
      compData = rawData;
    }

    const crc = item.crcOverride !== undefined ? item.crcOverride : AppStore.crc32(rawData);
    const uncompSize = item.uncompSizeOverride !== undefined ? item.uncompSizeOverride : rawData.length;
    const compSize = compData.length;

    // Local File Header (30 bytes + name)
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(flags, 6);
    lh.writeUInt16LE(method, 8);
    lh.writeUInt16LE(0, 10);
    lh.writeUInt16LE(0, 12);
    lh.writeUInt32LE(crc >>> 0, 14);
    lh.writeUInt32LE(compSize >>> 0, 18);
    lh.writeUInt32LE(uncompSize >>> 0, 22);
    lh.writeUInt16LE(nameBuf.length, 26);
    lh.writeUInt16LE(0, 28);

    localParts.push(lh, nameBuf, compData);

    // Central Directory Header (46 bytes + name)
    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(versionMadeBy, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(flags, 8);
    cd.writeUInt16LE(method, 10);
    cd.writeUInt16LE(0, 12);
    cd.writeUInt16LE(0, 14);
    cd.writeUInt32LE(crc >>> 0, 16);
    cd.writeUInt32LE(compSize >>> 0, 20);
    cd.writeUInt32LE(uncompSize >>> 0, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt16LE(0, 30);
    cd.writeUInt16LE(0, 32);
    cd.writeUInt16LE(0, 34);
    cd.writeUInt16LE(0, 36);
    cd.writeUInt32LE(extAttr >>> 0, 38);
    cd.writeUInt32LE(offset >>> 0, 42);

    centralParts.push(cd, nameBuf);
    offset += lh.length + nameBuf.length + compData.length;
  }

  const cdBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length >>> 0, 12);
  eocd.writeUInt32LE(offset >>> 0, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, cdBuf, eocd]);
}

/* --------------------------------------------------------------------------
   AppStore ZIP Parsing & Validation Tests
   -------------------------------------------------------------------------- */

test('valid <app-name>/ zip with all 9 allowed extensions and app.json passes', async () => {
  const manifest = JSON.stringify({
    name: 'Demo Widget',
    version: '2.1.0',
    description: 'A sample zip-installed app.',
    tags: ['Demo', 'Utility']
  });

  const zip = buildZip([
    { name: 'demo-widget/', isDir: true },
    { name: 'demo-widget/index.html', data: '<html><head><title>Fallback</title></head><body>Hi</body></html>', method: 8 },
    { name: 'demo-widget/app.js', data: 'console.log("ok");', method: 8 },
    { name: 'demo-widget/style.css', data: 'body { color: black; }', method: 0 },
    { name: 'demo-widget/data.xml', data: '<root><item>1</item></root>', method: 8 },
    { name: 'demo-widget/notes.txt', data: 'hello world', method: 0 },
    { name: 'demo-widget/icon.svg', data: '<svg xmlns="http://www.w3.org/2000/svg"></svg>', method: 8 },
    { name: 'demo-widget/img.png', data: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), method: 0 },
    { name: 'demo-widget/photo.jpg', data: Buffer.from([0xff, 0xd8, 0xff, 0xe0]), method: 0 },
    { name: 'demo-widget/app.json', data: manifest, method: 8 }
  ]);

  const report = await AppStore.inspectZip(zip, { builtinSlugs: ['calendar'] });
  assert.equal(report.ok, true, 'Expected valid report, got errors: ' + report.errors.join('; '));
  assert.equal(report.slug, 'demo-widget');
  assert.equal(report.name, 'Demo Widget');
  assert.equal(report.version, '2.1.0');
  assert.equal(report.description, 'A sample zip-installed app.');
  assert.deepEqual(report.tags, ['Demo', 'Utility']);
  assert.equal(report.fileCount, 9);
  assert.equal(report.iconPath, 'icon.svg');
  assert.equal(report.skipped.length, 0);
  assert.equal(report.rejected.length, 0);
});

test('missing html entry file is rejected', async () => {
  const zip = buildZip([
    { name: 'no-index/app.js', data: 'console.log(1);' },
    { name: 'no-index/style.css', data: 'body{}' }
  ]);
  const report = await AppStore.inspectZip(zip);
  assert.equal(report.ok, false);
  assert.ok(report.errors.some((e) => /Missing required.*\.html entry file/i.test(e)));
});

test('zip without index.html accepts another .html file and prefers top-level over nested', async () => {
  const zip = buildZip([
    { name: 'alt-entry/sub/about.html', data: '<html><head><title>About</title></head><body>About</body></html>' },
    { name: 'alt-entry/tool.html', data: '<html><head><title>Tool Entry</title></head><body>Tool</body></html>' }
  ]);
  const report = await AppStore.inspectZip(zip);
  assert.equal(report.ok, true, 'Expected valid report, got errors: ' + report.errors.join('; '));
  assert.equal(report.entry, 'tool.html');
  assert.equal(report.name, 'Tool Entry');
});

test('loose root files and multiple top-level folders are rejected', async () => {
  const looseZip = buildZip([
    { name: 'index.html', data: '<html></html>' },
    { name: 'my-app/index.html', data: '<html></html>' }
  ]);
  const looseReport = await AppStore.inspectZip(looseZip);
  assert.equal(looseReport.ok, false);
  assert.ok(looseReport.errors.some((e) => /Loose root file/i.test(e)));

  const multiZip = buildZip([
    { name: 'app-one/index.html', data: '<html></html>' },
    { name: 'app-two/index.html', data: '<html></html>' }
  ]);
  const multiReport = await AppStore.inspectZip(multiZip);
  assert.equal(multiReport.ok, false);
  assert.ok(multiReport.errors.some((e) => /exactly one top-level/i.test(e)));
});

test('path traversal, leading slash, backslash, and symlinks are rejected', async () => {
  const traversalZip = buildZip([
    { name: 'evil-app/index.html', data: '<html></html>' },
    { name: 'evil-app/../escape.js', data: 'alert(1)' }
  ]);
  const tReport = await AppStore.inspectZip(traversalZip);
  assert.equal(tReport.ok, false);
  assert.ok(tReport.errors.some((e) => /Unsafe path/i.test(e)));

  const absZip = buildZip([
    { name: '/abs/index.html', data: '<html></html>' }
  ]);
  const aReport = await AppStore.inspectZip(absZip);
  assert.equal(aReport.ok, false);
  assert.ok(aReport.errors.some((e) => /Absolute path/i.test(e)));

  const backslashZip = buildZip([
    { name: 'win\\index.html', data: '<html></html>' }
  ]);
  const bReport = await AppStore.inspectZip(backslashZip);
  assert.equal(bReport.ok, false);
  assert.ok(bReport.errors.some((e) => /backslash/i.test(e)));

  const symlinkZip = buildZip([
    { name: 'sym-app/index.html', data: '<html></html>' },
    { name: 'sym-app/link.js', data: '/etc/passwd', extAttr: (0o120777 << 16) >>> 0 }
  ]);
  const sReport = await AppStore.inspectZip(symlinkZip);
  assert.equal(sReport.ok, false);
  assert.ok(sReport.errors.some((e) => /Symbolic links/i.test(e)));
});

test('encrypted entries, nested .zip, and bad CRC-32 are rejected', async () => {
  const encZip = buildZip([
    { name: 'enc-app/index.html', data: '<html></html>', flags: 1 }
  ]);
  const encReport = await AppStore.inspectZip(encZip);
  assert.equal(encReport.ok, false);
  assert.ok(encReport.errors.some((e) => /Encrypted/i.test(e)));

  const nestedZip = buildZip([
    { name: 'nest-app/index.html', data: '<html></html>' },
    { name: 'nest-app/inner.zip', data: 'PK\x05\x06' }
  ]);
  const nestedReport = await AppStore.inspectZip(nestedZip);
  assert.equal(nestedReport.ok, false);
  assert.ok(nestedReport.errors.some((e) => /Nested archive/i.test(e)));

  const badCrcZip = buildZip([
    { name: 'crc-app/index.html', data: '<html></html>', crcOverride: 0xdeadbeef }
  ]);
  const crcReport = await AppStore.inspectZip(badCrcZip);
  assert.equal(crcReport.ok, false);
  assert.ok(crcReport.errors.some((e) => /CRC-32 mismatch/i.test(e)));
});

test('unsupported extensions and OS metadata are skipped and reported', async () => {
  const zip = buildZip([
    { name: '__MACOSX/my-app/._index.html', data: 'junk' },
    { name: 'my-app/.DS_Store', data: 'junk' },
    { name: 'my-app/index.html', data: '<html><head><title>Meta Title</title><meta name="description" content="From HTML"><meta name="app-tags" content="Alpha, Beta"></head></html>' },
    { name: 'my-app/readme.md', data: '# skip me' },
    { name: 'my-app/run.exe', data: 'MZ' }
  ]);

  const report = await AppStore.inspectZip(zip);
  assert.equal(report.ok, true);
  assert.equal(report.name, 'Meta Title');
  assert.equal(report.description, 'From HTML');
  assert.deepEqual(report.tags, ['Alpha', 'Beta']);
  assert.equal(report.fileCount, 1);
  assert.equal(report.skipped.length, 4);
});

test('built-in and reserved slug collisions are rejected', async () => {
  const zip = buildZip([
    { name: 'calendar/index.html', data: '<html></html>' }
  ]);
  const report = await AppStore.inspectZip(zip, { builtinSlugs: ['calendar', 'rc-typing'] });
  assert.equal(report.ok, false);
  assert.ok(report.errors.some((e) => /collides with a built-in/i.test(e)));

  const reservedZip = buildZip([
    { name: 'app-manager/index.html', data: '<html></html>' }
  ]);
  const rReport = await AppStore.inspectZip(reservedZip);
  assert.equal(rReport.ok, false);
  assert.ok(rReport.errors.some((e) => /collides with a built-in/i.test(e)));
});

test('installed slug collision sets alreadyInstalled flag', async () => {
  const zip = buildZip([
    { name: 'my-note/index.html', data: '<html></html>' }
  ]);
  const report = await AppStore.inspectZip(zip, { installedSlugs: ['my-note'] });
  assert.equal(report.ok, true);
  assert.equal(report.alreadyInstalled, true);
});

test('entry count limit and zip-bomb compression ratio are enforced', async () => {
  const manyEntries = [];
  for (let i = 0; i < AppStore.MAX_ENTRIES + 1; i++) {
    manyEntries.push({ name: 'many/f' + i + '.txt', data: 'x', method: 0 });
  }
  const manyZip = buildZip(manyEntries);
  const manyReport = await AppStore.inspectZip(manyZip);
  assert.equal(manyReport.ok, false);
  assert.ok(manyReport.errors.some((e) => /too many entries/i.test(e)));

  // 2 MB of zeroes compresses to ~2 KB (> 100:1 ratio)
  const zeros = Buffer.alloc(2 * 1024 * 1024, 0);
  const bombZip = buildZip([
    { name: 'bomb/index.html', data: '<html></html>' },
    { name: 'bomb/big.txt', data: zeros, method: 8 }
  ]);
  const bombReport = await AppStore.inspectZip(bombZip);
  assert.equal(bombReport.ok, false);
  assert.ok(bombReport.errors.some((e) => /zip bomb|compression ratio/i.test(e)));
});

/* --------------------------------------------------------------------------
   AppStore HTML Import Tests
   -------------------------------------------------------------------------- */

test('AppStore.slugFromHtmlFilename normalizes filenames into safe slugs', () => {
  assert.equal(AppStore.slugFromHtmlFilename('my-app.html'), 'my-app');
  assert.equal(AppStore.slugFromHtmlFilename('My Cool App (1).HTML'), 'my-cool-app-1');
  assert.equal(AppStore.slugFromHtmlFilename('C:\\temp\\v1..2.html'), 'v1.2');
  assert.equal(AppStore.slugFromHtmlFilename('/tmp/.hidden.html'), 'hidden');
  assert.equal(AppStore.slugFromHtmlFilename('...html'), '');
});

test('AppStore.inspectHtml parses valid single-file HTML and extracts metadata', async () => {
  const html = '<!DOCTYPE html><html><head><title>Quick Calc</title><meta name="description" content="Single-file calculator"><meta name="app-tags" content="Math, Tool"></head><body><h1>Calc</h1></body></html>';
  const buf = Buffer.from(html, 'utf8');
  const report = await AppStore.inspectHtml(buf, { fileName: 'Quick Calc.html', builtinSlugs: ['calendar'] });
  assert.equal(report.ok, true, 'Expected valid report, got errors: ' + report.errors.join('; '));
  assert.equal(report.slug, 'quick-calc');
  assert.equal(report.name, 'Quick Calc');
  assert.equal(report.version, '1.0.0');
  assert.equal(report.description, 'Single-file calculator');
  assert.deepEqual(report.tags, ['Math', 'Tool']);
  assert.equal(report.fileCount, 1);
  assert.equal(report.totalBytes, buf.byteLength);
  assert.equal(report.entry, 'index.html');
  assert.equal(report.iconPath, null);
  assert.equal(report.accepted.length, 1);
  assert.equal(report.accepted[0].path, 'index.html');
  assert.equal(report.accepted[0].mime, 'text/html; charset=utf-8');
});

test('AppStore.inspectHtml falls back to humanized filename and default description', async () => {
  const buf = Buffer.from('<!DOCTYPE html><html><body>Hi</body></html>', 'utf8');
  const report = await AppStore.inspectHtml(buf, { fileName: 'tiny_game.html' });
  assert.equal(report.ok, true);
  assert.equal(report.slug, 'tiny_game');
  assert.equal(report.name, 'Tiny Game');
  assert.equal(report.description, 'Installed HTML application (1 file).');
  assert.deepEqual(report.tags, []);
});

test('AppStore.inspectHtml rejects empty files, invalid filenames, and built-in/reserved collisions', async () => {
  const emptyReport = await AppStore.inspectHtml(Buffer.alloc(0), { fileName: 'empty.html' });
  assert.equal(emptyReport.ok, false);
  assert.ok(emptyReport.errors.some((e) => /empty/i.test(e)));

  const badNameReport = await AppStore.inspectHtml(Buffer.from('<h1>x</h1>', 'utf8'), { fileName: '---.html' });
  assert.equal(badNameReport.ok, false);
  assert.ok(badNameReport.errors.some((e) => /Invalid app name/i.test(e)));

  const collisionReport = await AppStore.inspectHtml(Buffer.from('<h1>x</h1>', 'utf8'), {
    fileName: 'calendar.html',
    builtinSlugs: ['calendar']
  });
  assert.equal(collisionReport.ok, false);
  assert.ok(collisionReport.errors.some((e) => /collides with a built-in/i.test(e)));

  const reservedReport = await AppStore.inspectHtml(Buffer.from('<h1>x</h1>', 'utf8'), {
    fileName: 'app-manager.html'
  });
  assert.equal(reservedReport.ok, false);
  assert.ok(reservedReport.errors.some((e) => /collides with a built-in/i.test(e)));
});

test('AppStore.inspectHtml sets alreadyInstalled flag on existing installed slug', async () => {
  const report = await AppStore.inspectHtml(Buffer.from('<h1>v2</h1>', 'utf8'), {
    fileName: 'my-note.html',
    installedSlugs: ['my-note']
  });
  assert.equal(report.ok, true);
  assert.equal(report.alreadyInstalled, true);
});

/* --------------------------------------------------------------------------
   AppLoader Pure Rewrite Helper Tests
   -------------------------------------------------------------------------- */

test('AppLoader.resolveRelativePath handles relative paths, query/hash, external, and traversal', () => {
  assert.deepEqual(AppLoader.resolveRelativePath('pages/sub.html', '../assets/logo.png?v=1#top'), {
    path: 'assets/logo.png',
    suffix: '?v=1#top'
  });
  assert.deepEqual(AppLoader.resolveRelativePath('index.html', './app.js'), {
    path: 'app.js',
    suffix: ''
  });
  assert.equal(AppLoader.resolveRelativePath('index.html', 'https://example.com/a.js'), null);
  assert.equal(AppLoader.resolveRelativePath('index.html', 'data:image/png;base64,abc'), null);
  assert.equal(AppLoader.resolveRelativePath('index.html', '../../etc/passwd'), null);
});

test('AppLoader.rewriteCssUrls rewrites local urls and @import while keeping external urls', () => {
  const map = {
    'assets/bg.png': 'blob:bg-1',
    'css/theme.css': 'blob:theme-1'
  };
  const css = '@import "./theme.css"; body { background: url("../assets/bg.png"); border-image: url("https://cdn.example/b.png"); }';
  const out = AppLoader.rewriteCssUrls(css, 'css/main.css', map);
  assert.ok(out.includes('@import "blob:theme-1"'));
  assert.ok(out.includes('url("blob:bg-1")'));
  assert.ok(out.includes('url("https://cdn.example/b.png")'));
});

test('AppLoader.rewriteJsImports rewrites static and dynamic local imports only', () => {
  const map = {
    'js/util.js': 'blob:util-1',
    'js/lazy.js': 'blob:lazy-1'
  };
  const js = [
    'import { x } from "./util.js";',
    'export * from "./util.js";',
    'const m = import("./lazy.js");',
    'import ext from "https://example.com/ext.js";'
  ].join('\n');
  const out = AppLoader.rewriteJsImports(js, 'js/main.js', map);
  assert.ok(out.includes('from "blob:util-1"'));
  assert.ok(out.includes('import("blob:lazy-1")'));
  assert.ok(out.includes('from "https://example.com/ext.js"'));
});

test('AppLoader.rewriteHtmlDocument rewrites local assets and injects CSP + runtime shim', () => {
  const map = {
    'style.css': 'blob:css-1',
    'app.js': 'blob:js-1',
    'pic.png': 'blob:img-1',
    'pic2.png': 'blob:img-2'
  };
  const html = '<!DOCTYPE html><html><head><link rel="stylesheet" href="style.css"></head><body><img src="./pic.png" srcset="pic.png 1x, pic2.png 2x"><a href="https://example.com">Ext</a><script src="app.js"></script></body></html>';
  const out = AppLoader.rewriteHtmlDocument(html, 'index.html', map, 'blob:shim-1');
  assert.ok(out.includes('http-equiv="Content-Security-Policy"'));
  assert.ok(out.includes('connect-src blob: data:'));
  assert.ok(out.includes('src="blob:shim-1"'));
  assert.ok(out.includes('href="blob:css-1"'));
  assert.ok(out.includes('src="blob:js-1"'));
  assert.ok(out.includes('src="blob:img-1"'));
  assert.ok(out.includes('blob:img-2 2x'));
  assert.ok(out.includes('href="https://example.com"'));
});

test('AppLoader.buildRuntimeShim notifies parent on pagehide, beforeunload, back link click, and window.close with sessionToken', () => {
  const vm = require('vm');
  const shim = AppLoader.buildRuntimeShim({ 'about.html': 'blob:about-page' }, 'index.html', 'tok-123');

  function runShim() {
    const messages = [];
    const winListeners = {};
    const docCaptureListeners = {};
    const docBubbleListeners = {};
    const win = {
      top: {},
      parent: { postMessage(msg, target) { messages.push({ msg, target }); } },
      addEventListener(ev, fn) { winListeners[ev] = fn; }
    };
    const doc = {
      addEventListener(ev, fn, capture) {
        if (capture) docCaptureListeners[ev] = fn;
        else docBubbleListeners[ev] = fn;
      }
    };
    vm.runInNewContext(shim, {
      window: win,
      document: doc,
      setTimeout,
      clearTimeout
    });
    return { win, messages, winListeners, docCaptureListeners, docBubbleListeners };
  }

  // Case 1: pagehide notifies parent once
  const c1 = runShim();
  c1.winListeners.pagehide();
  c1.winListeners.pagehide();
  assert.equal(c1.messages.length, 1);
  assert.equal(c1.messages[0].msg.type, 'carnsi:installed-app-unload');
  assert.equal(c1.messages[0].msg.reason, 'pagehide');
  assert.equal(c1.messages[0].msg.sessionToken, 'tok-123');

  // Case 2: beforeunload notifies parent once
  const c2 = runShim();
  c2.winListeners.beforeunload();
  c2.winListeners.pagehide();
  assert.equal(c2.messages.length, 1);
  assert.equal(c2.messages[0].msg.type, 'carnsi:installed-app-unload');
  assert.equal(c2.messages[0].msg.reason, 'beforeunload');
  assert.equal(c2.messages[0].msg.sessionToken, 'tok-123');

  // Case 3: window.close() notifies parent
  const c3 = runShim();
  c3.win.close();
  assert.equal(c3.messages.length, 1);
  assert.equal(c3.messages[0].msg.type, 'carnsi:installed-app-unload');
  assert.equal(c3.messages[0].msg.reason, 'close');
  assert.equal(c3.messages[0].msg.sessionToken, 'tok-123');

  // Case 4: internal blob: link click suppresses pagehide and beforeunload
  const c4 = runShim();
  const fakeBlobLink = {
    tagName: 'A',
    parentElement: null,
    hasAttribute(attr) { return attr === 'href'; },
    getAttribute(attr) { return attr === 'href' ? 'blob:internal-page' : null; }
  };
  c4.docCaptureListeners.click({ target: fakeBlobLink });
  c4.winListeners.beforeunload();
  c4.winListeners.pagehide();
  assert.equal(c4.messages.length, 0);

  // Case 5: relative exit/back link (e.g. ../ inside SVG child) prevents navigation and notifies parent
  const c5 = runShim();
  let prevented = false;
  const fakeBackLink = {
    tagName: 'A',
    parentElement: null,
    hasAttribute(attr) { return attr === 'href'; },
    getAttribute(attr) { return attr === 'href' ? '../' : null; }
  };
  const fakeSvg = { tagName: 'svg', parentElement: fakeBackLink };
  const fakePolyline = { tagName: 'polyline', parentElement: fakeSvg };
  const backEvent = { target: fakePolyline, button: 0, preventDefault() { prevented = true; } };
  c5.docCaptureListeners.click(backEvent);
  c5.docBubbleListeners.click(backEvent);
  assert.equal(prevented, true);
  assert.equal(c5.messages.length, 1);
  assert.equal(c5.messages[0].msg.type, 'carnsi:installed-app-unload');
  assert.equal(c5.messages[0].msg.reason, 'link');
  assert.equal(c5.messages[0].msg.sessionToken, 'tok-123');

  // Case 6: unrewritten internal link present in MAP does not close window
  const c6 = runShim();
  let preventedInternal = false;
  const fakeMapLink = {
    tagName: 'A',
    parentElement: null,
    hasAttribute(attr) { return attr === 'href'; },
    getAttribute(attr) { return attr === 'href' ? 'about.html' : null; }
  };
  const mapEvent = { target: fakeMapLink, button: 0, preventDefault() { preventedInternal = true; } };
  c6.docCaptureListeners.click(mapEvent);
  c6.docBubbleListeners.click(mapEvent);
  assert.equal(preventedInternal, false);
  assert.equal(c6.messages.length, 0);
});
