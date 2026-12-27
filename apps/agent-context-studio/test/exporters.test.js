'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Exporters = require('../exporters.js');

test('crc32 matches standard IEEE 802.3 vector', () => {
  const bytes = new TextEncoder().encode('123456789');
  assert.equal(Exporters.crc32(bytes), 0xCBF43926);
});

test('buildZip produces valid STORE ZIP archive headers and payload', () => {
  const files = [
    { path: 'SKILL.md', content: '# Demo Skill\n' },
    { path: 'nested/llms.txt', content: '# Demo\n\n> Summary\n' }
  ];
  const zip = Exporters.buildZip(files);
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);

  // Local File Header signature at offset 0
  assert.equal(view.getUint32(0, true), 0x04034B50);
  // Method 0 (STORE)
  assert.equal(view.getUint16(8, true), 0);
  // Filename length 8 ("SKILL.md")
  assert.equal(view.getUint16(26, true), 8);
  const name0 = new TextDecoder().decode(zip.slice(30, 38));
  assert.equal(name0, 'SKILL.md');
  const content0 = new TextDecoder().decode(zip.slice(38, 38 + 13));
  assert.equal(content0, '# Demo Skill\n');

  // End of Central Directory Record at tail (22 bytes)
  const eocdOffset = zip.length - 22;
  assert.equal(view.getUint32(eocdOffset, true), 0x06054B50);
  assert.equal(view.getUint16(eocdOffset + 10, true), 2); // 2 entries

  // Central directory starts at offset stored in EOCD
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  assert.equal(view.getUint32(cdOffset, true), 0x02014B50);
});

test('sanitizeZipPath removes traversal segments and leading slashes', () => {
  assert.equal(Exporters.sanitizeZipPath('/../etc/passwd'), 'etc/passwd');
  assert.equal(Exporters.sanitizeZipPath('dir\\file.md'), 'dir/file.md');
  assert.equal(Exporters.sanitizeZipPath('....//etc/passwd'), '..../etc/passwd');
  assert.equal(Exporters.sanitizeZipPath('..//etc/passwd'), 'etc/passwd');
  assert.equal(Exporters.sanitizeZipPath('dir/..'), 'dir');
  assert.equal(Exporters.sanitizeZipPath('a\0b/c.txt'), 'ab/c.txt');
});
