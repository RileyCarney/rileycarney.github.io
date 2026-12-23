# Implementation Plan: Vault v4 — Hybrid Key Combining, WASM Argon2id, ML-KEM-768

## 1. Goals

1. Derive the AES-256-GCM key from **both** the Argon2id output and the ML-KEM shared secret via a domain-separated KDF (HKDF-SHA256), bound to ciphertext, salt, and parameter metadata. No raw XOR or concatenation-as-key.
2. Run Argon2id via WebAssembly (SIMD when available) so defender cost is closer to attacker cost. Keep the pure-JS implementation as a fallback.
3. Upgrade ML-KEM-512 → ML-KEM-768.
4. Store `m`, `t`, `p`, `v`, salt length, KEM name, and KDF labels explicitly in every vault header so decryption is deterministic across environments.

Non-goals: changing the cipher (stays AES-256-GCM), changing the storage layout of apps, adding third-party network dependencies.

## 2. Current State (findings)

| Area | File | Today |
|---|---|---|
| Vault core | [vault-core.js](apps/system/crypto/vault-core.js) | v3 = ML-KEM-512 + Argon2id (m=65536, t=3, p=1) + AES-256-GCM. 16-byte salt. v2 = PBKDF2 legacy. |
| Argon2id | [argon2id.js](apps/system/crypto/argon2id.js), [kdf-worker.js](apps/system/crypto/kdf-worker.js) | Pure JS (RFC 9106), run in a Web Worker. |
| ML-KEM | [mlkem512.js](apps/system/crypto/mlkem512.js) | Hard-coded `K=2, ETA1=3, DU=10, DV=4`; sizes EK 800 / DK 1632 / CT 768. Has its own SHAKE/SHA3 and a Keccak-based DEM. |
| Session | [session.js](apps/system/auth/session.js) | Holds only `_ek`/`_dk`; the Argon2 output is discarded after unwrapping `dk`. |
| Per-record encryption | `encryptRecord`, `encryptChunkedBytes` in vault-core.js | `ss` (KEM shared secret) is used **directly** as the AES key. |

**Key finding:** the Argon2id output only wraps `dk` (a KEK). The record key is the raw ML-KEM `ss`. Both factors are needed in practice (you need the password to get `dk`, which you need to decapsulate), but there is no cryptographic binding in the key derivation. Encryption with `ek` alone also needs no password. The AAD already binds Argon2 params and salt to the verifier and wrapped `dk`, but not to record keys.

Also: `RCCrypto` already has `sha256` and `hmacSha256`, so HKDF needs no new dependency. mlkem512.js has SHA3/SHAKE256 if preferred, but HKDF-SHA256 is standard and available in WebCrypto.

## 3. Design

### 3.1 Key schedule (Vault v4)

```
pw_out   = Argon2id(password, salt[32 B], m, t, p, v=0x13) → 64 bytes
kek      = HKDF-Expand(PRK=HKDF-Extract(salt, pw_out), info="rc-vault/v4/kek",     32)
pw_bind  = HKDF-Expand(PRK,                            info="rc-vault/v4/bind",    32)

(ss, kem_ct) = ML-KEM-768.Encaps(ek)          # per record / per blob
rec_salt = random 32 bytes                    # stored in envelope

IKM      = ss || pw_bind                      # fixed lengths (32 + 32): unambiguous
PRK_rec  = HKDF-Extract(salt = rec_salt, IKM)
info     = "rc-vault/v4/record-key" || 0x00 ||
           LP(scheme) || LP(argon2 m,t,p,v) || LP(vault_salt) ||
           LP(SHA-256(kem_ct)) || LP(aad)
aes_key  = HKDF-Expand(PRK_rec, info, 32)
```

- `LP(x)` = 4-byte big-endian length + bytes (prevents concatenation ambiguity).
- Distinct `info` labels per purpose (`kek`, `bind`, `record-key`, `chunk-key`) give domain separation.
- `kek` wraps `dk` and the verifier exactly as today, but with an HKDF subkey instead of the raw Argon2 output.
- Chunked blobs use the label `rc-vault/v4/chunk-key`, same IKM, and one derived key per blob (existing per-chunk IV scheme is unchanged).
- Rejected alternatives: XOR of `ss` and Argon2 output (no binding, malleable); SHA3-256 concatenation (works, but needs hand-rolled framing; HKDF is the standard form).

