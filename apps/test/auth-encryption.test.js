'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const RCCrypto = require('../system/crypto/rccrypto.js');
const MLKEM512 = require('../system/crypto/mlkem512.js');
const RCVaultCore = require('../system/crypto/vault-core.js');
const RCProtectedApps = require('../system/auth/protected-apps.js');
const RCProfiles = require('../system/auth/profiles.js');
const RCSecureStore = require('../system/auth/secure-storage.js');
const RCSession = require('../system/auth/session.js');
const { runInventory } = require('../system/auth/inventory.js');

function createMockRawStorage() {
  const map = new Map();
  return {
    _map: map,
    getItem(k) { return map.has(String(k)) ? map.get(String(k)) : null; },
    setItem(k, v) { map.set(String(k), String(v)); },
    removeItem(k) { map.delete(String(k)); },
    key(i) { return Array.from(map.keys())[i] || null; },
    get length() { return map.size; },
    keys() { return Array.from(map.keys()); }
  };
}

function makeCryptoHandle(userId, ek, dk, pwBind, v4Context) {
  const encKey = pwBind ? { ek, pwBind, v4Context } : ek;
  const decKey = pwBind ? { dk, pwBind, v4Context } : dk;
  return {
    userId,
    encrypt: (store, key, pt) => RCVaultCore.encryptRecord(encKey, pt, `${userId}|${store}|${key}`),
    decrypt: (store, key, env, asBytes) => RCVaultCore.decryptRecord(decKey, env, `${userId}|${store}|${key}`, asBytes),
    encryptChunked: (store, key, bytes, size) => RCVaultCore.encryptChunkedBytes(encKey, bytes, `${userId}|${store}|${key}`, size),
    decryptChunked: (store, key, env) => RCVaultCore.decryptChunkedBytes(decKey, env, `${userId}|${store}|${key}`)
  };
}

test('RCVaultCore self-test passes and defaults to Vault v4 (ML-KEM-768 + Argon2id 128 MiB, t=3, p=1, 32B salt + HKDF-SHA256)', () => {
  const res = RCVaultCore.runCryptoSelfTest();
  assert.equal(res.ok, true);
  assert.equal(res.kem, 'ML-KEM-768');
  assert.equal(res.kdf, 'Argon2id');
  assert.equal(res.scheme, 'ML-KEM-768+Argon2id+HKDF-SHA256+AES-256-GCM');
  assert.deepEqual(RCVaultCore.DEFAULT_ARGON2_PARAMS, { m: 131072, t: 3, p: 1, v: 19 });
  assert.equal(RCVaultCore.DEFAULT_SALT_LEN, 32);
  assert.equal(RCVaultCore.DEFAULT_PROFILE_ITERATIONS, 600000);
});

test('RCVaultCore Vault v4 Argon2id+HKDF+ML-KEM-768 round-trip, key binding, tamper checks, and parameter bounds', () => {
  const { MLKEM768 } = require('../system/crypto/mlkem.js');
  const { ek, dk } = MLKEM768.keyGen();
  const vault = RCVaultCore.createVaultRecord({
    password: 'correct-horse-battery',
    ek,
    dk,
    sentinel: 'test-sentinel-v4'
  });
  assert.equal(vault.version, 4);
  assert.equal(vault.kem, 'ML-KEM-768');
  assert.equal(vault.kdf, 'Argon2id');
  assert.equal(vault.salt_len, 32);
  assert.equal(vault.kdf_labels, 'rc-vault/v4');
  assert.equal(vault.hkdf_hash, 'SHA-256');
  assert.equal(vault.scheme, 'ML-KEM-768+Argon2id+HKDF-SHA256+AES-256-GCM');
  assert.equal(vault.argon2.m, 131072);
  assert.equal(vault.argon2.t, 3);
  assert.equal(vault.argon2.p, 1);
  assert.equal(vault.argon2.v, 19);

  const unwrapped = RCVaultCore.verifyAndUnwrapVault({
    password: 'correct-horse-battery',
    vault,
    sentinel: 'test-sentinel-v4'
  });
  assert.deepEqual(Buffer.from(unwrapped.ek), Buffer.from(ek));
  assert.deepEqual(Buffer.from(unwrapped.dk), Buffer.from(dk));
  assert.equal(unwrapped.pwBind.length, 32);

  // Per-record key binding: wrong pwBind with the RIGHT dk MUST fail to decrypt!
  const env = RCVaultCore.encryptRecord(unwrapped, 'secret-v4-record', 'u1|ls|k1');
  assert.equal(env.version, 4);
  assert.equal(env.kem, 'ML-KEM-768');
  assert.equal(RCVaultCore.decryptRecord(unwrapped, env, 'u1|ls|k1'), 'secret-v4-record');

  const wrongPwBind = Object.assign({}, unwrapped, { pwBind: RCCrypto.randomBytes(32) });
  assert.throws(() => RCVaultCore.decryptRecord(wrongPwBind, env, 'u1|ls|k1'));

  // Wrong AAD / salt / Argon2 metadata must fail decryption
  assert.throws(() => RCVaultCore.decryptRecord(unwrapped, env, 'u1|ls|k2'));
  const wrongCtxSalt = Object.assign({}, unwrapped, {
    v4Context: Object.assign({}, unwrapped.v4Context, { saltB64: RCCrypto.b64urlEncode(RCCrypto.randomBytes(32)) })
  });
  assert.throws(() => RCVaultCore.decryptRecord(wrongCtxSalt, env, 'u1|ls|k1'));
  const wrongCtxParam = Object.assign({}, unwrapped, {
    v4Context: Object.assign({}, unwrapped.v4Context, { argon2: { m: 65536, t: 3, p: 1, v: 19 } })
  });
  assert.throws(() => RCVaultCore.decryptRecord(wrongCtxParam, env, 'u1|ls|k1'));

  assert.throws(() => RCVaultCore.verifyAndUnwrapVault({
    password: 'wrong-password-123',
    vault,
    sentinel: 'test-sentinel-v4'
  }));

  // Tampering with header fields fails AAD / validation
  const badM = JSON.parse(JSON.stringify(vault));
  badM.argon2.m = 19456;
  assert.throws(() => RCVaultCore.verifyAndUnwrapVault({ password: 'correct-horse-battery', vault: badM, sentinel: 'test-sentinel-v4' }));

  const badT = JSON.parse(JSON.stringify(vault));
  badT.argon2.t = 1;
  assert.throws(() => RCVaultCore.verifyAndUnwrapVault({ password: 'correct-horse-battery', vault: badT, sentinel: 'test-sentinel-v4' }));

  const badP = JSON.parse(JSON.stringify(vault));
  badP.argon2.p = 2;
  assert.throws(() => RCVaultCore.verifyAndUnwrapVault({ password: 'correct-horse-battery', vault: badP, sentinel: 'test-sentinel-v4' }));

  const badSaltLen = JSON.parse(JSON.stringify(vault));
  badSaltLen.salt_len = 16;
  assert.throws(() => RCVaultCore.verifyAndUnwrapVault({ password: 'correct-horse-battery', vault: badSaltLen, sentinel: 'test-sentinel-v4' }));

  const badKem = JSON.parse(JSON.stringify(vault));
  badKem.kem = 'ML-KEM-512';
  assert.throws(() => RCVaultCore.verifyAndUnwrapVault({ password: 'correct-horse-battery', vault: badKem, sentinel: 'test-sentinel-v4' }));

  const badKdf = JSON.parse(JSON.stringify(vault));
  badKdf.kdf = 'PBKDF2-HMAC-SHA256';
  assert.throws(() => RCVaultCore.verifyAndUnwrapVault({ password: 'correct-horse-battery', vault: badKdf, sentinel: 'test-sentinel-v4' }));

  const badSalt = JSON.parse(JSON.stringify(vault));
  const saltBytes = RCCrypto.b64urlDecode(badSalt.salt);
  saltBytes[0] ^= 0xff;
  badSalt.salt = RCCrypto.b64urlEncode(saltBytes);
  assert.throws(() => RCVaultCore.verifyAndUnwrapVault({ password: 'correct-horse-battery', vault: badSalt, sentinel: 'test-sentinel-v4' }));

  // Missing explicit p or salt_len in v4 header is rejected
  const missingP = JSON.parse(JSON.stringify(vault));
  delete missingP.argon2.p;
  assert.throws(() => RCVaultCore.validateVaultKdf(missingP));
  const missingSaltLen = JSON.parse(JSON.stringify(vault));
  delete missingSaltLen.salt_len;
  assert.throws(() => RCVaultCore.validateVaultKdf(missingSaltLen));

  // Out-of-bounds parameter rejection
  assert.throws(() => RCVaultCore.validateArgon2Params({ m: 8192, t: 3, p: 1, v: 19 }));
  assert.throws(() => RCVaultCore.validateArgon2Params({ m: 524288, t: 3, p: 1, v: 19 }));
  assert.throws(() => RCVaultCore.validateArgon2Params({ m: 65536, t: 0, p: 1, v: 19 }));
  assert.throws(() => RCVaultCore.validateArgon2Params({ m: 65536, t: 11, p: 1, v: 19 }));
  assert.throws(() => RCVaultCore.validateArgon2Params({ m: 65536, t: 3, p: 5, v: 19 }));
  assert.throws(() => RCVaultCore.validateArgon2Params({ m: 65536, t: 3, p: 1, v: 16 }));

  // Pure-JS path round-trip on smaller allowed params (19 MiB, t=1)
  const pureVault = RCVaultCore.createVaultRecord({
    password: 'pure-js-check-password',
    ek,
    dk,
    sentinel: 'test-sentinel-pure',
    argon2: { m: 19456, t: 1, p: 1, v: 19 },
    kdfOptions: { forcePureJs: true }
  });
  const pureUnwrapped = RCVaultCore.verifyAndUnwrapVault({
    password: 'pure-js-check-password',
    vault: pureVault,
    sentinel: 'test-sentinel-pure',
    kdfOptions: { forcePureJs: true }
  });
  assert.deepEqual(Buffer.from(pureUnwrapped.ek), Buffer.from(ek));
  assert.deepEqual(Buffer.from(pureUnwrapped.dk), Buffer.from(dk));
});

