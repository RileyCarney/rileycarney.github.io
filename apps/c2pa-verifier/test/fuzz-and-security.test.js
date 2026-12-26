'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const JUMBF = require('../jumbf-parse.js');
const CBOR = require('../cbor-cose.js');
const META = require('../exif-xmp.js');
const SAN = require('../sanitizer.js');
const EXPORT = require('../report-export.js');

const APP_DIR = path.resolve(__dirname, '..');

test('Fuzz 500+ mutated/truncated inputs never throw or hang', () => {
  const start = Date.now();
  let seed = 0x12345678;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed;
  };
  const headers = [
    [0xff, 0xd8, 0xff, 0xeb], // JPEG APP11
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], // PNG
    [0x52, 0x49, 0x46, 0x46, 0x20, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50], // WebP
    [0x00, 0x00, 0x00, 0x10, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d], // MP4
    [0x00, 0x00, 0x00, 0x20, 0x6a, 0x75, 0x6d, 0x62], // JUMBF
  ];

  for (let i = 0; i < 600; i++) {
    const hdr = headers[i % headers.length];
    const extra = rand() % 96;
    const buf = new Uint8Array(hdr.length + extra);
    buf.set(hdr, 0);
    for (let j = hdr.length; j < buf.length; j++) buf[j] = rand() & 0xff;

    JUMBF.extractC2paFromBuffer(buf);
    JUMBF.parseJumbfBox(buf);
    CBOR.decode(buf);
    CBOR.parseCoseSign1(buf);
    CBOR.parseX509(buf);
    META.extractMetadata(buf);
    SAN.sanitizeBuffer(buf);
  }
  assert.ok(Date.now() - start < 5000, 'fuzz loop should finish quickly without hangs');
});

test('Report export escapes Markdown injection, formula prefixes, and omits raw image bytes', () => {
  const report = {
    verdict: 'INVALID_TAMPERED',
    verdictLabel: 'INVALID',
    verdictSummary: '<script>alert(1)</script> [click](javascript:evil)',
    format: 'jpeg',
    fileSize: 1024,
    jumbfBytes: new Uint8Array(200).fill(0xaa),
    cleanBytes: new Uint8Array(200).fill(0xbb),
    timeline: {
      claimGenerator: '=cmd|"/C calc"!A0',
      actions: [{ action: 'c2pa.edited', softwareAgent: '+HYPERLINK("evil")' }],
      aiDisclosures: [],
    },
    certificates: [{ subjectCN: '<img src=x onerror=alert(1)>', issuerCN: 'Root', notBefore: '2026-01-01', notAfter: '2027-01-01' }],
    warnings: ['bad <tag>'],
    errors: [],
  };

  const md = EXPORT.buildMarkdownReport(report, null, { name: '=bad[file](http://x).jpg' });
  assert.ok(!md.includes('<script>'));
  assert.ok(!md.includes('[click](javascript:'));
  assert.ok(md.includes('\\<script\\>'));
  assert.ok(md.includes("'=bad"));
  assert.ok(md.includes("'=cmd"));

  const jsonStr = EXPORT.buildJsonReport(report, null, { name: 'test.jpg' });
  const parsed = JSON.parse(jsonStr);
  assert.equal(parsed.report.jumbfBytes, undefined);
  assert.equal(parsed.report.cleanBytes, undefined);
});

test('index.html has exact strict CSP, zero external scripts, and zero persistence/innerHTML calls', () => {
  const html = fs.readFileSync(path.join(APP_DIR, 'index.html'), 'utf8');
  const expectedCsp = `<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'; worker-src 'self' blob:; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' blob: data:; connect-src 'none'; object-src 'none'; base-uri 'self'; form-action 'none';" />`;
  assert.ok(html.includes(expectedCsp), 'index.html must include the exact strict CSP meta tag from the plan');
  assert.equal(/<script\b[^>]*src\s*=\s*["']https?:\/\//i.test(html), false, 'zero external <script> tags allowed');

  const jsFiles = fs.readdirSync(APP_DIR).filter((f) => f.endsWith('.js'));
  for (const f of jsFiles) {
    const src = fs.readFileSync(path.join(APP_DIR, f), 'utf8');
    assert.equal(/\binnerHTML\b/.test(src), false, `${f} must not use innerHTML`);
    assert.equal(/\bouterHTML\b/.test(src), false, `${f} must not use outerHTML`);
    assert.equal(/\blocalStorage\b/.test(src), false, `${f} must not use localStorage`);
    assert.equal(/\bsessionStorage\b/.test(src), false, `${f} must not use sessionStorage`);
    assert.equal(/\bindexedDB\b/.test(src), false, `${f} must not use indexedDB`);
    assert.equal(/\bfetch\s*\(/.test(src), false, `${f} must not call fetch() under connect-src 'none'`);
  }

  // Ensure embedded trust snapshot date matches data/trust-roots.json
  const trustJson = JSON.parse(fs.readFileSync(path.join(APP_DIR, 'data', 'trust-roots.json'), 'utf8'));
  const appSrc = fs.readFileSync(path.join(APP_DIR, 'app.js'), 'utf8');
  assert.ok(appSrc.includes(`snapshotDate: '${trustJson.snapshotDate}'`));
});