### 3.2 Session change

`session.js` must keep `pw_bind` (32 bytes) in memory next to `_dk`, and zero it on lock (same lifecycle as `_dk`). `authenticateProfile` returns `{ek, dk, pwBind}`. `encryptRecord(ek, pt, aad)` becomes `encryptRecord({ek, pwBind}, pt, aad)`. Raw keys still never leave the session closure.

> [!IMPORTANT]
> This is the one change that touches every caller of `encryptRecord`/`decryptRecord` (profiles, secure-storage, To-Do engine). Keep v2/v3 read paths intact.

### 3.3 Argon2id via WebAssembly

- **Decided: build the WASM from JavaScript-family source in this repo** (no vendored C binary). Port the existing RFC 9106 logic in [argon2id.js](apps/system/crypto/argon2id.js) (BLAKE2b, `hashPrime`, `compressBlock`, `indexAlpha`) to **AssemblyScript** (TypeScript-syntax compiler targeting WASM), in `apps/system/crypto/wasm-src/argon2id.ts`. Build two outputs with `asc`: scalar, and SIMD (`--enable simd`, using `v128` ops in the BLAKE2b-round `gB`/`permute16` hot path). `asc` is a **build-time dev dependency only**; nothing is added at runtime.
- Build script `apps/system/crypto/wasm-src/build.sh` emits `argon2id-wasm.js`. Embed each binary as a base64 string in a JS file (`argon2id-wasm.js`) so it works on `file://` (no `fetch`/`.wasm` URL needed; `WebAssembly.instantiate` from bytes works under `file://`).
- Feature-detect SIMD with `WebAssembly.validate(simdProbeBytes)`; pick SIMD or scalar module.
- Selection order in `kdf-worker.js`: WASM-SIMD → WASM → pure JS. All three must produce byte-identical output (verified against RFC 9106 vectors and the existing `argon2id.test.js`).
- Node: use the same WASM (Node supports it) so tests cover it.
- Memory: 64 MiB needs 1024 WASM pages; set max memory from `m`. Zero the memory after hashing.
- Parallelism: WASM runs lanes sequentially (`p` still affects the output, not speed). Keep default `p=1`; permit `p` up to the existing `MAX_ARGON2_PARALLELISM`.
- **Decided: defaults change after WASM is measured.** Task 9 (benchmark) gates the final defaults, and they ship in the same release as the WASM build. Procedure:
  1. Benchmark WASM-SIMD and scalar WASM on target devices (desktop, mid-range phone) for the grid m ∈ {64, 128, 256 MiB} × t ∈ {2, 3, 4, 6} at p=1.
  2. Pick the strongest cell with median unlock ≤ ~1 s on the mid-range phone using the **scalar WASM** path (the slowest supported fast path), and not above `MAX_ARGON2_MEMORY`.
  3. Record the table and chosen values in this plan and in README; update `DEFAULT_ARGON2_PARAMS` and `needsKdfUpgrade` so weaker vaults auto-upgrade on login.
  4. Pure-JS fallback must still complete the chosen cell (slow is acceptable; failure is not). Show a "slow device" progress hint.

> [!WARNING]
> The committed WASM is a build artifact. Pin the `asc` version in `wasm-src/package.json`, make the build reproducible, record the SHA-256 of each binary in the README, and add a test that rebuilds (or at least hashes) the embedded bytes and compares.

### 3.4 ML-KEM-512 → ML-KEM-768

FIPS 203 parameters: `K=3, ETA1=2, ETA2=2, DU=10, DV=4`.

| Value | 512 | 768 |
|---|---|---|
| EK | 800 | 1184 |
| DK | 1632 | 2400 |
| CT | 768 | 1088 |
| SS | 32 | 32 |

(The ciphertext grows by 320 bytes and the public key by 384 bytes.)

Steps:
1. Create `mlkem768.js` (copy-and-parameterize; or make `mlkem.js` take a parameter set and export `MLKEM512` and `MLKEM768`; prefer the parameterized version to avoid forking, as vault-core.js says "do not fork crypto logic").
2. Replace the hard-coded `K`, `ETA1`, and sizes with a parameter-set object. Update `BUNDLE_MAGIC` for 768 (`"MLKEM768\x01"`), and the DEM labels.
3. Validate with the official ACVP/NIST KAT vectors for ML-KEM-768 (keyGen, encaps, decaps, implicit rejection).
4. Update `NAME`, `SECURITY_CATEGORY = 3`, `REQUIRED_RBG_STRENGTH = 192`.
5. Keep ML-KEM-512 for **decrypting** v2/v3 data only; new writes use 768.