test('RCVaultCore legacy Vault v2 PBKDF2 round-trip, wrong password, tampered kem_ct/ciphertext/tag/AAD rejected', () => {
  const { ek, dk } = MLKEM512.keyGen();
  const vault = RCVaultCore.createVaultRecord({
    password: 'correct-horse-battery',
    ek,
    dk,
    sentinel: 'test-sentinel-v2',
    kdf: 'PBKDF2-HMAC-SHA256',
    iterations: 600000
  });
  assert.equal(vault.version, 2);
  assert.equal(vault.iterations, 600000);
  assert.equal(vault.scheme, 'ML-KEM-512+PBKDF2-HMAC-SHA256+AES-256-GCM');
  assert.equal(RCVaultCore.needsKdfUpgrade(vault), true);

  const unwrapped = RCVaultCore.verifyAndUnwrapVault({
    password: 'correct-horse-battery',
    vault,
    sentinel: 'test-sentinel-v2'
  });
  assert.deepEqual(Buffer.from(unwrapped.ek), Buffer.from(ek));
  assert.deepEqual(Buffer.from(unwrapped.dk), Buffer.from(dk));

  assert.throws(() => RCVaultCore.verifyAndUnwrapVault({
    password: 'wrong-password-123',
    vault,
    sentinel: 'test-sentinel-v2'
  }));

  const env = RCVaultCore.encryptRecord(ek, 'top-secret-payload', 'u1|ls|rc_calendar_events_v1');
  assert.equal(RCVaultCore.decryptRecord(dk, env, 'u1|ls|rc_calendar_events_v1'), 'top-secret-payload');

  // Wrong AAD rejected
  assert.throws(() => RCVaultCore.decryptRecord(dk, env, 'u2|ls|rc_calendar_events_v1'));

  // Tampered ciphertext rejected
  const badCt = Object.assign({}, env);
  const ctBytes = RCCrypto.b64urlDecode(badCt.ciphertext);
  ctBytes[0] ^= 0xff;
  badCt.ciphertext = RCCrypto.b64urlEncode(ctBytes);
  assert.throws(() => RCVaultCore.decryptRecord(dk, badCt, 'u1|ls|rc_calendar_events_v1'));

  // Tampered tag rejected
  const badTag = Object.assign({}, env);
  const tagBytes = RCCrypto.b64urlDecode(badTag.tag);
  tagBytes[0] ^= 0x01;
  badTag.tag = RCCrypto.b64urlEncode(tagBytes);
  assert.throws(() => RCVaultCore.decryptRecord(dk, badTag, 'u1|ls|rc_calendar_events_v1'));

  // Tampered kem_ct rejected (implicit rejection -> wrong ss -> GCM tag mismatch)
  const badKem = Object.assign({}, env);
  const kemBytes = RCCrypto.b64urlDecode(badKem.kem_ct);
  kemBytes[0] ^= 0x01;
  badKem.kem_ct = RCCrypto.b64urlEncode(kemBytes);
  assert.throws(() => RCVaultCore.decryptRecord(dk, badKem, 'u1|ls|rc_calendar_events_v1'));
});

test('RCVaultCore chunked binary blob round-trip and tamper rejection', () => {
  const { ek, dk } = MLKEM512.keyGen();
  const data = new Uint8Array(250 * 1024);
  for (let i = 0; i < data.length; i++) data[i] = (i * 37 + 13) & 0xff;

  const env = RCVaultCore.encryptChunkedBytes(ek, data, 'u1|idb:files|disk.img', 64 * 1024);
  assert.equal(env.chunks.length, 4);
  const dec = RCVaultCore.decryptChunkedBytes(dk, env, 'u1|idb:files|disk.img');
  assert.deepEqual(Buffer.from(dec), Buffer.from(data));

  // Wrong AAD prefix rejected
  assert.throws(() => RCVaultCore.decryptChunkedBytes(dk, env, 'u1|idb:files|other.img'));

  // Swapping chunk 0 and chunk 1 rejected because chunkIndex is bound in AAD
  const swapped = Object.assign({}, env, { chunks: [env.chunks[1], env.chunks[0], env.chunks[2], env.chunks[3]] });
  assert.throws(() => RCVaultCore.decryptChunkedBytes(dk, swapped, 'u1|idb:files|disk.img'));
});

