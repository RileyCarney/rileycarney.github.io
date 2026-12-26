'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const CBOR = require('../cbor-cose.js');
const FX = require('./fixtures/build-fixtures.js');

test('CBOR round-trips integers, strings, bytes, arrays, maps, tags, booleans, null', () => {
  const input = new Map([
    [1, -7],
    ['label', 'c2pa.claim'],
    ['count', 100000],
    ['neg', -500],
    ['ok', true],
    ['nil', null],
    ['bin', new Uint8Array([1, 2, 3, 255])],
    ['arr', [1, 'two', new CBOR.CborTag(18, [0, 1])]],
  ]);
  const enc = CBOR.encode(input);
  const dec = CBOR.decode(enc, { useMap: true });
  assert.equal(dec.ok, true);
  assert.equal(dec.bytesRead, enc.length);
  assert.equal(dec.value.get(1), -7);
  assert.equal(dec.value.get('label'), 'c2pa.claim');
  assert.equal(dec.value.get('count'), 100000);
  assert.equal(dec.value.get('neg'), -500);
  assert.equal(dec.value.get('ok'), true);
  assert.equal(dec.value.get('nil'), null);
  assert.deepEqual(dec.value.get('bin'), new Uint8Array([1, 2, 3, 255]));
  assert.equal(dec.value.get('arr')[2]._cborTag, 18);
});

test('CBOR decoder enforces RFC 8949 nesting depth cap (24)', () => {
  const deep = new Uint8Array(40).fill(0x81); // 40 nested 1-element arrays
  const res = CBOR.decode(deep);
  assert.equal(res.ok, false);
  assert.match(res.error, /depth/i);
});

test('CBOR decoder handles truncated and giant-length inputs safely', () => {
  // Claims 4GB byte string
  const bomb = new Uint8Array([0x5a, 0xff, 0xff, 0xff, 0xff, 0x01]);
  const res = CBOR.decode(bomb);
  assert.equal(res.ok, false);
  assert.match(res.error, /exceeds remaining/i);
});

test('parseCoseSign1 parses tagged 18 COSE_Sign1 and x5chain', () => {
  const prot = CBOR.encode(new Map([[1, -7]]));
  const cert = new Uint8Array([0x30, 0x03, 0x01, 0x01, 0xff]);
  const unprot = new Map([[33, [cert]]]);
  const sig = new Uint8Array(64).fill(0xaa);
  const encoded = CBOR.encode(new CBOR.CborTag(18, [prot, unprot, null, sig]));

  const parsed = CBOR.parseCoseSign1(encoded);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.tagged, true);
  assert.equal(parsed.alg, -7);
  assert.equal(parsed.algName, 'ES256');
  assert.equal(parsed.x5chain.length, 1);
  assert.deepEqual(parsed.signature, sig);
});

test('parseX509 extracts subject, issuer, validity dates, SPKI, self-signed flag', async () => {
  const kp = await globalThis.crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const certDer = await FX.buildEcCert(kp, 'Test Signer', 'Test Org');
  const parsed = CBOR.parseX509(certDer);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.version, 3);
  assert.equal(parsed.subjectCN, 'Test Signer');
  assert.equal(parsed.subjectO, 'Test Org');
  assert.equal(parsed.isSelfSigned, true);
  assert.equal(parsed.signatureAlgName, 'ecdsa-with-SHA256');
  assert.ok(parsed.notBefore instanceof Date);
  assert.ok(parsed.notAfter instanceof Date);
  assert.ok(parsed.spkiBytes.length > 0);
});

test('derToRawEcdsaSig converts DER ECDSA signature to fixed 64-byte P1363', () => {
  const r = new Uint8Array(32).fill(0x01);
  const s = new Uint8Array(32).fill(0x02);
  r[0] = 0x80; // triggers leading 0x00 padding in DER
  const der = new Uint8Array([
    0x30, 0x45,
    0x02, 0x21, 0x00, ...r,
    0x02, 0x20, ...s,
  ]);
  const raw = CBOR.derToRawEcdsaSig(der, 32);
  assert.equal(raw.length, 64);
  assert.deepEqual(raw.subarray(0, 32), r);
  assert.deepEqual(raw.subarray(32, 64), s);
});
