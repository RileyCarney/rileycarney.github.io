'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const RCPasswordEngine = require('../engine.js');

// Minimal valid Argon2id params (OWASP minimum) so unit tests run quickly.
const FAST_ARGON2 = Object.freeze({ m: 19456, t: 1, p: 1, v: 19 });

function makeMemoryStorage() {
  const map = new Map();
  return {
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(String(k), String(v)); },
    removeItem(k) { map.delete(k); },
    dump() { return Array.from(map.entries()).map(([k, v]) => `${k}=${v}`).join('\n'); }
  };
}

function makeEngine(storage) {
  return new RCPasswordEngine({
    storage: storage || makeMemoryStorage(),
    argon2Params: FAST_ARGON2,
    workerUrl: ''
  });
}

test('createVault encrypts passwords, notes, and group names without plaintext leakage', () => {
  const storage = makeMemoryStorage();
  const engine = makeEngine(storage);

  assert.equal(engine.hasVault(), false);
  assert.equal(engine.isUnlocked(), false);
  assert.throws(() => engine.createVault('short'), /at least 8 characters/);

  const status = engine.createVault('correct-horse-battery-staple');
  assert.equal(status.hasVault, true);
  assert.equal(status.unlocked, true);

  const grp = engine.createGroup('SecretBankingGroup');
  engine.createEntry({
    title: 'VaultCanaryBank',
    username: 'canary@example.invalid',
    password: 'SUPER_SECRET_PW_VALUE_99!',
    url: 'https://bank.example.invalid',
    notes: 'CANARY_RECOVERY_CODE_XYZ-1234',
    groupId: grp.id
  });

  const rawDump = storage.dump();
  assert.ok(!rawDump.includes('SecretBankingGroup'), 'group name leaked in storage');
  assert.ok(!rawDump.includes('VaultCanaryBank'), 'title leaked in storage');
  assert.ok(!rawDump.includes('SUPER_SECRET_PW_VALUE_99!'), 'password leaked in storage');
  assert.ok(!rawDump.includes('CANARY_RECOVERY_CODE_XYZ-1234'), 'notes leaked in storage');
});

test('wrong passphrase and tampered ciphertext are rejected', () => {
  const storage = makeMemoryStorage();
  const engine = makeEngine(storage);
  engine.createVault('my-master-passphrase');
  engine.createEntry({ title: 'GitHub', password: 'pw-value-1', notes: '2FA backup' });
  engine.lock();

  assert.throws(() => engine.unlock('wrong-passphrase'));
  assert.equal(engine.isUnlocked(), false);

  const dataRaw = storage.getItem(RCPasswordEngine.STORAGE_KEYS.DATA);
  const parsed = JSON.parse(dataRaw);
  const origCt = parsed.ciphertext;
  parsed.ciphertext = (origCt[0] === 'A' ? 'B' : 'A') + origCt.slice(1);
  storage.setItem(RCPasswordEngine.STORAGE_KEYS.DATA, JSON.stringify(parsed));

  assert.throws(() => engine.unlock('my-master-passphrase'));
  assert.equal(engine.isUnlocked(), false);
});

test('group CRUD prevents duplicates and deleting a group preserves passwords as Ungrouped', () => {
  const storage = makeMemoryStorage();
  const engine = makeEngine(storage);
  engine.createVault('group-test-passphrase');

  const work = engine.createGroup('Work');
  assert.throws(() => engine.createGroup('work'), /already exists/i);
  const renamed = engine.renameGroup(work.id, 'Engineering');
  assert.equal(renamed.name, 'Engineering');

  const personal = engine.createGroup('Personal');
  assert.throws(() => engine.renameGroup(personal.id, 'engineering'), /already exists/i);

  const entry = engine.createEntry({
    title: 'SSO',
    username: 'eng@corp.invalid',
    password: 'sso-password',
    notes: 'Hardware key attached',
    groupId: work.id
  });

  const delRes = engine.deleteGroup(work.id);
  assert.equal(delRes.deleted, true);
  assert.equal(delRes.ungroupedCount, 1);

  const after = engine.getEntry(entry.id);
  assert.equal(after.groupId, null);
  assert.equal(after.password, 'sso-password');
  assert.equal(engine.listEntries({ groupId: 'ungrouped' }).length, 1);
  assert.equal(engine.listGroups().length, 1);
});

