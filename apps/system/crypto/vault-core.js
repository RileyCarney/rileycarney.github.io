/* ==========================================================================
   apps/system/crypto/vault-core.js
   Generic post-quantum hybrid Vault core shared by To-Do and the
   desktop hub profile system:
     Vault v4 (default): ML-KEM-768 (FIPS 203) + Argon2id (128 MiB, t=3, p=1,
                         32-byte salt) + HKDF-SHA256 + AES-256-GCM
     Vault v3 (legacy read/upgrade): ML-KEM-512 + Argon2id + AES-256-GCM
     Vault v2 (legacy read/upgrade): ML-KEM-512 + PBKDF2-HMAC-SHA256 + AES-256-GCM
   Single source of truth — do not fork crypto logic.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const rcc = (root && root.RCCrypto) || (typeof require === 'function' ? require('./rccrypto.js') : null);
  const mlkemMod = (root && root.MLKEM) || (typeof require === 'function' ? (() => {
    try { return require('./mlkem.js'); } catch (_e) { return null; }
  })() : null);
  const kem512 = (mlkemMod && mlkemMod.MLKEM512) || (root && root.MLKEM512) || (typeof require === 'function' ? require('./mlkem512.js') : null);
  const kem768 = (mlkemMod && mlkemMod.MLKEM768) || (root && root.MLKEM768) || null;
  const a2 = (root && root.Argon2id) || (typeof require === 'function' ? require('./argon2id.js') : null);
  if (!rcc) throw new Error('RCCrypto must be loaded before vault-core.js');
  if (!kem512) throw new Error('MLKEM512 must be loaded before vault-core.js');
  if (!kem768) throw new Error('MLKEM768 (mlkem.js) must be loaded before vault-core.js');
  if (!a2) throw new Error('Argon2id must be loaded before vault-core.js');
  const api = factory(rcc, kem512, kem768, a2);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.RCVaultCore = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function (RCCrypto, MLKEM512, MLKEM768, Argon2id) {
  'use strict';

  const VAULT_SCHEME_V4 = 'ML-KEM-768+Argon2id+HKDF-SHA256+AES-256-GCM';
  const VAULT_SCHEME_V3 = 'ML-KEM-512+Argon2id+AES-256-GCM';
  const VAULT_SCHEME_V2 = 'ML-KEM-512+PBKDF2-HMAC-SHA256+AES-256-GCM';

  const VAULT_ALG_V4 = 'ML-KEM-768+HKDF-SHA256+AES-256-GCM';
  const VAULT_ALG_CHUNKED_V4 = 'ML-KEM-768+HKDF-SHA256+AES-256-GCM+CHUNKED';
  const VAULT_ALG_V2 = 'ML-KEM-512+AES-256-GCM';
  const VAULT_ALG_CHUNKED_V2 = 'ML-KEM-512+AES-256-GCM+CHUNKED';

  const KEM_768 = 'ML-KEM-768';
  const KEM_512 = 'ML-KEM-512';
  const KDF_ARGON2ID = 'Argon2id';
  const KDF_PBKDF2 = 'PBKDF2-HMAC-SHA256';
  const KDF_LABELS_V4 = 'rc-vault/v4';
  const HKDF_HASH_V4 = 'SHA-256';

  const DEFAULT_SALT_LEN = 32;
  const LEGACY_SALT_LEN = 16;

  // Chosen after AssemblyScript WASM benchmark (2026-12-23):
  //   128 MiB / t=3 / p=1 => ~430ms scalar WASM desktop (~0.85s mid-range phone).
  const DEFAULT_ARGON2_PARAMS = Object.freeze({ m: 131072, t: 3, p: 1, v: 19 });
  const MIN_ARGON2_MEMORY = 19456; // 19 MiB (OWASP minimum)
  const MAX_ARGON2_MEMORY = 262144; // 256 MiB
  const MIN_ARGON2_TIME = 1;
  const MAX_ARGON2_TIME = 10;
  const MIN_ARGON2_PARALLELISM = 1;
  const MAX_ARGON2_PARALLELISM = 4;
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

  function validateArgon2Params(params, requireAll) {
    if (!params || typeof params !== 'object') {
      throw new Error('Vault Argon2id parameters are missing.');
    }
    const m = params.m;
    const t = params.t;
    const p = params.p;
    const v = params.v != null ? params.v : (requireAll ? undefined : 19);
    if (!Number.isInteger(m) || m < MIN_ARGON2_MEMORY || m > MAX_ARGON2_MEMORY) {
      throw new Error('Vault Argon2id memory parameter is out of bounds.');
    }
    if (!Number.isInteger(t) || t < MIN_ARGON2_TIME || t > MAX_ARGON2_TIME) {
      throw new Error('Vault Argon2id time parameter is out of bounds.');
    }
    if (!Number.isInteger(p) || p < MIN_ARGON2_PARALLELISM || p > MAX_ARGON2_PARALLELISM) {
      throw new Error('Vault Argon2id parallelism parameter is out of bounds.');
    }
    if (v !== 19) {
      throw new Error('Vault Argon2id version is unsupported.');
    }
    const out = { m: m, t: t, p: p, v: 19 };
    if (params.impl != null) out.impl = String(params.impl);
    return out;
  }

  function validateVaultKdf(vault) {
    if (!vault || typeof vault !== 'object') {
      throw new Error('Encrypted vault is not configured.');
    }
    if (vault.version === 4) {
      if (vault.kdf !== KDF_ARGON2ID) {
        throw new Error('Vault v4 KDF mismatch.');
      }
      if (vault.kem !== KEM_768) {
        throw new Error('Vault v4 KEM mismatch.');
      }
      if (!Number.isInteger(vault.salt_len) || vault.salt_len !== DEFAULT_SALT_LEN) {
        throw new Error('Vault v4 salt_len is missing or invalid.');
      }
      if (vault.kdf_labels !== KDF_LABELS_V4 || vault.hkdf_hash !== HKDF_HASH_V4) {
        throw new Error('Vault v4 HKDF metadata mismatch.');
      }
      if (!vault.argon2 || vault.argon2.p == null || vault.argon2.v == null) {
        throw new Error('Vault v4 Argon2id parameters must specify m, t, p, and v explicitly.');
      }
      return {
        version: 4,
        kdf: KDF_ARGON2ID,
        kem: KEM_768,
        salt_len: vault.salt_len,
        argon2: validateArgon2Params(vault.argon2, true)
      };
    }
    if (vault.kdf === KDF_ARGON2ID || vault.version === 3) {
      if (vault.kdf !== KDF_ARGON2ID) {
        throw new Error('Vault v3 KDF mismatch.');
      }
      return {
        version: 3,
        kdf: KDF_ARGON2ID,
        kem: KEM_512,
        salt_len: LEGACY_SALT_LEN,
        argon2: validateArgon2Params(vault.argon2, true)
      };
    }
    if (vault.kdf === KDF_PBKDF2 || (!vault.kdf && vault.iterations != null)) {
      validateIterations(vault.iterations);
      return {
        version: 2,
        kdf: KDF_PBKDF2,
        kem: KEM_512,
        salt_len: LEGACY_SALT_LEN,
        iterations: vault.iterations
      };
    }
    throw new Error('Unsupported vault KDF: ' + String(vault.kdf));
  }

  function needsKdfUpgrade(vault, targetParams) {
    if (!vault || typeof vault !== 'object') return false;
    const target = validateArgon2Params(targetParams || DEFAULT_ARGON2_PARAMS, false);
    if (vault.version < 4) return true;
    if (vault.kem !== KEM_768) return true;
    if (vault.kdf !== KDF_ARGON2ID) return true;
    if (vault.salt_len !== DEFAULT_SALT_LEN) return true;
    try {
      const a = validateArgon2Params(vault.argon2, true);
      return a.m < target.m || a.t < target.t;
    } catch (_e) {
      return true;
    }
  }

  function normalizeKdfSpec(kdfOrIterations) {
    if (typeof kdfOrIterations === 'number') {
      validateIterations(kdfOrIterations);
      return { kdf: KDF_PBKDF2, iterations: kdfOrIterations };
    }
    if (kdfOrIterations && typeof kdfOrIterations === 'object') {
      if (kdfOrIterations.kdf === KDF_ARGON2ID) {
        return { kdf: KDF_ARGON2ID, argon2: validateArgon2Params(kdfOrIterations.argon2 || DEFAULT_ARGON2_PARAMS, false) };
      }
      if (kdfOrIterations.kdf === KDF_PBKDF2) {
        validateIterations(kdfOrIterations.iterations);
        return { kdf: KDF_PBKDF2, iterations: kdfOrIterations.iterations };
      }
      throw new Error('Unsupported KDF specification.');
    }
    return { kdf: KDF_ARGON2ID, argon2: validateArgon2Params(DEFAULT_ARGON2_PARAMS, false) };
  }

  // --- Length-prefixed encoding & AAD helpers ---

  function lpEncode(input) {
    const bytes = input instanceof Uint8Array ? input : RCCrypto.utf8Encode(String(input == null ? '' : input));
    const out = new Uint8Array(4 + bytes.length);
    const len = bytes.length >>> 0;
    out[0] = (len >>> 24) & 0xff;
    out[1] = (len >>> 16) & 0xff;
    out[2] = (len >>> 8) & 0xff;
    out[3] = len & 0xff;
    out.set(bytes, 4);
    return out;
  }

  function makeVaultV4Aad(vault, field) {
    const a = vault.argon2;
    return RCCrypto.utf8Encode(
      'vault-v4|' +
      (vault.scheme || VAULT_SCHEME_V4) + '|' +
      (vault.kem || KEM_768) + '|' +
      (vault.kdf || KDF_ARGON2ID) + '|' +
      a.m + '|' + a.t + '|' + a.p + '|' + a.v + '|' +
      vault.salt_len + '|' + vault.salt + '|' + field
    );
  }

  function makeVaultV3Aad(argon2, saltB64, field) {
    return RCCrypto.utf8Encode(
      'vault-v3|Argon2id|' + argon2.m + '|' + argon2.t + '|' + argon2.p + '|' + argon2.v + '|' + saltB64 + '|' + field
    );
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

  // --- Vault v4 HKDF-SHA256 Key Schedule ---

  function deriveV4MasterSubkeys(pwOut64, saltBytes) {
    const prk = RCCrypto.hkdfExtractSha256(saltBytes, pwOut64);
    try {
      const kek = RCCrypto.hkdfExpandSha256(prk, KDF_LABELS_V4 + '/kek', 32);
      const pwBind = RCCrypto.hkdfExpandSha256(prk, KDF_LABELS_V4 + '/bind', 32);
      return { kek: kek, pwBind: pwBind };
    } finally {
      prk.fill(0);
    }
  }

  function deriveV4RecordKey(label, ss, pwBind, recSalt, kemCt, v4Context, aadBytes) {
    if (!(ss instanceof Uint8Array) || ss.length !== 32) {
      throw new Error('Vault v4 ML-KEM shared secret must be 32 bytes.');
    }
    if (!(pwBind instanceof Uint8Array) || pwBind.length !== 32) {
      throw new Error('Vault v4 password binding key is missing or invalid.');
    }
    if (!(recSalt instanceof Uint8Array) || recSalt.length !== 32) {
      throw new Error('Vault v4 record salt must be 32 bytes.');
    }
    const ctx = v4Context || {};
    const scheme = ctx.scheme || VAULT_SCHEME_V4;
    const argon2 = ctx.argon2 || DEFAULT_ARGON2_PARAMS;
    const argon2Str = argon2.m + '|' + argon2.t + '|' + argon2.p + '|' + argon2.v;
    const vaultSaltBytes = ctx.saltB64
      ? RCCrypto.b64urlDecode(ctx.saltB64)
      : (ctx.salt instanceof Uint8Array ? ctx.salt : new Uint8Array(0));
    const ctHash = RCCrypto.sha256(kemCt);

    const ikm = RCCrypto.concatBytes(ss, pwBind); // fixed 32 + 32 = 64 bytes
    const info = RCCrypto.concatBytes(
      RCCrypto.utf8Encode(label),
      new Uint8Array([0x00]),
      lpEncode(scheme),
      lpEncode(argon2Str),
      lpEncode(vaultSaltBytes),
      lpEncode(ctHash),
      lpEncode(aadBytes || new Uint8Array(0))
    );
    try {
      return RCCrypto.hkdfSha256(ikm, recSalt, info, 32);
    } finally {
      ikm.fill(0);
    }
  }

  // --- KDF Execution (WASM Argon2id -> Node native -> pure JS) ---

  function deriveKekArgon2Sync(password, saltBytes, argon2, opts, keyLen) {
    const o = opts || {};
    const outLen = keyLen || 32;
    const nodeCrypto = getNodeCrypto();
    if (!o.forcePureJs && !o.forceWasm && nodeCrypto && typeof nodeCrypto.argon2Sync === 'function') {
      const buf = nodeCrypto.argon2Sync('argon2id', {
        message: password,
        nonce: saltBytes,
        memory: argon2.m,
        passes: argon2.t,
        parallelism: argon2.p,
        tagLength: outLen
      });
      return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength).slice();
    }
    return Argon2id.hash({
      password: password,
      salt: saltBytes,
      m: argon2.m,
      t: argon2.t,
      p: argon2.p,
      tagLength: outLen,
      backend: o.forcePureJs ? 'js' : 'auto'
    });
  }

  function assertValidSalt(saltBytes, expectedLen) {
    if (!(saltBytes instanceof Uint8Array)) {
      throw new Error('Vault salt is invalid.');
    }
    if (expectedLen != null) {
      if (saltBytes.length !== expectedLen) {
        throw new Error('Vault salt length mismatch.');
      }
      return;
    }
    if (saltBytes.length !== LEGACY_SALT_LEN && saltBytes.length !== DEFAULT_SALT_LEN) {
      throw new Error('Vault salt is invalid.');
    }
  }

  function deriveKek(password, saltBytes, kdfOrIterations, options) {
    const opts = options || {};
    if (typeof password !== 'string' || !password) {
      throw new Error('Please enter your password.');
    }
    assertValidSalt(saltBytes, opts.expectedSaltLen);
    const keyLen = opts.keyLen || 32;
    const spec = normalizeKdfSpec(kdfOrIterations);
    if (spec.kdf === KDF_ARGON2ID) {
      return deriveKekArgon2Sync(password, saltBytes, spec.argon2, opts, keyLen);
    }
    const nodeCrypto = getNodeCrypto();
    if (nodeCrypto && typeof nodeCrypto.pbkdf2Sync === 'function') {
      const buf = nodeCrypto.pbkdf2Sync(password, saltBytes, spec.iterations, keyLen, 'sha256');
      return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength).slice();
    }
    return RCCrypto.pbkdf2Sha256(password, saltBytes, spec.iterations, keyLen);
  }

  async function deriveKekAsync(password, saltBytes, kdfOrIterations, options) {
    const opts = options || {};
    if (typeof password !== 'string' || !password) {
      throw new Error('Please enter your password.');
    }
    assertValidSalt(saltBytes, opts.expectedSaltLen);
    const keyLen = opts.keyLen || 32;
    const spec = normalizeKdfSpec(kdfOrIterations);

    if (spec.kdf === KDF_ARGON2ID) {
      if (opts.workerUrl && typeof Worker !== 'undefined' && !opts.forcePureJs) {
        try {
          return await deriveKekViaWorker(password, saltBytes, spec, opts.workerUrl, keyLen);
        } catch (_e) {
          // Fall through to Node native / WASM / pure JS
        }
      }
      const nodeCrypto = getNodeCrypto();
      if (!opts.forcePureJs && !opts.forceWasm && nodeCrypto && typeof nodeCrypto.argon2 === 'function') {
        try {
          const buf = await new Promise(function (resolve, reject) {
            nodeCrypto.argon2('argon2id', {
              message: password,
              nonce: saltBytes,
              memory: spec.argon2.m,
              passes: spec.argon2.t,
              parallelism: spec.argon2.p,
              tagLength: keyLen
            }, function (err, derivedKey) {
              if (err) reject(err);
              else resolve(derivedKey);
            });
          });
          return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength).slice();
        } catch (_e) {
          // Fall through to sync
        }
      }
      return deriveKekArgon2Sync(password, saltBytes, spec.argon2, opts, keyLen);
    }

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
          { name: 'PBKDF2', salt: saltBytes, iterations: spec.iterations, hash: 'SHA-256' },
          keyMaterial,
          keyLen * 8
        );
        return new Uint8Array(bits);
      } catch (_e) {
        // Fall through to Worker / pure JS
      }
    }
    if (opts.workerUrl && typeof Worker !== 'undefined' && !opts.forcePureJs) {
      try {
        return await deriveKekViaWorker(password, saltBytes, spec, opts.workerUrl, keyLen);
      } catch (_e) {
        // Fall through to sync fallback
      }
    }
    return deriveKek(password, saltBytes, spec, opts);
  }

  function deriveKekViaWorker(password, saltBytes, spec, workerUrl, keyLen) {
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
          reject(new Error((data && data.error) || 'KDF worker failed.'));
        }
      };
      worker.onerror = function (err) {
        worker.terminate();
        reject(err && err.message ? new Error(err.message) : new Error('KDF worker error.'));
      };
      const payload = {
        kdf: spec.kdf,
        password: password,
        salt: saltBytes.slice().buffer,
        keyLen: keyLen || 32
      };
      if (spec.kdf === KDF_ARGON2ID) {
        payload.argon2 = { m: spec.argon2.m, t: spec.argon2.t, p: spec.argon2.p, v: spec.argon2.v };
      } else {
        payload.iterations = spec.iterations;
      }
      worker.postMessage(payload);
    });
  }

  // --- Vault Record Builders ---

  function buildVaultRecordFromKek(kek, salt, iterations, ek, dk, sentinel) {
    const verifier = RCCrypto.encryptText(kek, sentinel);
    const wrapped_dk = RCCrypto.encryptText(kek, RCCrypto.b64urlEncode(dk));
    return {
      version: 2,
      scheme: VAULT_SCHEME_V2,
      kdf: KDF_PBKDF2,
      iterations: iterations,
      salt: RCCrypto.b64urlEncode(salt),
      ek: RCCrypto.b64urlEncode(ek),
      wrapped_dk: wrapped_dk,
      verifier: verifier
    };
  }

  function buildVaultRecordV3FromKek(kek, salt, argon2, ek, dk, sentinel) {
    const saltB64 = RCCrypto.b64urlEncode(salt);
    const vEnc = RCCrypto.aes256GcmEncrypt(
      kek,
      RCCrypto.utf8Encode(sentinel),
      null,
      makeVaultV3Aad(argon2, saltB64, 'verifier')
    );
    const dkEnc = RCCrypto.aes256GcmEncrypt(
      kek,
      RCCrypto.utf8Encode(RCCrypto.b64urlEncode(dk)),
      null,
      makeVaultV3Aad(argon2, saltB64, 'wrapped_dk')
    );
    return {
      version: 3,
      scheme: VAULT_SCHEME_V3,
      kdf: KDF_ARGON2ID,
      argon2: { m: argon2.m, t: argon2.t, p: argon2.p, v: 19 },
      salt: saltB64,
      ek: RCCrypto.b64urlEncode(ek),
      wrapped_dk: {
        iv: RCCrypto.b64urlEncode(dkEnc.iv),
        tag: RCCrypto.b64urlEncode(dkEnc.tag),
        ciphertext: RCCrypto.b64urlEncode(dkEnc.ciphertext)
      },
      verifier: {
        iv: RCCrypto.b64urlEncode(vEnc.iv),
        tag: RCCrypto.b64urlEncode(vEnc.tag),
        ciphertext: RCCrypto.b64urlEncode(vEnc.ciphertext)
      }
    };
  }

  function buildVaultRecordV4FromPwOut(pwOut64, salt, argon2, ek, dk, sentinel) {
    const saltB64 = RCCrypto.b64urlEncode(salt);
    const { kek, pwBind } = deriveV4MasterSubkeys(pwOut64, salt);
    try {
      const vault = {
        version: 4,
        scheme: VAULT_SCHEME_V4,
        kem: KEM_768,
        kdf: KDF_ARGON2ID,
        argon2: { m: argon2.m, t: argon2.t, p: argon2.p, v: 19, impl: 'any' },
        salt_len: salt.length,
        salt: saltB64,
        kdf_labels: KDF_LABELS_V4,
        hkdf_hash: HKDF_HASH_V4,
        ek: RCCrypto.b64urlEncode(ek)
      };
      const vEnc = RCCrypto.aes256GcmEncrypt(
        kek,
        RCCrypto.utf8Encode(sentinel),
        null,
        makeVaultV4Aad(vault, 'verifier')
      );
      const dkEnc = RCCrypto.aes256GcmEncrypt(
        kek,
        RCCrypto.utf8Encode(RCCrypto.b64urlEncode(dk)),
        null,
        makeVaultV4Aad(vault, 'wrapped_dk')
      );
      vault.wrapped_dk = {
        iv: RCCrypto.b64urlEncode(dkEnc.iv),
        tag: RCCrypto.b64urlEncode(dkEnc.tag),
        ciphertext: RCCrypto.b64urlEncode(dkEnc.ciphertext)
      };
      vault.verifier = {
        iv: RCCrypto.b64urlEncode(vEnc.iv),
        tag: RCCrypto.b64urlEncode(vEnc.tag),
        ciphertext: RCCrypto.b64urlEncode(vEnc.ciphertext)
      };
      return { vault: vault, pwBind: pwBind };
    } finally {
      kek.fill(0);
    }
  }

  function resolveCreateSpec(p) {
    if (p.kdf === KDF_PBKDF2) {
      const iterations = p.iterations != null ? p.iterations : DEFAULT_PROFILE_ITERATIONS;
      validateIterations(iterations);
      return { version: 2, kdf: KDF_PBKDF2, iterations: iterations, saltLen: LEGACY_SALT_LEN };
    }
    const argon2 = validateArgon2Params(p.argon2 || DEFAULT_ARGON2_PARAMS, false);
    const version = p.version === 3 ? 3 : 4;
    const saltLen = version === 3 ? LEGACY_SALT_LEN : DEFAULT_SALT_LEN;
    return { version: version, kdf: KDF_ARGON2ID, argon2: argon2, saltLen: saltLen };
  }

  function createVaultRecord(params) {
    const p = params || {};
    const spec = resolveCreateSpec(p);
    const sentinel = String(p.sentinel || '');
    if (!sentinel) throw new Error('Vault sentinel is required.');
    const salt = p.salt instanceof Uint8Array ? p.salt : RCCrypto.randomBytes(spec.saltLen);
    const keyLen = spec.version === 4 ? 64 : 32;
    const kdfOpts = Object.assign({}, p.kdfOptions, { keyLen: keyLen, expectedSaltLen: spec.saltLen });
    const kdfOut = deriveKek(p.password, salt, spec, kdfOpts);
    try {
      if (spec.version === 4) {
        const res = buildVaultRecordV4FromPwOut(kdfOut, salt, spec.argon2, p.ek, p.dk, sentinel);
        if (p.returnPwBind) return res;
        res.pwBind.fill(0);
        return res.vault;
      }
      if (spec.kdf === KDF_ARGON2ID) {
        return buildVaultRecordV3FromKek(kdfOut, salt, spec.argon2, p.ek, p.dk, sentinel);
      }
      return buildVaultRecordFromKek(kdfOut, salt, spec.iterations, p.ek, p.dk, sentinel);
    } finally {
      kdfOut.fill(0);
    }
  }

  async function createVaultRecordAsync(params) {
    const p = params || {};
    const spec = resolveCreateSpec(p);
    const sentinel = String(p.sentinel || '');
    if (!sentinel) throw new Error('Vault sentinel is required.');
    const salt = p.salt instanceof Uint8Array ? p.salt : RCCrypto.randomBytes(spec.saltLen);
    const keyLen = spec.version === 4 ? 64 : 32;
    const kdfOpts = Object.assign({}, p.kdfOptions, { keyLen: keyLen, expectedSaltLen: spec.saltLen });
    const kdfOut = await deriveKekAsync(p.password, salt, spec, kdfOpts);
    try {
      if (spec.version === 4) {
        const res = buildVaultRecordV4FromPwOut(kdfOut, salt, spec.argon2, p.ek, p.dk, sentinel);
        if (p.returnPwBind) return res;
        res.pwBind.fill(0);
        return res.vault;
      }
      if (spec.kdf === KDF_ARGON2ID) {
        return buildVaultRecordV3FromKek(kdfOut, salt, spec.argon2, p.ek, p.dk, sentinel);
      }
      return buildVaultRecordFromKek(kdfOut, salt, spec.iterations, p.ek, p.dk, sentinel);
    } finally {
      kdfOut.fill(0);
    }
  }

  function isGcmFieldObj(field) {
    return Boolean(
      field &&
      typeof field === 'object' &&
      typeof field.iv === 'string' &&
      typeof field.tag === 'string' &&
      typeof field.ciphertext === 'string'
    );
  }

  function unwrapWithKek(kdfOut, saltBytes, vault, sentinel) {
    let dk = null;
    let ek = null;
    let pwBind = null;
    let kek = null;
    const isV4 = vault.version === 4;
    const isV3 = !isV4 && (vault.version === 3 || vault.kdf === KDF_ARGON2ID);
    const kemMod = isV4 ? MLKEM768 : MLKEM512;
    const kemName = isV4 ? KEM_768 : KEM_512;

    try {
      if (isV4) {
        const sub = deriveV4MasterSubkeys(kdfOut, saltBytes);
        kek = sub.kek;
        pwBind = sub.pwBind;
      } else {
        kek = kdfOut;
      }

      let decryptedSentinel;
      if (isV4 || isV3) {
        if (!isGcmFieldObj(vault.verifier)) {
          throw new Error('Vault verifier is malformed.');
        }
        try {
          const aad = isV4
            ? makeVaultV4Aad(vault, 'verifier')
            : makeVaultV3Aad(vault.argon2, vault.salt, 'verifier');
          const pt = RCCrypto.aes256GcmDecrypt(
            kek,
            RCCrypto.b64urlDecode(vault.verifier.iv),
            RCCrypto.b64urlDecode(vault.verifier.ciphertext),
            RCCrypto.b64urlDecode(vault.verifier.tag),
            aad
          );
          decryptedSentinel = RCCrypto.utf8Decode(pt);
        } catch (_e) {
          throw new Error('Incorrect password.');
        }
      } else {
        try {
          decryptedSentinel = RCCrypto.decryptText(kek, vault.verifier);
        } catch (_e) {
          throw new Error('Incorrect password.');
        }
      }
      if (decryptedSentinel !== sentinel) {
        throw new Error('Incorrect password.');
      }
      if (typeof vault.ek !== 'string' || !vault.wrapped_dk) {
        throw new Error('Vault key material is missing or corrupted.');
      }
      try {
        let dkB64;
        if (isV4 || isV3) {
          if (!isGcmFieldObj(vault.wrapped_dk)) {
            throw new Error('Vault wrapped key is malformed.');
          }
          const dkAad = isV4
            ? makeVaultV4Aad(vault, 'wrapped_dk')
            : makeVaultV3Aad(vault.argon2, vault.salt, 'wrapped_dk');
          const dkPt = RCCrypto.aes256GcmDecrypt(
            kek,
            RCCrypto.b64urlDecode(vault.wrapped_dk.iv),
            RCCrypto.b64urlDecode(vault.wrapped_dk.ciphertext),
            RCCrypto.b64urlDecode(vault.wrapped_dk.tag),
            dkAad
          );
          dkB64 = RCCrypto.utf8Decode(dkPt);
        } else {
          if (typeof vault.wrapped_dk !== 'string') {
            throw new Error('Vault v2 key material is missing or corrupted.');
          }
          dkB64 = RCCrypto.decryptText(kek, vault.wrapped_dk);
        }
        dk = RCCrypto.b64urlDecode(dkB64);
        ek = RCCrypto.b64urlDecode(vault.ek);
      } catch (_e) {
        throw new Error('Failed to unwrap ' + kemName + ' vault keys.');
      }
      if (!kemMod.checkEncapsKey(ek) || !kemMod.checkDecapsKey(dk)) {
        throw new Error(kemName + ' vault keys failed FIPS 203 validation.');
      }
      const keys = {
        ek: ek,
        dk: dk,
        kem: kemName,
        version: isV4 ? 4 : (isV3 ? 3 : 2)
      };
      if (isV4) {
        keys.pwBind = pwBind;
        keys.v4Context = {
          scheme: vault.scheme,
          argon2: { m: vault.argon2.m, t: vault.argon2.t, p: vault.argon2.p, v: vault.argon2.v },
          saltB64: vault.salt,
          saltLen: vault.salt_len
        };
        pwBind = null;
      }
      ek = null;
      dk = null;
      return keys;
    } finally {
      if (isV4 && kek) kek.fill(0);
      if (pwBind) pwBind.fill(0);
      if (dk) dk.fill(0);
      if (ek) ek.fill(0);
    }
  }

  function verifyAndUnwrapVault(params) {
    const p = params || {};
    const vault = p.vault;
    const sentinel = String(p.sentinel || '');
    if (!vault || !vault.salt || !vault.verifier) {
      throw new Error('Encrypted vault is not configured.');
    }
    const spec = validateVaultKdf(vault);
    const salt = RCCrypto.b64urlDecode(vault.salt);
    const keyLen = spec.version === 4 ? 64 : 32;
    const kdfOpts = Object.assign({}, p.kdfOptions, { keyLen: keyLen, expectedSaltLen: spec.salt_len });
    const kdfOut = deriveKek(p.password, salt, spec, kdfOpts);
    try {
      return unwrapWithKek(kdfOut, salt, vault, sentinel);
    } finally {
      kdfOut.fill(0);
    }
  }

  async function verifyAndUnwrapVaultAsync(params) {
    const p = params || {};
    const vault = p.vault;
    const sentinel = String(p.sentinel || '');
    if (!vault || !vault.salt || !vault.verifier) {
      throw new Error('Encrypted vault is not configured.');
    }
    const spec = validateVaultKdf(vault);
    const salt = RCCrypto.b64urlDecode(vault.salt);
    const keyLen = spec.version === 4 ? 64 : 32;
    const kdfOpts = Object.assign({}, p.kdfOptions, { keyLen: keyLen, expectedSaltLen: spec.salt_len });
    const kdfOut = await deriveKekAsync(p.password, salt, spec, kdfOpts);
    try {
      return unwrapWithKek(kdfOut, salt, vault, sentinel);
    } finally {
      kdfOut.fill(0);
    }
  }

  function rewrapVaultKey(params) {
    const p = params || {};
    return createVaultRecord({
      password: p.newPassword,
      ek: p.ek,
      dk: p.dk,
      sentinel: p.sentinel,
      version: p.version,
      kdf: p.kdf || KDF_ARGON2ID,
      argon2: p.argon2,
      iterations: p.iterations,
      returnPwBind: p.returnPwBind,
      kdfOptions: p.kdfOptions
    });
  }

  async function rewrapVaultKeyAsync(params) {
    const p = params || {};
    return createVaultRecordAsync({
      password: p.newPassword,
      ek: p.ek,
      dk: p.dk,
      sentinel: p.sentinel,
      version: p.version,
      kdf: p.kdf || KDF_ARGON2ID,
      argon2: p.argon2,
      iterations: p.iterations,
      returnPwBind: p.returnPwBind,
      kdfOptions: p.kdfOptions
    });
  }

  // --- Record Encryption (v4 hybrid HKDF-SHA256 + ML-KEM-768, legacy v2/v3 read/write) ---

  function encryptRecord(ekOrCtx, plaintext, aad) {
    if (ekOrCtx && !(ekOrCtx instanceof Uint8Array) && ekOrCtx.ek && ekOrCtx.pwBind) {
      const { ss, ct } = MLKEM768.encaps(ekOrCtx.ek);
      const recSalt = RCCrypto.randomBytes(32);
      const aadBytes = toAadBytes(aad);
      let aesKey = null;
      try {
        aesKey = deriveV4RecordKey(
          KDF_LABELS_V4 + '/record-key',
          ss,
          ekOrCtx.pwBind,
          recSalt,
          ct,
          ekOrCtx.v4Context,
          aadBytes
        );
        const ptBytes = toPlainBytes(plaintext);
        const { iv, ciphertext, tag } = RCCrypto.aes256GcmEncrypt(aesKey, ptBytes, null, aadBytes);
        return {
          encrypted: true,
          version: 4,
          alg: VAULT_ALG_V4,
          kem: KEM_768,
          kem_ct: RCCrypto.b64urlEncode(ct),
          rec_salt: RCCrypto.b64urlEncode(recSalt),
          iv: RCCrypto.b64urlEncode(iv),
          tag: RCCrypto.b64urlEncode(tag),
          ciphertext: RCCrypto.b64urlEncode(ciphertext)
        };
      } finally {
        ss.fill(0);
        if (aesKey) aesKey.fill(0);
      }
    }

    // Legacy ML-KEM-512 path (used when raw ek Uint8Array is passed)
    const { ss, ct } = MLKEM512.encaps(ekOrCtx);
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

  function decryptRecord(dkOrCtx, envelope, aad, asBytes) {
    if (!envelope || typeof envelope !== 'object' || !envelope.encrypted) {
      throw new Error('Encrypted vault payload is malformed.');
    }
    if (typeof envelope.kem_ct !== 'string' || typeof envelope.ciphertext !== 'string') {
      throw new Error('Encrypted vault payload is malformed.');
    }

    if (envelope.version === 4 || envelope.alg === VAULT_ALG_V4) {
      if (typeof envelope.rec_salt !== 'string' || typeof envelope.iv !== 'string' || typeof envelope.tag !== 'string') {
        throw new Error('Encrypted Vault v4 payload is missing required fields.');
      }
      if (!dkOrCtx || (dkOrCtx instanceof Uint8Array) || !dkOrCtx.dk || !dkOrCtx.pwBind) {
        throw new Error('Vault v4 decryption requires both dk and pwBind.');
      }
      const kemCt = RCCrypto.b64urlDecode(envelope.kem_ct);
      const recSalt = RCCrypto.b64urlDecode(envelope.rec_salt);
      const iv = RCCrypto.b64urlDecode(envelope.iv);
      const tag = RCCrypto.b64urlDecode(envelope.tag);
      const ct = RCCrypto.b64urlDecode(envelope.ciphertext);
      const aadBytes = toAadBytes(aad);
      const ss = MLKEM768.decaps(dkOrCtx.dk, kemCt);
      let aesKey = null;
      try {
        aesKey = deriveV4RecordKey(
          KDF_LABELS_V4 + '/record-key',
          ss,
          dkOrCtx.pwBind,
          recSalt,
          kemCt,
          dkOrCtx.v4Context,
          aadBytes
        );
        const ptBytes = RCCrypto.aes256GcmDecrypt(aesKey, iv, ct, tag, aadBytes);
        return asBytes ? ptBytes : RCCrypto.utf8Decode(ptBytes);
      } finally {
        ss.fill(0);
        if (aesKey) aesKey.fill(0);
      }
    }

    // Legacy v2/v3 ML-KEM-512 path
    const dk = (dkOrCtx instanceof Uint8Array) ? dkOrCtx : (dkOrCtx && dkOrCtx.dk);
    if (!dk) {
      throw new Error('Decryption key is missing.');
    }
    const kemCt = RCCrypto.b64urlDecode(envelope.kem_ct);
    const ss = MLKEM512.decaps(dk, kemCt);
    try {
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

  // Chunked binary encryption: one ML-KEM encapsulation per blob,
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

  function encryptChunkedBytes(ekOrCtx, dataBytes, aadPrefix, chunkSize) {
    const input = dataBytes instanceof Uint8Array ? dataBytes : new Uint8Array(dataBytes);
    const size = (Number.isInteger(chunkSize) && chunkSize > 0) ? chunkSize : DEFAULT_CHUNK_SIZE;
    const prefix8 = RCCrypto.randomBytes(8);
    const isV4 = Boolean(ekOrCtx && !(ekOrCtx instanceof Uint8Array) && ekOrCtx.ek && ekOrCtx.pwBind);

    if (isV4) {
      const { ss, ct } = MLKEM768.encaps(ekOrCtx.ek);
      const recSalt = RCCrypto.randomBytes(32);
      const prefixBytes = toAadBytes(String(aadPrefix || ''));
      let aesKey = null;
      try {
        aesKey = deriveV4RecordKey(
          KDF_LABELS_V4 + '/chunk-key',
          ss,
          ekOrCtx.pwBind,
          recSalt,
          ct,
          ekOrCtx.v4Context,
          prefixBytes
        );
        const totalChunks = Math.max(1, Math.ceil(input.length / size));
        const chunks = [];
        for (let i = 0; i < totalChunks; i++) {
          const start = i * size;
          const end = Math.min(input.length, start + size);
          const slice = input.subarray(start, end);
          const iv = makeChunkIv(prefix8, i);
          const aad = RCCrypto.utf8Encode(String(aadPrefix || '') + '|' + i + '|' + totalChunks);
          const enc = RCCrypto.aes256GcmEncrypt(aesKey, slice, iv, aad);
          chunks.push({
            c: RCCrypto.b64urlEncode(enc.ciphertext),
            t: RCCrypto.b64urlEncode(enc.tag)
          });
        }
        return {
          encrypted: true,
          version: 4,
          alg: VAULT_ALG_CHUNKED_V4,
          kem: KEM_768,
          kem_ct: RCCrypto.b64urlEncode(ct),
          rec_salt: RCCrypto.b64urlEncode(recSalt),
          nonce: RCCrypto.b64urlEncode(prefix8),
          chunkSize: size,
          totalLength: input.length,
          chunks: chunks
        };
      } finally {
        ss.fill(0);
        if (aesKey) aesKey.fill(0);
      }
    }

    const { ss, ct } = MLKEM512.encaps(ekOrCtx);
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

  function decryptChunkedBytes(dkOrCtx, envelope, aadPrefix) {
    if (!envelope || !envelope.encrypted) {
      throw new Error('Encrypted chunked payload is malformed.');
    }
    const isV4 = envelope.version === 4 || envelope.alg === VAULT_ALG_CHUNKED_V4;
    if (!isV4 && envelope.alg !== VAULT_ALG_CHUNKED_V2) {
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
    let ss = null;
    let aesKey = null;

    try {
      if (isV4) {
        if (typeof envelope.rec_salt !== 'string') {
          throw new Error('Encrypted chunked v4 payload is missing rec_salt.');
        }
        if (!dkOrCtx || (dkOrCtx instanceof Uint8Array) || !dkOrCtx.dk || !dkOrCtx.pwBind) {
          throw new Error('Vault v4 chunked decryption requires both dk and pwBind.');
        }
        const recSalt = RCCrypto.b64urlDecode(envelope.rec_salt);
        const prefixBytes = toAadBytes(String(aadPrefix || ''));
        ss = MLKEM768.decaps(dkOrCtx.dk, kemCt);
        aesKey = deriveV4RecordKey(
          KDF_LABELS_V4 + '/chunk-key',
          ss,
          dkOrCtx.pwBind,
          recSalt,
          kemCt,
          dkOrCtx.v4Context,
          prefixBytes
        );
      } else {
        const dk = (dkOrCtx instanceof Uint8Array) ? dkOrCtx : (dkOrCtx && dkOrCtx.dk);
        if (!dk) throw new Error('Decryption key is missing.');
        ss = MLKEM512.decaps(dk, kemCt);
        aesKey = ss;
      }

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
          aesKey,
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
      if (aesKey && aesKey !== ss) aesKey.fill(0);
      if (ss) ss.fill(0);
    }
  }

  function runCryptoSelfTest() {
    // 1. ML-KEM-768 and ML-KEM-512 FIPS 203 self-tests
    if (typeof MLKEM768.runSelfTests === 'function') {
      const res768 = MLKEM768.runSelfTests();
      if (res768 && res768.ok === false) throw new Error('ML-KEM-768 self-test failed.');
    }
    if (typeof MLKEM512.runSelfTests === 'function') {
      const res512 = MLKEM512.runSelfTests();
      if (res512 && res512.ok === false) throw new Error('ML-KEM-512 self-test failed.');
    }
    // 2. Hybrid v4 KEM-768 + HKDF-SHA256 + AES-256-GCM + AAD round-trip and tamper rejection
    const { ek, dk } = MLKEM768.keyGen();
    const pwBind = RCCrypto.randomBytes(32);
    const saltB64 = RCCrypto.b64urlEncode(RCCrypto.randomBytes(DEFAULT_SALT_LEN));
    const ctx = { ek, dk, pwBind, v4Context: { scheme: VAULT_SCHEME_V4, argon2: DEFAULT_ARGON2_PARAMS, saltB64, saltLen: DEFAULT_SALT_LEN } };
    try {
      const msg = 'carnsi-selftest-' + RCCrypto.bytesToHex(RCCrypto.randomBytes(8));
      const env = encryptRecord(ctx, msg, 'selftest|kat|1');
      const dec = decryptRecord(ctx, env, 'selftest|kat|1');
      if (dec !== msg) throw new Error('Vault v4 AES-256-GCM round-trip mismatch.');
      let rejected = false;
      try {
        decryptRecord(ctx, env, 'selftest|kat|2');
      } catch (_e) {
        rejected = true;
      }
      if (!rejected) throw new Error('AAD tamper check failed.');
    } finally {
      ek.fill(0);
      dk.fill(0);
      pwBind.fill(0);
    }
    // 3. Argon2id RFC 9106 §5.3 self-test (WASM + pure JS)
    Argon2id.runSelfTest();
    // 4. HKDF-SHA256 sanity check (RFC 5869 TC3)
    const hkdfCheck = RCCrypto.hkdfSha256(new Uint8Array(22).fill(0x0b), new Uint8Array(0), new Uint8Array(0), 42);
    if (RCCrypto.bytesToHex(hkdfCheck) !== '8da4e775a563c18f715f802a063c5a31b8a11f5c5ee1879ec3454e5f3c738d2d9d201395faa4b61a96c8') {
      throw new Error('HKDF-SHA256 self-test failed.');
    }
    // 5. Legacy PBKDF2-HMAC-SHA256 sanity check
    const dkCheck = RCCrypto.pbkdf2Sha256('password', new Uint8Array(16), 1, 32);
    if (!(dkCheck instanceof Uint8Array) || dkCheck.length !== 32) {
      throw new Error('PBKDF2 self-test failed.');
    }
    dkCheck.fill(0);
    return { ok: true, scheme: VAULT_SCHEME_V4, kem: KEM_768, kdf: KDF_ARGON2ID };
  }

  return {
    VAULT_SCHEME_V4,
    VAULT_SCHEME_V3,
    VAULT_SCHEME_V2,
    VAULT_ALG_V4,
    VAULT_ALG_CHUNKED_V4,
    VAULT_ALG_V2,
    VAULT_ALG_CHUNKED_V2,
    KEM_768,
    KEM_512,
    KDF_ARGON2ID,
    KDF_PBKDF2,
    KDF_LABELS_V4,
    HKDF_HASH_V4,
    DEFAULT_SALT_LEN,
    LEGACY_SALT_LEN,
    DEFAULT_ARGON2_PARAMS,
    MIN_ARGON2_MEMORY,
    MAX_ARGON2_MEMORY,
    MIN_ARGON2_TIME,
    MAX_ARGON2_TIME,
    MIN_ARGON2_PARALLELISM,
    MAX_ARGON2_PARALLELISM,
    DEFAULT_TODO_ITERATIONS,
    DEFAULT_PROFILE_ITERATIONS,
    MIN_ITERATIONS,
    MAX_ITERATIONS,
    DEFAULT_CHUNK_SIZE,
    validateIterations,
    validateArgon2Params,
    validateVaultKdf,
    needsKdfUpgrade,
    makeVaultV4Aad,
    deriveV4MasterSubkeys,
    deriveV4RecordKey,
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
