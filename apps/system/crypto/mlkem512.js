/**
 * Backwards-compatible shim for ML-KEM-512 (NIST FIPS 203 Category 1).
 * Single source of truth lives in apps/system/crypto/mlkem.js.
 */
(function (root) {
  'use strict';
  const mod = (root && root.MLKEM) || (typeof require === 'function' ? require('./mlkem.js') : null);
  if (!mod || !mod.MLKEM512) {
    throw new Error('mlkem.js must be loaded before mlkem512.js');
  }
  const MLKEM512 = mod.MLKEM512;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = MLKEM512;
  }
  if (root) {
    root.MLKEM512 = MLKEM512;
  }
})(typeof window !== 'undefined' ? window : globalThis);