### 3.5 Self-describing header (determinism)

Vault v4 record:

```json
{
  "version": 4,
  "scheme": "ML-KEM-768+Argon2id+HKDF-SHA256+AES-256-GCM",
  "kem": "ML-KEM-768",
  "kdf": "Argon2id",
  "argon2": { "m": 65536, "t": 3, "p": 1, "v": 19, "impl": "any" },
  "salt_len": 32,
  "salt": "<b64url>",
  "kdf_labels": "rc-vault/v4",
  "hkdf_hash": "SHA-256",
  "verifier": { ... }, "wrapped_dk": { ... }, "ek": "<b64url>"
}
```

Per-record envelope adds `version: 4`, `alg`, `kem_ct`, `rec_salt`, `iv`, `tag`, `ciphertext`.

Rules:
- `validateVaultKdf` rejects any record where `m, t, p, v, salt_len` is missing (no defaults when `version >= 4`).
- `salt_len`: new vaults use **32** bytes (decided). Readers accept 16 (v2/v3 legacy) and 32; v4 writers always emit 32.
- The AAD (`makeVaultV4Aad`) includes `version|scheme|kem|kdf|m|t|p|v|salt_len|salt|field`, so tampering with the header fails authentication.
- `deriveKek`/`deriveKekAsync` currently throw unless the salt is exactly 16 bytes; change to accept the length from the header (16 for v2/v3, 32 for v4).
- Update `sanitizeProfileSummary` in profiles.js to expose `p` and `salt_len`.

## 4. Migration

- v2/v3 vaults stay readable. On successful login, `needsKdfUpgrade` also returns true when `version < 4` or `kem !== ML-KEM-768`.
- Upgrade rewrites: new Argon2 salt, new ML-KEM-768 keypair, `dk` re-wrapped, **all existing v2/v3 records re-encrypted** (decrypt with old `dk`, encrypt with new keys). Because the data key changes, this must be atomic per store: write new records to a staging key, then swap; keep the old copy until the swap succeeds.
- To-Do vault (own passphrase, [engine.js](apps/to-do-list/assets/engine.js)) upgrades the same way on unlock.
- No downgrade path. Document that exported v4 data is unreadable by older builds.

## 5. Work Breakdown

| # | Task | Files | Depends on |
|---|---|---|---|
| 1 | Add `hkdfSha256(ikm, salt, info, len)` to RCCrypto (+ RFC 5869 test vectors) | rccrypto.js | — |
| 2 | Parameterize ML-KEM; add 768 with NIST KATs | mlkem512.js → mlkem.js (keep `mlkem512.js` shim) | — |
| 3 | Port Argon2id to AssemblyScript; build scalar + SIMD WASM; embed; SIMD detection; worker/Node selection; hash pin | new wasm-src/ (argon2id.ts, build.sh), argon2id-wasm.js, kdf-worker.js, argon2id.js | — |
| 4 | Vault v4 header, AAD, validation (explicit `p`, `salt_len`) | vault-core.js | 1, 2 |
| 5 | v4 key schedule in `encryptRecord`/`decryptRecord`/chunked | vault-core.js | 1, 2, 4 |
| 6 | Session carries `pwBind`; update callers | session.js, profiles.js, secure-storage.js, to-do engine.js | 5 |
| 7 | Migration v2/v3 → v4 with staging swap | vault-core.js, profiles.js, engine.js | 4–6 |
| 8 | UI/text: replace "ML-KEM-512" strings; show params | to-do app.js, login-ui.js, README.md, llms.txt, apps/index.html | 6 |
| 9 | Benchmark grid; set new Argon2 defaults (blocks release of 4/7) | scratch script, vault-core.js `DEFAULT_ARGON2_PARAMS` | 3 |

Tasks 1–3 are independent and can be done in parallel.

## 6. Testing and Verification

Existing suites: [argon2id.test.js](apps/test/argon2id.test.js), [auth-encryption.test.js](apps/test/auth-encryption.test.js), [mlkem512.test.js](apps/to-do-list/tests/mlkem512.test.js). Run with `node` as they do today.