test('RCProfiles validation, backoff, isolation, password change, and delete wipe', async () => {
  const raw = createMockRawStorage();
  assert.equal(RCProfiles.validateUsername('ab').ok, false);
  assert.equal(RCProfiles.validateUsername('bad name!').ok, false);
  assert.equal(RCProfiles.validateUsername('Alice_01').ok, true);
  assert.equal(RCProfiles.validatePassword('short').ok, false);
  assert.equal(RCProfiles.validatePassword('longenough').ok, true);

  const alice = await RCProfiles.createProfile('Alice', 'alice-pass-1', { rawStorage: raw, kdfOptions: { forcePureJs: false } });
  const bob = await RCProfiles.createProfile('Bob', 'bob-password-2', { rawStorage: raw, kdfOptions: { forcePureJs: false } });
  assert.equal(RCProfiles.listProfiles({ rawStorage: raw }).length, 2);
  assert.notEqual(alice.profile.userId, bob.profile.userId);
  assert.equal(alice.profile.kdf, 'Argon2id');
  assert.equal(alice.profile.kem, 'ML-KEM-768');
  assert.equal(alice.profile.salt_len, 32);
  assert.deepEqual(alice.profile.argon2, { m: 131072, t: 3, p: 1, v: 19 });
  assert.equal(alice.profile.version, 4);

  // Duplicate case-insensitive username rejected
  await assert.rejects(() => RCProfiles.createProfile('alice', 'another-pass-9', { rawStorage: raw }));

  // Exponential backoff on failed logins
  const t0 = 1000000;
  await assert.rejects(() => RCProfiles.authenticateProfile('Alice', 'wrong-pw-1', { rawStorage: raw, now: t0 }));
  assert.ok(RCProfiles.getBackoffStatus('Alice', { rawStorage: raw, now: t0 }).remainingMs >= 1000);
  await assert.rejects(
    () => RCProfiles.authenticateProfile('Alice', 'alice-pass-1', { rawStorage: raw, now: t0 + 100 }),
    (err) => err.code === 'BACKOFF'
  );
  // Second failure after backoff expires doubles delay to 2s
  await assert.rejects(() => RCProfiles.authenticateProfile('Alice', 'wrong-pw-2', { rawStorage: raw, now: t0 + 1500 }));
  assert.equal(RCProfiles.getBackoffStatus('Alice', { rawStorage: raw, now: t0 + 1500 }).remainingMs, 2000);

  // Successful login resets backoff
  const okAuth = await RCProfiles.authenticateProfile('Alice', 'alice-pass-1', { rawStorage: raw, now: t0 + 4000 });
  assert.equal(RCProfiles.getBackoffStatus('Alice', { rawStorage: raw, now: t0 + 4000 }).fails, 0);

  // Cross-user isolation: Bob cannot decrypt Alice's record
  const aliceHandle = makeCryptoHandle(alice.profile.userId, okAuth.ek, okAuth.dk, okAuth.pwBind, okAuth.v4Context);
  const bobHandle = makeCryptoHandle(bob.profile.userId, bob.ek, bob.dk, bob.pwBind, bob.v4Context);
  const env = aliceHandle.encrypt('ls', 'rc_calendar_events_v1', '["Dentist appt"]');
  assert.throws(() => bobHandle.decrypt('ls', 'rc_calendar_events_v1', env));

  // Password change re-wraps dk and invokes reencryptFn so v4 records stay readable with new pwBind
  let reencryptedEnv = null;
  await RCProfiles.changePassword('Alice', 'alice-pass-1', 'new-alice-pass-99', {
    rawStorage: raw,
    now: t0 + 5000,
    reencryptFn: (oldKeys, newKeys) => {
      const oldH = makeCryptoHandle(alice.profile.userId, oldKeys.ek, oldKeys.dk, oldKeys.pwBind, oldKeys.v4Context);
      const newH = makeCryptoHandle(alice.profile.userId, newKeys.ek, newKeys.dk, newKeys.pwBind, newKeys.v4Context);
      const pt = oldH.decrypt('ls', 'rc_calendar_events_v1', env);
      reencryptedEnv = newH.encrypt('ls', 'rc_calendar_events_v1', pt);
    }
  });
  await assert.rejects(() => RCProfiles.authenticateProfile('Alice', 'alice-pass-1', { rawStorage: raw, now: t0 + 6000 }));
  const reAuth = await RCProfiles.authenticateProfile('Alice', 'new-alice-pass-99', { rawStorage: raw, now: t0 + 10000 });
  const reHandle = makeCryptoHandle(reAuth.profile.userId, reAuth.ek, reAuth.dk, reAuth.pwBind, reAuth.v4Context);
  // Old envelope bound to old password fails; re-encrypted envelope succeeds!
  assert.throws(() => reHandle.decrypt('ls', 'rc_calendar_events_v1', env));
  assert.equal(reHandle.decrypt('ls', 'rc_calendar_events_v1', reencryptedEnv), '["Dentist appt"]');

  // Delete profile invokes wipe callback and removes registry entry
  let wipedUid = null;
  await RCProfiles.deleteProfile('Alice', 'new-alice-pass-99', (uid) => { wipedUid = uid; }, { rawStorage: raw, now: t0 + 12000 });
  assert.equal(wipedUid, alice.profile.userId);
  assert.equal(RCProfiles.getProfile('Alice', { rawStorage: raw }), null);
});

test('RCSecureStore guest isolation, plaintext canary scan, migration, and To-Do vault passthrough', async () => {
  const raw = createMockRawStorage();
  RCSecureStore.setRawLocalStorage(raw);
  RCSecureStore.lock();

  // Guest mode writes strictly in-memory
  RCSecureStore.localStorage.setItem('rc_calendar_events_v1', 'GUEST_SECRET_CANARY');
  assert.equal(RCSecureStore.localStorage.getItem('rc_calendar_events_v1'), 'GUEST_SECRET_CANARY');
  assert.equal(raw.getItem('rc_calendar_events_v1'), null);
  assert.equal(raw.length, 0);

  // Seed legacy plaintext + To-Do vault records
  raw.setItem('rc_calendar_events_v1', 'LEGACY_CALENDAR_CANARY_42');
  raw.setItem('rctodo_v1_vault', '{"version":2,"salt":"abc"}');
  raw.setItem('rctodo_v1_data', '{"encrypted":true,"version":2,"ciphertext":"opaque"}');

  const prof = await RCProfiles.createProfile('Carol', 'carol-pass-123', { rawStorage: raw });
  const handle = makeCryptoHandle(prof.profile.userId, prof.ek, prof.dk, prof.pwBind, prof.v4Context);

  const legacy = await RCSecureStore.detectLegacyPlaintext();
  assert.equal(legacy.hasLegacy, true);
  assert.ok(legacy.keys.includes('rc_calendar_events_v1'));

  const mig = await RCSecureStore.migrateLegacyData(handle, prof.profile.userId);
  assert.equal(mig.migratedKeys, 3);

  // Legacy plaintext keys removed
  assert.equal(raw.getItem('rc_calendar_events_v1'), null);
  assert.equal(raw.getItem('rctodo_v1_vault'), null);

  // Raw storage contains NO calendar canary
  for (const k of raw.keys()) {
    const val = raw.getItem(k);
    assert.ok(!val.includes('LEGACY_CALENDAR_CANARY_42'), `plaintext leaked in ${k}`);
  }

  // To-Do vault stored as passthrough (not double-encrypted)
  const todoVaultRaw = JSON.parse(raw.getItem(`u:${prof.profile.userId}:ls:rctodo_v1_vault`));
  assert.equal(todoVaultRaw.__rc_passthrough, true);

  // Authenticated reads return decrypted values; lock clears cache
  RCSecureStore.unlock(handle, prof.profile.userId);
  assert.equal(RCSecureStore.localStorage.getItem('rc_calendar_events_v1'), 'LEGACY_CALENDAR_CANARY_42');
  RCSecureStore.localStorage.setItem('rc_travel_v1', '{"trips":["KYOTO_TRIP_CANARY"]}');
  for (const k of raw.keys()) {
    assert.ok(!raw.getItem(k).includes('KYOTO_TRIP_CANARY'));
  }

  RCSecureStore.lock();
  assert.equal(RCSecureStore.localStorage.getItem('rc_calendar_events_v1'), null);
});

