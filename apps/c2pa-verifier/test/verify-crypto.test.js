'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const JUMBF = require('../jumbf-parse.js');
const VERIFY = require('../verify-crypto.js');
const FX = require('./fixtures/build-fixtures.js');

const subtle = globalThis.crypto.subtle;

test('mergeExclusions sorts, clamps, and merges overlapping/adjacent ranges', () => {
  const merged = VERIFY.mergeExclusions([
    { start: 20, length: 15 },
    { start: 5, length: 10 },
    { start: 10, length: 12 },
    { start: 95, length: 50 },
    { start: -5, length: 0 },
  ], 100);
  assert.deepEqual(merged, [
    { start: 5, end: 35, length: 30 },
    { start: 95, end: 100, length: 5 },
  ]);
});

test('Sha256Incremental matches Web Crypto SHA-256 across chunk sizes', async () => {
  const data = new Uint8Array(5000);
  for (let i = 0; i < data.length; i++) data[i] = (i * 37 + 13) & 0xff;
  const h = new VERIFY.Sha256Incremental();
  h.update(data.subarray(0, 17));
  h.update(data.subarray(17, 1000));
  h.update(data.subarray(1000));
  const incHex = VERIFY.bytesToHex(h.digest());
  const wcHex = await VERIFY.sha256Hex(data);
  assert.equal(incHex, wcHex);

  // Also test Blob.slice() streaming path
  const blobRes = await VERIFY.computeExcludedDigest(new Blob([data]), [], 'sha256', { chunkSize: 1024 });
  assert.equal(blobRes.digestHex, wcHex);
});

test('End-to-end ECDSA P-256: self-signed is CRYPTO_VALID_UNTRUSTED, pinned root is VERIFIED_TRUSTED', async () => {
  const kp = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const certDer = await FX.buildEcCert(kp, 'Camera A', 'Acme Optics');
  const base = FX.makeMinimalJpegBase();
  const insertAt = 2;
  const ph = await FX.buildSignedManifest({
    keyPair: kp, certChain: [certDer], alg: 'es256',
    actions: [{ action: 'c2pa.created', softwareAgent: 'AcmeCam 1.0', digitalSourceType: 'http://cv.iptc.org/newscodes/digitalsourcetype/digitalCapture' }],
    hashBytes: new Uint8Array(32), exclusions: [{ start: insertAt, length: 0x1000 }],
  });
  const segLen = FX.makeApp11Packets(ph, 60000)[0].length;
  const assetHash = (await VERIFY.computeExcludedDigest(base, [], 'sha256')).digestBytes;
  const realJumbf = await FX.buildSignedManifest({
    keyPair: kp, certChain: [certDer], alg: 'es256',
    actions: [{ action: 'c2pa.created', softwareAgent: 'AcmeCam 1.0', digitalSourceType: 'http://cv.iptc.org/newscodes/digitalsourcetype/digitalCapture' }],
    hashBytes: assetHash, exclusions: [{ start: insertAt, length: segLen }],
  });
  const app11 = FX.makeApp11Packets(realJumbf, 60000)[0];
  const file = JUMBF.concatBytes([base.subarray(0, insertAt), app11, base.subarray(insertAt)]);
  const parsed = JUMBF.extractC2paFromBuffer(file);

  // Empty trust roots -> CRYPTO_VALID_UNTRUSTED (never VERIFIED_TRUSTED!)
  const untrustedReport = await VERIFY.verifyAsset(file, parsed, { snapshotDate: '2026-12-25', roots: [] });
  assert.equal(untrustedReport.verdict, VERIFY.VERDICT.CRYPTO_VALID_UNTRUSTED);
  assert.equal(untrustedReport.signatureValid, true);
  assert.equal(untrustedReport.hashValid, true);
  assert.equal(untrustedReport.trust.selfSigned, true);

  // Pinned trust root -> VERIFIED_TRUSTED
  const fp = await VERIFY.sha256Hex(certDer);
  const trustedReport = await VERIFY.verifyAsset(file, parsed, {
    snapshotDate: '2026-12-25',
    roots: [{ id: 'acme', name: 'Acme Optics Root', sha256: fp }],
  });
  assert.equal(trustedReport.verdict, VERIFY.VERDICT.VERIFIED_TRUSTED);
  assert.equal(trustedReport.trust.trusted, true);

  // Tamper one asset byte -> INVALID_TAMPERED
  const tampered = file.slice();
  tampered[tampered.length - 5] ^= 0xff;
  const tamperedReport = await VERIFY.verifyAsset(tampered, JUMBF.extractC2paFromBuffer(tampered), {
    snapshotDate: '2026-12-25',
    roots: [{ id: 'acme', name: 'Acme Optics Root', sha256: fp }],
  });
  assert.equal(tamperedReport.verdict, VERIFY.VERDICT.INVALID_TAMPERED);
  assert.equal(tamperedReport.hashValid, false);
});

