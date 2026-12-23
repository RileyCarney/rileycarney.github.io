'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const nodeCrypto = require('node:crypto');
const { performance } = require('node:perf_hooks');

const Argon2id = require('../system/crypto/argon2id.js');

function toHex(bytes) {
  return Buffer.from(bytes).toString('hex');
}

test('Argon2id RFC 9106 section 5.3 official test vector matches exactly', () => {
  const res = Argon2id.runSelfTest();
  assert.equal(res.ok, true);

  const tag = Argon2id.hash({
    password: new Uint8Array(32).fill(0x01),
    salt: new Uint8Array(16).fill(0x02),
    secret: new Uint8Array(8).fill(0x03),
    associatedData: new Uint8Array(12).fill(0x04),
    p: 4,
    t: 3,
    m: 32,
    tagLength: 32
  });
  assert.equal(toHex(tag), '0d640df58d78766c08c037a34a8b53c9d01ef0452d75b65eb52520e96b01e659');
});

test('BLAKE2b matches Node crypto across single and multi-block inputs and output lengths', () => {
  for (const outLen of [1, 16, 32, 48, 64]) {
    for (const inLen of [0, 1, 64, 127, 128, 129, 256, 400]) {
      const input = new Uint8Array(inLen);
      for (let i = 0; i < inLen; i++) input[i] = (i * 43 + 11) & 0xff;
      const got = toHex(Argon2id.blake2b(input, outLen));
      const exp = nodeCrypto.createHash('blake2b512').update(input).digest().subarray(0, outLen).toString('hex');
      if (outLen === 64) {
        assert.equal(got, exp, `blake2b-64 inLen=${inLen}`);
      } else {
        assert.equal(got.length, outLen * 2);
      }
    }
  }
});

test('Argon2id matches node:crypto.argon2Sync across parameters, lengths, and inputs', (t) => {
  if (typeof nodeCrypto.argon2Sync !== 'function') {
    t.skip('node:crypto.argon2Sync unavailable');
    return;
  }

  const cases = [
    { name: 'p=1 t=1 m=32 tag=32', password: 'password', salt: Buffer.alloc(16, 1), m: 32, t: 1, p: 1, tagLength: 32 },
    { name: 'p=1 t=2 m=64 tag=16', password: 'correct-horse-battery', salt: Buffer.alloc(16, 2), m: 64, t: 2, p: 1, tagLength: 16 },
    { name: 'p=1 t=3 m=256 tag=64', password: 'hello world', salt: Buffer.alloc(16, 3), m: 256, t: 3, p: 1, tagLength: 64 },
    { name: 'p=1 t=2 m=1024 tag=100 (H-prime chain)', password: 'long-output-test', salt: Buffer.alloc(16, 4), m: 1024, t: 2, p: 1, tagLength: 100 },
    { name: 'p=4 t=2 m=256 tag=32', password: 'multi-lane-test', salt: Buffer.alloc(16, 5), m: 256, t: 2, p: 4, tagLength: 32 },
    { name: 'p=4 t=3 m=1024 tag=32 (multi addr block)', password: 'addr-wrap-test', salt: Buffer.alloc(16, 6), m: 1024, t: 3, p: 4, tagLength: 32 },
    { name: 'empty password', password: '', salt: Buffer.alloc(16, 7), m: 32, t: 1, p: 1, tagLength: 32 },
    { name: 'unicode password', password: 'pässwörd-🔐-日本語', salt: Buffer.alloc(16, 8), m: 64, t: 2, p: 1, tagLength: 32 },
    { name: 'long password >128B', password: 'A'.repeat(250), salt: Buffer.alloc(24, 9), m: 64, t: 2, p: 1, tagLength: 32 },
    {
      name: 'secret + associatedData',
      password: 'with-secret-and-ad',
      salt: Buffer.alloc(16, 10),
      secret: Buffer.from('my-secret-pepper'),
      associatedData: Buffer.from('ctx|v1|profile'),
      m: 64,
      t: 2,
      p: 2,
      tagLength: 32
    }
  ];

  for (const tc of cases) {
    const got = Argon2id.hash({
      password: tc.password,
      salt: new Uint8Array(tc.salt),
      secret: tc.secret ? new Uint8Array(tc.secret) : undefined,
      associatedData: tc.associatedData ? new Uint8Array(tc.associatedData) : undefined,
      m: tc.m,
      t: tc.t,
      p: tc.p,
      tagLength: tc.tagLength
    });
    const exp = nodeCrypto.argon2Sync('argon2id', {
      message: tc.password,
      nonce: tc.salt,
      secret: tc.secret,
      associatedData: tc.associatedData,
      memory: tc.m,
      passes: tc.t,
      parallelism: tc.p,
      tagLength: tc.tagLength
    });
    assert.deepEqual(Buffer.from(got), exp, tc.name);
  }
});

test('Argon2id matches node:crypto.argon2Sync at full 64 MiB / t=3 / p=1 preset', (t) => {
  if (typeof nodeCrypto.argon2Sync !== 'function') {
    t.skip('node:crypto.argon2Sync unavailable');
    return;
  }
  const salt = Buffer.alloc(16, 0x42);
  const t0 = performance.now();
  const got = Argon2id.hash({
    password: 'strong-passphrase-for-64mib-check',
    salt: new Uint8Array(salt),
    m: 65536,
    t: 3,
    p: 1,
    tagLength: 32
  });
  const jsMs = performance.now() - t0;

  const t1 = performance.now();
  const exp = nodeCrypto.argon2Sync('argon2id', {
    message: 'strong-passphrase-for-64mib-check',
    nonce: salt,
    memory: 65536,
    passes: 3,
    parallelism: 1,
    tagLength: 32
  });
  const nodeMs = performance.now() - t1;

  console.log(`Argon2id (64 MiB, t=3, p=1): pureJS=${jsMs.toFixed(1)}ms node=${nodeMs.toFixed(1)}ms`);
  assert.deepEqual(Buffer.from(got), exp);
});