test('Export/Import .profile round-trip, tamper/wrong-password/unsafe-key/version rejection', async () => {
  const srcRaw = createMockRawStorage();
  RCSecureStore.setRawLocalStorage(srcRaw);
  RCSecureStore.lock();

  const alice = await RCProfiles.createProfile('Alice', 'export-pass-77', { rawStorage: srcRaw });
  const handle = makeCryptoHandle(alice.profile.userId, alice.ek, alice.dk, alice.pwBind, alice.v4Context);
  RCSecureStore.unlock(handle, alice.profile.userId);
  RCSecureStore.localStorage.setItem('rc_calendar_events_v1', '["IMPORT_ROUNDTRIP_CANARY"]');

  const exported = await RCProfiles.exportProfileBundle({
    username: 'Alice',
    password: 'export-pass-77',
    collectUserDataFn: (uid) => RCSecureStore.collectEncryptedUserData(uid),
    opts: { rawStorage: srcRaw }
  });
  assert.ok(exported.filename.startsWith('alice-profile-'));
  assert.ok(!exported.text.includes('IMPORT_ROUNDTRIP_CANARY'));

  // Import into a brand-new storage backend
  const dstRaw = createMockRawStorage();
  RCSecureStore.setRawLocalStorage(dstRaw);
  RCSecureStore.lock();

  // Wrong password rejected with zero writes
  await assert.rejects(() => RCProfiles.importProfileBundle({
    bundleText: exported.text,
    password: 'wrong-password-99',
    writeUserDataFn: (uid, data) => RCSecureStore.writeEncryptedUserData(uid, data),
    opts: { rawStorage: dstRaw }
  }));
  assert.equal(dstRaw.length, 0);

  // Tampered integrity rejected with zero writes
  const tampered = JSON.parse(exported.text);
  tampered.payload.data.localStorage['injected'] = 'bad';
  await assert.rejects(() => RCProfiles.importProfileBundle({
    bundleText: JSON.stringify(tampered),
    password: 'export-pass-77',
    writeUserDataFn: (uid, data) => RCSecureStore.writeEncryptedUserData(uid, data),
    opts: { rawStorage: dstRaw }
  }));
  assert.equal(dstRaw.length, 0);

  // Version mismatch rejected
  const badVer = JSON.parse(exported.text);
  badVer.version = 99;
  await assert.rejects(() => RCProfiles.importProfileBundle({
    bundleText: JSON.stringify(badVer),
    password: 'export-pass-77',
    opts: { rawStorage: dstRaw }
  }));

  // Prototype pollution (__proto__) rejected
  const badProto = exported.text.replace('"payload":{', '"payload":{"__proto__":{"polluted":true},');
  await assert.rejects(() => RCProfiles.importProfileBundle({
    bundleText: badProto,
    password: 'export-pass-77',
    opts: { rawStorage: dstRaw }
  }));

  // Valid import succeeds and decrypts identical canary
  const imp = await RCProfiles.importProfileBundle({
    bundleText: exported.text,
    password: 'export-pass-77',
    writeUserDataFn: (uid, data) => RCSecureStore.writeEncryptedUserData(uid, data),
    opts: { rawStorage: dstRaw }
  });
  assert.equal(imp.profile.username, 'Alice');
  assert.equal(imp.importedKeys, 1);

  const login = await RCProfiles.authenticateProfile('Alice', 'export-pass-77', { rawStorage: dstRaw });
  RCSecureStore.unlock(makeCryptoHandle(login.profile.userId, login.ek, login.dk, login.pwBind, login.v4Context), login.profile.userId);
  assert.equal(RCSecureStore.localStorage.getItem('rc_calendar_events_v1'), '["IMPORT_ROUNDTRIP_CANARY"]');
});

test('Inventory audit passes: every app using persistent storage is classified', () => {
  const { unclassified } = runInventory();
  assert.deepEqual(unclassified, []);
  assert.equal(RCProtectedApps.isProtectedApp('to-do-list'), true);
  assert.equal(RCProtectedApps.isProtectedApp('calendar'), true);
  assert.equal(RCProtectedApps.isProtectedApp('rc-typing'), true);
  assert.equal(RCProtectedApps.isProtectedApp('rc-travel'), true);
  assert.equal(RCProtectedApps.isProtectedApp('manager'), true);
  assert.equal(RCProtectedApps.isProtectedApp('har-analyzer'), false);
});

test('Legacy PBKDF2 profile unlocks, exports/imports, and auto-upgrades to Argon2id v3 on login', async () => {
  const raw = createMockRawStorage();
  RCSecureStore.setRawLocalStorage(raw);
  RCSecureStore.lock();

  const legacy = await RCProfiles.createProfile('LegacyUser', 'legacy-pass-42', {
    rawStorage: raw,
    kdf: 'PBKDF2-HMAC-SHA256',
    iterations: 600000
  });
  assert.equal(legacy.profile.kdf, 'PBKDF2-HMAC-SHA256');
  assert.equal(legacy.profile.version, 2);

  // Export legacy bundle BEFORE upgrade
  const legacyBundle = await RCProfiles.exportProfileBundle({
    username: 'LegacyUser',
    password: 'legacy-pass-42',
    collectUserDataFn: () => ({ localStorage: {}, indexedDB: {} }),
    opts: { rawStorage: raw }
  });

  // Login with default autoUpgradeKdf transparently upgrades to Vault v4 (ML-KEM-768 + Argon2id 128 MiB + HKDF-SHA256)
  const upgraded = await RCProfiles.authenticateProfile('LegacyUser', 'legacy-pass-42', { rawStorage: raw });
  assert.equal(upgraded.profile.kdf, 'Argon2id');
  assert.equal(upgraded.profile.version, 4);
  assert.equal(upgraded.profile.kem, 'ML-KEM-768');
  assert.equal(upgraded.profile.salt_len, 32);
  assert.deepEqual(upgraded.profile.argon2, { m: 131072, t: 3, p: 1, v: 19 });
  assert.ok(upgraded.legacyKeys && upgraded.legacyKeys.dk);
  assert.deepEqual(Buffer.from(upgraded.legacyKeys.ek), Buffer.from(legacy.ek));
  assert.deepEqual(Buffer.from(upgraded.legacyKeys.dk), Buffer.from(legacy.dk));
  assert.equal(upgraded.pwBind.length, 32);

  // Legacy .profile bundle still imports cleanly into fresh storage and upgrades on login
  const dstRaw = createMockRawStorage();
  const imp = await RCProfiles.importProfileBundle({
    bundleText: legacyBundle.text,
    password: 'legacy-pass-42',
    opts: { rawStorage: dstRaw }
  });
  assert.equal(imp.profile.kdf, 'PBKDF2-HMAC-SHA256');
  const postLogin = await RCProfiles.authenticateProfile('LegacyUser', 'legacy-pass-42', { rawStorage: dstRaw });
  assert.equal(postLogin.profile.kdf, 'Argon2id');
  assert.equal(postLogin.profile.version, 4);
  assert.equal(postLogin.profile.kem, 'ML-KEM-768');
});

test('Vault v4 password change re-encrypts localStorage records and legacy v2 changePassword upgrades to ML-KEM-768', async () => {
  // 1. Vault v4 password change via RCSession.changePassword preserves encrypted records across re-login
  const raw = createMockRawStorage();
  RCSecureStore.setRawLocalStorage(raw);
  RCSecureStore.lock();
  const fastArgon = { m: RCVaultCore.MIN_ARGON2_MEMORY, t: 1, p: 1, v: 19 };
  const created = await RCProfiles.createProfile('V4ChangeUser', 'old-password-1', {
    rawStorage: raw,
    argon2: fastArgon
  });
  const handle1 = makeCryptoHandle(created.profile.userId, created.ek, created.dk, created.pwBind, created.v4Context);
  await RCSecureStore.unlock(handle1, created.profile.userId);
  RCSecureStore.localStorage.setItem('rc_calendar_events_v1', JSON.stringify([{ id: '1', title: 'Keep me' }]));
  RCSecureStore.lock();

  await RCSession.login('V4ChangeUser', 'old-password-1', { rawStorage: raw, secureStore: RCSecureStore, autoUpgradeKdf: false });
  await RCSession.changePassword('old-password-1', 'new-password-2', { rawStorage: raw, secureStore: RCSecureStore, argon2: fastArgon });
  RCSession.logout();

  await RCSession.login('V4ChangeUser', 'new-password-2', { rawStorage: raw, secureStore: RCSecureStore, autoUpgradeKdf: false });
  const after = JSON.parse(RCSecureStore.localStorage.getItem('rc_calendar_events_v1'));
  assert.deepEqual(after, [{ id: '1', title: 'Keep me' }]);
  RCSession.logout();

  // 2. Legacy v2 (ML-KEM-512) password change generates ML-KEM-768 keys and avoids lockout
  const legRaw = createMockRawStorage();
  RCSecureStore.setRawLocalStorage(legRaw);
  RCSecureStore.lock();
  await RCProfiles.createProfile('LegacyChpw', 'leg-pass-111', {
    rawStorage: legRaw,
    kdf: 'PBKDF2-HMAC-SHA256',
    iterations: 100000
  });
  const updated = await RCProfiles.changePassword('LegacyChpw', 'leg-pass-111', 'leg-pass-222', {
    rawStorage: legRaw,
    argon2: fastArgon
  });
  assert.equal(updated.version, 4);
  assert.equal(updated.kem, 'ML-KEM-768');
  const relogin = await RCProfiles.authenticateProfile('LegacyChpw', 'leg-pass-222', {
    rawStorage: legRaw,
    autoUpgradeKdf: false
  });
  assert.equal(relogin.profile.kem, 'ML-KEM-768');
  assert.equal(relogin.ek.length, 1184);
});

