'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const nodeCrypto = require('node:crypto');
const { performance } = require('node:perf_hooks');

const RCCrypto = require('../../system/crypto/rccrypto.js');
const MLKEM512 = require('../../system/crypto/mlkem512.js');
const { RCTodoEngine, STORAGE_KEYS } = require('../assets/engine.js');

function createMockStorage() {
  const map = new Map();
  return {
    _map: map,
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); }
  };
}

function bytesEqual(a, b) {
  return Buffer.from(a).equals(Buffer.from(b));
}

// =========================================================================
// FIPS 202 (Keccak-f[1600], SHA-3, SHAKE, HMAC-SHA3-256)
// =========================================================================

test('FIPS 202 empty-input KATs match standard and Python hashlib', () => {
  const empty = new Uint8Array(0);
  assert.equal(
    MLKEM512.bytesToHex(MLKEM512.sha3_256(empty)),
    'a7ffc6f8bf1ed76651c14756a061d662f580ff4de43b49fa82d80a4b80f8434a'
  );
  assert.equal(
    MLKEM512.bytesToHex(MLKEM512.sha3_512(empty)),
    'a69f73cca23a9ac5c8b567dc185a756e97c982164fe25859e0d1dcc1475c80a615b2123af1f5f94c11e3e9402c3ac558f500199d95b6d3e301758586281dcd26'
  );
  assert.equal(
    MLKEM512.bytesToHex(MLKEM512.shake128(empty, 32)),
    '7f9c2ba4e88f827d616045507605853ed73b8093f6efbc88eb1a6eacfa66ef26'
  );
  assert.equal(
    MLKEM512.bytesToHex(MLKEM512.shake256(empty, 32)),
    '46b9dd2b0ba88d13233b3feb743eeb243fcd52ea62b81b82b50c27646ed5762f'
  );
});

test('FIPS 202 multi-block absorb/squeeze & exact rate-1 boundary match OpenSSL/Node crypto', () => {
  for (const len of [71, 72, 73, 135, 136, 137, 167, 168, 169, 500]) {
    const input = new Uint8Array(len);
    for (let i = 0; i < len; i++) input[i] = (i * 31 + 17) & 0xff;

    const exp256 = nodeCrypto.createHash('sha3-256').update(input).digest('hex');
    const exp512 = nodeCrypto.createHash('sha3-512').update(input).digest('hex');
    const expS128 = nodeCrypto.createHash('shake128', { outputLength: 400 }).update(input).digest('hex');
    const expS256 = nodeCrypto.createHash('shake256', { outputLength: 400 }).update(input).digest('hex');

    assert.equal(MLKEM512.bytesToHex(MLKEM512.sha3_256(input)), exp256, `sha3-256 len=${len}`);
    assert.equal(MLKEM512.bytesToHex(MLKEM512.sha3_512(input)), exp512, `sha3-512 len=${len}`);
    assert.equal(MLKEM512.bytesToHex(MLKEM512.shake128(input, 400)), expS128, `shake128 len=${len}`);
    assert.equal(MLKEM512.bytesToHex(MLKEM512.shake256(input, 400)), expS256, `shake256 len=${len}`);
  }
});

test('HMAC-SHA3-256 matches Node crypto (block size = 136)', () => {
  for (const keyLen of [0, 16, 32, 136, 200]) {
    const key = nodeCrypto.randomBytes(keyLen);
    const msg = nodeCrypto.randomBytes(300);
    const exp = nodeCrypto.createHmac('sha3-256', key).update(msg).digest('hex');
    const got = MLKEM512.bytesToHex(MLKEM512.hmacSha3_256(new Uint8Array(key), new Uint8Array(msg)));
    assert.equal(got, exp, `hmac-sha3-256 keyLen=${keyLen}`);
  }
});

// =========================================================================
// FIPS 203 ML-KEM-512
// =========================================================================

