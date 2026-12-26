'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const FM = require('../frontmatter-parse.js');

const FIXTURES = path.join(__dirname, 'fixtures');

test('parses valid SKILL.md frontmatter including arrays and body', () => {
  const src = fs.readFileSync(path.join(FIXTURES, 'valid-skill.md'), 'utf8');
  const res = FM.parse(src);
  assert.equal(res.hasFrontmatter, true);
  assert.deepEqual(res.errors, []);
  assert.equal(res.data.name, 'api-contract-auditor');
  assert.equal(res.data.version, '1.2.0');
  assert.deepEqual(res.data['allowed-tools'], ['read_file', 'search_files']);
  assert.match(res.body, /# API Contract Auditor/);
});

test('supports quoted strings, literal/folded blocks, numbers, booleans, flow collections', () => {
  const src = [
    '---',
    'title: "Hello: World #1"',
    'single: \'it\'\'s fine\'',
    'enabled: true',
    'count: 42',
    'ratio: 1.5',
    'empty: null',
    'tags: [ai, "web-mcp", 3]',
    'meta: { owner: riley, active: false }',
    'notes: |',
    '  line one',
    '  line two',
    'summary: >',
    '  first part',
    '  second part',
    '---',
    'Body text.'
  ].join('\n');
  const res = FM.parse(src);
  assert.deepEqual(res.errors, []);
  assert.equal(res.data.title, 'Hello: World #1');
  assert.equal(res.data.single, "it's fine");
  assert.equal(res.data.enabled, true);
  assert.equal(res.data.count, 42);
  assert.equal(res.data.ratio, 1.5);
  assert.equal(res.data.empty, null);
  assert.deepEqual(res.data.tags, ['ai', 'web-mcp', 3]);
  assert.deepEqual(res.data.meta, { owner: 'riley', active: false });
  assert.equal(res.data.notes, 'line one\nline two\n');
  assert.equal(res.data.summary, 'first part second part\n');
});

test('rejects anchors, aliases, custom tags, merge keys, and tab indentation', () => {
  const broken = fs.readFileSync(path.join(FIXTURES, 'broken-skill.md'), 'utf8');
  const res = FM.parse(broken);
  const codes = res.errors.map((e) => e.code);
  assert.ok(codes.includes('yaml-anchor'), `expected yaml-anchor, got ${codes}`);
  assert.ok(codes.includes('yaml-alias'), `expected yaml-alias, got ${codes}`);
  assert.ok(codes.includes('yaml-tag'), `expected yaml-tag, got ${codes}`);

  const mergeTab = FM.parse('---\n<<: *base\n\tindented: yes\n---\n');
  const mtCodes = mergeTab.errors.map((e) => e.code);
  assert.ok(mtCodes.includes('yaml-merge-key'));
  assert.ok(mtCodes.includes('tab-indentation'));
});

test('reports unclosed frontmatter delimiter and duplicate keys', () => {
  const unclosed = FM.parse('---\nname: test\nbody without close');
  assert.equal(unclosed.hasFrontmatter, true);
  assert.equal(unclosed.errors[0].code, 'unclosed-frontmatter');

  const dup = FM.parse('---\nname: first\nname: second\n---\n');
  assert.ok(dup.errors.some((e) => e.code === 'duplicate-key'));
});

test('serialize round-trips frontmatter cleanly and blocks unsafe keys', () => {
  const out = FM.serialize({
    name: 'demo-skill',
    description: 'Contains: colon and #hash',
    tags: ['a', 'b'],
    __proto__: 'evil'
  }, '# Heading\n\nBody.\n');
  assert.ok(!out.includes('__proto__'));
  const reparsed = FM.parse(out);
  assert.deepEqual(reparsed.errors, []);
  assert.equal(reparsed.data.name, 'demo-skill');
  assert.equal(reparsed.data.description, 'Contains: colon and #hash');
  assert.deepEqual(reparsed.data.tags, ['a', 'b']);
});
