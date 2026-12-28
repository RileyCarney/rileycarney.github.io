'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const RCProtectedApps = require('../system/auth/protected-apps.js');
const RCIAM = require('../system/auth/iam.js');

function makeMemoryStorage() {
  const map = new Map();
  return {
    get length() { return map.size; },
    key(i) { return Array.from(map.keys())[i] || null; },
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(String(k), String(v)); },
    removeItem(k) { map.delete(k); },
    clear() { map.clear(); }
  };
}

test('IAM registry key is excluded from managed user encryption keys', () => {
  assert.equal(RCProtectedApps.IAM_REGISTRY_KEY, 'carnsi_iam_v1');
  assert.equal(RCProtectedApps.isManagedStorageKey('carnsi_iam_v1'), false);
});

test('createOrg validates names, rejects duplicates, and grants creator administrator role', () => {
  const rawStorage = makeMemoryStorage();
  assert.throws(() => RCIAM.createOrg('a', 'alice', { rawStorage }), /2-48/);
  assert.throws(() => RCIAM.createOrg('Valid Org', '', { rawStorage }), /required/);

  const org = RCIAM.createOrg('Acme Corp', 'Alice', { rawStorage, defaultRole: 'member' });
  assert.equal(org.name, 'Acme Corp');
  assert.equal(org.defaultRole, 'member');
  assert.equal(org.members.alice.role, 'administrator');
  assert.deepEqual(org.members.alice.permissions, RCIAM.ROLE_DEFAULTS.administrator);

  assert.throws(() => RCIAM.createOrg('acme corp', 'bob', { rawStorage }), /already exists/);
  assert.equal(RCIAM.listOrgs({ rawStorage }).length, 1);
});

test('role presets and admin per-user permission toggling work properly', () => {
  const rawStorage = makeMemoryStorage();
  const org = RCIAM.createOrg('Team', 'alice', { rawStorage });

  const bob = RCIAM.addMember(org.id, 'alice', 'bob', 'member', { rawStorage });
  assert.equal(bob.role, 'member');
  assert.equal(bob.permissions.accessProtectedApps, true);
  assert.equal(bob.permissions.installApps, false);
  assert.equal(bob.permissions.manageOrg, false);

  const carol = RCIAM.addMember(org.id, 'alice', 'carol', 'guest', { rawStorage });
  assert.equal(carol.role, 'guest');
  assert.deepEqual(carol.permissions, RCIAM.ROLE_DEFAULTS.guest);

  const updated = RCIAM.updateMemberPermissions(
    org.id,
    'alice',
    'bob',
    { installApps: true, manageSettings: false },
    { rawStorage }
  );
  assert.equal(updated.permissions.installApps, true);
  assert.equal(updated.permissions.manageSettings, false);

  const demoted = RCIAM.updateMemberRole(org.id, 'alice', 'bob', 'guest', { rawStorage });
  assert.equal(demoted.role, 'guest');
  assert.deepEqual(demoted.permissions, RCIAM.ROLE_DEFAULTS.guest);
});

test('non-admins cannot manage members, roles, permissions, org settings, device lock, or delete org', () => {
  const rawStorage = makeMemoryStorage();
  const org = RCIAM.createOrg('Restricted Org', 'alice', { rawStorage });
  RCIAM.addMember(org.id, 'alice', 'bob', 'member', { rawStorage });
  RCIAM.addMember(org.id, 'alice', 'carol', 'guest', { rawStorage });

  assert.throws(() => RCIAM.addMember(org.id, 'bob', 'dave', 'member', { rawStorage }), /administrators/);
  assert.throws(() => RCIAM.updateMemberRole(org.id, 'bob', 'carol', 'administrator', { rawStorage }), /administrators/);
  assert.throws(() => RCIAM.updateMemberPermissions(org.id, 'bob', 'carol', { manageOrg: true }, { rawStorage }), /administrators/);
  assert.throws(() => RCIAM.removeMember(org.id, 'bob', 'carol', { rawStorage }), /administrators/);
  assert.throws(() => RCIAM.updateOrgSettings(org.id, 'bob', { defaultRole: 'guest' }, { rawStorage }), /administrators/);
  assert.throws(() => RCIAM.lockDeviceToOrg(org.id, 'bob', { rawStorage }), /administrators/);
  assert.throws(() => RCIAM.deleteOrg(org.id, 'bob', { rawStorage }), /administrators/);
});

