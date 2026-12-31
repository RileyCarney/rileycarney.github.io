'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const Catalog = require('../system/design-style-catalog.js');
const RCVaultCore = require('../system/crypto/vault-core.js');
const Drives = require('../system/encrypted-drives.js');

const APPS_DIR = path.resolve(__dirname, '..');

const FAST_ARGON2 = {
  m: RCVaultCore.MIN_ARGON2_MEMORY,
  t: RCVaultCore.MIN_ARGON2_TIME,
  p: RCVaultCore.MIN_ARGON2_PARALLELISM,
  v: 19
};

function makeMemoryDriveStorage() {
  const drives = new Map();
  const files = new Map();
  return {
    _drives: drives,
    _files: files,
    async getDrive(id) { return drives.get(id) ? JSON.parse(JSON.stringify(drives.get(id))) : null; },
    async getAllDrives() { return Array.from(drives.values()).map((d) => JSON.parse(JSON.stringify(d))); },
    async putDrive(rec) { drives.set(rec.id, JSON.parse(JSON.stringify(rec))); },
    async deleteDrive(id) {
      drives.delete(id);
      for (const [k, v] of files.entries()) {
        if (v.driveId === id) files.delete(k);
      }
    },
    async getFile(id) { return files.get(id) ? JSON.parse(JSON.stringify(files.get(id))) : null; },
    async listFilesByDrive(driveId) {
      return Array.from(files.values())
        .filter((f) => f.driveId === driveId)
        .map((f) => JSON.parse(JSON.stringify(f)));
    },
    async putFile(rec) { files.set(rec.id, JSON.parse(JSON.stringify(rec))); },
    async deleteFile(id) { files.delete(id); }
  };
}