test('RCSession never writes raw keys to sessionStorage on login or pagehide, and restore clears legacy entries', async () => {
  const raw = createMockRawStorage();
  const ss = createMockRawStorage();
  const fastArgon = { m: RCVaultCore.MIN_ARGON2_MEMORY, t: 1, p: 1, v: 19 };
  RCSecureStore.setRawLocalStorage(raw);
  RCSecureStore.lock();

  // Load session.js in an isolated VM context with mock window & sessionStorage to test pagehide too
  const listeners = new Map();
  const mockWindow = {
    RCVaultCore,
    RCProfiles,
    RCSecureStore,
    addEventListener(evt, fn) {
      if (!listeners.has(evt)) listeners.set(evt, []);
      listeners.get(evt).push(fn);
    },
    dispatchEvent() {}
  };
  const sessionSrc = fs.readFileSync(path.join(__dirname, '../system/auth/session.js'), 'utf8');
  const ctx = vm.createContext({
    window: mockWindow,
    globalThis: mockWindow,
    sessionStorage: ss,
    setTimeout,
    clearTimeout,
    Date,
    Number,
    Boolean,
    Object,
    Set,
    Error,
    CustomEvent: function (name, init) { this.type = name; this.detail = init && init.detail; }
  });
  vm.runInContext(sessionSrc, ctx);
  const vmSession = mockWindow.RCSession;

  await vmSession.createAndLogin('NoPersistUser', 'nopersist-pass-123', {
    rawStorage: raw,
    sessionStorage: ss,
    secureStore: RCSecureStore,
    argon2: fastArgon
  });
  assert.equal(vmSession.isAuthenticated(), true);
  assert.equal(ss.length, 0, 'login must never write raw keys to sessionStorage');
  assert.equal(ss.getItem('carnsi_session_v1'), null);

  // Trigger non-persisted pagehide: must zero keys in memory and still write nothing to sessionStorage
  const pagehideHandlers = listeners.get('pagehide') || [];
  assert.ok(pagehideHandlers.length > 0, 'session.js should register a pagehide listener');
  pagehideHandlers.forEach((fn) => fn({ persisted: false }));
  assert.equal(vmSession.isAuthenticated(), false, 'pagehide must zero in-memory keys');
  assert.equal(vmSession.getCryptoHandle(), null);
  assert.equal(ss.length, 0, 'pagehide must never persist keys to sessionStorage');

  // Legacy carnsi_session_v1 entry is cleared by restore() which safely returns false
  ss.setItem('carnsi_session_v1', JSON.stringify({ ek: 'legacy', dk: 'legacy' }));
  const restored = await RCSession.restore({ sessionStorage: ss });
  assert.equal(restored, false);
  assert.equal(RCSession.isAuthenticated(), false);
  assert.equal(ss.getItem('carnsi_session_v1'), null, 'restore() must clear any legacy sessionStorage entry');
});

test('storage-bridge.js delegates to window.opener.RCSecureStore when window.parent === window', () => {
  const bridgeSrc = fs.readFileSync(path.join(__dirname, '../system/auth/storage-bridge.js'), 'utf8');
  const calls = [];
  const openerMap = new Map();
  const mockStore = {
    localStorage: {
      getItem(k) { calls.push(['ls.get', k]); return openerMap.has(k) ? openerMap.get(k) : null; },
      setItem(k, v) { calls.push(['ls.set', k, v]); openerMap.set(k, String(v)); },
      removeItem(k) { calls.push(['ls.remove', k]); openerMap.delete(k); }
    },
    idb: {
      open(name, version) { calls.push(['idb.open', name, version]); return { name, version }; },
      deleteDatabase(name) { calls.push(['idb.delete', name]); return { deleted: name }; }
    }
  };

  function MockStorage() {}
  MockStorage.prototype.getItem = function () { throw new Error('native getItem should not be called'); };
  MockStorage.prototype.setItem = function () { throw new Error('native setItem should not be called'); };
  MockStorage.prototype.removeItem = function () { throw new Error('native removeItem should not be called'); };

  const mockSession = { isAuthenticated: () => true, getCurrentUser: () => ({ username: 'Alice' }) };
  const mockWin = {
    localStorage: new MockStorage(),
    indexedDB: {
      open() { throw new Error('native idb.open should not be called'); },
      deleteDatabase() { throw new Error('native idb.deleteDatabase should not be called'); }
    },
    opener: { RCSecureStore: mockStore, RCSession: mockSession }
  };
  mockWin.parent = mockWin; // popped-out new window: window.parent === window

  const ctx = vm.createContext({ window: mockWin, Storage: MockStorage });
  vm.runInContext(bridgeSrc, ctx);

  assert.equal(mockWin.RCSecureStore, mockStore, 'storage-bridge must expose opener RCSecureStore');
  assert.equal(mockWin.RCSession, mockSession, 'storage-bridge must expose opener RCSession');

  mockWin.localStorage.setItem('rc_calendar_events_v1', '["opener-secret"]');
  assert.equal(mockWin.localStorage.getItem('rc_calendar_events_v1'), '["opener-secret"]');
  mockWin.localStorage.removeItem('rc_calendar_events_v1');
  assert.equal(mockWin.localStorage.getItem('rc_calendar_events_v1'), null);

  const openRes = mockWin.indexedDB.open('app_db', 2);
  const delRes = mockWin.indexedDB.deleteDatabase('app_db');
  assert.deepEqual(openRes, { name: 'app_db', version: 2 });
  assert.deepEqual(delRes, { deleted: 'app_db' });
  assert.deepEqual(calls, [
    ['ls.set', 'rc_calendar_events_v1', '["opener-secret"]'],
    ['ls.get', 'rc_calendar_events_v1'],
    ['ls.remove', 'rc_calendar_events_v1'],
    ['ls.get', 'rc_calendar_events_v1'],
    ['idb.open', 'app_db', 2],
    ['idb.delete', 'app_db']
  ]);
});

test('RCProfiles zeroes pwBind in deleteProfile, exportProfileBundle, and importProfileBundle', async () => {
  const raw = createMockRawStorage();
  const fastArgon = { m: RCVaultCore.MIN_ARGON2_MEMORY, t: 1, p: 1, v: 19 };
  await RCProfiles.createProfile('ZeroUser', 'zero-pass-123', { rawStorage: raw, argon2: fastArgon });

  const captured = [];
  const origUnwrap = RCVaultCore.verifyAndUnwrapVaultAsync;
  RCVaultCore.verifyAndUnwrapVaultAsync = async function (...args) {
    const res = await origUnwrap.apply(this, args);
    if (res && res.pwBind) {
      assert.ok(res.pwBind.some((b) => b !== 0), 'pwBind should be non-zero before zeroing');
      captured.push(res.pwBind);
    }
    return res;
  };

  try {
    // 1. exportProfileBundle
    const exported = await RCProfiles.exportProfileBundle({
      username: 'ZeroUser',
      password: 'zero-pass-123',
      collectUserDataFn: () => ({ localStorage: {}, indexedDB: {} }),
      opts: { rawStorage: raw }
    });
    assert.equal(captured.length, 1);
    assert.ok(captured[0].every((b) => b === 0), 'exportProfileBundle must zero pwBind');

    // 2. importProfileBundle
    const dstRaw = createMockRawStorage();
    await RCProfiles.importProfileBundle({
      bundleText: exported.text,
      password: 'zero-pass-123',
      opts: { rawStorage: dstRaw }
    });
    assert.equal(captured.length, 2);
    assert.ok(captured[1].every((b) => b === 0), 'importProfileBundle must zero pwBind');

    // 3. deleteProfile (even when storageCleanupFn throws)
    await assert.rejects(() => RCProfiles.deleteProfile(
      'ZeroUser',
      'zero-pass-123',
      () => { throw new Error('cleanup boom'); },
      { rawStorage: raw }
    ));
    assert.equal(captured.length, 3);
    assert.ok(captured[2].every((b) => b === 0), 'deleteProfile must zero pwBind even on error');

    // 4. deleteProfile normal path
    await RCProfiles.deleteProfile('ZeroUser', 'zero-pass-123', null, { rawStorage: raw });
    assert.equal(captured.length, 4);
    assert.ok(captured[3].every((b) => b === 0), 'deleteProfile must zero pwBind on success');
  } finally {
    RCVaultCore.verifyAndUnwrapVaultAsync = origUnwrap;
  }
});

