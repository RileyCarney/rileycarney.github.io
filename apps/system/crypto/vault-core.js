/* ==========================================================================
   apps/system/crypto/vault-core.js
   Generic post-quantum hybrid Vault v2 core shared by To-Do and the
   desktop hub profile system:
     ML-KEM-512 (NIST FIPS 203) + PBKDF2-HMAC-SHA256 + AES-256-GCM
   Single source of truth — do not fork crypto logic.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const rcc = (root && root.RCCrypto) || (typeof require === 'function' ? require('./rccrypto.js') : null);
  const kem = (root && root.MLKEM512) || (typeof require === 'function' ? require('./mlkem512.js') : null);
  if (!rcc) throw new Error('RCCrypto must be loaded before vault-core.js');
  if (!kem) throw new Error('MLKEM512 must be loaded before vault-core.js');
  const api = factory(rcc, kem);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.RCVaultCore = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function (RCCrypto, MLKEM512) {
  'use strict';

  const VAULT_SCHEME_V2 = 'ML-KEM-512+PBKDF2-HMAC-SHA256+AES-256-GCM';
  const VAULT_ALG_V2 = 'ML-KEM-512+AES-256-GCM';
  const VAULT_ALG_CHUNKED_V2 = 'ML-KEM-512+AES-256-GCM+CHUNKED';
  const DEFAULT_TODO_ITERATIONS = 100000;
  const DEFAULT_PROFILE_ITERATIONS = 600000;
  const MIN_ITERATIONS = 100000;
  const MAX_ITERATIONS = 5000000;
  const DEFAULT_CHUNK_SIZE = 1024 * 1024; // 1 MiB

  function getSubtle() {
    if (typeof globalThis !== 'undefined' && globalThis.crypto && globalThis.crypto.subtle) {
      return globalThis.crypto.subtle;
    }
    return null;
  }

  function getNodeCrypto() {
    if (typeof process !== 'undefined' && process.versions && process.versions.node && typeof require === 'function') {
      try {
        return require('node:crypto');
      } catch (_e) {
        return null;
      }
    }
    return null;
  }

  function validateIterations(iterations) {
    if (!Number.isInteger(iterations) || iterations < MIN_ITERATIONS || iterations > MAX_ITERATIONS) {
      throw new Error('Vault iteration count is out of bounds.');
    }
  }

  function toAadBytes(aad) {
    if (aad == null) return new Uint8Array(0);
    if (aad instanceof Uint8Array) return aad;
    return RCCrypto.utf8Encode(String(aad));
  }

  function toPlainBytes(input) {
    if (input instanceof Uint8Array) return input;
    return RCCrypto.utf8Encode(String(input));
  }

  function deriveKek(password, saltBytes, iterations) {
    if (typeof password !== 'string' || !password) {
      throw new Error('Please enter your password.');
    }
    validateIterations(iterations);
    if (!(saltBytes instanceof Uint8Array) || saltBytes.length !== 16) {
      throw new Error('Vault salt is invalid.');
    }
    const nodeCrypto = getNodeCrypto();
    if (nodeCrypto && typeof nodeCrypto.pbkdf2Sync === 'function') {
      const buf = nodeCrypto.pbkdf2Sync(password, saltBytes, iterations, 32, 'sha256');
      return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength).slice();
    }
    return RCCrypto.pbkdf2Sha256(password, saltBytes, iterations, 32);
  }

  async function deriveKekAsync(password, saltBytes, iterations, options) {
    if (typeof password !== 'string' || !password) {
      throw new Error('Please enter your password.');
    }
    validateIterations(iterations);
    if (!(saltBytes instanceof Uint8Array) || saltBytes.length !== 16) {
      throw new Error('Vault salt is invalid.');
    }
    const opts = options || {};
    const subtle = getSubtle();
    if (subtle && !opts.forceWorker && !opts.forcePureJs) {
      try {
        const keyMaterial = await subtle.importKey(
          'raw',
          RCCrypto.utf8Encode(password),
          { name: 'PBKDF2' },
          false,
          ['deriveBits']
        );
        const bits = await subtle.deriveBits(
          { name: 'PBKDF2', salt: saltBytes, iterations: iterations, hash: 'SHA-256' },
          keyMaterial,
          256
        );
        return new Uint8Array(bits);
      } catch (_e) {
        // Fall through to Worker / pure JS
      }
    }
    if (opts.workerUrl && typeof Worker !== 'undefined' && !opts.forcePureJs) {
      try {
        return await deriveKekViaWorker(password, saltBytes, iterations, opts.workerUrl);
      } catch (_e) {
        // Fall through to sync fallback
      }
    }
    return deriveKek(password, saltBytes, iterations);
  }

  function deriveKekViaWorker(password, saltBytes, iterations, workerUrl) {
    return new Promise(function (resolve, reject) {
      let worker = null;
      try {
        worker = new Worker(workerUrl);
      } catch (err) {
        reject(err);
        return;
      }
      worker.onmessage = function (ev) {
        worker.terminate();
        const data = ev && ev.data;
        if (data && data.ok && data.key) {
          resolve(new Uint8Array(data.key));
        } else {
          reject(new Error((data && data.error) || 'PBKDF2 worker failed.'));
        }
      };
      worker.onerror = function (err) {
        worker.terminate();
        reject(err && err.message ? new Error(err.message) : new Error('PBKDF2 worker error.'));
      };
      worker.postMessage({
        password: password,
        salt: saltBytes.slice().buffer,
        iterations: iterations,
        keyLen: 32
      });
    });
  }

  function buildVaultRecordFromKek(kek, salt, iterations, ek, dk, sentinel) {
    const verifier = RCCrypto.encryptText(kek, sentinel);
    const wrapped_dk = RCCrypto.encryptText(kek, RCCrypto.b64urlEncode(dk));
    return {
      version: 2,
      scheme: VAULT_SCHEME_V2,
      kdf: 'PBKDF2-HMAC-SHA256',
      iterations: iterations,
      salt: RCCrypto.b64urlEncode(salt),
      ek: RCCrypto.b64urlEncode(ek),
      wrapped_dk: wrapped_dk,
      verifier: verifier
    };
  }

  function createVaultRecord(params) {
    const p = params || {};
    const iterations = p.iterations != null ? p.iterations : DEFAULT_PROFILE_ITERATIONS;
    validateIterations(iterations);
    const sentinel = String(p.sentinel || '');
    if (!sentinel) throw new Error('Vault sentinel is required.');
    const salt = p.salt instanceof Uint8Array ? p.salt : RCCrypto.randomBytes(16);
    const kek = deriveKek(p.password, salt, iterations);
    try {
      return buildVaultRecordFromKek(kek, salt, iterations, p.ek, p.dk, sentinel);
    } finally {
      kek.fill(0);
    }
  }

  async function createVaultRecordAsync(params) {
    const p = params || {};
    const iterations = p.iterations != null ? p.iterations : DEFAULT_PROFILE_ITERATIONS;
    validateIterations(iterations);
    const sentinel = String(p.sentinel || '');
    if (!sentinel) throw new Error('Vault sentinel is required.');
    const salt = p.salt instanceof Uint8Array ? p.salt : RCCrypto.randomBytes(16);
    const kek = await deriveKekAsync(p.password, salt, iterations, p.kdfOptions);
    try {
      return buildVaultRecordFromKek(kek, salt, iterations, p.ek, p.dk, sentinel);
    } finally {
      kek.fill(0);
    }
  }

  function unwrapWithKek(kek, vault, sentinel) {
    let dk = null;
    let ek = null;
    try {
      let decryptedSentinel;
      try {
        decryptedSentinel = RCCrypto.decryptText(kek, vault.verifier);
      } catch (_e) {
        throw new Error('Incorrect password.');
      }
      if (decryptedSentinel !== sentinel) {
        throw new Error('Incorrect password.');
      }
      if (typeof vault.ek !== 'string' || typeof vault.wrapped_dk !== 'string') {
        throw new Error('Vault v2 key material is missing or corrupted.');
      }
      try {
        const dkB64 = RCCrypto.decryptText(kek, vault.wrapped_dk);
        dk = RCCrypto.b64urlDecode(dkB64);
        ek = RCCrypto.b64urlDecode(vault.ek);
      } catch (_e) {
        throw new Error('Failed to unwrap ML-KEM-512 vault keys.');
      }
      if (!MLKEM512.checkEncapsKey(ek) || !MLKEM512.checkDecapsKey(dk)) {
        throw new Error('ML-KEM-512 vault keys failed FIPS 203 validation.');
      }
      const keys = { ek: ek, dk: dk };
      ek = null;
      dk = null;
      return keys;
    } finally {
      if (dk) dk.fill(0);
      if (ek) ek.fill(0);
    }
  }

  function verifyAndUnwrapVault(params) {
    const p = params || {};
    const vault = p.vault;
    const sentinel = String(p.sentinel || '');
    if (!vault || !vault.salt || !vault.verifier || !vault.iterations) {
      throw new Error('Encrypted vault is not configured.');
    }
    const salt = RCCrypto.b64urlDecode(vault.salt);
    const kek = deriveKek(p.password, salt, vault.iterations);
    try {
      return unwrapWithKek(kek, vault, sentinel);
    } finally {
      kek.fill(0);
    }
  }

  async function verifyAndUnwrapVaultAsync(params) {
    const p = params || {};
    const vault = p.vault;
    const sentinel = String(p.sentinel || '');
    if (!vault || !vault.salt || !vault.verifier || !vault.iterations) {
      throw new Error('Encrypted vault is not configured.');
    }
    const salt = RCCrypto.b64urlDecode(vault.salt);
    const kek = await deriveKekAsync(p.password, salt, vault.iterations, p.kdfOptions);
    try {
      return unwrapWithKek(kek, vault, sentinel);
    } finally {
      kek.fill(0);
    }
  }

  function rewrapVaultKey(params) {
    const p = params || {};
    return createVaultRecord({
      password: p.newPassword,
      ek: p.ek,
      dk: p.dk,
      sentinel: p.sentinel,
      iterations: p.iterations != null ? p.iterations : DEFAULT_PROFILE_ITERATIONS
    });
  }

  async function rewrapVaultKeyAsync(params) {
    const p = params || {};
    return createVaultRecordAsync({
      password: p.newPassword,
      ek: p.ek,
      dk: p.dk,
      sentinel: p.sentinel,
      iterations: p.iterations != null ? p.iterations : DEFAULT_PROFILE_ITERATIONS,
      kdfOptions: p.kdfOptions
    });
  }

  // Compatible with To-Do's original _encryptPayloadV2 when aad is omitted.
  function encryptRecord(ek, plaintext, aad) {
    const { ss, ct } = MLKEM512.encaps(ek);
    try {
      if (aad == null && typeof plaintext === 'string') {
        const ciphertext = RCCrypto.encryptText(ss, plaintext);
        return {
          encrypted: true,
          version: 2,
          alg: VAULT_ALG_V2,
          kem_ct: RCCrypto.b64urlEncode(ct),
          ciphertext: ciphertext
        };
      }
      const ptBytes = toPlainBytes(plaintext);
      const aadBytes = toAadBytes(aad);
      const { iv, ciphertext, tag } = RCCrypto.aes256GcmEncrypt(ss, ptBytes, null, aadBytes);
      return {
        encrypted: true,
        version: 2,
        alg: VAULT_ALG_V2,
        kem_ct: RCCrypto.b64urlEncode(ct),
        iv: RCCrypto.b64urlEncode(iv),
        tag: RCCrypto.b64urlEncode(tag),
        ciphertext: RCCrypto.b64urlEncode(ciphertext)
      };
    } finally {
      ss.fill(0);
    }
  }

  function decryptRecord(dk, envelope, aad, asBytes) {
    if (!envelope || typeof envelope !== 'object' || !envelope.encrypted) {
      throw new Error('Encrypted Vault v2 payload is malformed.');
    }
    if (typeof envelope.kem_ct !== 'string' || typeof envelope.ciphertext !== 'string') {
      throw new Error('Encrypted Vault v2 payload is malformed.');
    }
    const kemCt = RCCrypto.b64urlDecode(envelope.kem_ct);
    const ss = MLKEM512.decaps(dk, kemCt);
    try {
      // Legacy To-Do token format (no separate iv/tag fields)
      if (typeof envelope.iv !== 'string' || typeof envelope.tag !== 'string') {
        if (aad != null) {
          throw new Error('Encrypted payload is missing AAD-bound iv/tag fields.');
        }
        const text = RCCrypto.decryptText(ss, envelope.ciphertext);
        return asBytes ? RCCrypto.utf8Encode(text) : text;
      }
      const iv = RCCrypto.b64urlDecode(envelope.iv);
      const tag = RCCrypto.b64urlDecode(envelope.tag);
      const ct = RCCrypto.b64urlDecode(envelope.ciphertext);
      const aadBytes = toAadBytes(aad);
      const ptBytes = RCCrypto.aes256GcmDecrypt(ss, iv, ct, tag, aadBytes);
      return asBytes ? ptBytes : RCCrypto.utf8Decode(ptBytes);
    } finally {
      ss.fill(0);
    }
  }

  // Chunked binary encryption: one ML-KEM-512 encapsulation per blob,
  // random 8-byte nonce prefix + 4-byte BE chunk counter per 12-byte IV,
  // AAD bound to aadPrefix + '|' + chunkIndex + '|' + totalChunks.
  function makeChunkIv(prefix8, chunkIndex) {
    const iv = new Uint8Array(12);
    iv.set(prefix8, 0);
    iv[8] = (chunkIndex >>> 24) & 0xff;
    iv[9] = (chunkIndex >>> 16) & 0xff;
    iv[10] = (chunkIndex >>> 8) & 0xff;
    iv[11] = chunkIndex & 0xff;
    return iv;
  }

  function encryptChunkedBytes(ek, dataBytes, aadPrefix, chunkSize) {
    const input = dataBytes instanceof Uint8Array ? dataBytes : new Uint8Array(dataBytes);
    const size = (Number.isInteger(chunkSize) && chunkSize > 0) ? chunkSize : DEFAULT_CHUNK_SIZE;
    const prefix8 = RCCrypto.randomBytes(8);
    const { ss, ct } = MLKEM512.encaps(ek);
    try {
      const totalChunks = Math.max(1, Math.ceil(input.length / size));
      const chunks = [];
      for (let i = 0; i < totalChunks; i++) {
        const start = i * size;
        const end = Math.min(input.length, start + size);
        const slice = input.subarray(start, end);
        const iv = makeChunkIv(prefix8, i);
        const aad = RCCrypto.utf8Encode(String(aadPrefix || '') + '|' + i + '|' + totalChunks);
        const enc = RCCrypto.aes256GcmEncrypt(ss, slice, iv, aad);
        chunks.push({
          c: RCCrypto.b64urlEncode(enc.ciphertext),
          t: RCCrypto.b64urlEncode(enc.tag)
        });
      }
      return {
        encrypted: true,
        version: 2,
        alg: VAULT_ALG_CHUNKED_V2,
        kem_ct: RCCrypto.b64urlEncode(ct),
        nonce: RCCrypto.b64urlEncode(prefix8),
        chunkSize: size,
        totalLength: input.length,
        chunks: chunks
      };
    } finally {
      ss.fill(0);
    }
  }

  function decryptChunkedBytes(dk, envelope, aadPrefix) {
    if (!envelope || !envelope.encrypted || envelope.alg !== VAULT_ALG_CHUNKED_V2) {
      throw new Error('Encrypted chunked payload is malformed.');
    }
    if (!Array.isArray(envelope.chunks) || envelope.chunks.length === 0) {
      throw new Error('Encrypted chunked payload has no chunks.');
    }
    const prefix8 = RCCrypto.b64urlDecode(envelope.nonce);
    if (prefix8.length !== 8) {
      throw new Error('Encrypted chunked nonce is invalid.');
    }
    const kemCt = RCCrypto.b64urlDecode(envelope.kem_ct);
    const ss = MLKEM512.decaps(dk, kemCt);
    try {
      const totalChunks = envelope.chunks.length;
      const parts = [];
      let total = 0;
      for (let i = 0; i < totalChunks; i++) {
        const ch = envelope.chunks[i];
        if (!ch || typeof ch.c !== 'string' || typeof ch.t !== 'string') {
          throw new Error('Encrypted chunk ' + i + ' is malformed.');
        }
        const iv = makeChunkIv(prefix8, i);
        const aad = RCCrypto.utf8Encode(String(aadPrefix || '') + '|' + i + '|' + totalChunks);
        const pt = RCCrypto.aes256GcmDecrypt(
          ss,
          iv,
          RCCrypto.b64urlDecode(ch.c),
          RCCrypto.b64urlDecode(ch.t),
          aad
        );
        parts.push(pt);
        total += pt.length;
      }
      if (Number.isInteger(envelope.totalLength) && total !== envelope.totalLength) {
        throw new Error('Encrypted chunked payload length mismatch.');
      }
      const out = new Uint8Array(total);
      let offset = 0;
      for (let i = 0; i < parts.length; i++) {
        out.set(parts[i], offset);
        offset += parts[i].length;
      }
      return out;
    } finally {
      ss.fill(0);
    }
  }

  function runCryptoSelfTest() {
    // 1. ML-KEM-512 FIPS 203 self-test
    if (typeof MLKEM512.runSelfTests === 'function') {
      const res = MLKEM512.runSelfTests();
      if (res === false) throw new Error('ML-KEM-512 self-test failed.');
    }
    // 2. KEM + AES-256-GCM + AAD round-trip and tamper rejection
    const { ek, dk } = MLKEM512.keyGen();
    try {
      const msg = 'carnsi-selftest-' + RCCrypto.bytesToHex(RCCrypto.randomBytes(8));
      const env = encryptRecord(ek, msg, 'selftest|kat|1');
      const dec = decryptRecord(dk, env, 'selftest|kat|1');
      if (dec !== msg) throw new Error('AES-256-GCM round-trip mismatch.');
      let rejected = false;
      try {
        decryptRecord(dk, env, 'selftest|kat|2');
      } catch (_e) {
        rejected = true;
      }
      if (!rejected) throw new Error('AAD tamper check failed.');
    } finally {
      ek.fill(0);
      dk.fill(0);
    }
    // 3. PBKDF2-HMAC-SHA256 sanity check
    const dkCheck = RCCrypto.pbkdf2Sha256('password', new Uint8Array(16), 1, 32);
    if (!(dkCheck instanceof Uint8Array) || dkCheck.length !== 32) {
      throw new Error('PBKDF2 self-test failed.');
    }
    dkCheck.fill(0);
    return { ok: true, scheme: VAULT_SCHEME_V2, kem: 'ML-KEM-512', kdf: 'PBKDF2-HMAC-SHA256' };
  }

  return {
    VAULT_SCHEME_V2,
    VAULT_ALG_V2,
    VAULT_ALG_CHUNKED_V2,
    DEFAULT_TODO_ITERATIONS,
    DEFAULT_PROFILE_ITERATIONS,
    MIN_ITERATIONS,
    MAX_ITERATIONS,
    DEFAULT_CHUNK_SIZE,
    validateIterations,
    deriveKek,
    deriveKekAsync,
    createVaultRecord,
    createVaultRecordAsync,
    verifyAndUnwrapVault,
    verifyAndUnwrapVaultAsync,
    rewrapVaultKey,
    rewrapVaultKeyAsync,
    encryptRecord,
    decryptRecord,
    encryptChunkedBytes,
    decryptChunkedBytes,
    runCryptoSelfTest
  };
});
