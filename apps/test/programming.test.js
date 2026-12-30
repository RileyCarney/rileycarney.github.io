'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const Engine = require('../programming/programming-engine.js');
const RCVirtualFiles = require('../system/virtual-files.js');

const REPO_ROOT = path.resolve(__dirname, '../..');

function makeMemoryStorageBackend() {
  const map = new Map();
  return {
    async get(k) { return map.has(k) ? map.get(k) : null; },
    async put(rec) { map.set(rec.path, rec); },
    async delete(k) { map.delete(k); },
    async getAll() { return Array.from(map.values()); }
  };
}

test('detectLanguage recognizes web development and config extensions', () => {
  const cases = [
    ['app.js', 'js'],
    ['mod.mjs', 'js'],
    ['common.cjs', 'js'],
    ['widget.jsx', 'jsx'],
    ['types.ts', 'ts'],
    ['page.tsx', 'ts'],
    ['index.html', 'html'],
    ['about.htm', 'html'],
    ['style.css', 'css'],
    ['theme.scss', 'scss'],
    ['vars.less', 'scss'],
    ['data.json', 'json'],
    ['config.jsonc', 'json'],
    ['logo.svg', 'svg'],
    ['feed.xml', 'xml'],
    ['README.md', 'md'],
    ['notes.markdown', 'md'],
    ['deploy.yaml', 'yaml'],
    ['ci.yml', 'yaml'],
    ['schema.sql', 'sql'],
    ['build.sh', 'sh'],
    ['.env', 'env'],
    ['.gitignore', 'env'],
    ['manifest.webmanifest', 'json']
  ];

  for (const [filename, expected] of cases) {
    assert.equal(Engine.detectLanguage(filename, '').id, expected, `expected ${filename} -> ${expected}`);
    assert.equal(Engine.isWebDevFile(filename), true, `expected ${filename} to be a web dev file`);
  }

  assert.equal(Engine.detectLanguage('unknown', '<!DOCTYPE html><html></html>').id, 'html');
  assert.equal(Engine.detectLanguage('unknown', '<svg viewBox="0 0 10 10"></svg>').id, 'svg');
  assert.equal(Engine.detectLanguage('unknown', '{"ok": true}').id, 'json');
});

test('tokenize produces multi-line syntax tokens including embedded CSS and JS inside HTML', () => {
  const jsLines = Engine.tokenize('const x = 42; // comment\nfunction greet() { return true; }', 'js');
  assert.equal(jsLines.length, 2);
  assert.ok(jsLines[0].some((t) => t.type === 'keyword' && t.value === 'const'));
  assert.ok(jsLines[0].some((t) => t.type === 'number' && t.value === '42'));
  assert.ok(jsLines[0].some((t) => t.type === 'comment'));
  assert.ok(jsLines[1].some((t) => t.type === 'function' && t.value === 'greet'));
  assert.ok(jsLines[1].some((t) => t.type === 'boolean' && t.value === 'true'));

  const html = [
    '<div class="box">',
    '  <style>',
    '    .box { color: #ff0000; }',
    '  </style>',
    '  <script>',
    '    const msg = "hi";',
    '  </script>',
    '</div>'
  ].join('\n');
  const htmlLines = Engine.tokenize(html, 'html');
  assert.ok(htmlLines[0].some((t) => t.type === 'tag' && t.value === 'div'));
  assert.ok(htmlLines[0].some((t) => t.type === 'attr-name' && t.value === 'class'));
  assert.ok(htmlLines[2].some((t) => t.type === 'property' && t.value === 'color'));
  assert.ok(htmlLines[5].some((t) => t.type === 'keyword' && t.value === 'const'));
  assert.ok(htmlLines[5].some((t) => t.type === 'string' && t.value === '"hi"'));

  const mdLines = Engine.tokenize('# Title\n\n```js\nconst a = 1;\n```', 'md');
  assert.ok(mdLines[0].some((t) => t.type === 'heading'));
  assert.ok(mdLines[3].some((t) => t.type === 'string'));
});

