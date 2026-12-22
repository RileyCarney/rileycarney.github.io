# Implementation Plan: Startup Login & Per-User Encrypted Storage for `apps/`

Target: [apps/index.html](apps/index.html) (the APPS.EXE desktop hub). The site is static (GitHub Pages), so everything runs client-side. There is no server and no recovery path for a lost password.

## 1. Goals

1. A **startup/boot sequence** runs before the desktop is shown, ending in a **login screen**.
2. Each user has a **profile**: `username` + `password`. Multiple profiles can exist on one browser.
3. **All data files and databases under `apps/`** are encrypted with a key derived from that user's password, and are unreadable while logged out.
4. Encryption reuses the **To-Do app scheme** (hybrid standard + post-quantum). It does not introduce a new scheme:
   - **Standard:** PBKDF2-HMAC-SHA256 (100,000 iterations, 16-byte salt) → AES-256-GCM
   - **Quantum:** ML-KEM-512 (NIST FIPS 203)
   - **Reference implementation:** `apps/to-do-list/assets/crypto.js` (`RCCrypto`), `mlkem512.js` (`MLKEM512`), and the vault logic in `engine.js` (Vault v2).

## 2. What exists today (audit findings)

| Store | Location | Notes |
|---|---|---|
| Installed apps | IndexedDB `rc-installed-apps` (stores: apps, files) | `app-store.js`, `app-loader.js` |
| Site VMs (Linux) | IndexedDB (`SITE_VM_FALLBACK_KEY` fallback in localStorage) | `apps.js`, `system/browser` |
| Settings and activity | localStorage `carnsi_*` keys (stats, hidden apps, palette, titles, icon positions, activity, file-tree caches) | `apps.js` |
| Calendar | localStorage via `calendar/calendar-data.js` (`EVENTS_KEY`) | |
| To-Do | localStorage `rctodo_v1_vault` + data key (own optional vault) | `to-do-list/assets/engine.js` |
| RC Typing | localStorage keys in `rc-typing/assets/engine.js` and `corpus.js` | |
| Other apps | Any per-app localStorage or IndexedDB (har-analyzer, rc-travel, etc.) | Inventory in Phase 0 |

Existing To-Do vault (`engine.js`):
- Vault record: `{version:2, scheme, kdf, iterations, salt, verifier, ek, wrapped_dk}`.
  - `kek = PBKDF2(password, salt, 100000)`.
  - `verifier = AES-GCM(kek, sentinel)`.
  - `wrapped_dk = AES-GCM(kek, dk)`, where `ek`/`dk` are the ML-KEM-512 encapsulation and decapsulation keys.
- Each payload: `{encrypted, version:2, alg:'ML-KEM-512+AES-256-GCM', kem_ct, ciphertext}`.
  - Each write runs `encaps(ek)` to get a fresh shared secret `ss`.
  - `ss` is the AES-256-GCM key for that payload.
  - `ss` is zeroed after use.

## 3. Architecture

### 3.1 New shared modules (`apps/system/`)

```
apps/system/
  crypto/
    rccrypto.js        # copied or symlinked from to-do-list/assets/crypto.js (single source of truth, see 3.3)
    mlkem512.js        # same
    vault-core.js      # extracted generic Vault v2 logic (no To-Do specifics)
  auth/
    boot.js            # startup sequence + splash
    profiles.js        # profile registry (usernames, salts, verifiers)
    session.js         # in-memory session keys, lock/logout, idle timeout
    secure-storage.js  # encrypted localStorage and IndexedDB wrappers
    login.css / login.html (or inline overlay in index.html)
```

### 3.2 Key hierarchy (per user)

```
password ──PBKDF2(salt_u, 100k)──► KEK_u
KEK_u ──AES-256-GCM──► unwraps  dk_u (ML-KEM-512 decapsulation key)
ek_u (public, stored plain)  ── used to encrypt every record via encaps()
record = { kem_ct, AES-256-GCM(ss, data, aad = "user|store|key") }
```