test('RCSecureStore rejects forged __rc_passthrough on non-To-Do keys and scopes clear() to active user', async () => {
  const raw = createMockRawStorage();
  RCSecureStore.setRawLocalStorage(raw);
  RCSecureStore.lock();

  const fastArgon = { m: RCVaultCore.MIN_ARGON2_MEMORY, t: 1, p: 1, v: 19 };
  const alice = await RCProfiles.createProfile('ClearAlice', 'alice-clear-pw1', { rawStorage: raw, argon2: fastArgon });
  const bob = await RCProfiles.createProfile('ClearBob', 'bob-clear-pw2', { rawStorage: raw, argon2: fastArgon });
  const aliceHandle = makeCryptoHandle(alice.profile.userId, alice.ek, alice.dk, alice.pwBind, alice.v4Context);
  const bobHandle = makeCryptoHandle(bob.profile.userId, bob.ek, bob.dk, bob.pwBind, bob.v4Context);

  // Guest mode clear() only clears guest memory
  RCSecureStore.localStorage.setItem('rc_calendar_events_v1', 'guest-temp');
  assert.equal(RCSecureStore.localStorage.getItem('rc_calendar_events_v1'), 'guest-temp');
  RCSecureStore.localStorage.clear();
  assert.equal(RCSecureStore.localStorage.getItem('rc_calendar_events_v1'), null);
  assert.ok(raw.getItem(RCProtectedApps.PROFILE_REGISTRY_KEY));

  // Populate Bob's encrypted data
  RCSecureStore.unlock(bobHandle, bob.profile.userId);
  RCSecureStore.localStorage.setItem('rc_calendar_events_v1', 'bob-event');
  const bobNsKey = `u:${bob.profile.userId}:ls:rc_calendar_events_v1`;
  assert.ok(raw.getItem(bobNsKey));

  // Forged __rc_passthrough on a non-To-Do key must be rejected by writeEncryptedUserData()
  await assert.rejects(() => RCSecureStore.writeEncryptedUserData(alice.profile.userId, {
    localStorage: {
      carnsi_ai_api_keys_v1: JSON.stringify({ __rc_passthrough: true, raw: '[{"id":"forged"}]' })
    },
    indexedDB: {}
  }));

  // Forged __rc_passthrough directly in raw storage must be ignored by unlock()
  const forgedKey = `u:${alice.profile.userId}:ls:carnsi_ai_api_keys_v1`;
  raw.setItem(forgedKey, JSON.stringify({ __rc_passthrough: true, raw: '[{"id":"forged"}]' }));
  raw.setItem(RCProtectedApps.LOGIN_THEME_KEY, 'dark');
  RCSecureStore.unlock(aliceHandle, alice.profile.userId);
  assert.equal(RCSecureStore.localStorage.getItem('carnsi_ai_api_keys_v1'), null);

  // clear() while signed in as Alice removes only Alice's namespace, preserving profiles, theme, and Bob's data
  RCSecureStore.localStorage.setItem('rc_calendar_events_v1', 'alice-event');
  RCSecureStore.localStorage.clear();
  assert.equal(RCSecureStore.localStorage.getItem('rc_calendar_events_v1'), null);
  assert.equal(raw.getItem(forgedKey), null);
  assert.ok(raw.getItem(bobNsKey), 'Bob data must remain untouched');
  assert.ok(raw.getItem(RCProtectedApps.PROFILE_REGISTRY_KEY), 'Profile registry must remain untouched');
  assert.equal(raw.getItem(RCProtectedApps.LOGIN_THEME_KEY), 'dark');
  RCSecureStore.lock();
});

function createMockBroadcastChannelBus() {
  const channels = new Set();
  class MockBroadcastChannel {
    constructor(name) {
      this.name = name;
      this.closed = false;
      this._listeners = new Set();
      this.onmessage = null;
      channels.add(this);
    }
    addEventListener(type, fn) {
      if (type === 'message' && typeof fn === 'function') this._listeners.add(fn);
    }
    removeEventListener(type, fn) {
      this._listeners.delete(fn);
    }
    postMessage(data) {
      if (this.closed) return;
      for (const peer of channels) {
        if (peer === this || peer.closed || peer.name !== this.name) continue;
        const ev = { data };
        if (typeof peer.onmessage === 'function') peer.onmessage(ev);
        for (const fn of peer._listeners) fn(ev);
      }
    }
    close() {
      this.closed = true;
      channels.delete(this);
    }
  }
  return MockBroadcastChannel;
}

function createMockIndexedDB() {
  const dbs = new Map();
  function ensureDb(name) {
    if (!dbs.has(name)) dbs.set(name, new Map());
    return dbs.get(name);
  }
  return {
    open(name) {
      const req = { result: null, onupgradeneeded: null, onsuccess: null, onerror: null };
      queueMicrotask(() => {
        const isNew = !dbs.has(name);
        const stores = ensureDb(name);
        const db = {
          objectStoreNames: { contains: (s) => stores.has(s) },
          createObjectStore(s) { if (!stores.has(s)) stores.set(s, new Map()); },
          transaction(storeName) {
            if (!stores.has(storeName)) stores.set(storeName, new Map());
            const map = stores.get(storeName);
            const tx = { oncomplete: null, onerror: null, onabort: null };
            let pending = 0;
            function finishOne() {
              pending--;
              if (pending === 0 && typeof tx.oncomplete === 'function') tx.oncomplete();
            }
            tx.objectStore = () => ({
              put(val) {
                pending++;
                queueMicrotask(() => { map.set(val.id, val); finishOne(); });
                return {};
              },
              get(id) {
                pending++;
                const r = { result: undefined, onsuccess: null, onerror: null };
                queueMicrotask(() => {
                  r.result = map.get(id);
                  if (typeof r.onsuccess === 'function') r.onsuccess();
                  finishOne();
                });
                return r;
              },
              delete(id) {
                pending++;
                queueMicrotask(() => { map.delete(id); finishOne(); });
                return {};
              }
            });
            return tx;
          },
          close() {}
        };
        req.result = db;
        if (isNew && typeof req.onupgradeneeded === 'function') req.onupgradeneeded();
        if (typeof req.onsuccess === 'function') req.onsuccess();
      });
      return req;
    },
    deleteDatabase(name) {
      dbs.delete(name);
      const req = { onsuccess: null, onerror: null };
      queueMicrotask(() => { if (typeof req.onsuccess === 'function') req.onsuccess(); });
      return req;
    }
  };
}