test('design-style-catalog parses all 4 design apps with valid hex palettes and unique keys', () => {
  const counts = {};
  const all = [];

  for (const src of Catalog.DESIGN_STYLE_SOURCES) {
    const filePath = path.join(APPS_DIR, src.id, 'app.js');
    const text = fs.readFileSync(filePath, 'utf8');
    const parsed = Catalog.parseDesignCatalog(src.id, text);
    counts[src.id] = parsed.length;
    for (const entry of parsed) {
      assert.equal(entry.source, src.id);
      assert.ok(entry.name && entry.key);
      for (const [k, v] of Object.entries(entry.palette)) {
        assert.match(v, /^#[0-9a-f]{6}$/i, `${src.id}/${entry.name} ${k} invalid hex: ${v}`);
      }
      all.push(entry);
    }
  }

  assert.equal(counts['website-design'], 100);
  assert.equal(counts['dashboard-design'], 100);
  assert.ok(counts['general-design'] >= 90, 'Expected >=90 general-design styles, got ' + counts['general-design']);
  assert.equal(counts['icon-design'], 200);

  const deduped = Catalog.dedupeCatalogKeys(all);
  const keySet = new Set(deduped.map((e) => e.key));
  assert.equal(keySet.size, deduped.length, 'Expected all deduped keys to be unique');

  // Source-prefixed lookup works across all 4 apps
  assert.equal(Catalog.findCatalogMatches(deduped, 'dashboard-design:041')[0].source, 'dashboard-design');
  assert.equal(Catalog.findCatalogMatches(deduped, 'icon-design:Swiss Grid Flat')[0].source, 'icon-design');
  assert.equal(Catalog.findCatalogMatches(deduped, 'general-design:Bauhaus')[0].source, 'general-design');
  assert.equal(Catalog.findCatalogMatches(deduped, 'website-design:001')[0].source, 'website-design');
  assert.equal(Catalog.findCatalogMatches(deduped, 'icon:001')[0].source, 'icon-design');
});

test('encrypted-drives creates Vault v4 drives, encrypts files, enforces lock/unlock, blocks guests, and rejects traversal', async () => {
  const storage = makeMemoryDriveStorage();
  const guestSession = { getCurrentUser: () => null };
  const userSession = { getCurrentUser: () => ({ id: 'u1', username: 'alice' }) };
  const passphrase = 'correct-horse-battery';

  // Guests cannot create, list, unlock, or modify encrypted drives
  Drives.resetConfig();
  Drives.configure({ storage, session: guestSession });
  assert.deepEqual(await Drives.listDrives(), []);
  await assert.rejects(
    () => Drives.createDrive({ name: 'GuestAttempt', passphrase, argon2: FAST_ARGON2 }),
    (e) => e && e.code === 'AUTH_REQUIRED'
  );

  // Switch to signed-in user for normal encrypted drive operations
  Drives.configure({ storage, session: userSession });
  const drv = await Drives.createDrive({ name: 'Secrets', passphrase, argon2: FAST_ARGON2 });
  assert.equal(drv.name, 'Secrets');
  assert.equal(drv.unlocked, true);

  // Guest session cannot access or modify an existing drive even if previously created
  Drives.configure({ storage, session: guestSession });
  assert.deepEqual(await Drives.listDrives(), []);
  await assert.rejects(() => Drives.unlockDrive(drv.id, passphrase), (e) => e && e.code === 'AUTH_REQUIRED');
  await assert.rejects(() => Drives.listFiles(drv.id), (e) => e && e.code === 'AUTH_REQUIRED');
  await assert.rejects(() => Drives.readFile(drv.id, 'notes/private.txt'), (e) => e && e.code === 'AUTH_REQUIRED');
  await assert.rejects(() => Drives.putFile(drv.id, 'notes/guest.txt', 'nope'), (e) => e && e.code === 'AUTH_REQUIRED');
  await assert.rejects(() => Drives.createFolder(drv.id, 'guest'), (e) => e && e.code === 'AUTH_REQUIRED');
  await assert.rejects(() => Drives.deleteFile(drv.id, 'notes/private.txt'), (e) => e && e.code === 'AUTH_REQUIRED');
  await assert.rejects(() => Drives.deleteDrive(drv.id), (e) => e && e.code === 'AUTH_REQUIRED');
  Drives.configure({ storage, session: userSession });

  // Raw stored drive must never contain plaintext passphrase
  const rawDriveJson = JSON.stringify(storage._drives.get(drv.id));
  assert.equal(rawDriveJson.includes(passphrase), false);

  // listDrives never exposes vault record
  const listed = await Drives.listDrives();
  assert.equal(listed.length, 1);
  assert.equal(Object.prototype.hasOwnProperty.call(listed[0], 'vault'), false);

  // Store a text file in a nested folder
  const secretText = 'SUPER_SECRET_NOTE_12345';
  await Drives.putFile(drv.id, 'notes/private.txt', secretText, 'text/plain');

  // Raw stored file envelope must NOT contain plaintext content
  const rawFileJson = JSON.stringify(Array.from(storage._files.values())[0]);
  assert.equal(rawFileJson.includes(secretText), false);

  // Store a binary file
  const bin = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 255]);
  await Drives.putFile(drv.id, 'img/sample.png', bin, 'image/png');

  // Path traversal rejected
  await assert.rejects(() => Drives.putFile(drv.id, '../escape.txt', 'x'), (e) => e && e.code === 'INVALID_PARAMS');
  await assert.rejects(() => Drives.createFolder(drv.id, 'a/../../b'), (e) => e && e.code === 'INVALID_PARAMS');

  // Decrypt text & binary while unlocked
  const readTxt = await Drives.readFile(drv.id, 'notes/private.txt');
  assert.equal(readTxt.text, secretText);
  const readBin = await Drives.readFile(drv.id, 'img/sample.png');
  assert.deepEqual(Array.from(readBin.bytes), Array.from(bin));

  // Lock blocks access
  Drives.lockDrive(drv.id);
  assert.equal(Drives.isUnlocked(drv.id), false);
  await assert.rejects(() => Drives.listFiles(drv.id), (e) => e && e.code === 'VAULT_LOCKED');
  await assert.rejects(() => Drives.readFile(drv.id, 'notes/private.txt'), (e) => e && e.code === 'VAULT_LOCKED');
  await assert.rejects(() => Drives.putFile(drv.id, 'x.txt', 'y'), (e) => e && e.code === 'VAULT_LOCKED');

  // Wrong passphrase fails to unlock
  await assert.rejects(() => Drives.unlockDrive(drv.id, 'wrong-passphrase'));
  assert.equal(Drives.isUnlocked(drv.id), false);

  // Correct passphrase unlocks and decrypts
  await Drives.unlockDrive(drv.id, passphrase);
  assert.equal(Drives.isUnlocked(drv.id), true);
  const afterUnlock = await Drives.readFile(drv.id, 'notes/private.txt');
  assert.equal(afterUnlock.text, secretText);

  // Delete single file & delete whole drive
  await Drives.deleteFile(drv.id, 'notes/private.txt');
  const remaining = await Drives.listFiles(drv.id);
  assert.equal(remaining.length, 1);
  assert.equal(remaining[0].path, 'img/sample.png');

  await Drives.deleteDrive(drv.id);
  assert.equal((await Drives.listDrives()).length, 0);
  assert.equal(storage._files.size, 0);

  Drives.resetConfig();
});

