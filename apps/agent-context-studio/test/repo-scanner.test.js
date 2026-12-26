'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Scanner = require('../repo-scanner.js');

const FIXTURES = path.join(__dirname, 'fixtures');

test('skips .git, node_modules, and binary files while detecting broken llms.txt links', () => {
  const fixture = JSON.parse(fs.readFileSync(path.join(FIXTURES, 'mock-repo.json'), 'utf8'));
  const audit = Scanner.analyzeEntries(fixture.entries, { rootName: fixture.rootName });

  assert.equal(audit.rootName, 'sample-project');
  assert.equal(audit.scannedFiles, 4); // package.json, README.md, llms.txt, src/index.js
  assert.equal(audit.ignoredFiles, 3); // node_modules, .git, .png
  assert.ok(audit.missingFiles.includes('AGENTS.md'));
  assert.equal(audit.brokenLinks.length, 1);
  assert.match(audit.brokenLinks[0].message, /does-not-exist\.md/);
  assert.match(audit.draftLlmsTxt, /^# sample-project/);
  assert.match(audit.draftAgentsMd, /npm run test/);
});

test('handles empty folders and enforces maxFiles cap', () => {
  const empty = Scanner.analyzeEntries([], { rootName: 'empty-dir' });
  assert.equal(empty.scannedFiles, 0);
  assert.equal(empty.truncated, false);
  assert.match(empty.draftLlmsTxt, /^# empty-dir/);

  const many = Array.from({ length: 12 }, (_, i) => ({ path: `src/file-${i}.js`, content: '' }));
  const capped = Scanner.analyzeEntries(many, { rootName: 'big', maxFiles: 5 });
  assert.equal(capped.scannedFiles, 5);
  assert.equal(capped.truncated, true);
});

test('canUseDirectoryPicker detects iframe restriction cleanly', () => {
  const iframe = Scanner.canUseDirectoryPicker({
    window: { self: 1, top: 2, showDirectoryPicker() {} }
  });
  assert.equal(iframe.available, false);
  assert.equal(iframe.inIframe, true);

  const ok = Scanner.canUseDirectoryPicker({
    window: { self: 1, top: 1, showDirectoryPicker() {} }
  });
  assert.equal(ok.available, true);
});
