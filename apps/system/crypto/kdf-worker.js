/* ==========================================================================
   apps/system/crypto/kdf-worker.js
   Same-origin Web Worker for off-main-thread KDF derivation:
     - Argon2id (default, in-repo AssemblyScript WASM with pure-JS fallback)
     - PBKDF2-HMAC-SHA256 (legacy compatibility)
   ========================================================================== */
'use strict';

importScripts('./rccrypto.js', './argon2id-wasm.js', './argon2id.js');

self.onmessage = async function (ev) {
  const data = ev && ev.data;
  try {
    if (!data || typeof data.password !== 'string' || !data.salt) {
      throw new Error('Invalid KDF worker request.');
    }
    const salt = new Uint8Array(data.salt);
    const keyLen = Number(data.keyLen) || 32;
    const kdf = data.kdf || 'PBKDF2-HMAC-SHA256';
    let derived;

    if (kdf === 'Argon2id') {
      const a = data.argon2 || {};
      derived = self.Argon2id.hash({
        password: data.password,
        salt: salt,
        m: Number(a.m),
        t: Number(a.t),
        p: Number(a.p),
        tagLength: keyLen
      });
    } else if (kdf === 'PBKDF2-HMAC-SHA256') {
      const iterations = Number(data.iterations);
      if (self.crypto && self.crypto.subtle) {
        const keyMaterial = await self.crypto.subtle.importKey(
          'raw',
          self.RCCrypto.utf8Encode(data.password),
          { name: 'PBKDF2' },
          false,
          ['deriveBits']
        );
        const bits = await self.crypto.subtle.deriveBits(
          { name: 'PBKDF2', salt: salt, iterations: iterations, hash: 'SHA-256' },
          keyMaterial,
          keyLen * 8
        );
        derived = new Uint8Array(bits);
      } else {
        derived = self.RCCrypto.pbkdf2Sha256(data.password, salt, iterations, keyLen);
      }
    } else {
      throw new Error('Unsupported KDF: ' + kdf);
    }

    const buf = derived.buffer.slice(derived.byteOffset, derived.byteOffset + derived.byteLength);
    derived.fill(0);
    self.postMessage({ ok: true, key: buf }, [buf]);
  } catch (err) {
    self.postMessage({ ok: false, error: err && err.message ? err.message : String(err) });
  }
};
