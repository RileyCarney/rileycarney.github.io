'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Base64Util = require('../base64-util.js');
const CborDer = require('../cbor-der.js');
const vectors = require('./fixtures/vectors.json');

test('Base64URL strict rules reject invalid chars, bad length, and padding', () => {
  const bytes = new Uint8Array([0xfb, 0xff, 0xfe, 0x00, 0x01]);
  const b64u = Base64Util.bytesToBase64Url(bytes);
  assert.equal(b64u.includes('+'), false);
  assert.equal(b64u.includes('/'), false);
  assert.equal(b64u.includes('='), false);
  assert.deepEqual(Base64Util.base64UrlToBytes(b64u), bytes);

  assert.throws(() => Base64Util.base64UrlToBytes('abc+def'));
  assert.throws(() => Base64Util.base64UrlToBytes('abc/def'));
  assert.throws(() => Base64Util.base64UrlToBytes('ab=='));
  assert.throws(() => Base64Util.base64UrlToBytes('abcde')); // len % 4 === 1
  assert.throws(() => Base64Util.base64UrlToBytes('AB')); // non-zero trailing bits
});

test('CBOR round-trip encodes and decodes maps, arrays, ints, negints, bytes, strings, floats', () => {
  const map = new Map([
    [1, 2],
    [-1, 1],
    [-7, 'es256'],
    ['bytes', new Uint8Array([0xde, 0xad, 0xbe, 0xef])],
    ['nested', [true, false, null, 0, 255, 65535, 100000, -100]]
  ]);
  const encoded = CborDer.encodeCbor(map);
  const decoded = CborDer.decodeCbor(encoded);
  assert.equal(decoded.remaining, 0);
  assert.equal(decoded.value.get(1), 2);
  assert.equal(decoded.value.get(-1), 1);
  assert.equal(decoded.value.get(-7), 'es256');
  assert.deepEqual(decoded.value.get('bytes'), new Uint8Array([0xde, 0xad, 0xbe, 0xef]));
  assert.deepEqual(decoded.value.get('nested'), [true, false, null, 0, 255, 65535, 100000, -100]);
});

test('CBOR rejects duplicate map keys including non-canonical equivalent integer encodings', () => {
  const dup1 = Base64Util.hexToBytes(vectors.duplicate_cbor_map_hex);
  assert.throws(() => CborDer.decodeCbor(dup1), (err) => err.code === 'CBOR_DUPLICATE_KEY');

  const dup2 = Base64Util.hexToBytes(vectors.duplicate_cbor_int_canonical_hex);
  assert.throws(() => CborDer.decodeCbor(dup2), (err) => err.code === 'CBOR_DUPLICATE_KEY');

  // Integer 1 and string "1" are distinct in CBOR
  const distinct = Base64Util.hexToBytes(vectors.distinct_cbor_int_and_str_hex);
  const dec = CborDer.decodeCbor(distinct);
  assert.equal(dec.value.get(1), 'one');
  assert.equal(dec.value.get('1'), 'two');
});

test('CBOR enforces maxDepth, truncation, trailing bytes, and UTF-8 validity', () => {
  // Depth 20 nested arrays exceeds default maxDepth 16
  const deep = new Uint8Array(21);
  deep.fill(0x81, 0, 20);
  deep[20] = 0x00;
  assert.throws(() => CborDer.decodeCbor(deep), (err) => err.code === 'CBOR_DEPTH_LIMIT');

  // Truncated byte string
  assert.throws(() => CborDer.decodeCbor(new Uint8Array([0x45, 0x01, 0x02])), (err) => err.code === 'CBOR_TRUNCATED');

  // Trailing bytes rejected by default
  assert.throws(() => CborDer.decodeCbor(new Uint8Array([0x01, 0x02])), (err) => err.code === 'CBOR_TRAILING_BYTES');

  // Invalid UTF-8 in text string
  assert.throws(() => CborDer.decodeCbor(new Uint8Array([0x62, 0xff, 0xfe])), (err) => err.code === 'CBOR_INVALID_UTF8');
});

test('DER <-> P1363 ECDSA signature round-trip handles leading zeros and high bits', () => {
  // r has high bit set (requires 0x00 prefix in DER), s has leading zero byte (trimmed in DER)
  const raw = new Uint8Array(64);
  raw[0] = 0x80;
  raw[31] = 0x42;
  raw[32] = 0x00;
  raw[33] = 0x7f;
  raw[63] = 0x99;

  const der = CborDer.p1363ToDer(raw, 32);
  assert.equal(der[0], 0x30);
  assert.equal(der[2], 0x02);
  assert.equal(der[3], 33); // 32 bytes + leading 0x00 sign byte
  assert.equal(der[4], 0x00);

  const back = CborDer.derToP1363(der, 32);
  assert.deepEqual(back, raw);
});

test('DER parser rejects trailing bytes, indefinite lengths, negative ints, and zero components', () => {
  // Indefinite length SEQUENCE
  assert.throws(() => CborDer.derToP1363(new Uint8Array([0x30, 0x80, 0x00, 0x00]), 32), (err) => err.code === 'DER_INDEFINITE');

  // Negative integer r (0x80 without 0x00 prefix)
  assert.throws(() => CborDer.derToP1363(new Uint8Array([0x30, 0x06, 0x02, 0x01, 0x80, 0x02, 0x01, 0x01]), 32), (err) => err.code === 'DER_NEGATIVE_INT');

  // Unnecessary leading zero byte on positive r (0x00 0x7f)
  assert.throws(() => CborDer.derToP1363(new Uint8Array([0x30, 0x07, 0x02, 0x02, 0x00, 0x7f, 0x02, 0x01, 0x01]), 32), (err) => err.code === 'DER_NON_CANONICAL_INT');

  // Zero component s
  assert.throws(() => CborDer.derToP1363(new Uint8Array([0x30, 0x06, 0x02, 0x01, 0x01, 0x02, 0x01, 0x00]), 32), (err) => err.code === 'DER_ZERO_INT');

  // Trailing byte
  const valid = CborDer.p1363ToDer(new Uint8Array(64).fill(1), 32);
  assert.throws(() => CborDer.derToP1363(Base64Util.concatBytes(valid, new Uint8Array([0x00])), 32), (err) => err.code === 'DER_TRAILING_BYTES');
});