test('End-to-end RSA-PSS (PS256) and AI-generated PNG disclosure verify cleanly', async () => {
  const kp = await subtle.generateKey(
    { name: 'RSA-PSS', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true,
    ['sign', 'verify']
  );
  const certDer = await FX.buildRsaOrEdCert(kp, 'rsa', 'AI Studio', 'SynthCorp');
  const base = FX.makeMinimalPngBase();
  const ihdrEnd = 8 + 25;
  const actions = [{ action: 'c2pa.created', softwareAgent: 'SynthAI', digitalSourceType: 'http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia' }];
  const ph = await FX.buildSignedManifest({
    keyPair: kp, certChain: [certDer], alg: 'ps256', actions,
    hashBytes: new Uint8Array(32), exclusions: [{ start: ihdrEnd, length: 0x1000 }], formatMime: 'image/png',
  });
  const phLen = FX.makePngChunk('caBX', ph).length;
  const assetHash = (await VERIFY.computeExcludedDigest(base, [], 'sha256')).digestBytes;
  const realJumbf = await FX.buildSignedManifest({
    keyPair: kp, certChain: [certDer], alg: 'ps256', actions,
    hashBytes: assetHash, exclusions: [{ start: ihdrEnd, length: phLen }], formatMime: 'image/png',
  });
  const file = JUMBF.concatBytes([base.subarray(0, ihdrEnd), FX.makePngChunk('caBX', realJumbf), base.subarray(ihdrEnd)]);
  const report = await VERIFY.verifyAsset(file, JUMBF.extractC2paFromBuffer(file), { snapshotDate: '2026-12-25', roots: [] });
  assert.equal(report.verdict, VERIFY.VERDICT.CRYPTO_VALID_UNTRUSTED);
  assert.equal(report.signatureValid, true);
  assert.equal(report.timeline.aiDisclosures.length, 1);
  assert.equal(report.timeline.aiDisclosures[0].sourceType, 'trainedAlgorithmicMedia');
});

test('End-to-end Ed25519 (EdDSA) verifies in Node WebCrypto', async () => {
  const supported = await VERIFY.probeEd25519Support();
  assert.equal(supported, true, 'expected Ed25519 support in Node 26');

  const kp = await subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const certDer = await FX.buildRsaOrEdCert(kp, 'ed25519', 'Ed Signer', 'Modern CA');
  const base = FX.makeMinimalJpegBase();
  const insertAt = 2;
  const ph = await FX.buildSignedManifest({
    keyPair: kp, certChain: [certDer], alg: 'ed25519',
    actions: [{ action: 'c2pa.edited' }],
    hashBytes: new Uint8Array(32), exclusions: [{ start: insertAt, length: 0x1000 }],
  });
  const phLen = FX.makeApp11Packets(ph, 60000)[0].length;
  const assetHash = (await VERIFY.computeExcludedDigest(base, [], 'sha256')).digestBytes;
  const realJumbf = await FX.buildSignedManifest({
    keyPair: kp, certChain: [certDer], alg: 'ed25519',
    actions: [{ action: 'c2pa.edited' }],
    hashBytes: assetHash, exclusions: [{ start: insertAt, length: phLen }],
  });
  const file = JUMBF.concatBytes([base.subarray(0, insertAt), FX.makeApp11Packets(realJumbf, 60000)[0], base.subarray(insertAt)]);
  const report = await VERIFY.verifyAsset(file, JUMBF.extractC2paFromBuffer(file), { snapshotDate: '2026-12-25', roots: [] });
  assert.equal(report.verdict, VERIFY.VERDICT.CRYPTO_VALID_UNTRUSTED);
  assert.equal(report.signatureValid, true);
  assert.match(report.algorithm, /Ed25519/i);
});

test('Expired cert reports expired warning and never becomes VERIFIED_TRUSTED', async () => {
  const kp = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const certDer = await FX.buildEcCert(kp, 'Expired Signer', 'Old Org', {
    notBefore: new Date('2020-01-01T00:00:00Z'),
    notAfter: new Date('2021-01-01T00:00:00Z'),
  });
  const base = FX.makeMinimalJpegBase();
  const ph = await FX.buildSignedManifest({
    keyPair: kp, certChain: [certDer], alg: 'es256', actions: [],
    hashBytes: new Uint8Array(32), exclusions: [{ start: 2, length: 0x1000 }],
  });
  const phLen = FX.makeApp11Packets(ph, 60000)[0].length;
  const assetHash = (await VERIFY.computeExcludedDigest(base, [], 'sha256')).digestBytes;
  const realJumbf = await FX.buildSignedManifest({
    keyPair: kp, certChain: [certDer], alg: 'es256', actions: [],
    hashBytes: assetHash, exclusions: [{ start: 2, length: phLen }],
  });
  const file = JUMBF.concatBytes([base.subarray(0, 2), FX.makeApp11Packets(realJumbf, 60000)[0], base.subarray(2)]);
  const fp = await VERIFY.sha256Hex(certDer);
  const report = await VERIFY.verifyAsset(file, JUMBF.extractC2paFromBuffer(file), {
    snapshotDate: '2026-12-25',
    roots: [{ id: 'old', name: 'Old Root', sha256: fp }],
  });
  assert.equal(report.trust.expired, true);
  assert.equal(report.trust.trusted, false);
  assert.equal(report.verdict, VERIFY.VERDICT.CRYPTO_VALID_UNTRUSTED);
});

test('File with no C2PA manifest returns NO_MANIFEST', async () => {
  const clean = FX.makeMinimalJpegBase();
  const report = await VERIFY.verifyAsset(clean, JUMBF.extractC2paFromBuffer(clean), { snapshotDate: '2026-12-25', roots: [] });
  assert.equal(report.verdict, VERIFY.VERDICT.NO_MANIFEST);
  assert.equal(report.c2paPresent, false);
});