test('autocorrectCode fixes JS, HTML, CSS, and JSON typos and syntax issues', () => {
  const jsRes = Engine.autocorrectCode('cosnt msg = "fucntion inside string";\nfucntion test() { retunr ture; }', 'js');
  assert.ok(jsRes.code.includes('const msg = "fucntion inside string";'));
  assert.ok(jsRes.code.includes('function test() { return true; }'));
  assert.ok(jsRes.appliedCount >= 3);

  const htmlRes = Engine.autocorrectCode('<dvi calss="card"><buton>Go</buton>', 'html');
  assert.ok(htmlRes.code.includes('<div class="card">'));
  assert.ok(htmlRes.code.includes('<button>Go</button>'));
  assert.ok(htmlRes.code.includes('</div>'));

  const cssRes = Engine.autocorrectCode('.box {\n  bakcground: #000\n  colro: red;\n}', 'css');
  assert.ok(cssRes.code.includes('background: #000;'));
  assert.ok(cssRes.code.includes('color: red;'));

  const jsonRes = Engine.autocorrectCode("{ name: 'carn.si', ok: true, }", 'json');
  const parsed = JSON.parse(jsonRes.code);
  assert.deepEqual(parsed, { name: 'carn.si', ok: true });
});

test('autocorrectAtCursor fixes the word immediately before cursor', () => {
  const jsStep = Engine.autocorrectAtCursor('cosnt', 5, 'js');
  assert.equal(jsStep.changed, true);
  assert.equal(jsStep.code, 'const');
  assert.equal(jsStep.cursorOffset, 5);

  const htmlTag = Engine.autocorrectAtCursor('<dvi', 4, 'html');
  assert.equal(htmlTag.changed, true);
  assert.equal(htmlTag.code, '<div');

  const cssProp = Engine.autocorrectAtCursor('body {\n  colro', 14, 'css');
  assert.equal(cssProp.changed, true);
  assert.ok(cssProp.code.endsWith('color'));
});

test('analyzeCode detects errors and warnings across JS, HTML, CSS, and JSON', () => {
  const jsDiag = Engine.analyzeCode('function broken( {\n  retunr 1;\n', 'js');
  assert.ok(jsDiag.summary.errors >= 1);
  assert.ok(jsDiag.diagnostics.some((d) => d.code === 'js-typo'));

  const htmlDiag = Engine.analyzeCode('<html><body><img src="a.png"><div></body></html>', 'html');
  assert.ok(htmlDiag.diagnostics.some((d) => d.code === 'missing-doctype'));
  assert.ok(htmlDiag.diagnostics.some((d) => d.code === 'img-missing-alt'));

  const cssDiag = Engine.analyzeCode('.a { colro: #12345; }', 'css');
  assert.ok(cssDiag.diagnostics.some((d) => d.code === 'css-prop-typo'));
  assert.ok(cssDiag.diagnostics.some((d) => d.code === 'css-bad-hex'));

  const jsonDiag = Engine.analyzeCode('{ "a": 1, }', 'json');
  assert.ok(jsonDiag.summary.errors >= 1);
  assert.ok(jsonDiag.diagnostics.some((d) => d.code === 'json-trailing-comma'));
});

test('formatCode and minifyCode handle HTML, CSS, JS, and JSON', () => {
  const fmtJson = Engine.formatCode('{"a":1,"b":[2,3]}', 'json');
  assert.ok(fmtJson.includes('\n  "a": 1'));
  assert.equal(Engine.minifyCode(fmtJson, 'json'), '{"a":1,"b":[2,3]}');

  const fmtCss = Engine.formatCode('.a{color:red;margin:0;}', 'css');
  assert.ok(fmtCss.includes('  color: red;'));
  assert.equal(Engine.minifyCode(fmtCss, 'css'), '.a{color:red;margin:0}');

  const fmtHtml = Engine.formatCode('<div><p>Hello</p></div>', 'html');
  assert.ok(fmtHtml.includes('  <p>'));
  assert.equal(Engine.minifyCode(fmtHtml, 'html'), '<div><p>Hello</p></div>');

  const minJs = Engine.minifyCode('// comment\nconst url = "https://example.com";\nconst x = 1;', 'js');
  assert.ok(minJs.includes('"https://example.com"'));
  assert.ok(!minJs.includes('// comment'));
});

test('preview bundler inlines sibling CSS/JS and builds sandboxed JS runner', () => {
  const html = '<!DOCTYPE html><html><head><link rel="stylesheet" href="style.css" /></head><body><h1>Hi</h1><script src="script.js"></script></body></html>';
  const doc = Engine.buildPreviewDocument(
    { filename: 'index.html', content: html },
    { 'style.css': 'h1 { color: teal; }', 'script.js': 'console.log("loaded");' }
  );
  assert.ok(doc.includes('<style data-source="style.css">'));
  assert.ok(doc.includes('color: teal;'));
  assert.ok(doc.includes('<script data-source="script.js">'));
  assert.ok(doc.includes('carnsi:prog-console'));

  const runner = Engine.buildJsRunnerDocument('console.log(2 + 2);');
  assert.ok(runner.includes('carnsi:prog-console'));
  assert.ok(runner.includes('console.log(2 + 2);'));

  const blocks = Engine.parseMarkdownBlocks('# Heading\n\nParagraph text\n\n- item 1\n- item 2\n\n```js\nconst a = 1;\n```');
  assert.equal(blocks[0].type, 'heading');
  assert.equal(blocks[1].type, 'paragraph');
  assert.equal(blocks[2].type, 'list');
  assert.equal(blocks[3].type, 'code');
});

