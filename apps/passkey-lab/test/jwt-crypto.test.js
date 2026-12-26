'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Base64Util = require('../base64-util.js');
const JwtCrypto = require('../jwt-crypto.js');
const vectors = require('./fixtures/vectors.json');

const subtle = globalThis.crypto.subtle;
const algNoneJwt = fs.readFileSync(path.join(__dirname, 'fixtures', 'alg-none.jwt'), 'utf8').trim();

async function signJwt(headerObj, payloadObj, privateKey, signParams) {
  const h = Base64Util.bytesToBase64Url(Base64Util.utf8ToBytes(JSON.stringify(headerObj)));
  const p = Base64Util.bytesToBase64Url(Base64Util.utf8ToBytes(JSON.stringify(payloadObj)));
  const input = h + '.' + p;
  const sig = new Uint8Array(await subtle.sign(signParams, privateKey, Base64Util.utf8ToBytes(input)));
  return input + '.' + Base64Util.bytesToBase64Url(sig);
}

test('verifies ES256 JWT and rejects tampered payload', async () => {
  const now = Math.floor(Date.now() / 1000);
  const kp = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const pubJwk = await subtle.exportKey('jwk', kp.publicKey);
  const token = await signJwt(
    { alg: 'ES256', typ: 'JWT' },
    { iss: 'https://idp.example', aud: 'app', sub: 'u1', iat: now, exp: now + 600 },
    kp.privateKey,
    { name: 'ECDSA', hash: 'SHA-256' }
  );

  const res = await JwtCrypto.verifyJwt(token, pubJwk, { expectedAlg: 'ES256', nowSec: now });
  assert.equal(res.verification.verified, true);
  assert.equal(res.verification.status, 'VERIFIED');

  // Tamper payload
  const parts = token.split('.');
  const evilPayload = Base64Util.bytesToBase64Url(Base64Util.utf8ToBytes(JSON.stringify({ iss: 'https://idp.example', aud: 'app', sub: 'admin', exp: now + 600 })));
  const tampered = parts[0] + '.' + evilPayload + '.' + parts[2];
  const bad = await JwtCrypto.verifyJwt(tampered, pubJwk, { expectedAlg: 'ES256', nowSec: now });
  assert.equal(bad.verification.verified, false);
  assert.equal(bad.verification.status, 'SIGNATURE_INVALID');
});

test('verifies RS256 JWT via SPKI PEM and rejects expired/nbf tokens', async () => {
  const now = Math.floor(Date.now() / 1000);
  const kp = await subtle.generateKey({
    name: 'RSASSA-PKCS1-v1_5',
    modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]),
    hash: 'SHA-256'
  }, true, ['sign', 'verify']);
  const spkiDer = new Uint8Array(await subtle.exportKey('spki', kp.publicKey));
  const pem = '-----BEGIN PUBLIC KEY-----\n' + Base64Util.bytesToBase64(spkiDer).match(/.{1,64}/g).join('\n') + '\n-----END PUBLIC KEY-----';

  const validToken = await signJwt({ alg: 'RS256', typ: 'JWT' }, { iss: 'idp', aud: 'sp', sub: 'bob', exp: now + 300 }, kp.privateKey, { name: 'RSASSA-PKCS1-v1_5' });
  const ok = await JwtCrypto.verifyJwt(validToken, pem, { expectedAlg: 'RS256', nowSec: now });
  assert.equal(ok.verification.verified, true);

  const expiredToken = await signJwt({ alg: 'RS256', typ: 'JWT' }, { iss: 'idp', aud: 'sp', sub: 'bob', exp: now - 300 }, kp.privateKey, { name: 'RSASSA-PKCS1-v1_5' });
  const expRes = await JwtCrypto.verifyJwt(expiredToken, pem, { expectedAlg: 'RS256', nowSec: now });
  assert.equal(expRes.verification.verified, false);
  assert.equal(expRes.verification.signatureValid, true);
  assert.equal(expRes.verification.status, 'SIGNATURE_VALID_EXPIRED');

  const futureToken = await signJwt({ alg: 'RS256', typ: 'JWT' }, { iss: 'idp', aud: 'sp', sub: 'bob', nbf: now + 300, exp: now + 600 }, kp.privateKey, { name: 'RSASSA-PKCS1-v1_5' });
  const nbfRes = await JwtCrypto.verifyJwt(futureToken, pem, { expectedAlg: 'RS256', nowSec: now });
  assert.equal(nbfRes.verification.verified, false);
  assert.equal(nbfRes.verification.status, 'SIGNATURE_VALID_NOT_YET_VALID');
});

test('verifies EdDSA (Ed25519) JWT via JWK', async () => {
  const now = Math.floor(Date.now() / 1000);
  const kp = await subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const pubJwk = await subtle.exportKey('jwk', kp.publicKey);
  const token = await signJwt({ alg: 'EdDSA', typ: 'JWT' }, { iss: 'idp', aud: 'sp', sub: 'carol', exp: now + 300 }, kp.privateKey, { name: 'Ed25519' });
  const res = await JwtCrypto.verifyJwt(token, pubJwk, { expectedAlg: 'EdDSA', nowSec: now });
  assert.equal(res.verification.verified, true);
  assert.equal(res.verification.status, 'VERIFIED');
});

test('rejects alg:"none" and prevents HS256 public-key confusion attack', async () => {
  const noneRes = await JwtCrypto.verifyJwt(algNoneJwt, null);
  assert.equal(noneRes.verification.verified, false);
  assert.equal(noneRes.verification.status, 'REJECTED_ALG_NONE');
  assert.ok(noneRes.lint.some((f) => f.id === 'ALG_NONE'));

  const kp = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const pubJwk = await subtle.exportKey('jwk', kp.publicKey);
  const confRes = await JwtCrypto.verifyJwt(vectors.rfc7515_hs256_jwt, pubJwk);
  assert.equal(confRes.verification.verified, false);
  assert.equal(confRes.verification.status, 'REJECTED_KEY_CONFUSION');
  assert.ok(confRes.lint.some((f) => f.id === 'KEY_CONFUSION_REJECTED'));
});

test('refuses private JWK material and flags remote jku/x5u without fetching', async () => {
  const kp = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const privJwk = await subtle.exportKey('jwk', kp.privateKey);
  const pubJwk = await subtle.exportKey('jwk', kp.publicKey);

  const token = await signJwt(
    { alg: 'ES256', jku: 'https://attacker.invalid/jwks.json', x5u: 'https://attacker.invalid/cert.pem' },
    { sub: 'x' },
    kp.privateKey,
    { name: 'ECDSA', hash: 'SHA-256' }
  );

  const privRes = await JwtCrypto.verifyJwt(token, privJwk);
  assert.equal(privRes.verification.verified, false);
  assert.equal(privRes.verification.status, 'PRIVATE_KEY_REJECTED');

  const remoteRes = await JwtCrypto.verifyJwt(token, pubJwk);
  assert.ok(remoteRes.lint.some((f) => f.id === 'REMOTE_JKU'));
  assert.ok(remoteRes.lint.some((f) => f.id === 'REMOTE_X5U'));
});