function loadIsolatedSession(rawStorage, store, opts = {}) {
  const listeners = new Map();
  const mockWin = {
    RCVaultCore,
    RCProfiles,
    RCSecureStore: store,
    addEventListener(evt, fn) {
      if (!listeners.has(evt)) listeners.set(evt, []);
      listeners.get(evt).push(fn);
    },
    dispatchEvent() {}
  };
  const sessionSrc = fs.readFileSync(path.join(__dirname, '../system/auth/session.js'), 'utf8');
  const ctx = vm.createContext({
    window: mockWin,
    globalThis: mockWin,
    sessionStorage: createMockRawStorage(),
    indexedDB: opts.indexedDB,
    BroadcastChannel: opts.BroadcastChannel,
    crypto: opts.crypto,
    TextEncoder,
    TextDecoder,
    Uint8Array,
    ArrayBuffer,
    Buffer,
    JSON,
    Math,
    Array,
    String,
    Object,
    Set,
    Map,
    Error,
    Number,
    Boolean,
    Date,
    setTimeout,
    clearTimeout,
    btoa,
    atob,
    CustomEvent: function (name, init) { this.type = name; this.detail = init && init.detail; }
  });
  vm.runInContext(sessionSrc, ctx);
  return { session: mockWin.RCSession, listeners };
}

test('RCSession shares active session across tabs via BroadcastChannel and syncs logout', async () => {
  const raw = createMockRawStorage();
  const BusCtor = createMockBroadcastChannelBus();
  const fastArgon = { m: RCVaultCore.MIN_ARGON2_MEMORY, t: 1, p: 1, v: 19 };
  RCSecureStore.setRawLocalStorage(raw);
  RCSecureStore.lock();

  // Tab A logs in and writes encrypted data
  const tabA = loadIsolatedSession(raw, RCSecureStore, { BroadcastChannel: BusCtor });
  await tabA.session.createAndLogin('PeerUser', 'peer-pass-1234', {
    rawStorage: raw,
    secureStore: RCSecureStore,
    BroadcastChannel: BusCtor,
    argon2: fastArgon
  });
  RCSecureStore.localStorage.setItem('rc_calendar_events_v1', '["shared-across-tabs"]');

  // Tab B opens fresh with its own store instance reading the same raw localStorage
  const tabBStore = (() => {
    const mockCtxWin = { RCCrypto, RCProtectedApps, localStorage: raw };
    const src = fs.readFileSync(path.join(__dirname, '../system/auth/secure-storage.js'), 'utf8');
    const c = vm.createContext({
      window: mockCtxWin,
      globalThis: mockCtxWin,
      Storage: undefined,
      Object, Set, Map, Array, String, Number, Boolean, Date, Error, JSON, Uint8Array, ArrayBuffer, Promise
    });
    vm.runInContext(src, c);
    mockCtxWin.RCSecureStore.setRawLocalStorage(raw);
    return mockCtxWin.RCSecureStore;
  })();

  const tabB = loadIsolatedSession(raw, tabBStore, { BroadcastChannel: BusCtor });
  const restored = await tabB.session.restore({
    rawStorage: raw,
    secureStore: tabBStore,
    BroadcastChannel: BusCtor,
    peerTimeoutMs: 80
  });
  assert.equal(restored, true, 'Tab B should restore session from Tab A via BroadcastChannel');
  assert.equal(tabB.session.isAuthenticated(), true);
  assert.equal(tabB.session.getCurrentUser().username, 'PeerUser');
  assert.equal(tabBStore.localStorage.getItem('rc_calendar_events_v1'), '["shared-across-tabs"]');

  // Logging out in Tab A must immediately lock Tab B
  tabA.session.logout();
  assert.equal(tabA.session.isAuthenticated(), false);
  assert.equal(tabB.session.isAuthenticated(), false);
});

test('RCSession never persists master keys to IndexedDB session cache and clears legacy cache on restore/logout', async () => {
  const { webcrypto } = require('node:crypto');
  const raw = createMockRawStorage();
  const idb = createMockIndexedDB();
  const fastArgon = { m: RCVaultCore.MIN_ARGON2_MEMORY, t: 1, p: 1, v: 19 };
  RCSecureStore.setRawLocalStorage(raw);
  RCSecureStore.lock();

  // Tab A logs in — master keys must stay strictly in memory, NEVER persisted to IndexedDB
  const tabA = loadIsolatedSession(raw, RCSecureStore, { indexedDB: idb, crypto: webcrypto });
  await tabA.session.createAndLogin('CacheUser', 'cache-pass-1234', {
    rawStorage: raw,
    secureStore: RCSecureStore,
    indexedDB: idb,
    subtle: webcrypto.subtle,
    crypto: webcrypto,
    argon2: fastArgon
  });
  RCSecureStore.localStorage.setItem('rc_calendar_events_v1', '["cached-event"]');

  // Tab A closes / reloads (non-persisted pagehide clears memory)
  (tabA.listeners.get('pagehide') || []).forEach((fn) => fn({ persisted: false }));
  assert.equal(tabA.session.isAuthenticated(), false);

  // Tab B opens with no live peers — must NOT restore master keys from disk
  const tabB = loadIsolatedSession(raw, RCSecureStore, { indexedDB: idb, crypto: webcrypto });
  const restored = await tabB.session.restore({
    rawStorage: raw,
    secureStore: RCSecureStore,
    indexedDB: idb,
    subtle: webcrypto.subtle,
    crypto: webcrypto
  });
  assert.equal(restored, false, 'master keys must not be persisted to or restored from IndexedDB');
  assert.equal(tabB.session.isAuthenticated(), false);

  // Verify carnsi_session_cache_v1 has no stored wrapKey or active key payload
  const cacheDb = idb.dbs ? idb.dbs.get('carnsi_session_cache_v1') : null;
  if (cacheDb) {
    const store = cacheDb.stores.get('session');
    assert.equal(store ? store.get('active') : undefined, undefined);
    assert.equal(store ? store.get('wrapKey') : undefined, undefined);
  }
});

test('autolock defaults to disabled (0) and can be enabled/disabled in minutes', () => {
  const raw = createMockRawStorage();
  RCSecureStore.setRawLocalStorage(raw);
  const { session } = loadIsolatedSession(raw, RCSecureStore);
  assert.equal(session.getIdleMinutes(), 0, 'autolock must default to 0 (disabled)');
  session.setIdleMinutes(10);
  assert.equal(session.getIdleMinutes(), 10);
  session.setIdleMinutes(0);
  assert.equal(session.getIdleMinutes(), 0);
  session.setIdleMinutes(-5);
  assert.equal(session.getIdleMinutes(), 0, 'negative values fall back to disabled default');
});

test('RCProfiles.importProfileBundle rejects userId collision under mode=create', async () => {
  const raw = createMockRawStorage();
  const fastArgon = { m: RCVaultCore.MIN_ARGON2_MEMORY, t: 1, p: 1, v: 19 };
  await RCProfiles.createProfile('OrigUser', 'orig-pass-1234', { rawStorage: raw, argon2: fastArgon });
  const exported = await RCProfiles.exportProfileBundle({
    username: 'OrigUser',
    password: 'orig-pass-1234',
    collectUserDataFn: () => ({ localStorage: {}, indexedDB: {} }),
    opts: { rawStorage: raw }
  });
  await assert.rejects(
    () => RCProfiles.importProfileBundle({
      bundleText: exported.text,
      password: 'orig-pass-1234',
      targetUsernameOverride: 'CloneUser',
      mode: 'create',
      writeUserDataFn: async () => { throw new Error('must not write on userId collision'); },
      opts: { rawStorage: raw }
    }),
    /same key ID/i
  );
});

test('RCSecureStore localStorage key() and getLength() hide ciphertext namespaces and expose only logical keys', () => {
  const raw = createMockRawStorage();
  raw.setItem('unmanaged_theme_pref', 'dark');
  raw.setItem('u:other-user:ls:rc_calendar_events_v1', '{"encrypted":true}');
  RCSecureStore.setRawLocalStorage(raw);
  RCSecureStore.lock();

  RCSecureStore.localStorage.setItem('rc_calendar_events_v1', '["guest-event"]');
  const guestKeys = [];
  for (let i = 0; i < RCSecureStore.localStorage.getLength(); i++) {
    guestKeys.push(RCSecureStore.localStorage.key(i));
  }
  assert.ok(guestKeys.includes('unmanaged_theme_pref'));
  assert.ok(guestKeys.includes('rc_calendar_events_v1'));
  assert.ok(!guestKeys.some((k) => k && k.startsWith('u:')), 'raw namespaced key leaked to guest');
  assert.equal(RCSecureStore.localStorage.key(-1), null);
  assert.equal(RCSecureStore.localStorage.key(99), null);
});