test('RCVirtualFiles stores, reads, lists, and deletes Programming IDE files under /data/', async () => {
  RCVirtualFiles.configure({
    storage: makeMemoryStorageBackend(),
    session: { isAuthenticated() { return false; }, getCurrentUser() { return null; } },
    iam: null,
    cryptoHandle: null
  });

  try {
    await RCVirtualFiles.createFolder('/data/projects');
    await RCVirtualFiles.putFile('/data/projects/index.html', '<h1>Hello</h1>', 'text/html; charset=utf-8');
    await RCVirtualFiles.putFile('/data/projects/app.js', 'console.log(123);', 'text/javascript; charset=utf-8');

    const entries = await RCVirtualFiles.listDirectory('/data/projects');
    const names = entries.map((e) => e.name).sort();
    assert.deepEqual(names, ['app.js', 'index.html']);

    const readBack = await RCVirtualFiles.readFile('/data/projects/index.html');
    assert.equal(readBack.text, '<h1>Hello</h1>');

    await RCVirtualFiles.deleteEntry('/data/projects/app.js');
    const afterDel = await RCVirtualFiles.listDirectory('/data/projects');
    assert.equal(afterDel.length, 1);
  } finally {
    RCVirtualFiles.resetConfig();
  }
});

test('Programming IDE HTML, JS, and engine satisfy security invariants', () => {
  const html = fs.readFileSync(path.join(REPO_ROOT, 'apps/programming/index.html'), 'utf8');
  assert.ok(/<meta\b[^>]*http-equiv=["']Content-Security-Policy["']/i.test(html));
  assert.ok(/<meta\b[^>]*name=["']referrer["'][^>]*content=["']no-referrer["']/i.test(html));
  assert.ok(!/<script\b(?![^>]*\bsrc=)[^>]*>/i.test(html), 'index.html must not contain inline scripts');
  assert.ok(!/\sstyle="/i.test(html), 'index.html must not contain inline style attributes');
  assert.ok(/sandbox="allow-scripts"/.test(html), 'preview iframe must sandbox scripts without allow-same-origin');
  assert.ok(!/allow-popups/.test(html), 'preview iframe must not include allow-popups');

  for (const rel of ['apps/programming/programming-engine.js', 'apps/programming/app.js']) {
    const src = fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');
    assert.ok(!/\binnerHTML\b/.test(src), `${rel} must not use innerHTML`);
    assert.ok(!/\beval\s*\(/.test(src), `${rel} must not use eval(`);
    assert.ok(!/new\s+Function\s*\(/.test(src), `${rel} must not use new Function(`);
  }
});

test('Programming IDE runs user HTML/JS in dedicated preview.html sandbox to avoid inheriting strict script-src self CSP', () => {
  const previewHtml = fs.readFileSync(path.join(REPO_ROOT, 'apps/programming/preview.html'), 'utf8');
  assert.ok(/<meta\b[^>]*http-equiv=["']Content-Security-Policy["']/i.test(previewHtml));
  assert.ok(/<meta\b[^>]*name=["']referrer["'][^>]*content=["']no-referrer["'][^>]*>/i.test(previewHtml));
  assert.ok(/script-src[^;]*'unsafe-inline'/.test(previewHtml), 'preview.html must permit inline user scripts');
  assert.ok(/connect-src\s+'none'/.test(previewHtml), 'preview.html must block outbound network requests');
  assert.ok(previewHtml.includes('carnsi:prog-ready'));
  assert.ok(previewHtml.includes('carnsi:prog-render'));

  const appSrc = fs.readFileSync(path.join(REPO_ROOT, 'apps/programming/app.js'), 'utf8');
  assert.ok(appSrc.includes('preview.html?run='), 'app.js must load preview.html instead of srcdoc');
  assert.ok(!/els\.previewFrame\.srcdoc\s*=/.test(appSrc), 'app.js must not assign srcdoc directly (inherits parent CSP)');
});