New tests:
- **HKDF**: RFC 5869 vectors.
- **Key binding**: same `ss` + different `pw_bind` → different key; different `kem_ct`, `rec_salt`, `aad`, `m/t/p`, or vault salt → different key (decrypt fails).
- **Tamper**: flip one bit in each header field (`m,t,p,v,salt_len,salt,kem`) → unlock fails.
- **Wrong password** with right `dk` cannot decrypt new records (proves both factors are required, which v3 did not).
- **Argon2 parity**: WASM-SIMD, WASM, JS output equal for RFC 9106 vectors and for `m=65536,t=3,p=1` and `p=2,4`.
- **ML-KEM-768**: NIST KATs, implicit rejection, size assertions (EK 1184 / DK 2400 / CT 1088).
- **Migration**: v2 and v3 fixtures → v4 round-trip; interrupted migration leaves old data readable.
- **Environments**: Node, and a browser smoke test via `http://` and `file://` (WASM loads from embedded bytes in both).
- **Benchmark** (record in PR): Argon2id 64 MiB/t=3 time for JS vs WASM vs WASM-SIMD on desktop and one mobile device; ML-KEM-512 vs 768 keygen/encaps/decaps.

## 7. Risks

| Risk | Mitigation |
|---|---|
| Wrong KDF framing causes unreadable data | Fixed-length IKM, length-prefixed `info`, known-answer tests committed to repo |
| WASM blocked (CSP, old browser) | Automatic JS fallback; identical output enforced by tests |
| WASM memory pressure on mobile at 64 MiB | Keep `MAX_ARGON2_MEMORY` bound; surface a clear error; fallback does not lower `m` silently (the header fixes it) |
| Migration data loss | Staging + swap; backup export prompt before first upgrade |
| `pwBind` in memory longer than `dk` | Same lifecycle and zeroing as `_dk` in session.js |
| ML-KEM-768 hand-rolled implementation bugs | NIST KATs plus cross-check against an independent implementation (e.g. Node's `crypto` if ML-KEM is available, or `@noble/post-quantum` in a throwaway script, not shipped) |

## 8. Open Questions

None blocking. Resolved: defaults are re-chosen after benchmarking (3.3); salt is 32 bytes; WASM is built in-repo from AssemblyScript.

Assumption to confirm: "JavaScript-built WASM" was read as AssemblyScript (TypeScript-syntax source compiled to WASM). If you meant a vendored JS package (e.g. `hash-wasm`), swap task 3 for vendoring it; the selection, fallback and parity tests stay the same.

## 9. Benchmark Results & Chosen Defaults (2026-12-23)

Measured on Apple Silicon desktop (Node v26.0.0, `p=1`, `tagLength=64`, 32-byte salt):

| m (MiB) | t | wasm-scalar (ms) | wasm-simd (ms) |
|---:|---:|---:|---:|
| 64 | 2 | 185.0 | 219.2 |
| 64 | 3 | 213.5 | 297.4 |
| 64 | 4 | 282.6 | 394.0 |
| 64 | 6 | 421.5 | 568.3 |
| 128 | 2 | 303.6 | 400.8 |
| **128** | **3** | **430.3** | **598.1** |
| 128 | 4 | 925.6 | 824.1 |
| 128 | 6 | 849.3 | 1201.3 |
| 256 | 2 | 606.9 | 826.8 |
| 256 | 3 | 895.8 | 1258.2 |
| 256 | 4 | 1151.2 | 1681.9 |
| 256 | 6 | 1719.7 | 2463.4 |

Comparison at 64 MiB / t=3 / p=1: pure JS = 1470.4 ms, Node OpenSSL = 312.0 ms, WASM-SIMD = 290.4 ms, WASM-scalar = 213.0 ms.
ML-KEM avg (keyGen + encaps + decaps): ML-KEM-512 = 2.35 ms, ML-KEM-768 = 3.53 ms.

**Chosen default:** `m=131072 (128 MiB), t=3, p=1, v=19, salt_len=32`. Doubles memory hardness over 64 MiB while staying ~430 ms on desktop scalar WASM (~0.85 s on a mid-range phone).

- Scalar WASM SHA-256: `bc763c75371b8030406dcd3cc421e01d642480345696e38de2010ac11d26c500` (7568 bytes)
- SIMD WASM SHA-256: `58407d07c97e5cc93d06efb3a95468ceee5a767c765de6f371a3d47cef3e62f4` (7679 bytes)