test('parameter sizes match FIPS 203 Table 2 & 3', () => {
  assert.equal(MLKEM512.NAME, 'ML-KEM-512');
  assert.equal(MLKEM512.K, 2);
  assert.equal(MLKEM512.ETA1, 3);
  assert.equal(MLKEM512.ETA2, 2);
  assert.equal(MLKEM512.DU, 10);
  assert.equal(MLKEM512.DV, 4);
  assert.equal(MLKEM512.EK_SIZE, 800);
  assert.equal(MLKEM512.DK_SIZE, 1632);
  assert.equal(MLKEM512.CT_SIZE, 768);
  assert.equal(MLKEM512.SS_SIZE, 32);
});

test('NTT, ring multiplication, ByteEncode/Decode, and Compress/Decompress bounds', () => {
  const f = new Int32Array(MLKEM512.N);
  const g = new Int32Array(MLKEM512.N);
  const f97 = new Int32Array(MLKEM512.N);
  for (let i = 0; i < MLKEM512.N; i++) {
    f[i] = (i * 23 + 17) % MLKEM512.Q;
    g[i] = (i * 41 + 17) % MLKEM512.Q;
    f97[i] = (i * 97 + 17) % MLKEM512.Q;
  }
  assert.deepEqual(Array.from(MLKEM512.nttInv(MLKEM512.ntt(f))), Array.from(f));
  assert.deepEqual(Array.from(MLKEM512.ntt(MLKEM512.nttInv(f))), Array.from(f));
  assert.deepEqual(
    Array.from(MLKEM512.nttInv(MLKEM512.multiplyNTTs(MLKEM512.ntt(f), MLKEM512.ntt(g)))),
    Array.from(MLKEM512.polyMulRq(f, g))
  );
  assert.deepEqual(
    Array.from(MLKEM512.byteDecode(12, MLKEM512.byteEncode(12, f97))),
    Array.from(f97)
  );

  for (const d of [1, 4, 5, 10, 11]) {
    const enc = MLKEM512.byteEncode(d, MLKEM512.compressPoly(d, f97));
    const dec = MLKEM512.byteDecode(d, enc);
    const bound = Math.floor((MLKEM512.Q + (1 << (d + 1)) - 1) / (1 << (d + 1)));
    for (let i = 0; i < MLKEM512.N; i++) {
      assert.ok(MLKEM512.modDist(MLKEM512.decompress(d, dec[i]), f97[i]) <= bound, `d=${d}, i=${i}`);
    }
  }
});

test('Lean Main.lean deterministic demo vector matches byte-for-byte', () => {
  const d = MLKEM512.deterministicSeed(42, 32);
  const z = MLKEM512.deterministicSeed(43, 32);
  const m = MLKEM512.deterministicSeed(44, 32);
  const { ek, dk } = MLKEM512.keyGenInternal(d, z);
  const { ss, ct } = MLKEM512.encapsInternal(ek, m);
  const ssDec = MLKEM512.decaps(dk, ct);

  assert.ok(bytesEqual(ss, ssDec));
  assert.equal(
    MLKEM512.bytesToHex(ss),
    '655d4396807f12879ae6a1e167ea1252bdea60d30e4ca6b5f00c0b05fa7cceb1'
  );
  assert.equal(MLKEM512.hexPrefix(ek, 16), 'c40c4c11559cf2ccb1d38cbb6e7a17dd...');
  assert.equal(MLKEM512.hexPrefix(dk, 16), 'a29970641c966800cf49c0360c6b6af5...');
  assert.equal(MLKEM512.hexPrefix(ct, 16), '7689bc3cf84c0a41794bdea0859bfbe2...');
});

test('Lean ACVP vector and implicit rejection J(z || c\')', () => {
  const d = MLKEM512.deterministicSeed(1, 32);
  const z = MLKEM512.deterministicSeed(2, 32);
  const m = MLKEM512.deterministicSeed(3, 32);
  const { ek, dk } = MLKEM512.keyGenInternal(d, z);
  const { ss, ct } = MLKEM512.encapsInternal(ek, m);

  assert.equal(MLKEM512.hexPrefix(ss, 8), '098396238802c4ab...');
  assert.ok(bytesEqual(MLKEM512.decaps(dk, ct), ss));
  assert.ok(MLKEM512.checkKeyPair(ek, dk, m, [d, z]));

  const ctBad = new Uint8Array(ct);
  ctBad[0] ^= 0x01;
  const ssRej = MLKEM512.decaps(dk, ctBad);
  const zPlusCtBad = new Uint8Array(z.length + ctBad.length);
  zPlusCtBad.set(z, 0);
  zPlusCtBad.set(ctBad, z.length);
  assert.ok(bytesEqual(ssRej, MLKEM512.J(zPlusCtBad)));
  assert.ok(!bytesEqual(ssRej, ss));
});

