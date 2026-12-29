'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const VFS = require('../system/virtual-files.js');
const RCIAM = require('../system/auth/iam.js');
const RCVaultCore = require('../system/crypto/vault-core.js');
const { MLKEM768 } = require('../system/crypto/mlkem.js');

const APPS_DIR = path.resolve(__dirname, '..');

const FAST_ARGON2 = {
  m: RCVaultCore.MIN_ARGON2_MEMORY,
  t: RCVaultCore.MIN_ARGON2_TIME,
  p: RCVaultCore.MIN_ARGON2_PARALLELISM,
  v: 19
};

function makeMemoryLocalStorage() {
  const map = new Map();
  return {
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); }
  };
}

function makeMemoryVfsStorage() {
  const records = new Map();
  const cloneRec = (r) => {
    if (!r) return null;
    return Object.assign({}, r, {
      bytes: r.bytes ? r.bytes.slice() : null,
      adminLock: r.adminLock ? Object.assign({}, r.adminLock) : null,
      envelope: r.envelope ? JSON.parse(JSON.stringify(r.envelope)) : undefined
    });
  };
  return {
    _records: records,
    async get(p) { return cloneRec(records.get(p)); },
    async getAll() { return Array.from(records.values()).map(cloneRec); },
    async put(rec) { records.set(rec.path, cloneRec(rec)); },
    async delete(p) { records.delete(p); }
  };
}

async function makeUserActor(username, userId, password) {
  const kp = MLKEM768.keyGen();
  const created = await RCVaultCore.createVaultRecordAsync({
    password,
    ek: kp.ek,
    dk: kp.dk,
    sentinel: 'vf-test:' + userId,
    returnPwBind: true,
    version: 4,
    argon2: FAST_ARGON2
  });
  const v = created.vault;
  const v4Context = { kdf: v.kdf, salt: v.salt, hkdf_info: v.hkdf_info, argon2: v.argon2 };
  const encKey = { ek: kp.ek, pwBind: created.pwBind, v4Context };
  const decKey = { dk: kp.dk, pwBind: created.pwBind, v4Context };
  const cryptoHandle = {
    userId,
    encryptChunked(store, key, bytes, chunkSize) {
      return RCVaultCore.encryptChunkedBytes(encKey, bytes, userId + '|' + store + '|' + key, chunkSize);
    },
    decryptChunked(store, key, envelope) {
      return RCVaultCore.decryptChunkedBytes(decKey, envelope, userId + '|' + store + '|' + key);
    }
  };
  const session = {
    getCurrentUser() { return { username, userId }; },
    getCryptoHandle() { return cryptoHandle; }
  };
  return { username, userId, cryptoHandle, session };
}

function makeGuestSession() {
  return {
    getCurrentUser() { return null; },
    getCryptoHandle() { return null; }
  };
}

function makeIamWrapper(rawStorage) {
  return {
    getEffectiveContext(username) {
      return RCIAM.getEffectiveContext(username, { rawStorage });
    }
  };
}

test('default always-locked entries are seeded and immutable for guests, members, and org admins', async () => {
  const rawLs = makeMemoryLocalStorage();
  const org = RCIAM.createOrg('Acme Audio', 'alice', { rawStorage: rawLs });
  RCIAM.addMember(org.id, 'alice', 'bob', 'member', { rawStorage: rawLs });

  const alice = await makeUserActor('alice', '0000000000000001', 'alice-pass-1');
  const bob = await makeUserActor('bob', '0000000000000002', 'bob-pass-123');
  const storage = makeMemoryVfsStorage();
  const iam = makeIamWrapper(rawLs);

  VFS.resetConfig();
  VFS.configure({ storage, iam, session: makeGuestSession() });

  const all = await VFS.listAll();
  const paths = all.map((e) => e.path);
  assert.ok(paths.includes('/data'));
  assert.ok(paths.includes('/data/music'));
  assert.ok(paths.includes('/data/music-player.app'));
  assert.ok(paths.includes('/data/README.txt'));

  const appFile = await VFS.readFile('/data/music-player.app');
  const parsed = JSON.parse(appFile.text);
  assert.equal(parsed.slug, 'music-player');
  assert.equal(parsed.libraryPath, '/data/music');
  assert.equal(appFile.defaultLocked, true);

  for (const sess of [makeGuestSession(), bob.session, alice.session]) {
    const opts = { session: sess, iam };
    for (const lockedPath of ['/data', '/data/music-player.app', '/data/README.txt']) {
      await assert.rejects(() => VFS.deleteEntry(lockedPath, opts), (e) => e && e.code === 'DEFAULT_LOCKED');
      await assert.rejects(() => VFS.setAdminLock(lockedPath, false, opts), (e) => e && e.code === 'DEFAULT_LOCKED');
      await assert.rejects(() => VFS.setAdminLock(lockedPath, true, opts), (e) => e && e.code === 'DEFAULT_LOCKED');
    }
    await assert.rejects(
      () => VFS.putFile('/data/music-player.app', '{}', 'application/json', opts),
      (e) => e && e.code === 'DEFAULT_LOCKED'
    );
    await assert.rejects(
      () => VFS.moveEntry('/data/README.txt', '/data/moved.txt', opts),
      (e) => e && e.code === 'DEFAULT_LOCKED'
    );
  }

  VFS.resetConfig();
});