test('last-admin protection prevents demoting, revoking manageOrg, or removing the sole administrator', () => {
  const rawStorage = makeMemoryStorage();
  const org = RCIAM.createOrg('Solo Admin', 'alice', { rawStorage });

  assert.throws(() => RCIAM.updateMemberRole(org.id, 'alice', 'alice', 'member', { rawStorage }), /last administrator/);
  assert.throws(() => RCIAM.updateMemberPermissions(org.id, 'alice', 'alice', { manageOrg: false }, { rawStorage }), /last administrator/);
  assert.throws(() => RCIAM.removeMember(org.id, 'alice', 'alice', { rawStorage }), /last administrator/);

  RCIAM.addMember(org.id, 'alice', 'bob', 'administrator', { rawStorage });
  const demoted = RCIAM.updateMemberRole(org.id, 'alice', 'alice', 'member', { rawStorage });
  assert.equal(demoted.role, 'member');
});

test('joinOrg assigns defaultRole and never self-promotes to administrator', () => {
  const rawStorage = makeMemoryStorage();
  const memberOrg = RCIAM.createOrg('Open Org', 'alice', { rawStorage, defaultRole: 'member' });
  const joinedMember = RCIAM.joinOrg(memberOrg.id, 'bob', { rawStorage, requestedRole: 'administrator' });
  assert.equal(joinedMember.role, 'member');

  const guestOrg = RCIAM.createOrg('Guest Org', 'alice', { rawStorage, defaultRole: 'guest' });
  const joinedGuest = RCIAM.joinOrg(guestOrg.id, 'carol', { rawStorage, requestedRole: 'member' });
  assert.equal(joinedGuest.role, 'guest');
});

test('canUserAccessApp enforces accessProtectedApps and installApps permissions', () => {
  const rawStorage = makeMemoryStorage();
  const org = RCIAM.createOrg('App Policy Org', 'alice', { rawStorage });
  RCIAM.addMember(org.id, 'alice', 'bob', 'member', { rawStorage });
  RCIAM.addMember(org.id, 'alice', 'carol', 'guest', { rawStorage });

  assert.equal(RCIAM.canUserAccessApp('alice', 'marketplace', { rawStorage }).allowed, true);
  assert.equal(RCIAM.canUserAccessApp('bob', 'marketplace', { rawStorage }).allowed, false);
  assert.equal(RCIAM.canUserAccessApp('bob', 'calendar', { rawStorage }).allowed, true);
  assert.equal(RCIAM.canUserAccessApp('carol', 'calendar', { rawStorage }).allowed, false);
  assert.equal(RCIAM.canUserAccessApp('carol', 'pinball', { rawStorage }).allowed, true);
  assert.equal(RCIAM.canUserAccessApp('outsider', 'calendar', { rawStorage }).allowed, true);
});

test('device org lock restricts org creation, deletion, leaving, login, and sole-admin removal', async () => {
  const rawStorage = makeMemoryStorage();
  const org = RCIAM.createOrg('Locked Org', 'alice', { rawStorage });
  RCIAM.addMember(org.id, 'alice', 'bob', 'member', { rawStorage });

  assert.equal(RCIAM.isDeviceLocked({ rawStorage }), false);
  const lock = RCIAM.lockDeviceToOrg(org.id, 'alice', { rawStorage });
  assert.equal(lock.orgId, org.id);
  assert.equal(RCIAM.isDeviceLocked({ rawStorage }), true);
  assert.equal('unlockDevice' in RCIAM, false);

  assert.throws(() => RCIAM.createOrg('Other Org', 'alice', { rawStorage }), /locked/);
  assert.throws(() => RCIAM.deleteOrg(org.id, 'alice', { rawStorage }), /locked/);
  assert.throws(() => RCIAM.removeMember(org.id, 'bob', 'bob', { rawStorage }), /locked/);

  const outsiderCtx = RCIAM.getEffectiveContext('mallory', { rawStorage });
  assert.equal(outsiderCtx.allowedOnDevice, false);
  assert.equal(RCIAM.canUserAccessApp('mallory', 'pinball', { rawStorage }).allowed, false);

  assert.equal(RCIAM.canRemoveProfile('alice', { rawStorage }).allowed, false);
  assert.equal(RCIAM.canRemoveProfile('bob', { rawStorage }).allowed, true);

  // Verify RCSession.login rejects non-members while device is locked.
  const prevRCIAM = globalThis.RCIAM;
  globalThis.RCIAM = RCIAM;
  try {
    const RCSession = require('../system/auth/session.js');
    await assert.rejects(
      () => RCSession.login('mallory', 'password123', { rawStorage }),
      /locked to organization/
    );
  } finally {
    globalThis.RCIAM = prevRCIAM;
  }
});