test('FIPS 203 Section 7 validation checks reject malformed inputs', () => {
  const { ek, dk } = MLKEM512.keyGen();
  const { ss, ct } = MLKEM512.encaps(ek);
  assert.ok(bytesEqual(MLKEM512.decaps(dk, ct), ss));

  // Non-canonical 12-bit coefficient >= q (0xFFF = 4095 >= 3329)
  const badEkMod = new Uint8Array(ek);
  badEkMod[0] = 0xff;
  badEkMod[1] = 0xff;
  assert.equal(MLKEM512.checkEncapsKey(badEkMod), false);
  assert.throws(() => MLKEM512.encaps(badEkMod));

  // Truncated ek / ct / dk
  assert.throws(() => MLKEM512.encaps(ek.subarray(0, ek.length - 1)));
  assert.throws(() => MLKEM512.decaps(dk, ct.subarray(0, ct.length - 1)));
  assert.throws(() => MLKEM512.decaps(dk.subarray(0, dk.length - 1), ct));

  // Tampered H(ek) inside dk
  const hOff = 768 * MLKEM512.K + 32;
  const dkBad = new Uint8Array(dk);
  dkBad[hOff] ^= 0x80;
  assert.equal(MLKEM512.checkDecapsKey(dkBad), false);
  assert.throws(() => MLKEM512.decaps(dkBad, ct));
});

test('randomized KEM roundtrips and built-in runSelfTests()', () => {
  for (let i = 0; i < 5; i++) {
    const { ek, dk } = MLKEM512.keyGen();
    const { ss: ss1, ct } = MLKEM512.encaps(ek);
    const ss2 = MLKEM512.decaps(dk, ct);
    assert.ok(bytesEqual(ss1, ss2));
  }
  const selfTest = MLKEM512.runSelfTests();
  assert.equal(selfTest.ok, true, JSON.stringify(selfTest.results.filter(r => !r.pass)));
});

test('hybrid DEM encryptBytes/decryptBytes payloads and tamper rejection', () => {
  const { ek, dk } = MLKEM512.keyGen();
  const { dk: dkOther } = MLKEM512.keyGen();

  for (const payload of [new Uint8Array(0), Buffer.from('hello'), nodeCrypto.randomBytes(65536)]) {
    const b1 = MLKEM512.encryptBytes(ek, payload);
    const b2 = MLKEM512.encryptBytes(ek, payload);
    assert.ok(!bytesEqual(b1, b2));
    assert.ok(bytesEqual(MLKEM512.decryptBytes(dk, b1), payload));
    assert.ok(bytesEqual(MLKEM512.decryptBytes(dk, b2), payload));
  }

  const bundle = MLKEM512.encryptBytes(ek, Buffer.from('sensitive quantum-safe secret'));
  assert.throws(() => MLKEM512.decryptBytes(dkOther, bundle));
  assert.throws(() => MLKEM512.decryptBytes(dk, bundle.subarray(0, 20)));

  const positions = [
    0,
    MLKEM512.BUNDLE_MAGIC.length,
    MLKEM512.BUNDLE_MAGIC.length + MLKEM512.CT_SIZE,
    MLKEM512.BUNDLE_MAGIC.length + MLKEM512.CT_SIZE + MLKEM512.NONCE_SIZE,
    bundle.length - 1
  ];
  for (const pos of positions) {
    const tampered = new Uint8Array(bundle);
    tampered[pos] ^= 0x01;
    assert.throws(() => MLKEM512.decryptBytes(dk, tampered), `tamper pos=${pos}`);
  }
});