- **Username check:** the registry holds `{username_lc, salt, iterations, verifier, ek, wrapped_dk, createdAt}`. No password or key is ever stored.
- **Wrong-password detection:** the verifier is an AES-GCM sentinel, the same as To-Do.
- **Writes** need only `ek` and the data, so background writes work without re-deriving anything.
- **Reads** need `dk_u`, which exists only in memory after login.
- **Namespacing:** every key or database belonging to a user is prefixed `u:<userId>:`, where `userId = hex(SHA-256(username_lc))[:16]`. Users cannot read each other's data.
- **Registry:** the registry (`carnsi_profiles_v1`) is the only unencrypted auth data. It holds public/salted material only. Usernames are visible, which is an accepted trade-off.
- **Password changes** re-wrap only `dk_u` with a new KEK, so no data needs re-encrypting.
- **AAD binding:** AAD includes `userId|storeName|recordKey`. `aes256GcmEncrypt` already accepts an `aad` argument. This blocks swapping ciphertexts between records.

### 3.3 Reuse rules
- Do not fork the crypto. Move `crypto.js` and `mlkem512.js` into `apps/system/crypto/`, and make To-Do load them from there.
- Keep To-Do's own tests green: `to-do-list/tests/mlkem512.test.js`.
- To-Do's optional vault continues to work unchanged. Once the user is logged in, To-Do data is additionally covered by the profile layer (see Phase 5).
- Extract the Vault v2 record functions (`_createVaultV2Record`, `_verifyAndUnwrapV2`, `_encryptPayloadV2`, `_decryptPayloadV2`) into `vault-core.js`, parameterised by sentinel string and storage adapter. Do not copy-paste them.

## 4. Startup process (user-facing flow)

```mermaid
flowchart TD
  A[Page load apps/index.html] --> B[boot.js: show BIOS-style splash]
  B --> C[POST checks: WebCrypto/IndexedDB/localStorage, load RCCrypto + MLKEM512 self-test]
  C --> D{Any profiles?}
  D -- No --> E[Create First Profile: username + password + confirm]
  D -- Yes --> F[Login screen: pick or type username, password]
  E --> G[Generate salt, ML-KEM-512 keypair, wrap dk, store profile]
  F --> H[PBKDF2 -> KEK -> verify sentinel -> unwrap dk]
  G --> I
  H -->|fail| F2[Error + backoff delay] --> F
  H -->|ok| I[Session created in memory only]
  I --> J[Migrate legacy plaintext data, once]
  J --> K[Unlock secure-storage, load apps.js and desktop]
```

Details:
1. **Boot splash:** the existing page body already uses `is-apps-loading`. Hold it, and render a boot log: "Initializing crypto… ML-KEM-512 self-test OK… Storage OK…".
   - The self-test runs a known-answer test: encaps then decaps gives the same `ss`, and an AES-GCM round-trip passes.
   - If it fails, boot halts. Nothing is written.
2. **Deferred script loading:** `apps.js`, `app-store.js`, `app-loader.js`, `app-manager.js`, `calendar-data.js` and `ui-extras.js` must **not run before login**.
   - Remove their static `<script defer>` tags.
   - `boot.js` injects them in order after unlock. The CSP already allows `'self'` scripts.
3. **Create profile:** the username is 3–32 characters, `[A-Za-z0-9._-]`, case-insensitive and unique. The password is at least 8 characters (same rule as To-Do), with a strength meter and confirm field.
   - Show a **no-recovery warning** and require an explicit checkbox. A lost password means lost data.
   - Offer to download a recovery backup, which is an encrypted export.
4. **Login:** PBKDF2 at 100k iterations in pure JS takes a noticeable moment, so show a progress state and run it off the main thread (Web Worker) if blocking exceeds about 300 ms.
   - Rate limiting: exponential delay after failed attempts (1s, 2s, 4s… capped at 60s), persisted per username.
   - Error messages stay generic ("Invalid username or password").
