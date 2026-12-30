'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const RCCrypto = require('../system/crypto/rccrypto.js');
const RCProtectedApps = require('../system/auth/protected-apps.js');
const RCIAM = require('../system/auth/iam.js');
const Policy = require('../system/ai/connectors/policy.js');
const KeyVault = require('../system/ai/connectors/key-vault.js');
const ChatSession = require('../system/ai/connectors/chat-session.js');
const ConvLog = require('../system/ai/connectors/conversation-log.js');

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

function makeEncryptedMockStore(keyBytes) {
  const raw = new Map();
  let unlocked = true;
  const cache = new Map();
  return {
    raw,
    isUnlocked: () => unlocked,
    lock: () => { unlocked = false; cache.clear(); },
    unlock: () => { unlocked = true; },
    getItem: (k) => {
      if (!unlocked) return null;
      return cache.has(k) ? cache.get(k) : null;
    },
    setItem: (k, v) => {
      if (!unlocked) throw new Error('locked');
      cache.set(k, String(v));
      const iv = RCCrypto.randomBytes(12);
      const enc = RCCrypto.aes256GcmEncrypt(keyBytes, RCCrypto.utf8Encode(String(v)), iv, RCCrypto.utf8Encode(k));
      raw.set(k, JSON.stringify({ iv: RCCrypto.bytesToHex(iv), ct: RCCrypto.bytesToHex(enc.ciphertext), tag: RCCrypto.bytesToHex(enc.tag) }));
    }
  };
}

test('key-vault encrypts at rest with zero plaintext in raw storage and supports set/rotate/delete', () => {
  const rawStorage = makeMemoryStorage();
  const org = RCIAM.createOrg('Vault Org', 'alice', { rawStorage });
  const keyBytes = RCCrypto.randomBytes(32);
  const secureStore = makeEncryptedMockStore(keyBytes);
  const session = { isAuthenticated: () => true, getCurrentUser: () => ({ username: 'alice' }) };

  Policy.configure({ iam: RCIAM, session, secureStore, rawStorage });
  KeyVault.configure({ secureStore, policy: Policy });

  const secret = 'AIzaSyTESTSECRETKEYVALUE1234567890';
  const saved = KeyVault.setKey('gemini', secret);
  assert.equal(saved.providerId, 'gemini');
  assert.equal(saved.masked.includes('TESTSECRET'), false);

  // Raw storage contains zero plaintext secret
  const rawDump = Array.from(secureStore.raw.values()).join('\n');
  assert.equal(rawDump.includes(secret), false);

  assert.equal(KeyVault.hasKey('gemini'), true);
  assert.equal(KeyVault.getKey('gemini'), secret);

  const rotated = 'AIzaSyNEWROTATEDKEYVALUE9876543210';
  KeyVault.rotateKey('gemini', rotated);
  assert.equal(KeyVault.getKey('gemini'), rotated);

  const list = KeyVault.listConfiguredProviders();
  assert.equal(list.length, 1);
  assert.equal(list[0].providerId, 'gemini');

  KeyVault.deleteKey('gemini');
  assert.equal(KeyVault.hasKey('gemini'), false);
  assert.equal(KeyVault.getKey('gemini'), null);

  KeyVault.resetConfig();
  Policy.resetConfig();
});

test('connectors work with real RCSecureStore.localStorage shape and all connector keys are managed', async () => {
  const keys = [
    'carnsi_ai_connector_keys_v1',
    'carnsi_ai_conversations_v1',
    'carnsi_ai_user_narrowing_v1',
    'carnsi_ai_audit_archive_pass_v1'
  ];
  for (const k of keys) {
    assert.equal(RCProtectedApps.isManagedStorageKey(k), true, `Expected ${k} to be managed`);
  }
  assert.equal(RCProtectedApps.isProtectedApp('ai-connect'), true);

  const rawStorage = makeMemoryStorage();
  const org = RCIAM.createOrg('RealStore Org', 'alice', { rawStorage });
  const backing = makeMemoryStorage();
  // Matches real RCSecureStore API: no top-level getItem/setItem, only localStorage.{getItem,setItem}
  const realShapedStore = {
    isUnlocked: () => true,
    localStorage: {
      getItem: (k) => backing.getItem(k),
      setItem: (k, v) => backing.setItem(k, v)
    }
  };
  const session = { isAuthenticated: () => true, getCurrentUser: () => ({ username: 'alice' }) };

  Policy.configure({ iam: RCIAM, session, secureStore: realShapedStore, rawStorage });
  KeyVault.configure({ secureStore: realShapedStore, policy: Policy });
  ChatSession.configure({ secureStore: realShapedStore, policy: Policy, keyVault: KeyVault, conversationLog: null });
  ConvLog.configure({ secureStore: realShapedStore, crypto: RCCrypto, iam: RCIAM, rawStorage, virtualFiles: null });

  // Policy narrowing
  Policy.setUserNarrowing({ requireApproval: 'always' });
  assert.equal(Policy.getUserNarrowing().requireApproval, 'always');

  // KeyVault
  KeyVault.setKey('gemini', 'AIzaSyREALSHAPEKEY1234567890');
  assert.equal(KeyVault.getKey('gemini'), 'AIzaSyREALSHAPEKEY1234567890');

  // ChatSession
  const conv = ChatSession.createConversation({ provider: 'gemini', model: 'gemini-2.5-flash', title: 'Real store test' });
  assert.equal(ChatSession.getConversation(conv.id).title, 'Real store test');
  assert.equal(ChatSession.listConversations().length, 1);

  // ConvLog archive passphrase storage
  await ConvLog.setArchivePassphrase(org.id, 'alice', 'strong-passphrase-123');
  assert.equal(backing.getItem('carnsi_ai_audit_archive_pass_v1'), 'strong-passphrase-123');

  ConvLog.resetConfig();
  ChatSession.resetConfig();
  KeyVault.resetConfig();
  Policy.resetConfig();
});