// =========================================================================
// RCTodoEngine Vault v2 & Legacy v1 -> v2 Migration
// =========================================================================

test('RCTodoEngine Vault v2 full lifecycle and ciphertext-at-rest', () => {
  const storage = createMockStorage();
  const engine = new RCTodoEngine({ storage });

  const folder = engine.createFolder({ name: 'Quantum' });
  const todo = engine.addTodo({ text: 'Ship ML-KEM-512 vault', folder_id: folder.id });

  const statusBefore = engine.getStatus();
  assert.equal(statusBefore.encryption_enabled, false);
  assert.equal(statusBefore.unlocked, true);

  assert.throws(() => engine.enableEncryption('short'));

  const statusEnabled = engine.enableEncryption('correct horse battery staple');
  assert.equal(statusEnabled.encryption_enabled, true);
  assert.equal(statusEnabled.unlocked, true);
  assert.equal(statusEnabled.version, 4);
  assert.equal(statusEnabled.kdf, 'Argon2id');
  assert.equal(statusEnabled.kem, 'ML-KEM-768');
  assert.equal(statusEnabled.salt_len, 32);

  // Verify no plaintext leakage in storage
  const rawVault = JSON.parse(storage.getItem(STORAGE_KEYS.VAULT));
  const rawData = JSON.parse(storage.getItem(STORAGE_KEYS.DATA));
  assert.equal(rawVault.version, 4);
  assert.equal(rawVault.kdf, 'Argon2id');
  assert.equal(rawVault.kem, 'ML-KEM-768');
  assert.equal(rawVault.salt_len, 32);
  assert.equal(rawVault.argon2.m, 131072);
  assert.equal(rawVault.argon2.t, 3);
  assert.equal(rawVault.argon2.p, 1);
  assert.equal(rawVault.argon2.v, 19);
  assert.equal(rawVault.scheme, 'ML-KEM-768+Argon2id+HKDF-SHA256+AES-256-GCM');
  assert.equal(rawData.encrypted, true);
  assert.equal(rawData.version, 4);
  assert.equal(rawData.kem, 'ML-KEM-768');
  assert.equal(typeof rawData.rec_salt, 'string');
  assert.equal(typeof rawData.kem_ct, 'string');
  assert.equal(storage.getItem(STORAGE_KEYS.DATA).includes('Ship ML-KEM-512 vault'), false);

  // Per-save fresh ML-KEM-512 ciphertext
  const ct1 = rawData.kem_ct;
  engine.toggleTodo(todo.id);
  const ct2 = JSON.parse(storage.getItem(STORAGE_KEYS.DATA)).kem_ct;
  assert.notEqual(ct1, ct2);

  // Lock prevents reads/writes
  engine.lock();
  assert.equal(engine.getStatus().unlocked, false);
  assert.throws(() => engine.getState());
  assert.throws(() => engine.addTodo({ text: 'should fail' }));

  // Wrong password fails
  assert.throws(() => engine.unlock('wrong password here'));
  assert.equal(engine.getStatus().unlocked, false);

  // Right password unlocks and preserves state
  engine.unlock('correct horse battery staple');
  const state = engine.getState();
  assert.equal(state.folders.length, 1);
  assert.equal(state.todos.length, 1);
  assert.equal(state.todos[0].text, 'Ship ML-KEM-512 vault');
  assert.equal(state.todos[0].completed, true);

  // Change password rotates vault and re-encapsulates data
  engine.changePassword('correct horse battery staple', 'new quantum safe password!');
  const ctAfterPw = JSON.parse(storage.getItem(STORAGE_KEYS.DATA)).kem_ct;
  assert.notEqual(ct2, ctAfterPw);
  engine.lock();
  assert.throws(() => engine.unlock('correct horse battery staple'));
  engine.unlock('new quantum safe password!');
  assert.equal(engine.getState().todos[0].text, 'Ship ML-KEM-512 vault');

  // Disable encryption decrypts to plaintext
  assert.throws(() => engine.disableEncryption('wrong password'));
  engine.disableEncryption('new quantum safe password!');
  assert.equal(engine.getStatus().encryption_enabled, false);
  assert.equal(engine.getStatus().kem, null);
  assert.equal(storage.getItem(STORAGE_KEYS.VAULT), null);
  const plainData = JSON.parse(storage.getItem(STORAGE_KEYS.DATA));
  assert.equal(plainData.encrypted, false);
  assert.equal(plainData.todos[0].text, 'Ship ML-KEM-512 vault');

  // Reset vault clears everything
  engine.enableEncryption('another strong passphrase');
  engine.resetEncryptedVault();
  assert.equal(engine.getStatus().encryption_enabled, false);
  assert.equal(engine.getState().todos.length, 0);
  assert.equal(engine.getState().folders.length, 0);
});