5. **Session:**
   - `dk` and `ek` are held in a closure-scoped object. They are never put in `window`, storage, or the DOM.
   - Logout, lock, or `pagehide` zeroes the buffers with `.fill(0)`.
   - Idle auto-lock after N minutes (configurable, default 15).
   - Add Log out, Lock, Change password, and Delete profile entries to the desktop start/system menu.
6. **Delete profile** requires the password and wipes every `u:<userId>:*` record. It also clears the matching IndexedDB databases.

## 5. Encrypting data files and databases

### 5.1 `secure-storage.js` API
```js
SecureStore.localStorage.getItem(key) / setItem(key, val) / removeItem(key)   // sync-looking via in-memory cache, write-through
SecureStore.idb.open(name, version, upgrade)  // returns a wrapper exposing get/put/delete/getAll/cursor
```
- **localStorage:** at login, decrypt all `u:<id>:` entries into an in-memory Map. Reads are synchronous, and writes update the Map and persist an encrypted record. This keeps the existing synchronous `localStorage.getItem` call sites working.
- **Shim (recommended):** while a session is active, replace `Storage.prototype.getItem/setItem/removeItem` for the **app-owned key allow-list** (`carnsi_*`, calendar, rc-typing, to-do keys) so legacy code needs no edits.
  - Non-allow-listed keys are untouched. This includes the profile registry itself and the theme flag needed to paint the login screen.
- **IndexedDB:** wrap records field-by-field.
  - Keep key paths and indexes in plaintext, because the DB engine needs them.
  - Encrypt the value blob as `{kem_ct, ciphertext}`, and for `rc-installed-apps/files`, encrypt file bytes (`Uint8Array`, base64url inside the AES-GCM payload).
  - Database names become `u:<id>:rc-installed-apps`, and so on.
  - Metadata that is deliberately left in the clear for lookups (slug, path) is documented as a known leak, or replaced with an HMAC(userKey, name) index key as a hardening step.
- **Large blobs (VM disk images, `linux.iso`):**
  - Per-record ML-KEM + AES-GCM is expensive with the pure-JS AES in `crypto.js`.
  - Use **chunked** encryption (e.g. 1 MiB chunks), with one KEM encapsulation per object and a per-chunk 12-byte IV (counter-derived) and chunk index in the AAD.
  - Static shipped assets such as `linux.iso` are public repo files and are not user data, so they are not encrypted. Only the VM's **saved state/disks in IndexedDB** are.
- **Performance:** consider `crypto.subtle` AES-GCM for bulk chunks only when it is byte-compatible (same AES-256-GCM, so output verifies against the reference `aes256GcmDecrypt`). Keep KEM and PBKDF2 on the reference code.

### 5.2 Scope inventory (Phase 0 deliverable)
A script (`apps/system/auth/inventory.js`, dev-only) greps every `localStorage`/`indexedDB.open` call under `apps/` (excluding `.Archive`, `maps`, `test`) and outputs an allow-list table: owner app, key/DB name, sensitivity, strategy (encrypt / leave plain). Update this plan's table from the result.

### 5.3 What is intentionally not encrypted
- Source code and static assets in the repository (public).
- The profile registry's public material (salt, iteration count, `ek`, wrapped `dk`, verifier).
- A theme-flag key so the login screen can be styled.
- Everything else under `carnsi_*`, calendar, to-do and rc-typing is encrypted.

## 6. Migration of existing data
1. On a user's **first login**, detect legacy plaintext keys and databases (no `u:` prefix).
2. Prompt: "Import existing data into this profile?" (default Yes for the first profile only).
3. Copy → encrypt → verify by decrypting and comparing hashes (`RCCrypto.sha256Hex`) → only then delete the plaintext originals.
4. Record `migrated_v1` in the profile so it cannot run twice.
5. To-Do's existing `rctodo_v1_vault` is left as-is and is not double-encrypted. It is copied under the user namespace, still protected by its own passphrase.