test('key-vault refuses operations when locked or when provider is forbidden by policy', () => {
  const rawStorage = makeMemoryStorage();
  const org = RCIAM.createOrg('Policy Vault Org', 'alice', { rawStorage });
  RCIAM.setAiPolicy(org.id, 'alice', { allowedProviders: ['gemini'] }, { rawStorage });

  const secureStore = makeEncryptedMockStore(RCCrypto.randomBytes(32));
  const session = { isAuthenticated: () => true, getCurrentUser: () => ({ username: 'alice' }) };
  Policy.configure({ iam: RCIAM, session, secureStore, rawStorage });
  KeyVault.configure({ secureStore, policy: Policy });

  // Disallowed provider refused
  assert.throws(() => KeyVault.setKey('anthropic', 'sk-ant-test-1234567890'), /disabled by policy/);

  // Locked session refused
  KeyVault.setKey('gemini', 'AIzaSyTEST1234567890');
  secureStore.lock();
  assert.throws(() => KeyVault.getKey('gemini'), /locked/);
  assert.throws(() => KeyVault.setKey('gemini', 'AIzaSyTEST9999999999'), /locked/);
  assert.equal(KeyVault.hasKey('gemini'), false);

  KeyVault.resetConfig();
  Policy.resetConfig();
});

test('connectors work with real RCSecureStore.localStorage shape and all connector keys are managed', async () => {
  const keys = [
    'carnsi_ai_connector_keys_v1',
    'carnsi_ai_conversations_v1',
    'carnsi_ai_user_narrowing_v1',
    'carnsi_ai_audit_archive_pass_v1'
  ];
  for (const k of keys) {
    assert.equal(RCProtectedApps.isManagedStorageKey(k), true, `Expected ${k} to be managed`);
  }
  assert.equal(RCProtectedApps.isProtectedApp('ai-connect'), true);

  const rawStorage = makeMemoryStorage();
  const org = RCIAM.createOrg('RealStore Org', 'alice', { rawStorage });
  const backing = makeMemoryStorage();
  // Matches real RCSecureStore API: no top-level getItem/setItem, only localStorage.{getItem,setItem}
  const realShapedStore = {
    isUnlocked: () => true,
    localStorage: {
      getItem: (k) => backing.getItem(k),
      setItem: (k, v) => backing.setItem(k, v)
    }
  };
  const session = { isAuthenticated: () => true, getCurrentUser: () => ({ username: 'alice' }) };

  Policy.configure({ iam: RCIAM, session, secureStore: realShapedStore, rawStorage });
  KeyVault.configure({ secureStore: realShapedStore, policy: Policy });
  ChatSession.configure({ secureStore: realShapedStore, policy: Policy, keyVault: KeyVault, conversationLog: null });
  ConvLog.configure({ secureStore: realShapedStore, crypto: RCCrypto, iam: RCIAM, rawStorage, virtualFiles: null });

  // Policy narrowing
  Policy.setUserNarrowing({ requireApproval: 'always' });
  assert.equal(Policy.getUserNarrowing().requireApproval, 'always');

  // KeyVault
  KeyVault.setKey('gemini', 'AIzaSyREALSHAPEKEY1234567890');
  assert.equal(KeyVault.getKey('gemini'), 'AIzaSyREALSHAPEKEY1234567890');

  // ChatSession
  const conv = ChatSession.createConversation({ provider: 'gemini', model: 'gemini-2.5-flash', title: 'Real store test' });
  assert.equal(ChatSession.getConversation(conv.id).title, 'Real store test');
  assert.equal(ChatSession.listConversations().length, 1);

  // ConvLog archive passphrase storage
  await ConvLog.setArchivePassphrase(org.id, 'alice', 'strong-passphrase-123');
  assert.equal(backing.getItem('carnsi_ai_audit_archive_pass_v1'), 'strong-passphrase-123');

  ConvLog.resetConfig();
  ChatSession.resetConfig();
  KeyVault.resetConfig();
  Policy.resetConfig();
});