test('RCTodoEngine transparently migrates legacy Vault v1 to Vault v2 on unlock', () => {
  const storage = createMockStorage();
  const passphrase = 'legacy v1 password 123';
  const salt = RCCrypto.randomBytes(16);
  const key = RCCrypto.pbkdf2Sha256(passphrase, salt, 100000, 32);
  const legacyPayload = {
    folders: [{ id: 'f1', name: 'Migrated', parent_id: null, created_at: '2026-01-01T00:00:00.000Z' }],
    todos: [{ id: 't1', text: 'Keep me safe', completed: false, folder_id: 'f1', created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z' }]
  };

  storage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify({ encryption_enabled: true }));
  storage.setItem(STORAGE_KEYS.VAULT, JSON.stringify({
    version: 1,
    kdf: 'PBKDF2-HMAC-SHA256',
    iterations: 100000,
    salt: RCCrypto.b64urlEncode(salt),
    verifier: RCCrypto.encryptText(key, 'rctodo-data-vault-v1')
  }));
  storage.setItem(STORAGE_KEYS.DATA, JSON.stringify({
    encrypted: true,
    ciphertext: RCCrypto.encryptText(key, JSON.stringify(legacyPayload))
  }));
  key.fill(0);

  const engine = new RCTodoEngine({ storage });
  assert.equal(engine.getStatus().version, 1);
  assert.equal(engine.getStatus().unlocked, false);

  // Wrong password must NOT migrate
  assert.throws(() => engine.unlock('bad password'));
  assert.equal(JSON.parse(storage.getItem(STORAGE_KEYS.VAULT)).version, 1);

  // Correct password decrypts and upgrades atomically to v4 (ML-KEM-768 + Argon2id + HKDF-SHA256)
  const unlockedStatus = engine.unlock(passphrase);
  assert.equal(unlockedStatus.unlocked, true);
  assert.equal(unlockedStatus.version, 4);
  assert.equal(unlockedStatus.kdf, 'Argon2id');
  assert.equal(unlockedStatus.kem, 'ML-KEM-768');

  const upgradedVault = JSON.parse(storage.getItem(STORAGE_KEYS.VAULT));
  const upgradedData = JSON.parse(storage.getItem(STORAGE_KEYS.DATA));
  assert.equal(upgradedVault.version, 4);
  assert.equal(upgradedVault.kdf, 'Argon2id');
  assert.equal(upgradedData.version, 4);
  assert.equal(upgradedData.kem, 'ML-KEM-768');
  assert.equal(typeof upgradedData.kem_ct, 'string');
  assert.equal(typeof upgradedData.rec_salt, 'string');

  const state = engine.getState();
  assert.equal(state.folders[0].name, 'Migrated');
  assert.equal(state.todos[0].text, 'Keep me safe');

  // Lock and unlock again on upgraded v3 vault
  engine.lock();
  engine.unlock(passphrase);
  assert.equal(engine.getState().todos[0].text, 'Keep me safe');
});

test('RCTodoEngine transparently migrates legacy Vault v2 (PBKDF2) to Vault v3 (Argon2id) on unlock', () => {
  const RCVaultCore = require('../../system/crypto/vault-core.js');
  const storage = createMockStorage();
  const passphrase = 'legacy v2 pbkdf2 pass';
  const { ek, dk } = MLKEM512.keyGen();
  const v2Vault = RCVaultCore.createVaultRecord({
    password: passphrase,
    ek,
    dk,
    sentinel: 'rctodo-data-vault-v2',
    kdf: 'PBKDF2-HMAC-SHA256',
    iterations: 100000
  });
  const payload = {
    folders: [],
    todos: [{ id: 't2', text: 'From v2 vault', completed: false, folder_id: null, created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z' }]
  };
  storage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify({ encryption_enabled: true }));
  storage.setItem(STORAGE_KEYS.VAULT, JSON.stringify(v2Vault));
  storage.setItem(STORAGE_KEYS.DATA, JSON.stringify(RCVaultCore.encryptRecord(ek, JSON.stringify(payload))));

  const engine = new RCTodoEngine({ storage });
  assert.equal(engine.getStatus().version, 2);
  assert.equal(engine.getStatus().kdf, 'PBKDF2-HMAC-SHA256');

  const unlocked = engine.unlock(passphrase);
  assert.equal(unlocked.unlocked, true);
  assert.equal(unlocked.version, 4);
  assert.equal(unlocked.kdf, 'Argon2id');
  assert.equal(unlocked.kem, 'ML-KEM-768');
  assert.equal(unlocked.salt_len, 32);
  assert.deepEqual(unlocked.argon2, { m: 131072, t: 3, p: 1, v: 19 });
  assert.equal(engine.getState().todos[0].text, 'From v2 vault');
});

test('RCTodoEngine rejects tampered kem_ct and ciphertext in Vault v2', () => {
  const storage = createMockStorage();
  const engine = new RCTodoEngine({ storage });
  engine.addTodo({ text: 'Tamper check item' });
  engine.enableEncryption('tamper test password');

  const origData = storage.getItem(STORAGE_KEYS.DATA);

  // Flip a byte in kem_ct
  const parsed1 = JSON.parse(origData);
  const ctBytes = RCCrypto.b64urlDecode(parsed1.kem_ct);
  ctBytes[0] ^= 0x01;
  parsed1.kem_ct = RCCrypto.b64urlEncode(ctBytes);
  storage.setItem(STORAGE_KEYS.DATA, JSON.stringify(parsed1));
  engine.lock();
  assert.throws(() => engine.unlock('tamper test password'));

  // Flip a byte in AES-GCM ciphertext
  const parsed2 = JSON.parse(origData);
  const dataBytes = RCCrypto.b64urlDecode(parsed2.ciphertext);
  dataBytes[dataBytes.length - 1] ^= 0x01;
  parsed2.ciphertext = RCCrypto.b64urlEncode(dataBytes);
  storage.setItem(STORAGE_KEYS.DATA, JSON.stringify(parsed2));
  assert.throws(() => engine.unlock('tamper test password'));
});

test('ML-KEM-512 performance baseline', () => {
  const iters = 20;
  let t0 = performance.now();
  let pair;
  for (let i = 0; i < iters; i++) pair = MLKEM512.keyGen();
  const keyGenMs = (performance.now() - t0) / iters;

  t0 = performance.now();
  let enc;
  for (let i = 0; i < iters; i++) enc = MLKEM512.encaps(pair.ek);
  const encapsMs = (performance.now() - t0) / iters;

  t0 = performance.now();
  for (let i = 0; i < iters; i++) MLKEM512.decaps(pair.dk, enc.ct);
  const decapsMs = (performance.now() - t0) / iters;

  console.log(`ML-KEM-512 avg (${iters} iters): keyGen=${keyGenMs.toFixed(2)}ms encaps=${encapsMs.toFixed(2)}ms decaps=${decapsMs.toFixed(2)}ms`);
  assert.ok(keyGenMs < 50 && encapsMs < 50 && decapsMs < 50);
});

// =========================================================================
// Official NIST ACVP FIPS 203 Vectors (ML-KEM-512)
// =========================================================================

test('NIST ACVP ML-KEM-512 keyGen & encapDecap FIPS 203 vectors', (t) => {
  const vectorDir = process.env.NIST_ACVP_VECTOR_DIR || path.join(__dirname, 'vectors');
  const keyGenPath = path.join(vectorDir, 'ML-KEM-keyGen-FIPS203.json');
  const encapDecapPath = path.join(vectorDir, 'ML-KEM-encapDecap-FIPS203.json');
  if (!fs.existsSync(keyGenPath) || !fs.existsSync(encapDecapPath)) {
    t.skip('NIST ACVP vector files not present on disk');
    return;
  }

  const fromHex = (h) => new Uint8Array(Buffer.from(h, 'hex'));

  // 1. KeyGen AFT (25 vectors)
  const kgJson = JSON.parse(fs.readFileSync(keyGenPath, 'utf8'));
  let kgCount = 0;
  for (const group of kgJson.testGroups) {
    if (group.parameterSet !== 'ML-KEM-512') continue;
    for (const tc of group.tests) {
      const { ek, dk } = MLKEM512.keyGenInternal(fromHex(tc.d), fromHex(tc.z));
      assert.equal(MLKEM512.bytesToHex(ek), tc.ek.toLowerCase(), `keyGen tc=${tc.tcId} ek`);
      assert.equal(MLKEM512.bytesToHex(dk), tc.dk.toLowerCase(), `keyGen tc=${tc.tcId} dk`);
      kgCount++;
    }
  }
  assert.ok(kgCount > 0, 'Expected ML-KEM-512 keyGen vectors');

  // 2. EncapDecap AFT & VAL (55 vectors across encapsulation, decapsulation, key checks)
  const edJson = JSON.parse(fs.readFileSync(encapDecapPath, 'utf8'));
  let encapCount = 0;
  let decapCount = 0;
  let dkCheckCount = 0;
  let ekCheckCount = 0;

  for (const group of edJson.testGroups) {
    if (group.parameterSet !== 'ML-KEM-512') continue;
    for (const tc of group.tests) {
      if (group.function === 'encapsulation') {
        const { ss, ct } = MLKEM512.encapsInternal(fromHex(tc.ek), fromHex(tc.m));
        assert.equal(MLKEM512.bytesToHex(ss), tc.k.toLowerCase(), `encap tc=${tc.tcId} k`);
        assert.equal(MLKEM512.bytesToHex(ct), tc.c.toLowerCase(), `encap tc=${tc.tcId} c`);
        const dec = MLKEM512.decaps(fromHex(tc.dk), ct);
        assert.equal(MLKEM512.bytesToHex(dec), tc.k.toLowerCase(), `encap-decaps tc=${tc.tcId} k`);
        encapCount++;
      } else if (group.function === 'decapsulation') {
        const dec = MLKEM512.decaps(fromHex(tc.dk), fromHex(tc.c));
        assert.equal(MLKEM512.bytesToHex(dec), tc.k.toLowerCase(), `decap tc=${tc.tcId} (${tc.reason || 'val'}) k`);
        decapCount++;
      } else if (group.function === 'decapsulationKeyCheck') {
        assert.equal(
          MLKEM512.checkDecapsKey(fromHex(tc.dk)),
          tc.testPassed,
          `dkCheck tc=${tc.tcId} (${tc.reason || 'val'})`
        );
        dkCheckCount++;
      } else if (group.function === 'encapsulationKeyCheck') {
        assert.equal(
          MLKEM512.checkEncapsKey(fromHex(tc.ek)),
          tc.testPassed,
          `ekCheck tc=${tc.tcId} (${tc.reason || 'val'})`
        );
        ekCheckCount++;
      }
    }
  }

  console.log(`NIST ACVP ML-KEM-512 verified: keyGen=${kgCount}, encap=${encapCount}, decap=${decapCount}, dkCheck=${dkCheckCount}, ekCheck=${ekCheckCount}`);
  assert.equal(kgCount, 25);
  assert.equal(encapCount, 25);
  assert.equal(decapCount, 10);
  assert.equal(dkCheckCount, 10);
  assert.equal(ekCheckCount, 10);
});