test('RCSecureStore decrypts lazily on demand, wipes plaintext on closeAppScope, encrypts newly protected keys, and streams blobs', async () => {
  const raw = createMockRawStorage();
  RCSecureStore.setRawLocalStorage(raw);
  RCSecureStore.lock();

  const fastArgon = { m: RCVaultCore.MIN_ARGON2_MEMORY, t: 1, p: 1, v: 19 };
  const created = await RCProfiles.createProfile('LazyUser', 'lazy-pass-1234', { rawStorage: raw, argon2: fastArgon });
  const handle = makeCryptoHandle(created.profile.userId, created.ek, created.dk, created.pwBind, created.v4Context);

  RCSecureStore.unlock(handle, created.profile.userId);
  // Newly protected keys must all be encrypted at rest
  const secrets = {
    rc_testing_results_v1: 'TESTING_SECRET_99',
    rc_education_progress_v1: 'EDU_PROGRESS_88',
    'solitaire:v1': 'SOLITAIRE_STATE_77',
    'pinball.table': 'cosmic',
    'pinball.high.cosmic': '999999'
  };
  for (const [k, v] of Object.entries(secrets)) {
    RCSecureStore.localStorage.setItem(k, v);
  }
  // Ensure no plaintext leaked to raw storage
  for (const rawKey of raw.keys()) {
    const rawVal = raw.getItem(rawKey);
    for (const v of Object.values(secrets)) {
      if (v.length > 6) {
        assert.ok(!rawVal.includes(v), `plaintext ${v} leaked in ${rawKey}`);
      }
    }
  }

  // Re-unlock: NOTHING must be eagerly decrypted into memory
  RCSecureStore.lock();
  const unlockInfo = RCSecureStore.unlock(handle, created.profile.userId);
  assert.equal(unlockInfo.loadedKeys, 0, 'unlock must not eagerly decrypt app keys');
  assert.equal(unlockInfo.encryptedKeys, 5);
  for (const k of Object.keys(secrets)) {
    assert.equal(RCSecureStore.isKeyDecryptedInMemory(k), false, `${k} must stay encrypted in memory until read`);
  }

  // Logical key listing still works without decrypting values
  const listed = [];
  for (let i = 0; i < RCSecureStore.localStorage.getLength(); i++) {
    listed.push(RCSecureStore.localStorage.key(i));
  }
  assert.ok(listed.includes('rc_testing_results_v1'));
  assert.equal(RCSecureStore.isKeyDecryptedInMemory('rc_testing_results_v1'), false);

  // Opening an app scope and reading decrypts ONLY that app's key
  RCSecureStore.openAppScope('testing');
  assert.equal(RCSecureStore.localStorage.getItem('rc_testing_results_v1'), 'TESTING_SECRET_99');
  assert.equal(RCSecureStore.isKeyDecryptedInMemory('rc_testing_results_v1'), true);
  assert.equal(RCSecureStore.isKeyDecryptedInMemory('rc_education_progress_v1'), false);

  // Closing the app scope immediately wipes its plaintext from memory while preserving ciphertext
  RCSecureStore.closeAppScope('testing');
  assert.equal(RCSecureStore.isKeyDecryptedInMemory('rc_testing_results_v1'), false);
  assert.equal(RCSecureStore.localStorage.getItem('rc_testing_results_v1'), 'TESTING_SECRET_99');

  // Stream encryption & decryption round-trip
  const payload = new Uint8Array(100000);
  for (let i = 0; i < payload.length; i++) payload[i] = i & 0xff;
  const encEnv = await RCSecureStore.encryptBlobStream('opfs:test', 'sample.bin', payload);
  const stream = RCSecureStore.decryptBlobStream('opfs:test', 'sample.bin', encEnv);
  const chunks = [];
  if (typeof stream.getReader === 'function') {
    const reader = stream.getReader();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
    }
  } else {
    while (true) {
      const { done, value } = await stream.next();
      if (done) break;
      chunks.push(value);
    }
  }
  const merged = new Uint8Array(chunks.reduce((acc, c) => acc + c.byteLength, 0));
  let off = 0;
  for (const c of chunks) { merged.set(c, off); off += c.byteLength; }
  assert.deepEqual(merged, payload);
  RCSecureStore.lock();
});

test('storage-bridge.js forwards parentSession.subscribe auth transitions and unsubscribes on pagehide', () => {
  const bridgeSrc = fs.readFileSync(path.join(__dirname, '../system/auth/storage-bridge.js'), 'utf8');

  function runMode(mode) {
    const dispatched = [];
    const pagehideHandlers = [];
    let activeSub = null;
    let unsubCalls = 0;
    const mockStore = {
      localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
      idb: { open: () => ({}), deleteDatabase: () => ({}) }
    };
    const mockSession = {
      isAuthenticated: () => true,
      getCurrentUser: () => ({ username: 'Alice' }),
      subscribe(fn) {
        activeSub = fn;
        return function () {
          unsubCalls += 1;
          activeSub = null;
        };
      }
    };
    function MockCustomEvent(type, init) {
      this.type = type;
      this.detail = init ? init.detail : undefined;
    }
    function MockStorage() {}
    const mockWin = {
      localStorage: new MockStorage(),
      indexedDB: { open: () => ({}), deleteDatabase: () => ({}) },
      addEventListener(type, fn) {
        if (type === 'pagehide') pagehideHandlers.push(fn);
      },
      dispatchEvent(ev) {
        dispatched.push({ type: ev.type, detail: ev.detail });
      }
    };
    if (mode === 'parent') {
      mockWin.parent = { RCSecureStore: mockStore, RCSession: mockSession };
    } else {
      mockWin.parent = mockWin;
      mockWin.opener = { RCSecureStore: mockStore, RCSession: mockSession };
    }

    const ctx = vm.createContext({ window: mockWin, Storage: MockStorage, CustomEvent: MockCustomEvent });
    vm.runInContext(bridgeSrc, ctx);

    assert.equal(typeof activeSub, 'function', `${mode}: must subscribe to parentSession`);
    activeSub({ authenticated: true, user: { username: 'Alice' }, reason: 'login' });
    activeSub({ authenticated: true, user: { username: 'Alice' }, reason: 'profile-updated' });
    activeSub({ authenticated: false, user: null, reason: 'logout' });
    assert.deepEqual(
      dispatched.map((e) => [e.type, e.detail.authenticated, e.detail.reason]),
      [
        ['carnsi:auth-changed', true, 'login'],
        ['carnsi:auth-changed', true, 'profile-updated'],
        ['carnsi:auth-changed', false, 'logout']
      ],
      `${mode}: must forward login, profile-updated, and logout events`
    );

    assert.equal(pagehideHandlers.length, 1, `${mode}: must register pagehide cleanup`);
    pagehideHandlers[0]();
    assert.equal(unsubCalls, 1, `${mode}: must unsubscribe on pagehide`);
  }

  runMode('parent');
  runMode('opener');
});

test('every non-archived apps/*/index.html includes storage-bridge.js', () => {
  const appsDir = path.join(__dirname, '..');
  const entries = fs.readdirSync(appsDir, { withFileTypes: true });
  const checked = [];
  const missing = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    if (entry.name.startsWith('.') || entry.name === 'system' || entry.name === 'test' || entry.name === 'previews') continue;
    const indexPath = path.join(appsDir, entry.name, 'index.html');
    if (!fs.existsSync(indexPath)) continue;
    checked.push(entry.name);
    const html = fs.readFileSync(indexPath, 'utf8');
    if (!/<script\s+src="\.\.\/system\/auth\/storage-bridge\.js(?:\?[^"]*)?"><\/script>/.test(html)) {
      missing.push(entry.name);
    }
  }
  assert.ok(checked.length >= 20, `expected at least 20 app pages, found ${checked.length}`);
  assert.deepEqual(missing, [], `apps missing storage-bridge.js: ${missing.join(', ')}`);
});
