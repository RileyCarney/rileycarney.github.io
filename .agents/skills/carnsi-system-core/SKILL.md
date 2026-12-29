---
name: carnsi-system-core
description: >-
  Work on carn.si system internals under apps/system/ including Auth/IAM,
  cryptography (ML-KEM-512, Argon2id WASM, AES-256-GCM), embedded Bash/CMD shell,
  browser/VM runtime, virtual /data/ files, encrypted drives, app-manager,
  marketplace, achievements, and shared UI utilities. Use this skill when editing
  any core OS-like service or apps/test/ system unit tests.
---

# `carn.si` System Core (`apps/system/`)

## Subsystem Map

| Directory / File | Responsibility |
| :--- | :--- |
| `apps/system/auth/` | `boot.js`, `iam.js`, `iam-ui.js`, `inventory.js`, `login-ui.js`, `login.css`, `profiles.js`, `protected-apps.js`, `secure-storage.js`, `session.js`, `storage-bridge.js`, `README.md` |
| `apps/system/crypto/` | `mlkem.js`, `mlkem512.js`, `argon2id.js`, `argon2id-wasm.js`, `kdf-worker.js`, `rccrypto.js`, `vault-core.js`, `wasm-src/` (scalar & SIMD `.wasm` builds) |
| `apps/system/shell/` | `index.html`, `shell.js`, `shell.css`, `shell-bash.js`, `shell-batch.js`, `shell-commands.js`, `shell-fs.js`, `shell-parser.js` |
| `apps/system/browser/` | `index.html`, `vm.js`, `linux.iso` |
| `apps/system/app-manager/` | `app-manager.js` (Storage, encrypted Profile export/import, API Keys tabs) |
| `apps/system/marketplace/` | `marketplace.js` |
| `apps/system/achievements/` | `achievements.js` |
| Shared utilities | `virtual-files.js`, `encrypted-drives.js`, `hub-export.js`, `dialog.js`, `theme-sync.js`, `no-zoom.js`, `pointer-styles.js`, `design-style-catalog.js` |

## Critical Invariants

1. **Post-Quantum Crypto Stack**: Shared crypto uses `ML-KEM-512 + Argon2id (64 MiB, t=3) + AES-256-GCM` with backward-compatible legacy PBKDF2 upgrade paths. Never break existing encrypted vaults.
2. **Argon2id WASM**: Prebuilt `wasm-src/build/argon2id-scalar.wasm` and `argon2id-simd.wasm` must remain loadable with graceful fallback; rebuild only via `apps/system/crypto/wasm-src/build.sh` when touching `argon2id.ts`.
3. **IAM & Protected Apps**: Changes to `protected-apps.js` or `storage-bridge.js` must preserve per-user isolation and sign-out lock cleanup.
4. **Shell Parity**: Keep Unix/Bash and Windows CMD command handlers, pipes/redirection, and virtual overlay (`shell-fs.js`) consistent with `apps/test/shell-bash.test.js` and `shell-commands.test.js`.
5. **Virtual `/data/` & Encrypted Drives**: Keep `virtual-files.js` and `encrypted-drives.js` synchronized with shell FS and Manager storage tabs.

## Verification

```powershell
node --test apps/test/argon2id.test.js apps/test/auth-encryption.test.js apps/test/iam.test.js apps/test/shell-bash.test.js apps/test/shell-commands.test.js apps/test/virtual-files.test.js apps/test/achievements.test.js apps/test/design-styles-and-drives.test.js apps/test/no-zoom.test.js apps/test/pointer-styles.test.js
```
