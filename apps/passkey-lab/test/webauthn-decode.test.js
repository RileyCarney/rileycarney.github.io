'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Base64Util = require('../base64-util.js');
const CborDer = require('../cbor-der.js');
const WebAuthnDecode = require('../webauthn-decode.js');
const WebAuthnLive = require('../webauthn-live.js');
const vectors = require('./fixtures/vectors.json');

const subtle = globalThis.crypto.subtle;

async function makeAttestationFixture(rpId = 'example.com', flagsByte = 0x5d) {
  const kp = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const jwk = await subtle.exportKey('jwk', kp.publicKey);
  const rpIdHash = await Base64Util.sha256(Base64Util.utf8ToBytes(rpId));
  const aaguid = Base64Util.hexToBytes(vectors.sample_aaguid.replace(/-/g, ''));
  const credId = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]);
  const coseKey = new Map([
    [1, 2],
    [3, -7],
    [-1, 1],
    [-2, Base64Util.base64UrlToBytes(jwk.x)],
    [-3, Base64Util.base64UrlToBytes(jwk.y)]
  ]);
  const authData = Base64Util.concatBytes(
    rpIdHash,
    new Uint8Array([flagsByte, 0x00, 0x00, 0x00, 0x2a]),
    aaguid,
    new Uint8Array([0x00, credId.length]),
    credId,
    CborDer.encodeCbor(coseKey)
  );
  const attObj = CborDer.encodeCbor(new Map([
    ['fmt', 'none'],
    ['authData', authData],
    ['attStmt', new Map()]
  ]));
  return { kp, jwk, coseKey, authData, attObj, credId };
}

test('parseAuthenticatorData decodes UP/UV/BE/BS/AT/ED flags, signCount, AAGUID, and COSE EC2 key', async () => {
  const fx = await makeAttestationFixture('example.com', 0x5d); // UP(1)|UV(4)|BE(8)|BS(16)|AT(64) = 0x5d
  const parsed = WebAuthnDecode.parseAuthenticatorData(fx.authData);
  assert.equal(parsed.flags.up, true);
  assert.equal(parsed.flags.uv, true);
  assert.equal(parsed.flags.be, true);
  assert.equal(parsed.flags.bs, true);
  assert.equal(parsed.flags.at, true);
  assert.equal(parsed.flags.ed, false);
  assert.equal(parsed.signCount, 42);
  assert.equal(parsed.attestedCredentialData.aaguid, vectors.sample_aaguid);
  assert.match(parsed.attestedCredentialData.aaguidLabel, /Apple/);
  assert.equal(parsed.attestedCredentialData.coseKey.ok, true);
  assert.equal(parsed.attestedCredentialData.coseKey.jwk.kty, 'EC');
  assert.equal(parsed.attestedCredentialData.coseKey.jwk.crv, 'P-256');
  assert.equal(parsed.attestedCredentialData.coseKey.jwk.x, fx.jwk.x);
  assert.equal(parsed.attestedCredentialData.coseKey.jwk.y, fx.jwk.y);
});

test('parseAuthenticatorData flags inconsistent BS=1 with BE=0', async () => {
  const rpHash = await Base64Util.sha256(Base64Util.utf8ToBytes('example.com'));
  const authData = Base64Util.concatBytes(rpHash, new Uint8Array([0x15, 0, 0, 0, 0])); // UP|UV|BS (no BE)
  const parsed = WebAuthnDecode.parseAuthenticatorData(authData);
  assert.equal(parsed.flags.bs, true);
  assert.equal(parsed.flags.be, false);
  assert.ok(parsed.warnings.some((w) => /BS/.test(w) && /BE/.test(w)));
});