test('guest users can import audio files, create nested folders, move, read, and delete unlocked items under /data/', async () => {
  const storage = makeMemoryVfsStorage();
  VFS.resetConfig();
  VFS.configure({ storage, session: makeGuestSession(), iam: null });

  const folder = await VFS.createFolder('/data/music/synth/80s');
  assert.equal(folder.path, '/data/music/synth/80s');
  assert.equal(folder.type, 'dir');

  const fakeMp3 = new Uint8Array([0x49, 0x44, 0x33, 0x03, 0x00, 0x00, 0x00, 0x00]);
  const stored = await VFS.putFile('/data/music/synth/80s/neon.mp3', fakeMp3, 'audio/mpeg');
  assert.equal(stored.size, fakeMp3.byteLength);
  assert.equal(stored.mimeType, 'audio/mpeg');

  await VFS.putFile('/data/notes.txt', 'hello world', 'text/plain');

  const audioList = await VFS.listAudioFiles('/data');
  assert.equal(audioList.length, 1);
  assert.equal(audioList[0].path, '/data/music/synth/80s/neon.mp3');

  const read = await VFS.readFile('/data/music/synth/80s/neon.mp3');
  assert.deepEqual(Array.from(read.bytes), Array.from(fakeMp3));

  const moved = await VFS.moveEntry('/data/music/synth/80s/neon.mp3', '/data/music/neon.mp3');
  assert.equal(moved.path, '/data/music/neon.mp3');

  await VFS.deleteEntry('/data/music/neon.mp3');
  assert.equal((await VFS.listAudioFiles('/data')).length, 0);

  await VFS.deleteEntry('/data/music/synth');
  assert.equal(await VFS.getEntry('/data/music/synth'), null);

  VFS.resetConfig();
});

test('path traversal, paths outside /data, and carn.si GitHub repo paths are rejected with INVALID_PARAMS', async () => {
  const storage = makeMemoryVfsStorage();
  VFS.resetConfig();
  VFS.configure({ storage });

  const badPaths = [
    '../escape.mp3',
    '/data/../secret.txt',
    '/files/music/track.mp3',
    '/index.html',
    '/apps/apps.js',
    '/README.md',
    '/etc/passwd',
    '/data/a\\b.mp3',
    '/data/bad\0name.mp3',
    'C:/music/a.mp3',
    ''
  ];

  for (const p of badPaths) {
    assert.throws(() => VFS.normalizePath(p), (e) => e && e.code === 'INVALID_PARAMS', `Expected INVALID_PARAMS for ${JSON.stringify(p)}`);
  }

  for (const repoPath of ['/index.html', '/apps/apps.js', '/README.md']) {
    await assert.rejects(() => VFS.deleteEntry(repoPath), (e) => e && e.code === 'INVALID_PARAMS');
    await assert.rejects(() => VFS.putFile(repoPath, 'x', 'text/plain'), (e) => e && e.code === 'INVALID_PARAMS');
  }

  VFS.resetConfig();
});