test('resetInstance requires exact confirmation phrase and wipes storage and device lock', async () => {
  const rawStorage = makeMemoryStorage();
  const sessionStorage = makeMemoryStorage();
  rawStorage.setItem('extra_key', 'value');
  sessionStorage.setItem('temp_key', 'temp');

  RCIAM.createOrg('Locked Org', 'alice', { rawStorage, lockDevice: true });
  assert.equal(RCIAM.isDeviceLocked({ rawStorage }), true);

  await assert.rejects(
    () => RCIAM.resetInstance({ confirmation: 'wrong', rawStorage, sessionStorage, skipReload: true }),
    /RESET CARN\.SI/
  );
  assert.equal(RCIAM.isDeviceLocked({ rawStorage }), true);

  const res = await RCIAM.resetInstance({
    confirmation: RCIAM.RESET_CONFIRM_PHRASE,
    rawStorage,
    sessionStorage,
    skipReload: true
  });
  assert.equal(res.reset, true);
  assert.equal(rawStorage.length, 0);
  assert.equal(sessionStorage.length, 0);
  assert.equal(RCIAM.isDeviceLocked({ rawStorage }), false);
});

test('per-app IAM policies override defaults, reject non-admins, and respect device lock', () => {
  const rawStorage = makeMemoryStorage();
  const org = RCIAM.createOrg('App Overrides Org', 'alice', { rawStorage });
  RCIAM.addMember(org.id, 'alice', 'bob', 'member', { rawStorage });
  RCIAM.addMember(org.id, 'alice', 'carol', 'guest', { rawStorage });

  // Defaults before overrides
  assert.deepEqual(RCIAM.getAppPolicy(org.id, 'pinball', { rawStorage }), {});
  assert.deepEqual(RCIAM.getMemberAppAccess(org.id, 'bob', 'pinball', { rawStorage }), {
    override: null,
    defaultAllowed: true,
    effectiveAllowed: true
  });
  assert.deepEqual(RCIAM.getMemberAppAccess(org.id, 'carol', 'calendar', { rawStorage }), {
    override: null,
    defaultAllowed: false,
    effectiveAllowed: false
  });

  // Deny standard app for member
  RCIAM.setMemberAppAccess(org.id, 'alice', 'bob', 'Pinball', 'deny', { rawStorage });
  assert.deepEqual(RCIAM.getAppPolicy(org.id, 'pinball', { rawStorage }), { bob: 'deny' });
  assert.deepEqual(RCIAM.getMemberAppAccess(org.id, 'bob', 'pinball', { rawStorage }), {
    override: 'deny',
    defaultAllowed: true,
    effectiveAllowed: false
  });
  assert.equal(RCIAM.canUserAccessApp('bob', 'pinball', { rawStorage }).allowed, false);

  // Allow protected app for guest
  RCIAM.setMemberAppAccess(org.id, 'alice', 'carol', 'calendar', 'allow', { rawStorage });
  assert.deepEqual(RCIAM.getMemberAppAccess(org.id, 'carol', 'calendar', { rawStorage }), {
    override: 'allow',
    defaultAllowed: false,
    effectiveAllowed: true
  });
  assert.equal(RCIAM.canUserAccessApp('carol', 'calendar', { rawStorage }).allowed, true);

  // Non-admin cannot set policies; invalid mode rejected
  assert.throws(
    () => RCIAM.setMemberAppAccess(org.id, 'bob', 'carol', 'pinball', 'deny', { rawStorage }),
    /administrators/
  );
  assert.throws(
    () => RCIAM.setMemberAppAccess(org.id, 'alice', 'bob', 'pinball', 'maybe', { rawStorage }),
    /Invalid access mode/
  );

  // Resetting to default removes override and cleans empty slug map
  RCIAM.setMemberAppAccess(org.id, 'alice', 'bob', 'pinball', 'default', { rawStorage });
  assert.deepEqual(RCIAM.getAppPolicy(org.id, 'pinball', { rawStorage }), {});
  assert.equal(RCIAM.canUserAccessApp('bob', 'pinball', { rawStorage }).allowed, true);

  // Device lock still blocks outsiders even when appPolicies exist
  RCIAM.lockDeviceToOrg(org.id, 'alice', { rawStorage });
  assert.equal(RCIAM.canUserAccessApp('mallory', 'calendar', { rawStorage }).allowed, false);
});