test('decodeAttestationObject + verifyAssertionSignature verifies ES256 DER assertion', async () => {
  const fx = await makeAttestationFixture('example.com', 0x5d);
  const att = WebAuthnDecode.decodeAttestationObject(fx.attObj);
  assert.equal(att.fmt, 'none');

  const rpHash = await Base64Util.sha256(Base64Util.utf8ToBytes('example.com'));
  const assertAuthData = Base64Util.concatBytes(rpHash, new Uint8Array([0x1d, 0x00, 0x00, 0x00, 0x2b]));
  const challenge = 'dGVzdC1jaGFsbGVuZ2UtMTIzNA';
  const clientDataBytes = Base64Util.utf8ToBytes(JSON.stringify({
    type: 'webauthn.get',
    challenge,
    origin: 'https://example.com',
    crossOrigin: false
  }));
  const cdHash = await Base64Util.sha256(clientDataBytes);
  const signed = Base64Util.concatBytes(assertAuthData, cdHash);
  const rawSig = new Uint8Array(await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, fx.kp.privateKey, signed));
  const derSig = CborDer.p1363ToDer(rawSig, 32);

  const ok = await WebAuthnDecode.verifyAssertionSignature({
    authenticatorData: assertAuthData,
    clientDataJSON: clientDataBytes,
    signature: derSig,
    coseKey: fx.coseKey,
    expectedRpId: 'example.com',
    expectedOrigin: 'https://example.com',
    expectedChallenge: challenge
  });
  assert.equal(ok.verified, true);
  assert.equal(ok.signatureValid, true);
  assert.equal(ok.code, 'VERIFIED');

  // Tampered origin fails binding check
  const badOrigin = await WebAuthnDecode.verifyAssertionSignature({
    authenticatorData: assertAuthData,
    clientDataJSON: clientDataBytes,
    signature: derSig,
    coseKey: fx.coseKey,
    expectedRpId: 'example.com',
    expectedOrigin: 'https://evil.example',
    expectedChallenge: challenge
  });
  assert.equal(badOrigin.verified, false);
  assert.equal(badOrigin.signatureValid, true);
  assert.equal(badOrigin.checks.originMatch, false);

  // Tampered signature fails cryptographic verification
  const tamperedSig = derSig.slice();
  tamperedSig[tamperedSig.length - 1] ^= 0xff;
  const badSig = await WebAuthnDecode.verifyAssertionSignature({
    authenticatorData: assertAuthData,
    clientDataJSON: clientDataBytes,
    signature: tamperedSig,
    coseKey: fx.coseKey
  });
  assert.equal(badSig.verified, false);
  assert.equal(badSig.signatureValid, false);
});

test('WebAuthn L3 JSON fallback converts Base64URL fields to Uint8Array', () => {
  const opts = WebAuthnDecode.parseCreationOptionsFromJSON({
    rp: { id: 'example.com', name: 'Example' },
    user: { id: 'dXNlci0x', name: 'alice', displayName: 'Alice' },
    challenge: 'Y2hhbGxlbmdlLTEyMw',
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
    excludeCredentials: [{ type: 'public-key', id: 'Y3JlZC0x', transports: ['internal'] }]
  }, { useFallback: true });
  assert.equal(Base64Util.bytesToUtf8(opts.user.id), 'user-1');
  assert.equal(Base64Util.bytesToUtf8(opts.challenge), 'challenge-123');
  assert.equal(Base64Util.bytesToUtf8(opts.excludeCredentials[0].id), 'cred-1');
});

test('WebAuthnLive.detectEnvironment cleanly blocks sandboxed iframe and opaque origin', () => {
  const iframeWin = {
    self: {},
    top: {}, // self !== top
    isSecureContext: true,
    location: { origin: 'null', hostname: '', protocol: 'https:' }
  };
  const env = WebAuthnLive.detectEnvironment({
    window: iframeWin,
    navigator: { credentials: { create() {}, get() {} } },
    PublicKeyCredential: {}
  });
  assert.equal(env.inIframe, true);
  assert.equal(env.isOpaqueOrigin, true);
  assert.equal(env.liveCeremonyAllowed, false);
  assert.equal(env.blockCode, 'IFRAME_SANDBOX');

  const insecureEnv = WebAuthnLive.detectEnvironment({
    window: { self: iframeWin.self, top: iframeWin.self, isSecureContext: false, location: { origin: 'http://example.com', hostname: 'example.com', protocol: 'http:' } },
    navigator: { credentials: { create() {}, get() {} } },
    PublicKeyCredential: {}
  });
  assert.equal(insecureEnv.liveCeremonyAllowed, false);
  assert.equal(insecureEnv.blockCode, 'INSECURE_CONTEXT');
});
