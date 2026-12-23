'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const RCCrypto = require('../system/crypto/rccrypto.js');
const MLKEM512 = require('../system/crypto/mlkem512.js');
const RCVaultCore = require('../system/crypto/vault-core.js');
const RCProtectedApps = require('../system/auth/protected-apps.js');
const RCProfiles = require('../system/auth/profiles.js');
const RCSecureStore = require('../system/auth/secure-storage.js');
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

function makeCryptoHandle(userId, ek, dk) {
  return {
    userId,
    encrypt: (store, key, pt) => RCVaultCore.encryptRecord(ek, pt, `${userId}|${store}|${key}`),
    decrypt: (store, key, env, asBytes) => RCVaultCore.decryptRecord(dk, env, `${userId}|${store}|${key}`, asBytes),
    encryptChunked: (store, key, bytes, size) => RCVaultCore.encryptChunkedBytes(ek, bytes, `${userId}|${store}|${key}`, size),
    decryptChunked: (store, key, env) => RCVaultCore.decryptChunkedBytes(dk, env, `${userId}|${store}|${key}`)
  };
}

test('RCVaultCore self-test passes and defaults to Argon2id (64 MiB, t=3, p=1)', () => {
  const res = RCVaultCore.runCryptoSelfTest();
  assert.equal(res.ok, true);
  assert.equal(res.kem, 'ML-KEM-512');
  assert.equal(res.kdf, 'Argon2id');
  assert.equal(res.scheme, 'ML-KEM-512+Argon2id+AES-256-GCM');
  assert.deepEqual(RCVaultCore.DEFAULT_ARGON2_PARAMS, { m: 65536, t: 3, p: 1, v: 19 });
  assert.equal(RCVaultCore.DEFAULT_PROFILE_ITERATIONS, 600000);
});

test('RCVaultCore Vault v3 Argon2id round-trip, AAD tamper checks, and parameter bounds', () => {
  const { ek, dk } = MLKEM512.keyGen();
  const vault = RCVaultCore.createVaultRecord({
    password: 'correct-horse-battery',
    ek,
    dk,
    sentinel: 'test-sentinel-v3'
  });
  assert.equal(vault.version, 3);
  assert.equal(vault.kdf, 'Argon2id');
  assert.equal(vault.scheme, 'ML-KEM-512+Argon2id+AES-256-GCM');
  assert.deepEqual(vault.argon2, { m: 65536, t: 3, p: 1, v: 19 });

  const unwrapped = RCVaultCore.verifyAndUnwrapVault({
    password: 'correct-horse-battery',
    vault,
    sentinel: 'test-sentinel-v3'
  });
  assert.deepEqual(Buffer.from(unwrapped.ek), Buffer.from(ek));
  assert.deepEqual(Buffer.from(unwrapped.dk), Buffer.from(dk));

  assert.throws(() => RCVaultCore.verifyAndUnwrapVault({
    password: 'wrong-password-123',
    vault,
    sentinel: 'test-sentinel-v3'
  }));

  // Tampering with Argon2id params (even if KEK somehow matched) or KDF fails AAD / validation
  const badM = JSON.parse(JSON.stringify(vault));
  badM.argon2.m = 19456;
  assert.throws(() => RCVaultCore.verifyAndUnwrapVault({ password: 'correct-horse-battery', vault: badM, sentinel: 'test-sentinel-v3' }));

  const badT = JSON.parse(JSON.stringify(vault));
  badT.argon2.t = 1;
  assert.throws(() => RCVaultCore.verifyAndUnwrapVault({ password: 'correct-horse-battery', vault: badT, sentinel: 'test-sentinel-v3' }));

  const badKdf = JSON.parse(JSON.stringify(vault));
  badKdf.kdf = 'PBKDF2-HMAC-SHA256';
  assert.throws(() => RCVaultCore.verifyAndUnwrapVault({ password: 'correct-horse-battery', vault: badKdf, sentinel: 'test-sentinel-v3' }));

  const badSalt = JSON.parse(JSON.stringify(vault));
  const saltBytes = RCCrypto.b64urlDecode(badSalt.salt);
  saltBytes[0] ^= 0xff;
  badSalt.salt = RCCrypto.b64urlEncode(saltBytes);
  assert.throws(() => RCVaultCore.verifyAndUnwrapVault({ password: 'correct-horse-battery', vault: badSalt, sentinel: 'test-sentinel-v3' }));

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
  assert.deepEqual(alice.profile.argon2, { m: 65536, t: 3, p: 1, v: 19 });
  assert.equal(alice.profile.version, 3);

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
  const aliceHandle = makeCryptoHandle(alice.profile.userId, okAuth.ek, okAuth.dk);
  const bobHandle = makeCryptoHandle(bob.profile.userId, bob.ek, bob.dk);
  const env = aliceHandle.encrypt('ls', 'rc_calendar_events_v1', '["Dentist appt"]');
  assert.throws(() => bobHandle.decrypt('ls', 'rc_calendar_events_v1', env));

  // Password change re-wraps dk without breaking existing records
  await RCProfiles.changePassword('Alice', 'alice-pass-1', 'new-alice-pass-99', { rawStorage: raw, now: t0 + 5000 });
  await assert.rejects(() => RCProfiles.authenticateProfile('Alice', 'alice-pass-1', { rawStorage: raw, now: t0 + 6000 }));
  const reAuth = await RCProfiles.authenticateProfile('Alice', 'new-alice-pass-99', { rawStorage: raw, now: t0 + 10000 });
  const reHandle = makeCryptoHandle(reAuth.profile.userId, reAuth.ek, reAuth.dk);
  assert.equal(reHandle.decrypt('ls', 'rc_calendar_events_v1', env), '["Dentist appt"]');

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
  const handle = makeCryptoHandle(prof.profile.userId, prof.ek, prof.dk);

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
  const handle = makeCryptoHandle(alice.profile.userId, alice.ek, alice.dk);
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
  RCSecureStore.unlock(makeCryptoHandle(login.profile.userId, login.ek, login.dk), login.profile.userId);
  assert.equal(RCSecureStore.localStorage.getItem('rc_calendar_events_v1'), '["IMPORT_ROUNDTRIP_CANARY"]');
});

test('Inventory audit passes: every app using persistent storage is classified', () => {
  const { unclassified } = runInventory();
  assert.deepEqual(unclassified, []);
  assert.equal(RCProtectedApps.isProtectedApp('to-do-list'), true);
  assert.equal(RCProtectedApps.isProtectedApp('calendar'), true);
  assert.equal(RCProtectedApps.isProtectedApp('rc-typing'), true);
  assert.equal(RCProtectedApps.isProtectedApp('rc-travel'), true);
  assert.equal(RCProtectedApps.isProtectedApp('app-manager'), true);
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

  // Login with default autoUpgradeKdf transparently upgrades to v3 Argon2id
  const upgraded = await RCProfiles.authenticateProfile('LegacyUser', 'legacy-pass-42', { rawStorage: raw });
  assert.equal(upgraded.profile.kdf, 'Argon2id');
  assert.equal(upgraded.profile.version, 3);
  assert.deepEqual(upgraded.profile.argon2, { m: 65536, t: 3, p: 1, v: 19 });
  // Preserves ML-KEM keys
  assert.deepEqual(Buffer.from(upgraded.ek), Buffer.from(legacy.ek));
  assert.deepEqual(Buffer.from(upgraded.dk), Buffer.from(legacy.dk));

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
  assert.equal(postLogin.profile.version, 3);
});