test('entry CRUD, search across notes, lock/unlock persistence, and resetVault', async () => {
  const storage = makeMemoryStorage();
  const engine = makeEngine(storage);
  await engine.createVaultAsync('roundtrip-master-pw');

  const gWork = engine.createGroup('Work');
  const e1 = engine.createEntry({
    title: 'Cloudflare',
    username: 'ops@example.com',
    password: 'initial-password',
    url: 'https://dash.cloudflare.com',
    notes: 'Contains rotation token zeta-42',
    groupId: gWork.id
  });
  const e2 = engine.createEntry({
    title: 'Router',
    username: 'admin',
    password: 'router-password',
    notes: 'Living room shelf',
    groupId: null
  });

  assert.equal(engine.listEntries({ query: 'zeta-42' }).length, 1);
  assert.equal(engine.listEntries({ groupId: gWork.id }).length, 1);
  assert.equal(engine.listEntries({ groupId: 'ungrouped' }).length, 1);

  const updated = engine.updateEntry(e1.id, { password: 'rotated-password', notes: 'Updated note' });
  assert.equal(updated.password, 'rotated-password');
  assert.equal(updated.notes, 'Updated note');

  engine.deleteEntry(e2.id);
  assert.equal(engine.listEntries().length, 1);

  const prevEk = engine._vaultKeys.ek;
  const prevDk = engine._vaultKeys.dk;
  engine.lock();
  assert.equal(engine.isUnlocked(), false);
  assert.ok(prevEk.every((b) => b === 0), 'ek was not zeroed on lock');
  assert.ok(prevDk.every((b) => b === 0), 'dk was not zeroed on lock');
  assert.throws(() => engine.listEntries(), (err) => err.code === 'VAULT_LOCKED');
  assert.throws(() => engine.listGroups(), (err) => err.code === 'VAULT_LOCKED');

  const engine2 = makeEngine(storage);
  await engine2.unlockAsync('roundtrip-master-pw');
  const loaded = engine2.listEntries();
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].password, 'rotated-password');
  assert.equal(loaded[0].notes, 'Updated note');
  assert.equal(engine2.listGroups()[0].name, 'Work');

  engine2.resetVault();
  assert.equal(engine2.hasVault(), false);
  assert.equal(engine2.isUnlocked(), false);
});

test('generatePassword enforces clamped length and all character classes', () => {
  const pw = RCPasswordEngine.generatePassword(24);
  assert.equal(pw.length, 24);
  assert.match(pw, /[A-Z]/);
  assert.match(pw, /[a-z]/);
  assert.match(pw, /[0-9]/);
  assert.match(pw, /[^A-Za-z0-9]/);

  assert.equal(RCPasswordEngine.generatePassword(3).length, 8);
  assert.equal(RCPasswordEngine.generatePassword(500).length, 128);
});

test('exportEncryptedVaultJson and importEncryptedVaultJson round-trip without leaking plaintext', async () => {
  const srcStorage = makeMemoryStorage();
  const srcEngine = makeEngine(srcStorage);
  await srcEngine.createVaultAsync('backup-master-pw');
  srcEngine.createEntry({
    title: 'BackupCanary',
    username: 'user@example.com',
    password: 'BACKUP_CANARY_SECRET_123!',
    notes: 'Private backup note'
  });

  const backupJson = srcEngine.exportEncryptedVaultJson();
  assert.ok(!backupJson.includes('BackupCanary'), 'entry title leaked in backup');
  assert.ok(!backupJson.includes('BACKUP_CANARY_SECRET_123!'), 'password leaked in backup');
  assert.ok(!backupJson.includes('Private backup note'), 'notes leaked in backup');

  const dstStorage = makeMemoryStorage();
  const dstEngine = makeEngine(dstStorage);
  assert.throws(() => dstEngine.importEncryptedVaultJson('not json'), /not valid JSON/i);
  assert.throws(() => dstEngine.importEncryptedVaultJson('{"app":"other","version":1,"vault":{}}'), /Invalid Password Manager backup/i);

  const status = dstEngine.importEncryptedVaultJson(backupJson);
  assert.equal(status.hasVault, true);
  assert.equal(status.unlocked, false);

  await dstEngine.unlockAsync('backup-master-pw');
  const entries = dstEngine.listEntries();
  assert.equal(entries.length, 1);
  assert.equal(entries[0].title, 'BackupCanary');
  assert.equal(entries[0].password, 'BACKUP_CANARY_SECRET_123!');
});
