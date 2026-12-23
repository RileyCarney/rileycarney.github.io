/* ==========================================================================
   apps/system/crypto/pbkdf2-worker.js
   Same-origin Web Worker for off-main-thread PBKDF2-HMAC-SHA256 derivation.
   Uses self.crypto.subtle when available, otherwise falls back to rccrypto.js.
   ========================================================================== */
'use strict';

importScripts('./rccrypto.js');

self.onmessage = async function (ev) {
  const data = ev && ev.data;
  try {
    if (!data || typeof data.password !== 'string' || !data.salt) {
      throw new Error('Invalid PBKDF2 worker request.');
    }
    const salt = new Uint8Array(data.salt);
    const iterations = Number(data.iterations);
    const keyLen = Number(data.keyLen) || 32;
    let derived;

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

    const buf = derived.buffer.slice(derived.byteOffset, derived.byteOffset + derived.byteLength);
    self.postMessage({ ok: true, key: buf }, [buf]);
  } catch (err) {
    self.postMessage({ ok: false, error: err && err.message ? err.message : String(err) });
  }
};
