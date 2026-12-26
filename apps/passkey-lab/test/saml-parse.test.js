'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const Base64Util = require('../base64-util.js');
const SamlParse = require('../saml-parse.js');

const APP_DIR = path.resolve(__dirname, '..');
const sampleXml = fs.readFileSync(path.join(__dirname, 'fixtures', 'sample-saml.xml'), 'utf8');
const xxeXml = fs.readFileSync(path.join(__dirname, 'fixtures', 'xxe-saml.xml'), 'utf8');

test('parses raw XML and Base64 SAMLResponse with Issuer, NameID, Audience, Attributes, and Signature notice', async () => {
  const b64 = Base64Util.bytesToBase64(Base64Util.utf8ToBytes(sampleXml));
  const nowMs = Date.parse('2026-12-25T12:01:00Z');
  const report = await SamlParse.parseSaml(b64, { nowMs });

  assert.equal(report.rootType, 'Response');
  assert.equal(report.encodingDetected, 'base64');
  assert.equal(report.issuer, 'https://idp.example.com/saml');
  assert.equal(report.assertions.length, 1);

  const a = report.assertions[0];
  assert.equal(a.subject.nameId, 'alice@example.com');
  assert.equal(a.conditions.isExpired, false);
  assert.deepEqual(a.conditions.audiences, ['https://sp.example.com/metadata']);
  assert.equal(a.attributes.length, 2);
  assert.deepEqual(a.attributes[1].values, ['admin', 'iam']);
  assert.equal(a.signatureInfo.present, true);
  assert.equal(a.signatureInfo.verified, false);
  assert.ok(a.signatureInfo.warnings.some((w) => w.includes('C14N')));
});

test('decodes HTTP-Redirect raw-DEFLATE SAMLResponse payload', async () => {
  const deflated = zlib.deflateRawSync(Buffer.from(sampleXml, 'utf8'));
  const encoded = encodeURIComponent(deflated.toString('base64'));
  const query = 'SAMLResponse=' + encoded + '&RelayState=abc';

  const report = await SamlParse.parseSaml(query, { nowMs: Date.parse('2026-12-25T12:01:00Z') });
  assert.equal(report.encodingDetected, 'http-redirect-deflate');
  assert.equal(report.assertions[0].subject.nameId, 'alice@example.com');
});

test('rejects XXE <!ENTITY> / <!DOCTYPE> payloads and flags SHA-1 signature algorithms', async () => {
  await assert.rejects(() => SamlParse.parseSaml(xxeXml), (err) => err.code === 'XXE_ENTITY_REJECTED' || err.code === 'DOCTYPE_REJECTED');

  const sha1Xml = sampleXml.replace('#rsa-sha256', '#rsa-sha1').replace('#sha256', '#sha1');
  const rep = await SamlParse.parseSaml(sha1Xml, { nowMs: Date.parse('2026-12-25T12:01:00Z') });
  assert.equal(rep.assertions[0].signatureInfo.usesSha1, true);
  assert.ok(rep.warnings.some((w) => /SHA-1/.test(w)));
});

test('aborts DEFLATE bomb exceeding 1 MB decompressed cap', async () => {
  const bombXml = '<r>' + 'A'.repeat(SamlParse.MAX_DECOMPRESSED_BYTES + 20000) + '</r>';
  const deflated = zlib.deflateRawSync(Buffer.from(bombXml, 'utf8'));
  assert.ok(deflated.length < SamlParse.MAX_RAW_INPUT_BYTES, 'compressed bomb should be smaller than raw input cap');
  const b64 = deflated.toString('base64');
  await assert.rejects(() => SamlParse.parseSaml(b64), (err) => err.code === 'DEFLATE_SIZE_LIMIT');
});

test('security & ephemerality audit: strict CSP, zero external scripts, zero storage, no innerHTML, autocomplete=off', () => {
  const html = fs.readFileSync(path.join(APP_DIR, 'index.html'), 'utf8');
  const expectedCsp = "default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'none'; object-src 'none'; base-uri 'self'; form-action 'none';";
  assert.ok(html.includes(`content="${expectedCsp}"`), 'index.html must include exact strict CSP meta tag');
  assert.equal(/<script\b[^>]*\bsrc\s*=\s*["']https?:\/\//i.test(html), false, 'must have zero external script tags');
  assert.ok(html.includes('href="./" target="_top"'), 'must include standalone target="_top" link');
  assert.equal(html.includes('app-telemetry.js'), false, 'must not load keystroke telemetry');

  // Every textarea must have autocomplete="off"
  const textareas = html.match(/<textarea\b[^>]*>/gi) || [];
  assert.ok(textareas.length >= 5);
  for (const tag of textareas) {
    assert.ok(/autocomplete\s*=\s*["']off["']/i.test(tag), `textarea missing autocomplete="off": ${tag}`);
  }

  // Zero localStorage / sessionStorage / indexedDB / innerHTML across app JS files
  const jsFiles = fs.readdirSync(APP_DIR).filter((f) => f.endsWith('.js'));
  for (const f of jsFiles) {
    const src = fs.readFileSync(path.join(APP_DIR, f), 'utf8');
    assert.equal(/\blocalStorage\b|\bsessionStorage\b|\bindexedDB\b/i.test(src), false, `${f} must not reference persistent storage`);
    assert.equal(/\.innerHTML\b|\.outerHTML\b|insertAdjacentHTML|document\.write/i.test(src), false, `${f} must not use unsafe HTML sinks`);
  }
});