test('appPolicies are cleaned up when a member is removed or pruned', () => {
  const rawStorage = makeMemoryStorage();
  const org = RCIAM.createOrg('Cleanup Org', 'alice', { rawStorage });
  RCIAM.addMember(org.id, 'alice', 'bob', 'member', { rawStorage });
  RCIAM.addMember(org.id, 'alice', 'carol', 'guest', { rawStorage });

  RCIAM.setMemberAppAccess(org.id, 'alice', 'bob', 'pinball', 'deny', { rawStorage });
  RCIAM.setMemberAppAccess(org.id, 'alice', 'carol', 'calendar', 'allow', { rawStorage });

  RCIAM.removeMember(org.id, 'alice', 'bob', { rawStorage });
  assert.deepEqual(RCIAM.getAppPolicy(org.id, 'pinball', { rawStorage }), {});
  assert.deepEqual(RCIAM.getAppPolicy(org.id, 'calendar', { rawStorage }), { carol: 'allow' });

  RCIAM.pruneRemovedUser('carol', { rawStorage });
  assert.deepEqual(RCIAM.getAppPolicy(org.id, 'calendar', { rawStorage }), {});
  assert.deepEqual(RCIAM.getOrg(org.id, { rawStorage }).appPolicies, {});
});

function makeFakeProfile(username, userId) {
  return {
    userId,
    username,
    username_lc: username.toLowerCase(),
    createdAt: '2026-01-01T00:00:00.000Z',
    lastExportAt: null,
    migrated_v1: true,
    vault: {
      version: 4,
      kdf: 'Argon2id',
      kem: 'ML-KEM-768',
      kdf_labels: 'rc-vault/v4',
      hkdf_hash: 'SHA-256',
      argon2: { m: 131072, t: 3, p: 1, v: 19 },
      salt_len: 32,
      scheme: 'ML-KEM-768+Argon2id+HKDF-SHA256+AES-256-GCM',
      salt: '00'.repeat(32),
      ek: '01'.repeat(16),
      wrapped_dk: '02'.repeat(16)
    },
    backoff: { fails: 0, unlockAt: 0 }
  };
}