test('signed-in user files are Vault v4 encrypted, isolated per profile folder, and admins can browse/lock without decrypting', async () => {
  const rawLs = makeMemoryLocalStorage();
  const org = RCIAM.createOrg('Org Alpha', 'alice', { rawStorage: rawLs });
  RCIAM.addMember(org.id, 'alice', 'bob', 'member', { rawStorage: rawLs });
  RCIAM.addMember(org.id, 'alice', 'carol', 'member', { rawStorage: rawLs });

  const alice = await makeUserActor('alice', '0000000000000011', 'alice-pw-123');
  const bob = await makeUserActor('bob', '0000000000000012', 'bob-pw-12345');
  const carol = await makeUserActor('carol', '0000000000000013', 'carol-pw-123');

  const storage = makeMemoryVfsStorage();
  const iam = makeIamWrapper(rawLs);

  VFS.resetConfig();
  VFS.configure({ storage, iam });

  const aliceOpts = { session: alice.session, iam };
  const bobOpts = { session: bob.session, iam };
  const carolOpts = { session: carol.session, iam };
  const guestOpts = { session: makeGuestSession(), iam };

  assert.equal(VFS.getUserDataRoot(bobOpts), '/data/bob');
  assert.equal(VFS.getUserMusicRoot(bobOpts), '/data/bob/music');

  // Bob writes a secret file inside /data/bob/music
  const secretCanary = 'BOB_SUPER_SECRET_TRACK_TEXT_98765';
  const saved = await VFS.putFile('/data/bob/music/secret.txt', secretCanary, 'text/plain', bobOpts);
  assert.equal(saved.encrypted, true);
  assert.equal(saved.ownerUsername, 'bob');

  // Raw stored record must NOT contain plaintext bytes, text, or canary
  const rawRec = storage._records.get('/data/bob/music/secret.txt');
  assert.equal(rawRec.encrypted, true);
  assert.equal(rawRec.bytes, null);
  assert.equal(rawRec.text, null);
  assert.ok(rawRec.envelope);
  assert.equal(JSON.stringify(rawRec).includes(secretCanary), false);

  // Bob can decrypt his own file
  const bobRead = await VFS.readFile('/data/bob/music/secret.txt', bobOpts);
  assert.equal(bobRead.text, secretCanary);

  // Bob can move his encrypted file (re-encrypts with new path AAD)
  await VFS.moveEntry('/data/bob/music/secret.txt', '/data/bob/secret-moved.txt', bobOpts);
  const movedRead = await VFS.readFile('/data/bob/secret-moved.txt', bobOpts);
  assert.equal(movedRead.text, secretCanary);

  // Bob CANNOT write outside /data/bob
  await assert.rejects(
    () => VFS.putFile('/data/rogue.txt', 'nope', 'text/plain', bobOpts),
    (e) => e && e.code === 'ACCESS_DENIED'
  );

  // Bob CANNOT access Carol's or Alice's folders
  assert.equal(VFS.canAccessPath('/data/carol', bobOpts).allowed, false);
  assert.equal(VFS.canAccessPath('/data/alice', bobOpts).allowed, false);
  assert.equal(VFS.canAccessPath('/data/bob', bobOpts).allowed, true);
  await assert.rejects(() => VFS.listDirectory('/data/carol', bobOpts), (e) => e && e.code === 'ACCESS_DENIED');
  await assert.rejects(() => VFS.putFile('/data/carol/hijack.txt', 'x', 'text/plain', bobOpts), (e) => e && e.code === 'ACCESS_DENIED');

  // Guest CANNOT access or modify Bob's folder
  assert.equal(VFS.canAccessPath('/data/bob', guestOpts).allowed, false);
  await assert.rejects(() => VFS.listDirectory('/data/bob', guestOpts), (e) => e && e.code === 'ACCESS_DENIED');
  await assert.rejects(() => VFS.readFile('/data/bob/secret-moved.txt', guestOpts), (e) => e && e.code === 'ACCESS_DENIED');
  await assert.rejects(() => VFS.deleteEntry('/data/bob/secret-moved.txt', guestOpts), (e) => e && e.code === 'ACCESS_DENIED');

  // Org admin Alice CAN browse /data/bob and lock Bob's file, but CANNOT decrypt Bob's file
  assert.equal(VFS.canAccessPath('/data/bob', aliceOpts).allowed, true);
  const bobEntriesSeenByAlice = await VFS.listDirectory('/data/bob', aliceOpts);
  assert.ok(bobEntriesSeenByAlice.some((e) => e.path === '/data/bob/secret-moved.txt'));
  await assert.rejects(
    () => VFS.readFile('/data/bob/secret-moved.txt', aliceOpts),
    (e) => e && e.code === 'ENCRYPTED_FOR_OTHER_USER'
  );

  // Non-admin Bob cannot lock his own file
  await assert.rejects(
    () => VFS.setAdminLock('/data/bob/secret-moved.txt', true, bobOpts),
    (e) => e && e.code === 'ADMIN_REQUIRED'
  );

  // Admin Alice locks Bob's file -> Bob cannot delete until Alice unlocks
  await VFS.setAdminLock('/data/bob/secret-moved.txt', true, aliceOpts);
  await assert.rejects(
    () => VFS.deleteEntry('/data/bob/secret-moved.txt', bobOpts),
    (e) => e && e.code === 'LOCKED_BY_ADMIN'
  );

  // Admin Alice unlocks -> Bob can delete
  await VFS.setAdminLock('/data/bob/secret-moved.txt', false, aliceOpts);
  await VFS.deleteEntry('/data/bob/secret-moved.txt', bobOpts);
  assert.equal(await VFS.getEntry('/data/bob/secret-moved.txt', bobOpts), null);

  VFS.resetConfig();
});