## 7. Security requirements
- No plaintext passwords or keys in storage, logs, console, or URL. Zero buffers after use.
- Constant-time comparisons via `RCCrypto.constantTimeEqual`.
- A fresh random IV (12 bytes) per encryption, and a fresh ML-KEM encapsulation per record.
- `autocomplete="username"` and `autocomplete="current-password"` / `new-password` on the form fields.
- CSP is unchanged: `script-src 'self' blob: data:`. Do not add `unsafe-eval`. If a Worker is added, it is a same-origin file.
- Threat model, stated honestly in the UI and README:
  - Protects data at rest in the browser profile from other users and local snooping.
  - Does **not** protect against malware, XSS, or a compromised page while the user is logged in.
  - Does **not** stop offline brute force of weak passwords. PBKDF2 at 100k iterations is the To-Do baseline, so consider a higher iteration count for profiles. `_deriveKek` accepts 100k–5M, so this stays compatible.
  - ML-KEM-512 protects the per-record secret against future quantum attackers. The password KEK path remains symmetric-strength, which is quantum-tolerant for AES-256 but still bounded by password entropy.

## 8. Phased delivery

| Phase | Work | Done when |
|---|---|---|
| 0 | Inventory storage (5.2); decide allow-list; baseline backup/export of current data | Table finalised |
| 1 | Move crypto to `system/crypto/`, extract `vault-core.js`; point To-Do at it | To-Do tests (`mlkem512.test.js`) and the app still pass |
| 2 | `profiles.js` + `session.js`: create, login, lock, logout, change password, delete; unit tests (Node, as To-Do tests do) | Tests cover wrong password, tampered verifier, rate limiting, wipe |
| 3 | `boot.js` + login UI; defer app scripts until unlock | No app script runs, and no stored data is read, before login |
| 4 | `secure-storage.js`: localStorage shim and IndexedDB wrapper; chunked blob encryption | Round-trip tests, plus a check that raw storage contains no plaintext |
| 5 | Migration of legacy data (section 6); wire App Manager, Calendar, RC Typing, To-Do | Manual migration test on a copy of real data |
| 6 | Hardening: idle lock, backoff, memory zeroing, Worker for PBKDF2, a11y (focus trap, keyboard, screen-reader labels) | Checklist in section 9 |
| 7 | Docs: update `apps/llms.txt`, `sitemap.xml` as needed, add a README threat-model note | Reviewed |

## 9. Verification
- **Unit (Node):**
  - KDF/vault round trip.
  - Wrong password rejected.
  - Tampered `ciphertext`, `kem_ct`, `tag` or AAD rejected.
  - Two users cannot decrypt each other's records.
  - Password change keeps data readable.
  - Chunked blob round trip.
- **Plaintext scan:** after logging out, dump all localStorage and IndexedDB for the origin. Assert known canary strings (a calendar event title, a to-do item) are absent.
- **Browser (manual):**
  - Fresh profile, first-run creation, login and logout.
  - Reload, after which the login screen appears and the desktop never flashes.
  - Wrong-password backoff.
  - Two profiles with isolated data.
  - Migration path.
  - Delete profile.
- **Regression:** the desktop, app launcher, App Manager, VMs, and every app in `apps/` work after login.

## 10. Open questions
1. **Multi-user on one browser:** should the login screen list existing usernames, or require typing the username? Listing is more convenient but leaks names.
2. **Password recovery:** none by design. Is an exported encrypted recovery file acceptable as the only fallback?
3. **Per-app scope:** should every app (including public tools such as har-analyzer) require login, or only apps that store personal data?
4. **KDF strength:** keep 100k iterations for parity with To-Do, or raise it for profiles (slower login)?
5. **Cross-device:** data lives in one browser only. Is an encrypted export/import between devices needed?