test('exportOrgBundle, inspectOrgBundle, and importOrgBundle transfer a locked org end-to-end', async () => {
  const sourceStorage = makeMemoryStorage();
  const targetStorage = makeMemoryStorage();

  const aliceId = '0123456789abcdef';
  const bobId = 'fedcba9876543210';
  const carolId = '1111222233334444';

  sourceStorage.setItem(RCProtectedApps.PROFILE_REGISTRY_KEY, JSON.stringify({
    version: 1,
    profiles: {
      alice: makeFakeProfile('Alice', aliceId),
      bob: makeFakeProfile('Bob', bobId),
      carol: makeFakeProfile('Carol', carolId)
    }
  }));

  const org = RCIAM.createOrg('Field Ops', 'Alice', { rawStorage: sourceStorage, defaultRole: 'guest' });
  RCIAM.addMember(org.id, 'Alice', 'Bob', 'member', { rawStorage: sourceStorage });
  RCIAM.addMember(org.id, 'Alice', 'Carol', 'guest', { rawStorage: sourceStorage });
  RCIAM.setMemberAppAccess(org.id, 'Alice', 'Bob', 'pinball', 'deny', { rawStorage: sourceStorage });
  RCIAM.setMemberAppAccess(org.id, 'Alice', 'Carol', 'calendar', 'allow', { rawStorage: sourceStorage });

  // Non-admin cannot export; export must include at least one admin
  await assert.rejects(
    () => RCIAM.exportOrgBundle({ orgId: org.id, actorUsername: 'Bob', usernames: ['Alice', 'Bob'], opts: { rawStorage: sourceStorage } }),
    /administrators/
  );
  await assert.rejects(
    () => RCIAM.exportOrgBundle({ orgId: org.id, actorUsername: 'Alice', usernames: ['Bob'], opts: { rawStorage: sourceStorage } }),
    /administrator/
  );

  // Export Alice and Bob only (exclude Carol), with encrypted user data
  const exported = await RCIAM.exportOrgBundle({
    orgId: org.id,
    actorUsername: 'Alice',
    usernames: ['Alice', 'Bob'],
    includeData: true,
    collectUserDataFn: async (uid) => ({
      localStorage: { ['enc:' + uid]: 'ciphertext-' + uid },
      indexedDB: {}
    }),
    opts: { rawStorage: sourceStorage }
  });
  assert.equal(exported.accountCount, 2);
  assert.equal(exported.policyCount, 1);
  assert.match(exported.filename, /\.carnsi-org$/);
  assert.ok(exported.bundle.payload.org.members.alice);
  assert.ok(exported.bundle.payload.org.members.bob);
  assert.equal(exported.bundle.payload.org.members.carol, undefined);

  // Inspect summary and reject tampered bundles
  const summary = RCIAM.inspectOrgBundle(exported.text);
  assert.equal(summary.orgName, 'Field Ops');
  assert.equal(summary.lockDevice, true);
  assert.equal(summary.accounts.length, 2);
  assert.equal(summary.policyCount, 1);

  const tampered = JSON.parse(exported.text);
  tampered.payload.org.name = 'Evil Corp';
  assert.throws(() => RCIAM.inspectOrgBundle(JSON.stringify(tampered)), /integrity/i);

  // Import into fresh target device -> installs profiles, data, policies, and locks device
  const writtenData = {};
  const imported = await RCIAM.importOrgBundle({
    bundleText: exported.text,
    writeUserDataFn: async (uid, data) => {
      writtenData[uid] = data;
      return { importedKeys: Object.keys(data.localStorage).length, importedDbs: 0 };
    },
    opts: { rawStorage: targetStorage }
  });
  assert.equal(imported.importedAccounts, 2);
  assert.equal(imported.importedKeys, 2);
  assert.equal(RCIAM.isDeviceLocked({ rawStorage: targetStorage }), true);
  assert.equal(RCIAM.getDeviceLock({ rawStorage: targetStorage }).orgName, 'Field Ops');
  assert.equal(RCIAM.canUserAccessApp('Bob', 'pinball', { rawStorage: targetStorage }).allowed, false);
  assert.equal(RCIAM.canUserAccessApp('Carol', 'pinball', { rawStorage: targetStorage }).allowed, false);
  assert.equal(writtenData[bobId].localStorage['enc:' + bobId], 'ciphertext-' + bobId);

  const targetProfiles = JSON.parse(targetStorage.getItem(RCProtectedApps.PROFILE_REGISTRY_KEY)).profiles;
  assert.ok(targetProfiles.alice);
  assert.ok(targetProfiles.bob);
  assert.equal(targetProfiles.carol, undefined);

  // Cannot import again on an already-locked / org-linked device
  await assert.rejects(
    () => RCIAM.importOrgBundle({ bundleText: exported.text, opts: { rawStorage: targetStorage } }),
    /already locked/i
  );
});

test('importOrgBundle rejects unlinked devices with existing org and handles profile conflicts', async () => {
  const sourceStorage = makeMemoryStorage();
  const aliceId = 'abcdef0123456789';
  sourceStorage.setItem(RCProtectedApps.PROFILE_REGISTRY_KEY, JSON.stringify({
    version: 1,
    profiles: { alice: makeFakeProfile('Alice', aliceId) }
  }));
  const org = RCIAM.createOrg('Source Org', 'Alice', { rawStorage: sourceStorage });
  const exported = await RCIAM.exportOrgBundle({
    orgId: org.id,
    actorUsername: 'Alice',
    usernames: ['Alice'],
    opts: { rawStorage: sourceStorage }
  });

  // Device already has an org (unlocked)
  const linkedStorage = makeMemoryStorage();
  RCIAM.createOrg('Existing Org', 'Bob', { rawStorage: linkedStorage });
  await assert.rejects(
    () => RCIAM.importOrgBundle({ bundleText: exported.text, opts: { rawStorage: linkedStorage } }),
    /already linked/i
  );

  // Unlinked device with conflicting local profile
  const conflictStorage = makeMemoryStorage();
  conflictStorage.setItem(RCProtectedApps.PROFILE_REGISTRY_KEY, JSON.stringify({
    version: 1,
    profiles: { alice: makeFakeProfile('Alice', aliceId) }
  }));
  await assert.rejects(
    () => RCIAM.importOrgBundle({ bundleText: exported.text, opts: { rawStorage: conflictStorage } }),
    (err) => err.code === 'PROFILE_CONFLICT'
  );
  assert.equal(RCIAM.isDeviceLocked({ rawStorage: conflictStorage }), false);

  const replaced = await RCIAM.importOrgBundle({
    bundleText: exported.text,
    replaceExistingProfiles: true,
    opts: { rawStorage: conflictStorage }
  });
  assert.equal(replaced.importedAccounts, 1);
  assert.equal(RCIAM.isDeviceLocked({ rawStorage: conflictStorage }), true);
});