test('apps/music-player/index.html defines strict CSP with media-src, no-referrer, and no inline scripts', () => {
  const html = fs.readFileSync(path.join(APPS_DIR, 'music-player/index.html'), 'utf8');
  const cspMatch = html.match(/<meta\b[^>]*http-equiv=["']Content-Security-Policy["'][^>]*content="([^"]+)"[^>]*>/i);
  assert.ok(cspMatch, 'Missing CSP meta tag in apps/music-player/index.html');
  assert.match(cspMatch[1], /media-src\s+[^;]*blob:/i, 'CSP must allow media-src blob: for audio playback');
  assert.match(html, /<meta\b[^>]*name=["']referrer["'][^>]*content=["']no-referrer["'][^>]*>/i);
  assert.ok(!/<script\b(?![^>]*\bsrc=)[^>]*>/i.test(html), 'music-player/index.html must not contain inline scripts');
});

test('LOGS_ROOT and user logs folders are default-locked and support guest and encrypted .log files', async () => {
  assert.equal(VFS.LOGS_ROOT, '/data/logs');
  const rawLs = makeMemoryLocalStorage();
  const org = RCIAM.createOrg('Log Org', 'alice', { rawStorage: rawLs });
  RCIAM.addMember(org.id, 'alice', 'bob', 'member', { rawStorage: rawLs });

  const bob = await makeUserActor('bob', '0000000000000009', 'bob-log-pass-1');
  const storage = makeMemoryVfsStorage();
  const iam = makeIamWrapper(rawLs);

  const guestOpts = { session: makeGuestSession(), iam };
  const bobOpts = { session: bob.session, iam };

  VFS.resetConfig();
  VFS.configure({ storage, iam, session: makeGuestSession() });

  assert.equal(VFS.getUserLogsRoot(guestOpts), '/data/logs');
  const guestEntries = await VFS.listAll(guestOpts);
  const guestLogsDir = guestEntries.find((e) => e.path === '/data/logs');
  assert.ok(guestLogsDir, 'guest /data/logs must be seeded');
  assert.equal(guestLogsDir.defaultLocked, true);

  await VFS.putFile('/data/logs/session-guest.log', '[12:00:00] Guest boot\n', 'text/plain; charset=utf-8', guestOpts);
  const guestLog = await VFS.readFile('/data/logs/session-guest.log', guestOpts);
  assert.equal(guestLog.text, '[12:00:00] Guest boot\n');

  assert.equal(VFS.getUserLogsRoot(bobOpts), '/data/bob/logs');
  const bobEntries = await VFS.listAll(bobOpts);
  const bobLogsDir = bobEntries.find((e) => e.path === '/data/bob/logs');
  assert.ok(bobLogsDir, 'signed-in user /data/bob/logs must be seeded');
  assert.equal(bobLogsDir.defaultLocked, true);

  const canary = '[12:05:00] Secret bob log entry\n';
  await VFS.putFile('/data/bob/logs/session-bob.log', canary, 'text/plain; charset=utf-8', bobOpts);
  const rawStored = await storage.get('/data/bob/logs/session-bob.log');
  assert.equal(rawStored.encrypted, true);
  assert.ok(!JSON.stringify(rawStored).includes('Secret bob log entry'), 'signed-in .log must be encrypted at rest');

  const bobRead = await VFS.readFile('/data/bob/logs/session-bob.log', bobOpts);
  assert.equal(bobRead.text, canary);

  VFS.resetConfig();
});
