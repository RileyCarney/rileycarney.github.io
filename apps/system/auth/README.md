# Authentication & Per-User Post-Quantum Encryption (`apps/system/auth/`)

This directory implements the APPS.EXE startup POST sequence, scrollable profile-tile login screen, protected-app login modal, and per-user encrypted storage layer using the same hybrid scheme as `to-do-list`:

- **Key Derivation:** Argon2id (RFC 9106, in-repo AssemblyScript WASM `apps/system/crypto/argon2id-wasm.js` with pure-JS fallback `argon2id.js`, **128 MiB memory, t=3 passes, p=1 lane, v=19**; **32-byte** random salt) via a same-origin Web Worker (`kdf-worker.js`). Legacy PBKDF2-HMAC-SHA256 and Vault v3 records remain readable and are transparently upgraded to Vault v4 on login.
  - WASM scalar SHA-256: `bc763c75371b8030406dcd3cc421e01d642480345696e38de2010ac11d26c500` (7568 bytes)
  - WASM SIMD SHA-256: `58407d07c97e5cc93d06efb3a95468ceee5a767c765de6f371a3d47cef3e62f4` (7679 bytes)
- **Post-Quantum KEM:** ML-KEM-768 (NIST FIPS 203 Category 3), shared from `apps/system/crypto/mlkem.js` (`mlkem512.js` kept as a shim for legacy v2/v3 decryption).
- **Hybrid Key Combining:** HKDF-SHA256 (`rc-vault/v4`) derives separate `kek`, `pw_bind`, `record-key`, and `chunk-key` subkeys from both the Argon2id output and the ML-KEM-768 shared secret, bound to `rec_salt`, `SHA-256(kem_ct)`, vault salt, Argon2id parameters (`m`, `t`, `p`, `v`), scheme, and AAD.
- **Authenticated Encryption:** AES-256-GCM with per-record fresh random 12-byte IVs, fresh ML-KEM-768 encapsulation + 32-byte `rec_salt` per record, and AAD binding (`userId|store|key`). Large binary blobs (>= 256 KB) use 1 MiB chunked encryption with per-chunk counter-derived IVs and chunk indices in AAD. Exported Vault v4 data is unreadable by older builds.

## Architecture

- `protected-apps.js` — Single registry of protected personal-data apps, managed `localStorage` keys, and managed IndexedDB databases.
- `inventory.js` — Dev-only Node CLI audit verifying every app using `localStorage` or `indexedDB` is classified in `protected-apps.js`.
- `profiles.js` — Profile registry (`carnsi_profiles_v1`), validation, persisted exponential backoff, password re-wrapping, deletion, and `.profile` export/import bundles.
- `session.js` — In-memory session holding ML-KEM-768 keys and `pwBind` inside a private closure, zeroed on lock, logout, idle timeout (off by default; configurable in Settings), or `pagehide`. When idle timeout is off, an encrypted IndexedDB session cache (`carnsi_session_cache_v1`, wrapped by a non-extractable Web Crypto AES-GCM key) keeps the session restorable for up to 30 minutes across reloads/tab closes unless explicitly locked or logged out.
- `secure-storage.js` — `localStorage` cache/write-through and IndexedDB wrapper namespaced under `u:<userId>:`. Guest mode keeps managed keys strictly in memory.
- `storage-bridge.js` — Same-origin iframe bridge delegating child-app storage calls to `window.parent.RCSecureStore`.
- `boot.js`, `login-ui.js`, `login.css` — BIOS-style startup splash with crypto self-test, scrollable profile tiles (blank "+" tile when empty), protected-app login modal, and one-time legacy data migration prompt.

## OPFS Scratch Cleanup

Apps that use Origin Private File System (OPFS) scratch directories keep data strictly ephemeral and wipe their scratch storage automatically rather than leaving plaintext datasets or media fragments behind:

- `local-sql-bench` (`rc-sql-bench-scratch`) — listens for `carnsi:auth-changed` (sign-out/lock) and `rc-sql-bench:wipe` events to delete its OPFS scratch directory and clear in-memory buffers.
- `local-media-studio` (`local-media-studio-scratch`) — purges stale OPFS scratch entries on boot and removes session scratch files on finalize, reset, cancel, or unload.

## Threat Model

- **Protects against:** casual inspection of browser `localStorage`/IndexedDB while signed out, cross-profile reading within the same browser, ciphertext swapping across records/users (AAD binding), and harvest-now-decrypt-later attacks on per-record secrets (ML-KEM-768 + HKDF-SHA256).
- **Does NOT protect against:** malware, browser extensions, or XSS executing while a user is signed in; offline brute-force against weak passwords (choose a strong passphrase); or lost passwords (there is no server and no password reset — use **Manager → Profile → Download Recovery File** for backups).