test('createAppIconSvg covers all 19 apps plus system slugs without falling back to default', () => {
  const { getActualAppSlugs } = require('../system/ai/build-specs.js');
  const appsJs = fs.readFileSync(path.join(APPS_DIR, 'apps.js'), 'utf8');
  const start = appsJs.indexOf('function createAppIconSvg(slug, size)');
  const end = appsJs.indexOf('function computeMobileGridMetrics(', start);
  assert.ok(start !== -1 && end !== -1, 'Could not locate createAppIconSvg in apps.js');
  const body = appsJs.slice(start, end);

  const required = getActualAppSlugs().concat([
    'files', 'manager', 'marketplace', 'mobile',
    'shell', 'linux-shell', 'statistics', 'messaging', 'apps', 'ai'
  ]);
  const missing = required.filter((slug) => !body.includes(`case '${slug}':`));
  assert.deepEqual(missing, [], 'Missing explicit icon cases for: ' + missing.join(', '));
});

test('mobile styles render tiled logo background matched to selected mobile style', () => {
  const appsCss = fs.readFileSync(path.join(APPS_DIR, 'apps.css'), 'utf8');
  const bgCss = fs.readFileSync(path.join(APPS_DIR, 'bg.css'), 'utf8');
  const appsJs = fs.readFileSync(path.join(APPS_DIR, 'apps.js'), 'utf8');

  const mobileBaseMatch = appsCss.match(/(?:^|\n)\[data-mobile-style\]\s*\{([^}]*)\}/);
  assert.ok(mobileBaseMatch, 'Expected [data-mobile-style] rule in apps.css');
  assert.doesNotMatch(mobileBaseMatch[1], /isolation:\s*isolate/, '[data-mobile-style] must not trap mobile app overlays in an isolated stacking context');

  const phoneSimIsolationMatch = appsCss.match(/\.phone-sim-screen\[data-mobile-style\]\s*\{([^}]*)\}/);
  assert.ok(phoneSimIsolationMatch, 'Expected .phone-sim-screen[data-mobile-style] rule in apps.css');
  assert.match(phoneSimIsolationMatch[1], /isolation:\s*isolate/);

  const mobileScreenBeforeMatch = appsCss.match(/#mobile-app-screen\[data-mobile-style\]::before\s*\{([^}]*)\}/);
  assert.ok(mobileScreenBeforeMatch, 'Expected #mobile-app-screen[data-mobile-style]::before rule in apps.css');
  assert.match(mobileScreenBeforeMatch[1], /z-index:\s*0/);

  const mobileBeforeMatch = appsCss.match(/(?:^|\n)\[data-mobile-style\]::before\s*\{([^}]*)\}/);
  assert.ok(mobileBeforeMatch, 'Expected [data-mobile-style]::before rule in apps.css');
  const beforeBody = mobileBeforeMatch[1];
  assert.match(beforeBody, /url\(['"]?\.\.\/assets\/logo-pixel-art\.png['"]?\)/);
  assert.match(beforeBody, /filter:\s*var\(--d-bg-filter,\s*none\)/);
  assert.match(beforeBody, /mix-blend-mode:\s*var\(--d-bg-blend,\s*normal\)/);
  assert.match(beforeBody, /opacity:\s*var\(--d-bg-opacity,\s*0\.42\)/);

  for (const styleKey of ['classic', 'blueprint', 'minimalism', 'editorial', 'custom']) {
    const re = new RegExp(`\\[data-mobile-style="${styleKey}"\\]\\s*\\{([^}]*)\\}`);
    const match = appsCss.match(re);
    assert.ok(match, `Expected [data-mobile-style="${styleKey}"] block in apps.css`);
    assert.match(match[1], /--d-bg-filter:/, `${styleKey} missing --d-bg-filter`);
    assert.match(match[1], /--d-bg-blend:/, `${styleKey} missing --d-bg-blend`);
    assert.match(match[1], /--d-bg-opacity:/, `${styleKey} missing --d-bg-opacity`);
  }

  assert.match(
    bgCss,
    /body\.is-custom-bg\s+#mobile-app-screen\[data-mobile-style\]::before\s*\{[^}]*display:\s*none/,
    'Expected bg.css to hide mobile logo pseudo-element when custom bg is active'
  );

  assert.match(
    appsJs,
    /function applyMobileStyleToElement[\s\S]*?syncBackgroundImageColors\(merged,\s*nextStyle,\s*elStyle\);/,
    'Expected applyMobileStyleToElement to call syncBackgroundImageColors(merged, nextStyle, elStyle)'
  );
});
