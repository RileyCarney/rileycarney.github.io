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
    /DELETE ALL MY DATA/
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
    groupDecision: null,
    groupNames: [],
    defaultAllowed: true,
    effectiveAllowed: true
  });
  assert.deepEqual(RCIAM.getMemberAppAccess(org.id, 'carol', 'calendar', { rawStorage }), {
    override: null,
    groupDecision: null,
    groupNames: [],
    defaultAllowed: false,
    effectiveAllowed: false
  });

  // Deny standard app for member
  RCIAM.setMemberAppAccess(org.id, 'alice', 'bob', 'Pinball', 'deny', { rawStorage });
  assert.deepEqual(RCIAM.getAppPolicy(org.id, 'pinball', { rawStorage }), { bob: 'deny' });
  assert.deepEqual(RCIAM.getMemberAppAccess(org.id, 'bob', 'pinball', { rawStorage }), {
    override: 'deny',
    groupDecision: null,
    groupNames: [],
    defaultAllowed: true,
    effectiveAllowed: false
  });
  assert.equal(RCIAM.canUserAccessApp('bob', 'pinball', { rawStorage }).allowed, false);

  // Allow protected app for guest
  RCIAM.setMemberAppAccess(org.id, 'alice', 'carol', 'calendar', 'allow', { rawStorage });
  assert.deepEqual(RCIAM.getMemberAppAccess(org.id, 'carol', 'calendar', { rawStorage }), {
    override: 'allow',
    groupDecision: null,
    groupNames: [],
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
  assert.match(exported.filename, /\.org$/);
  assert.ok(exported.text.includes('#+TITLE:'));
  assert.ok(exported.text.includes('* DONE Organization Export'));
  assert.ok(exported.text.includes('* TODO Import on Target Computer'));
  assert.match(exported.text, /\[\d{4}-\d{2}-\d{2} [A-Z][a-z]{2} \d{2}:\d{2}\]/);
  assert.ok(exported.text.includes('|---'));
  assert.ok(exported.text.includes('#+NAME: carnsi-org-bundle'));
  assert.ok(exported.text.includes('#+BEGIN_SRC json'));
  assert.ok(exported.text.includes('#+END_SRC'));
  assert.ok(exported.bundle.payload.org.members.alice);
  assert.ok(exported.bundle.payload.org.members.bob);
  assert.equal(exported.bundle.payload.org.members.carol, undefined);

  // Inspect summary and reject tampered bundles
  const summary = RCIAM.inspectOrgBundle(exported.text);
  assert.equal(summary.orgName, 'Field Ops');
  assert.equal(summary.lockDevice, true);
  assert.equal(summary.accounts.length, 2);
  assert.equal(summary.policyCount, 1);

  const tamperedText = exported.text.replace('"Field Ops"', '"Evil Corp"');
  assert.throws(() => RCIAM.inspectOrgBundle(tamperedText), /integrity/i);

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

test('group policies enforce deny-wins permissions, app precedence, and member cleanup', () => {
  const rawStorage = makeMemoryStorage();
  const org = RCIAM.createOrg('Campus', 'alice', { rawStorage });
  RCIAM.addMember(org.id, 'alice', 'bob', 'guest', { rawStorage });
  RCIAM.addMember(org.id, 'alice', 'carol', 'member', { rawStorage });

  assert.throws(() => RCIAM.createGroup(org.id, 'bob', 'Hackers', { rawStorage }), /administrators/);
  const labGroup = RCIAM.createGroup(org.id, 'alice', 'Lab Users', { rawStorage });
  assert.throws(() => RCIAM.createGroup(org.id, 'alice', 'lab users', { rawStorage }), /already exists/);
  const examGroup = RCIAM.createGroup(org.id, 'alice', 'Exam Mode', { rawStorage });

  // Assign bob to Lab Users (grants accessProtectedApps + allows calendar & pinball)
  RCIAM.addGroupMember(org.id, 'alice', labGroup.id, 'bob', { rawStorage });
  RCIAM.updateGroupPermissions(org.id, 'alice', labGroup.id, { accessProtectedApps: true }, { rawStorage });
  RCIAM.setGroupAppAccess(org.id, 'alice', labGroup.id, 'calendar', 'allow', { rawStorage });
  RCIAM.setGroupAppAccess(org.id, 'alice', labGroup.id, 'pinball', 'allow', { rawStorage });

  assert.equal(RCIAM.getEffectiveContext('bob', { rawStorage }).permissions.accessProtectedApps, true);
  assert.equal(RCIAM.canUserAccessApp('bob', 'calendar', { rawStorage }).allowed, true);
  assert.equal(RCIAM.getUserGroups(org.id, 'bob', { rawStorage }).length, 1);

  // Add bob to Exam Mode which denies accessProtectedApps and pinball -> deny wins across groups
  RCIAM.addGroupMember(org.id, 'alice', examGroup.id, 'bob', { rawStorage });
  RCIAM.updateGroupPermissions(org.id, 'alice', examGroup.id, { accessProtectedApps: false }, { rawStorage });
  RCIAM.setGroupAppAccess(org.id, 'alice', examGroup.id, 'pinball', 'deny', { rawStorage });

  assert.equal(RCIAM.getEffectiveContext('bob', { rawStorage }).permissions.accessProtectedApps, false);
  const bobPinball = RCIAM.getMemberAppAccess(org.id, 'bob', 'pinball', { rawStorage });
  assert.equal(bobPinball.groupDecision, 'deny');
  assert.deepEqual(bobPinball.groupNames, ['Exam Mode']);
  assert.equal(bobPinball.effectiveAllowed, false);
  assert.match(RCIAM.canUserAccessApp('bob', 'pinball', { rawStorage }).reason, /Exam Mode/);

  // Explicit user override still beats group deny
  RCIAM.setMemberAppAccess(org.id, 'alice', 'bob', 'pinball', 'allow', { rawStorage });
  assert.equal(RCIAM.canUserAccessApp('bob', 'pinball', { rawStorage }).allowed, true);

  // Removing member cleans them out of groups
  RCIAM.removeMember(org.id, 'alice', 'bob', { rawStorage });
  const updatedGroups = RCIAM.listGroups(org.id, { rawStorage });
  updatedGroups.forEach((g) => assert.equal(g.members.includes('bob'), false));

  // Deleting group removes it cleanly
  RCIAM.deleteGroup(org.id, 'alice', examGroup.id, { rawStorage });
  assert.equal(RCIAM.listGroups(org.id, { rawStorage }).length, 1);
});

test('exportOrgBundle and importOrgBundle combine selected groups under one locked instance', async () => {
  const sourceStorage = makeMemoryStorage();
  const targetStorage = makeMemoryStorage();

  sourceStorage.setItem(RCProtectedApps.PROFILE_REGISTRY_KEY, JSON.stringify({
    version: 1,
    profiles: {
      alice: makeFakeProfile('Alice', '0011223344556677'),
      bob: makeFakeProfile('Bob', '8899aabbccddeeff'),
      carol: makeFakeProfile('Carol', '1234567890abcdef')
    }
  }));

  const org = RCIAM.createOrg('District Hub', 'Alice', { rawStorage: sourceStorage });
  RCIAM.addMember(org.id, 'Alice', 'Bob', 'member', { rawStorage: sourceStorage });
  RCIAM.addMember(org.id, 'Alice', 'Carol', 'guest', { rawStorage: sourceStorage });

  const gInclude = RCIAM.createGroup(org.id, 'Alice', 'Included Group', { rawStorage: sourceStorage });
  RCIAM.addGroupMember(org.id, 'Alice', gInclude.id, 'Bob', { rawStorage: sourceStorage });
  RCIAM.addGroupMember(org.id, 'Alice', gInclude.id, 'Carol', { rawStorage: sourceStorage });
  RCIAM.setGroupAppAccess(org.id, 'Alice', gInclude.id, 'pinball', 'deny', { rawStorage: sourceStorage });

  const gExclude = RCIAM.createGroup(org.id, 'Alice', 'Excluded Group', { rawStorage: sourceStorage });
  RCIAM.addGroupMember(org.id, 'Alice', gExclude.id, 'Bob', { rawStorage: sourceStorage });

  const exported = await RCIAM.exportOrgBundle({
    orgId: org.id,
    actorUsername: 'Alice',
    usernames: ['Alice', 'Bob'],
    groupIds: [gInclude.id],
    opts: { rawStorage: sourceStorage }
  });
  assert.equal(exported.groupCount, 1);

  const summary = RCIAM.inspectOrgBundle(exported.text);
  assert.equal(summary.groupCount, 1);
  assert.equal(summary.groups[0].name, 'Included Group');
  assert.equal(summary.groups[0].memberCount, 1); // Carol excluded from account list

  const imported = await RCIAM.importOrgBundle({
    bundleText: exported.text,
    opts: { rawStorage: targetStorage }
  });
  assert.equal(imported.importedGroups, 1);
  assert.equal(RCIAM.isDeviceLocked({ rawStorage: targetStorage }), true);
  assert.equal(RCIAM.canUserAccessApp('Bob', 'pinball', { rawStorage: targetStorage }).allowed, false);
  assert.match(RCIAM.canUserAccessApp('Bob', 'pinball', { rawStorage: targetStorage }).reason, /Included Group/);
});

test('custom roles can be added, edited, set as default, and guest can be deleted', () => {
  const rawStorage = makeMemoryStorage();
  const org = RCIAM.createOrg('School', 'alice', { rawStorage });

  // Cannot delete administrator or non-admin role once it is the last one
  assert.throws(() => RCIAM.deleteRole(org.id, 'alice', 'administrator', { rawStorage }), /Administrator role/);

  // Create a custom Student role
  const student = RCIAM.createRole(org.id, 'alice', 'Student', {
    manageOrg: false,
    manageSettings: false,
    accessProtectedApps: true,
    installApps: false,
    exportProfiles: false
  }, { rawStorage });
  assert.equal(student.name, 'student');
  assert.throws(() => RCIAM.createRole(org.id, 'alice', 'student', {}, { rawStorage }), /already exists/);

  // Delete built-in guest role
  RCIAM.addMember(org.id, 'alice', 'carol', 'guest', { rawStorage });
  RCIAM.updateOrgSettings(org.id, 'alice', { defaultRole: 'guest' }, { rawStorage });
  const delGuest = RCIAM.deleteRole(org.id, 'alice', 'guest', { rawStorage });
  assert.equal(delGuest.deleted, true);
  assert.equal(RCIAM.listRoles(org.id, { rawStorage }).some((r) => r.name === 'guest'), false);
  assert.notEqual(RCIAM.getOrg(org.id, { rawStorage }).defaultRole, 'guest');

  // Set Student as default and edit its permissions
  RCIAM.updateOrgSettings(org.id, 'alice', { defaultRole: 'student' }, { rawStorage });
  RCIAM.updateRolePermissions(org.id, 'alice', 'student', { installApps: true }, { rawStorage });
  assert.equal(RCIAM.getOrgRolePermissions(org.id, 'student', { rawStorage }).installApps, true);

  // Deleting member leaves only student -> cannot delete last non-admin role
  RCIAM.deleteRole(org.id, 'alice', 'member', { rawStorage });
  assert.throws(() => RCIAM.deleteRole(org.id, 'alice', 'student', { rawStorage }), /last non-administrator/);

  // Cannot remove manageOrg from administrator role
  assert.throws(
    () => RCIAM.updateRolePermissions(org.id, 'alice', 'administrator', { manageOrg: false }, { rawStorage }),
    /Manage Organization/
  );
});

test('exportOrgBundle withoutAdmin exports locked .org and lets new users sign up with org role permissions', async () => {
  const sourceStorage = makeMemoryStorage();
  const targetStorage = makeMemoryStorage();

  sourceStorage.setItem(RCProtectedApps.PROFILE_REGISTRY_KEY, JSON.stringify({
    version: 1,
    profiles: { alice: makeFakeProfile('Alice', '0123456789abcdef') }
  }));

  const org = RCIAM.createOrg('Kiosk Org', 'Alice', { rawStorage: sourceStorage });
  RCIAM.createRole(org.id, 'Alice', 'Kiosk User', {
    manageOrg: false,
    manageSettings: false,
    accessProtectedApps: false,
    installApps: false,
    exportProfiles: false
  }, { rawStorage: sourceStorage });
  RCIAM.deleteRole(org.id, 'Alice', 'guest', { rawStorage: sourceStorage });
  RCIAM.updateOrgSettings(org.id, 'Alice', { defaultRole: 'kiosk-user' }, { rawStorage: sourceStorage });

  // Export locked .org without admin (even if admin username was passed, it is excluded)
  const exported = await RCIAM.exportOrgBundle({
    orgId: org.id,
    actorUsername: 'Alice',
    usernames: ['Alice'],
    withoutAdmin: true,
    opts: { rawStorage: sourceStorage }
  });
  assert.equal(exported.withoutAdmin, true);
  assert.equal(exported.accountCount, 0);
  assert.match(exported.filename, /-locked-no-admin-.*\.org$/);
  assert.ok(exported.text.includes('** DONE Organization Roles'));
  assert.ok(exported.text.includes('Excluded (Self-signup locked instance)'));

  const summary = RCIAM.inspectOrgBundle(exported.text);
  assert.equal(summary.withoutAdmin, true);
  assert.equal(summary.accounts.length, 0);
  assert.equal(summary.defaultRole, 'kiosk-user');
  assert.equal(summary.defaultRoleLabel, 'Kiosk User');

  // Import onto fresh target computer -> locks device with zero admins
  const imported = await RCIAM.importOrgBundle({
    bundleText: exported.text,
    opts: { rawStorage: targetStorage }
  });
  assert.equal(imported.importedAccounts, 0);
  assert.equal(RCIAM.isDeviceLocked({ rawStorage: targetStorage }), true);

  // New user creates account / joins org -> gets Kiosk User role & exact permissions, never admin
  const joined = RCIAM.joinOrg(org.id, 'student1', { rawStorage: targetStorage, requestedRole: 'administrator' });
  assert.equal(joined.role, 'kiosk-user');
  assert.equal(joined.permissions.manageOrg, false);
  assert.equal(joined.permissions.manageSettings, false);
  assert.equal(joined.permissions.accessProtectedApps, false);
  assert.equal(joined.permissions.installApps, false);
  assert.equal(RCIAM.canUserAccessApp('student1', 'calendar', { rawStorage: targetStorage }).allowed, false);
  assert.equal(RCIAM.canUserAccessApp('student1', 'pinball', { rawStorage: targetStorage }).allowed, true);

  // Convenience API aliases exportOrg and exportLockedOrg
  const viaExportOrg = await RCIAM.exportOrg({
    orgId: org.id,
    actorUsername: 'Alice',
    usernames: ['Alice'],
    opts: { rawStorage: sourceStorage }
  });
  assert.equal(viaExportOrg.withoutAdmin, false);
  assert.equal(viaExportOrg.accountCount, 1);

  const viaExportLockedOrg = await RCIAM.exportLockedOrg({
    orgId: org.id,
    actorUsername: 'Alice',
    usernames: ['Alice'],
    opts: { rawStorage: sourceStorage }
  });
  assert.equal(viaExportLockedOrg.withoutAdmin, true);
  assert.equal(viaExportLockedOrg.accountCount, 0);
});

test('RCIAMUI collects deduplicated app slugs and dynamically filters choices as user types', () => {
  const RCIAMUI = require('../system/auth/iam-ui.js');
  const mockRoot = {
    CarnSiHubAI: {
      listApps() {
        return [
          { slug: 'music-player', title: 'Music Player' },
          { slug: 'pinball', title: 'Pinball' },
          { slug: 'custom-tool', title: 'Custom Tool' }
        ];
      }
    },
    CarnSiApiKeys: {
      DEFAULT_APP_SLUGS: ['calendar', 'pinball', 'paint']
    },
    RCProtectedApps: {
      PROTECTED_APP_SLUGS: ['calendar', 'encrypted-drives.js'],
      PUBLIC_APP_SLUGS: ['solitaire', 'virtual-files.js', 'theme-sync.js']
    }
  };
  const mockOrg = {
    appPolicies: { 'legacy-app': { alice: 'deny' } },
    groups: {
      g1: { appPolicies: { 'group-only-app': 'allow' } }
    }
  };

  const options = RCIAMUI.collectAvailableAppSlugs(mockOrg, mockRoot);
  const slugs = options.map((o) => o.slug);
  assert.equal(new Set(slugs).size, slugs.length, 'Slugs must be deduplicated');
  assert.ok(slugs.includes('music-player'));
  assert.ok(slugs.includes('pinball'));
  assert.ok(slugs.includes('custom-tool'));
  assert.ok(slugs.includes('calendar'));
  assert.ok(slugs.includes('solitaire'));
  assert.ok(slugs.includes('marketplace'));
  assert.ok(slugs.includes('files'));
  assert.ok(slugs.includes('legacy-app'));
  assert.ok(slugs.includes('group-only-app'));
  assert.equal(slugs.includes('encrypted-drives.js'), false);
  assert.equal(slugs.includes('virtual-files.js'), false);
  assert.equal(slugs.includes('theme-sync.js'), false);

  const musicOpt = options.find((o) => o.slug === 'music-player');
  assert.equal(musicOpt.title, 'Music Player');

  // Empty query returns all options
  assert.equal(RCIAMUI.filterAppSlugOptions(options, '').length, options.length);

  // Prefix filter narrows down choices dynamically
  const pMatches = RCIAMUI.filterAppSlugOptions(options, 'pi').map((o) => o.slug);
  assert.deepEqual(pMatches, ['pinball']);

  // Matches both slug and title
  const muMatches = RCIAMUI.filterAppSlugOptions(options, 'Music').map((o) => o.slug);
  assert.deepEqual(muMatches, ['music-player']);

  // Prefix on slug ranks before substring match
  const ranked = RCIAMUI.filterAppSlugOptions([
    { slug: 'my-app', title: 'Other' },
    { slug: 'app-bar', title: 'Bar' },
    { slug: 'app', title: 'Exact' }
  ], 'app').map((o) => o.slug);
  assert.deepEqual(ranked, ['app', 'app-bar', 'my-app']);

  // Unmatched query returns empty array
  assert.deepEqual(RCIAMUI.filterAppSlugOptions(options, 'zzzz-no-such-app'), []);
});

test('RCIAM per-profile app API policies control enabled state and read/write permissions', async () => {
  const rawStorage = makeMemoryStorage();
  const org = RCIAM.createOrg('API Policy Org', 'alice', { rawStorage });
  RCIAM.addMember(org.id, 'alice', 'bob', 'member', { rawStorage });

  // Defaults allow API with read & write
  const defPolicy = RCIAM.getMemberAppApiPolicy(org.id, 'bob', 'calendar', { rawStorage });
  assert.deepEqual(defPolicy, { enabled: true, read: true, write: true, isDefault: true });
  assert.equal(RCIAM.isAppApiAllowed('bob', 'calendar', { rawStorage, readOnly: true }).allowed, true);
  assert.equal(RCIAM.isAppApiAllowed('bob', 'calendar', { rawStorage, readOnly: false }).allowed, true);

  // Non-admin cannot change app API policies
  assert.throws(() => {
    RCIAM.setMemberAppApiPolicy(org.id, 'bob', 'bob', 'calendar', { enabled: false }, { rawStorage });
  });

  // Admin restricts bob's calendar API to read-only
  const ro = RCIAM.setMemberAppApiPolicy(org.id, 'alice', 'bob', 'calendar', { enabled: true, read: true, write: false }, { rawStorage });
  assert.equal(ro.enabled, true);
  assert.equal(ro.read, true);
  assert.equal(ro.write, false);
  assert.equal(ro.isDefault, false);
  assert.equal(RCIAM.isAppApiAllowed('bob', 'calendar', { rawStorage, readOnly: true }).allowed, true);
  assert.equal(RCIAM.isAppApiAllowed('bob', 'calendar', { rawStorage, readOnly: false }).allowed, false);
  // Alice is unaffected
  assert.equal(RCIAM.isAppApiAllowed('alice', 'calendar', { rawStorage, readOnly: false }).allowed, true);

  // Admin disables bob's pinball API completely
  RCIAM.setMemberAppApiPolicy(org.id, 'alice', 'bob', 'pinball', { enabled: false }, { rawStorage });
  assert.equal(RCIAM.isAppApiAllowed('bob', 'pinball', { rawStorage, readOnly: true }).allowed, false);
  assert.equal(RCIAM.isAppApiAllowed('bob', 'pinball', { rawStorage, readOnly: false }).allowed, false);

  // Restoring defaults prunes the override cleanly
  const restored = RCIAM.setMemberAppApiPolicy(org.id, 'alice', 'bob', 'calendar', { enabled: true, read: true, write: true }, { rawStorage });
  assert.equal(restored.isDefault, true);
  assert.deepEqual(RCIAM.getAppApiPolicy(org.id, 'calendar', { rawStorage }), {});

  // Removing member cleans up their API policy overrides
  RCIAM.removeMember(org.id, 'alice', 'bob', { rawStorage });
  assert.deepEqual(RCIAM.getAppApiPolicy(org.id, 'pinball', { rawStorage }), {});
});

test('RCIAMUI opens Device Organization Lock from an admin icon button modal instead of an inline card', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const src = fs.readFileSync(path.join(__dirname, '..', 'system', 'auth', 'iam-ui.js'), 'utf8');

  assert.equal(/\.innerHTML\b/.test(src), false, 'iam-ui.js must never use innerHTML');
  assert.match(src, /function createDeviceOrgLockIconSvg\(/);
  assert.match(src, /function renderDeviceOrgLockCard\(/);
  assert.match(src, /function openDeviceOrgLockModal\(/);
  assert.match(src, /renderDeviceOrgLockCard\(cardMount, iam, org, user, setModalStatus, refreshAll, close\);/);
  assert.match(src, /renderDeviceOrgLockCard\(cardMount, iam, latestOrg, user, setModalStatus, refreshAll, close\);/);
  assert.match(src, /cancelLockBtn\.addEventListener\('click', function \(\) \{\s*if \(typeof onCancel === 'function'\) \{\s*onCancel\(\);\s*return;\s*\}/);
  assert.match(src, /deviceLockIconBtn\.title = 'Device Organization Lock'/);
  assert.match(src, /deviceLockIconBtn\.appendChild\(createDeviceOrgLockIconSvg\(\)\)/);
  assert.match(src, /adminActions\.appendChild\(deviceLockIconBtn\)/);
  assert.doesNotMatch(src, /settings-iam-subtitle',\s*'Device Organization Lock'/);
});

test('RCIAMUI opens Default role for new accounts/joins from a pixel icon button left of Members & Permissions', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const src = fs.readFileSync(path.join(__dirname, '..', 'system', 'auth', 'iam-ui.js'), 'utf8');

  assert.equal(/\.innerHTML\b/.test(src), false, 'iam-ui.js must never use innerHTML');
  assert.match(src, /function createDefaultRoleIconSvg\(/);
  assert.match(src, /function renderDefaultRoleCard\(/);
  assert.match(src, /function openDefaultRoleModal\(/);
  assert.match(src, /defaultRoleIconBtn\.title = 'Default role for new accounts\/joins'/);
  assert.match(src, /defaultRoleIconBtn\.appendChild\(createDefaultRoleIconSvg\(\)\)/);

  const defaultRolePos = src.indexOf('adminActions.appendChild(defaultRoleIconBtn);');
  const membersPos = src.indexOf('adminActions.appendChild(membersIconBtn);');
  assert.ok(defaultRolePos > 0 && membersPos > defaultRolePos,
    'defaultRoleIconBtn must be left of membersIconBtn');
  assert.doesNotMatch(src, /headerRight\.appendChild\(badge\)/,
    'Device lock status badge should be removed from panel headerRight');
  assert.match(src, /function createDeviceOrgUnlockedIconSvg\(/);
  assert.match(src, /createDeviceOrgLockIconSvg: createDeviceOrgLockIconSvg/);
  assert.match(src, /createDeviceOrgUnlockedIconSvg: createDeviceOrgUnlockedIconSvg/);
});

test('Organization Settings titlebar displays locked/unlocked icon instead of Device Unlocked badge', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const appsJs = fs.readFileSync(path.join(__dirname, '..', 'apps.js'), 'utf8');

  assert.match(html, /id="settings-dialog-title"[\s\S]{0,120}id="settings-dialog-lock-icon"/);
  assert.match(appsJs, /function syncSettingsTitleLockIcon\(/);
  assert.match(appsJs, /createDeviceOrgLockIconSvg/);
  assert.match(appsJs, /createDeviceOrgUnlockedIconSvg/);
  assert.match(appsJs, /syncSettingsTitleLockIcon\(key\)/);
});

test('RCIAMUI places red X Delete Organization icon button right of save button and requires typing org name in modal', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const src = fs.readFileSync(path.join(__dirname, '..', 'system', 'auth', 'iam-ui.js'), 'utf8');

  assert.equal(/\.innerHTML\b/.test(src), false, 'iam-ui.js must never use innerHTML');
  assert.match(src, /function createDeleteOrgIconSvg\(/);
  assert.match(src, /stroke',\s*'#c92a2a'/);
  assert.match(src, /function openDeleteOrgModal\(/);
  assert.match(src, /nameInput\.value\.trim\(\)\s*!==\s*expectedName\.trim\(\)/);
  assert.match(src, /deleteOrgIconBtn\.title = 'Delete Organization'/);
  assert.match(src, /deleteOrgIconBtn\.appendChild\(createDeleteOrgIconSvg\(\)\)/);

  const exportPos = src.indexOf('adminActions.appendChild(exportIconBtn);');
  const deletePos = src.indexOf('adminActions.appendChild(deleteOrgIconBtn);');
  assert.ok(exportPos > 0 && deletePos > exportPos, 'deleteOrgIconBtn must be placed immediately to the right of exportIconBtn');
  assert.doesNotMatch(src, /Removes org membership rules from this device\.\'\);\s*delRow\.appendChild/);
});

test('Reset instance uses black pixel bomb icon button and requires DELETE ALL MY DATA confirmation', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  assert.equal(RCIAM.RESET_CONFIRM_PHRASE, 'DELETE ALL MY DATA');

  const iamUiSrc = fs.readFileSync(path.join(__dirname, '..', 'system', 'auth', 'iam-ui.js'), 'utf8');
  const loginUiSrc = fs.readFileSync(path.join(__dirname, '..', 'system', 'auth', 'login-ui.js'), 'utf8');

  assert.equal(/\.innerHTML\b/.test(iamUiSrc), false, 'iam-ui.js must never use innerHTML');
  assert.equal(/\.innerHTML\b/.test(loginUiSrc), false, 'login-ui.js must never use innerHTML');

  assert.match(iamUiSrc, /function createPixelBombIconSvg\(/);
  assert.match(iamUiSrc, /makeResetBombButton\(loginUI\)/);
  assert.match(iamUiSrc, /resetBtn\.style\.background = '#111111'/);
  assert.doesNotMatch(iamUiSrc, /'Reset carn\.si Instance\.\.\.'/);

  assert.match(loginUiSrc, /function createPixelBombIconSvg\(/);
  assert.match(loginUiSrc, /Are you sure you want to reset this website\?/);
  assert.match(loginUiSrc, /'DELETE ALL MY DATA'/);
  assert.match(loginUiSrc, /resetBtn\.style\.background = '#111111'/);
  assert.doesNotMatch(loginUiSrc, /'Reset carn\.si Instance\.\.\.'/);
});

test('IAM includes exportSite permission and site-exporter app/API policy controls', () => {
  const rawStorage = makeMemoryStorage();
  const RCIAMUI = require('../system/auth/iam-ui.js');
  const ApiKeys = require('../system/ai/api-keys.js');

  assert.ok(RCIAM.PERMISSION_KEYS.includes('exportSite'), 'PERMISSION_KEYS must include exportSite');
  assert.ok(RCIAM.GROUP_PERMISSION_KEYS.includes('exportSite'), 'GROUP_PERMISSION_KEYS must include exportSite');
  assert.equal(RCIAM.PERMISSION_LABELS.exportSite, 'Export Site');
  assert.ok(RCProtectedApps.PUBLIC_APP_SLUGS.includes('site-exporter'), 'PUBLIC_APP_SLUGS must include site-exporter');

  const org = RCIAM.createOrg('Site Export Org', 'alice', { rawStorage });
  RCIAM.addMember(org.id, 'alice', 'bob', 'member', { rawStorage });
  RCIAM.addMember(org.id, 'alice', 'carol', 'guest', { rawStorage });

  // Defaults: admin & member can use site-exporter; guest cannot
  assert.equal(RCIAM.canUserAccessApp('alice', 'site-exporter', { rawStorage }).allowed, true);
  assert.equal(RCIAM.canUserAccessApp('bob', 'site-exporter', { rawStorage }).allowed, true);
  assert.equal(RCIAM.canUserAccessApp('carol', 'site-exporter', { rawStorage }).allowed, false);
  assert.match(RCIAM.canUserAccessApp('carol', 'site-exporter', { rawStorage }).reason, /Site Exporter/);

  // Admin can toggle exportSite off for bob, and back on via group or direct override
  RCIAM.updateMemberPermissions(org.id, 'alice', 'bob', { exportSite: false }, { rawStorage });
  assert.equal(RCIAM.canUserAccessApp('bob', 'site-exporter', { rawStorage }).allowed, false);

  const exporters = RCIAM.createGroup(org.id, 'alice', 'Exporters', { rawStorage });
  RCIAM.addGroupMember(org.id, 'alice', exporters.id, 'bob', { rawStorage });
  RCIAM.updateGroupPermissions(org.id, 'alice', exporters.id, { exportSite: true }, { rawStorage });
  assert.equal(RCIAM.canUserAccessApp('bob', 'site-exporter', { rawStorage }).allowed, true);

  // Per-user appPolicies override still wins
  RCIAM.setMemberAppAccess(org.id, 'alice', 'bob', 'site-exporter', 'deny', { rawStorage });
  assert.equal(RCIAM.canUserAccessApp('bob', 'site-exporter', { rawStorage }).allowed, false);

  // Legacy saved org registry missing exportSite backfills cleanly
  const legacyRaw = JSON.parse(rawStorage.getItem(RCProtectedApps.IAM_REGISTRY_KEY));
  delete legacyRaw.orgs[org.id].roles.administrator.permissions.exportSite;
  delete legacyRaw.orgs[org.id].roles.member.permissions.exportSite;
  delete legacyRaw.orgs[org.id].roles.guest.permissions.exportSite;
  delete legacyRaw.orgs[org.id].members.alice.permissions.exportSite;
  delete legacyRaw.orgs[org.id].members.carol.permissions.exportSite;
  rawStorage.setItem(RCProtectedApps.IAM_REGISTRY_KEY, JSON.stringify(legacyRaw));
  const reloaded = RCIAM.getOrg(org.id, { rawStorage });
  assert.equal(reloaded.members.alice.permissions.exportSite, true);
  assert.equal(reloaded.members.carol.permissions.exportSite, false);

  // collectAvailableAppSlugs includes site-exporter when given real registries
  const available = RCIAMUI.collectAvailableAppSlugs(reloaded, {
    RCProtectedApps,
    CarnSiApiKeys: ApiKeys
  });
  assert.ok(available.some((a) => a.slug === 'site-exporter'), 'IAM UI app list must include site-exporter');

  // App API policy controls site-exporter read/write
  RCIAM.setMemberAppApiPolicy(org.id, 'alice', 'bob', 'site-exporter', { enabled: true, read: true, write: false }, { rawStorage });
  assert.equal(RCIAM.isAppApiAllowed('bob', 'site-exporter', { rawStorage, readOnly: true }).allowed, true);
  assert.equal(RCIAM.isAppApiAllowed('bob', 'site-exporter', { rawStorage, readOnly: false }).allowed, false);
});

test('service accounts support CRUD, validation, least-privilege defaults, and never gain manageOrg', () => {
  const rawStorage = makeMemoryStorage();
  const org = RCIAM.createOrg('Service Org', 'alice', { rawStorage });
  RCIAM.addMember(org.id, 'alice', 'bob', 'member', { rawStorage });

  assert.throws(() => RCIAM.createServiceAccount(org.id, 'alice', 'a', { rawStorage }), /2-48/);
  assert.throws(() => RCIAM.createServiceAccount(org.id, 'bob', 'Bot One', { rawStorage }), /administrators/);

  const sa = RCIAM.createServiceAccount(org.id, 'alice', {
    name: 'Export Bot',
    description: 'Automated exporter',
    permissions: { manageOrg: true, exportSite: true }
  }, { rawStorage });
  assert.match(sa.id, /^sa_[0-9a-f]{16}$/);
  assert.equal(sa.name, 'Export Bot');
  assert.equal(sa.description, 'Automated exporter');
  assert.equal(sa.enabled, true);
  assert.equal(sa.permissions.manageOrg, false, 'Service accounts must never receive manageOrg');
  assert.equal(sa.permissions.exportSite, true);
  assert.equal(sa.permissions.accessProtectedApps, false);

  // Duplicate name rejected (case-insensitive)
  assert.throws(() => RCIAM.createServiceAccount(org.id, 'alice', 'export bot', { rawStorage }), /already exists/);

  // Non-admin cannot update or delete
  assert.throws(() => RCIAM.updateServiceAccount(org.id, 'bob', sa.id, { enabled: false }, { rawStorage }), /administrators/);
  assert.throws(() => RCIAM.updateServiceAccountPermissions(org.id, 'bob', sa.id, { installApps: true }, { rawStorage }), /administrators/);
  assert.throws(() => RCIAM.deleteServiceAccount(org.id, 'bob', sa.id, { rawStorage }), /administrators/);

  // Admin permission update keeps manageOrg false
  const permUpdated = RCIAM.updateServiceAccountPermissions(
    org.id,
    'alice',
    sa.id,
    { manageOrg: true, installApps: true },
    { rawStorage }
  );
  assert.equal(permUpdated.permissions.manageOrg, false);
  assert.equal(permUpdated.permissions.installApps, true);

  // Least-privilege app defaults: only permission-granted apps allowed unless overridden
  assert.equal(RCIAM.canServiceAccountAccessApp(org.id, sa.id, 'site-exporter', { rawStorage }).allowed, true);
  assert.equal(RCIAM.canServiceAccountAccessApp(org.id, sa.id, 'marketplace', { rawStorage }).allowed, true);
  assert.equal(RCIAM.canServiceAccountAccessApp(org.id, sa.id, 'calendar', { rawStorage }).allowed, false);
  assert.equal(RCIAM.canServiceAccountAccessApp(org.id, sa.id, 'pinball', { rawStorage }).allowed, false);

  // Direct allow / deny overrides
  RCIAM.setServiceAccountAppAccess(org.id, 'alice', sa.id, 'pinball', 'allow', { rawStorage });
  assert.equal(RCIAM.canServiceAccountAccessApp(org.id, sa.id, 'pinball', { rawStorage }).allowed, true);

  // Disabled service account is denied everywhere
  RCIAM.updateServiceAccount(org.id, 'alice', sa.id, { enabled: false }, { rawStorage });
  assert.equal(RCIAM.canServiceAccountAccessApp(org.id, sa.id, 'pinball', { rawStorage }).allowed, false);
  assert.match(RCIAM.canServiceAccountAccessApp(org.id, sa.id, 'pinball', { rawStorage }).reason, /disabled/);
  assert.equal(RCIAM.getServiceAccountAppAccess(org.id, sa.id, 'pinball', { rawStorage }).effectiveAllowed, false);

  // List & update name/description
  RCIAM.updateServiceAccount(org.id, 'alice', sa.id, { name: 'Site Bot', description: 'Updated desc', enabled: true }, { rawStorage });
  const list = RCIAM.listServiceAccounts(org.id, { rawStorage });
  assert.equal(list.length, 1);
  assert.equal(list[0].name, 'Site Bot');
  assert.equal(list[0].description, 'Updated desc');
});

test('service accounts integrate with group policies (deny-wins, precedence, and cleanup on delete)', () => {
  const rawStorage = makeMemoryStorage();
  const org = RCIAM.createOrg('Group SA Org', 'alice', { rawStorage });
  const sa = RCIAM.createServiceAccount(org.id, 'alice', 'Sync Bot', { rawStorage });

  const gAllow = RCIAM.createGroup(org.id, 'alice', 'Allow Group', { rawStorage });
  const gDeny = RCIAM.createGroup(org.id, 'alice', 'Deny Group', { rawStorage });

  RCIAM.updateGroupPermissions(org.id, 'alice', gAllow.id, { accessProtectedApps: true, exportSite: true }, { rawStorage });
  RCIAM.setGroupAppAccess(org.id, 'alice', gAllow.id, 'pinball', 'allow', { rawStorage });
  RCIAM.setGroupAppAccess(org.id, 'alice', gAllow.id, 'solitaire', 'allow', { rawStorage });

  RCIAM.updateGroupPermissions(org.id, 'alice', gDeny.id, { exportSite: false }, { rawStorage });
  RCIAM.setGroupAppAccess(org.id, 'alice', gDeny.id, 'solitaire', 'deny', { rawStorage });

  // Add SA to Allow Group
  RCIAM.addGroupServiceAccount(org.id, 'alice', gAllow.id, sa.id, { rawStorage });
  assert.equal(RCIAM.getServiceAccountGroups(org.id, sa.id, { rawStorage }).length, 1);
  let ctx = RCIAM.getServiceAccountEffectiveContext(org.id, sa.id, { rawStorage });
  assert.equal(ctx.permissions.accessProtectedApps, true);
  assert.equal(ctx.permissions.exportSite, true);
  assert.equal(ctx.permissions.manageOrg, false);
  assert.equal(RCIAM.canServiceAccountAccessApp(org.id, sa.id, 'pinball', { rawStorage }).allowed, true);
  assert.equal(RCIAM.canServiceAccountAccessApp(org.id, sa.id, 'solitaire', { rawStorage }).allowed, true);
  assert.equal(RCIAM.canServiceAccountAccessApp(org.id, sa.id, 'calendar', { rawStorage }).allowed, true);

  // Add SA to Deny Group -> deny-wins across groups
  RCIAM.addGroupServiceAccount(org.id, 'alice', gDeny.id, sa.id, { rawStorage });
  ctx = RCIAM.getServiceAccountEffectiveContext(org.id, sa.id, { rawStorage });
  assert.equal(ctx.permissions.exportSite, false, 'Group deny must override group allow');
  assert.equal(RCIAM.canServiceAccountAccessApp(org.id, sa.id, 'solitaire', { rawStorage }).allowed, false);
  assert.match(RCIAM.canServiceAccountAccessApp(org.id, sa.id, 'solitaire', { rawStorage }).reason, /Deny Group/);

  // Direct SA override takes precedence over group policy
  RCIAM.setServiceAccountAppAccess(org.id, 'alice', sa.id, 'solitaire', 'allow', { rawStorage });
  assert.equal(RCIAM.canServiceAccountAccessApp(org.id, sa.id, 'solitaire', { rawStorage }).allowed, true);
  RCIAM.setServiceAccountAppAccess(org.id, 'alice', sa.id, 'pinball', 'deny', { rawStorage });
  assert.equal(RCIAM.canServiceAccountAccessApp(org.id, sa.id, 'pinball', { rawStorage }).allowed, false);

  // setGroupServiceAccounts replaces list cleanly
  RCIAM.setGroupServiceAccounts(org.id, 'alice', gDeny.id, [], { rawStorage });
  assert.equal(RCIAM.getServiceAccountGroups(org.id, sa.id, { rawStorage }).length, 1);
  assert.equal(RCIAM.getServiceAccountEffectiveContext(org.id, sa.id, { rawStorage }).permissions.exportSite, true);

  // Re-add and verify removeGroupServiceAccount + deleteServiceAccount cleanup
  RCIAM.addGroupServiceAccount(org.id, 'alice', gDeny.id, sa.id, { rawStorage });
  RCIAM.removeGroupServiceAccount(org.id, 'alice', gDeny.id, sa.id, { rawStorage });
  assert.equal(RCIAM.listGroups(org.id, { rawStorage }).find((g) => g.id === gDeny.id).serviceAccounts.length, 0);

  RCIAM.deleteServiceAccount(org.id, 'alice', sa.id, { rawStorage });
  assert.equal(RCIAM.getServiceAccount(org.id, sa.id, { rawStorage }), null);
  assert.equal(RCIAM.listGroups(org.id, { rawStorage }).find((g) => g.id === gAllow.id).serviceAccounts.length, 0);
});

test('service account app API policies default to read-only and require app access', () => {
  const rawStorage = makeMemoryStorage();
  const org = RCIAM.createOrg('SA API Org', 'alice', { rawStorage });
  const sa = RCIAM.createServiceAccount(org.id, 'alice', 'Reader Bot', { rawStorage });

  // No app access -> API denied even for reads
  assert.equal(RCIAM.isServiceAccountAppApiAllowed(org.id, sa.id, 'calendar', { rawStorage, readOnly: true }).allowed, false);

  // Grant app access -> default API policy is enabled + read-only
  RCIAM.setServiceAccountAppAccess(org.id, 'alice', sa.id, 'calendar', 'allow', { rawStorage });
  assert.deepEqual(RCIAM.getServiceAccountAppApiPolicy(org.id, sa.id, 'calendar', { rawStorage }), {
    enabled: true,
    read: true,
    write: false,
    isDefault: true
  });
  assert.equal(RCIAM.isServiceAccountAppApiAllowed(org.id, sa.id, 'calendar', { rawStorage, readOnly: true }).allowed, true);
  assert.equal(RCIAM.isServiceAccountAppApiAllowed(org.id, sa.id, 'calendar', { rawStorage, readOnly: false }).allowed, false);

  // Enable write permission
  const rw = RCIAM.setServiceAccountAppApiPolicy(org.id, 'alice', sa.id, 'calendar', { write: true }, { rawStorage });
  assert.equal(rw.write, true);
  assert.equal(rw.isDefault, false);
  assert.equal(RCIAM.isServiceAccountAppApiAllowed(org.id, sa.id, 'calendar', { rawStorage, readOnly: false }).allowed, true);

  // Disable API completely
  RCIAM.setServiceAccountAppApiPolicy(org.id, 'alice', sa.id, 'calendar', { enabled: false }, { rawStorage });
  assert.equal(RCIAM.isServiceAccountAppApiAllowed(org.id, sa.id, 'calendar', { rawStorage, readOnly: true }).allowed, false);
});

test('exportOrgBundle, inspectOrgBundle, and importOrgBundle preserve service accounts and group memberships', async () => {
  const sourceStorage = makeMemoryStorage();
  const targetStorage = makeMemoryStorage();

  sourceStorage.setItem(RCProtectedApps.PROFILE_REGISTRY_KEY, JSON.stringify({
    version: 1,
    profiles: { alice: makeFakeProfile('Alice', '0123456789abcdef') }
  }));

  const org = RCIAM.createOrg('SA Bundle Org', 'Alice', { rawStorage: sourceStorage });
  const saIncluded = RCIAM.createServiceAccount(org.id, 'Alice', {
    name: 'Export Bot',
    description: 'Included bot',
    appPolicies: { 'site-exporter': 'allow' }
  }, { rawStorage: sourceStorage });
  const saExcluded = RCIAM.createServiceAccount(org.id, 'Alice', 'Temp Bot', { rawStorage: sourceStorage });

  const grp = RCIAM.createGroup(org.id, 'Alice', 'Automation', { rawStorage: sourceStorage });
  RCIAM.setGroupAppAccess(org.id, 'Alice', grp.id, 'calendar', 'allow', { rawStorage: sourceStorage });
  RCIAM.addGroupServiceAccount(org.id, 'Alice', grp.id, saIncluded.id, { rawStorage: sourceStorage });
  RCIAM.addGroupServiceAccount(org.id, 'Alice', grp.id, saExcluded.id, { rawStorage: sourceStorage });

  const exported = await RCIAM.exportOrgBundle({
    orgId: org.id,
    actorUsername: 'Alice',
    usernames: ['Alice'],
    serviceAccountIds: [saIncluded.id],
    opts: { rawStorage: sourceStorage }
  });
  assert.equal(exported.serviceAccountCount, 1);
  assert.ok(exported.text.includes('** DONE Service Accounts'));
  assert.ok(exported.text.includes('Export Bot'));

  const summary = RCIAM.inspectOrgBundle(exported.text);
  assert.equal(summary.serviceAccountCount, 1);
  assert.equal(summary.serviceAccounts[0].name, 'Export Bot');
  assert.equal(summary.groups[0].serviceAccountCount, 1);

  const imported = await RCIAM.importOrgBundle({
    bundleText: exported.text,
    opts: { rawStorage: targetStorage }
  });
  assert.equal(imported.importedServiceAccounts, 1);
  assert.equal(RCIAM.canServiceAccountAccessApp(org.id, saIncluded.id, 'site-exporter', { rawStorage: targetStorage }).allowed, true);
  assert.equal(RCIAM.canServiceAccountAccessApp(org.id, saIncluded.id, 'calendar', { rawStorage: targetStorage }).allowed, true);
  assert.equal(RCIAM.getServiceAccount(org.id, saExcluded.id, { rawStorage: targetStorage }), null);
});

test('RCIAMUI exposes Service Accounts modal icon button and group SA assignment without innerHTML', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const src = fs.readFileSync(path.join(__dirname, '..', 'system', 'auth', 'iam-ui.js'), 'utf8');

  assert.equal(/\.innerHTML\b/.test(src), false, 'iam-ui.js must never use innerHTML');
  assert.match(src, /function createServiceAccountsIconSvg\(/);
  assert.match(src, /function renderServiceAccountsCard\(/);
  assert.match(src, /function openServiceAccountsModal\(/);
  assert.match(src, /serviceAccountsIconBtn\.title = 'Service Accounts'/);
  assert.match(src, /addGroupServiceAccount/);
  assert.match(src, /removeGroupServiceAccount/);

  const membersPos = src.indexOf('adminActions.appendChild(membersIconBtn);');
  const saPos = src.indexOf('adminActions.appendChild(serviceAccountsIconBtn);');
  const rolesPos = src.indexOf('adminActions.appendChild(rolesIconBtn);');
  assert.ok(membersPos > 0 && saPos > membersPos && rolesPos > saPos,
    'serviceAccountsIconBtn must be placed between membersIconBtn and rolesIconBtn');
});

test('roles support base64 image icons with validation and persistence', () => {
  const rawStorage = makeMemoryStorage();
  const org = RCIAM.createOrg('test', 'alice', { rawStorage });
  const pngIcon = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';

  // Reject invalid icon values
  assert.throws(
    () => RCIAM.updateRoleIcon(org.id, 'alice', 'administrator', 'javascript:alert(1)', { rawStorage }),
    /base64 image/
  );
  assert.throws(
    () => RCIAM.updateRoleIcon(org.id, 'alice', 'administrator', 'https://example.com/icon.png', { rawStorage }),
    /base64 image/
  );

  // Set icon on built-in administrator role
  const updatedAdmin = RCIAM.updateRoleIcon(org.id, 'alice', 'administrator', pngIcon, { rawStorage });
  assert.equal(updatedAdmin.icon, pngIcon);

  const roles = RCIAM.listRoles(org.id, { rawStorage });
  const adminRole = roles.find((r) => r.name === 'administrator');
  assert.equal(adminRole.icon, pngIcon);

  // Create custom role with base64 icon
  const reviewer = RCIAM.createRole(org.id, 'alice', 'Reviewer', {
    manageOrg: false,
    manageSettings: true,
    accessProtectedApps: false,
    installApps: false,
    exportProfiles: false
  }, { rawStorage, icon: pngIcon });
  assert.equal(reviewer.icon, pngIcon);

  // Clear icon back to default
  const cleared = RCIAM.updateRoleIcon(org.id, 'alice', 'administrator', '', { rawStorage });
  assert.equal(cleared.icon, undefined);
  assert.equal(RCIAM.listRoles(org.id, { rawStorage }).find((r) => r.name === 'administrator').icon, undefined);
});

test('RCIAMUI displays Organization and Role icon labels and role icon editor controls', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const src = fs.readFileSync(path.join(__dirname, '..', 'system', 'auth', 'iam-ui.js'), 'utf8');

  assert.equal(/\.innerHTML\b/.test(src), false, 'iam-ui.js must never use innerHTML');
  assert.match(src, /'Organization:'/);
  assert.match(src, /'Role:'/);
  assert.match(src, /createRoleIconNode\(org, ctx\.role\)/);
  assert.match(src, /iam\.updateRoleIcon\(/);
  assert.match(src, /Role icon base64/);
});
