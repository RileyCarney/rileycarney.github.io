# Tutorial Implementation Plan — Password Manager

## Application Summary

Password Manager (`apps/password-manager/`) is a zero-backend encrypted vault storing passwords, notes, and groups locally using the repository's shared Vault v4 cryptography (`ML-KEM-768 + Argon2id (128 MiB, t=3, p=1, 32-byte salt) + HKDF-SHA256 + AES-256-GCM`). Under strict `connect-src 'none'`, plaintext secrets never touch disk or storage — only ciphertext envelopes are persisted, and unwrapped key material is zeroed on lock, `pagehide`, and `unload`.

## Mascot Presentation: Professor Ri

Whenever Password Manager is focused on the desktop, Ri leaps onto the top windowpane with both gloved arms draped over the frame. Clicking Ri launches Professor Ri directly inside the application window wearing glasses and a mortarboard teacher cap with a swaying gold tassel. Professor Ri walks to each part of the app, points at it with a chalk pointer and highlight ring, explains what it does alongside optional blackboard diagrams and software company architecture examples, and provides `<` (previous), a numbered list icon button (full `1..N` app breakdown), and `>` (next) icon buttons right beneath the mascot.

## Application Pieces

### Piece 1: Hybrid Post-Quantum Vault v4 Key Schedule

#### Summary

`engine.js` wraps `RCVaultCore` v4 (`apps/system/crypto/vault-core.js`), combining a memory-hard `Argon2id` KDF (`128 MiB, t=3, p=1`, 32-byte salt) with post-quantum `ML-KEM-768`, `HKDF-SHA256` key derivation, and `AES-256-GCM` authenticated encryption.

#### Professor Ri's Blackboard Lesson

Professor Ri adjusts his glasses and draws the layered key chain on the blackboard: combining memory-hard Argon2id (defeating GPU password cracking) with post-quantum ML-KEM-768 and AES-256-GCM protects stored secrets both today and against future harvest-now-decrypt-later attacks.

```text
[Master Password + Salt] -> [Argon2id 128MiB] --+
                                                 +-> [HKDF-SHA256] -> [AES-256-GCM Key]
[ML-KEM-768 Encap/Decap] -----------------------+
```

#### Software Company Infrastructure & Architecture Examples

- **1Password**: Combines strong KDF stretching with client-side authenticated encryption (AES-256-GCM) so servers only ever see encrypted vault blobs.
- **Bitwarden**: Uses client-side key derivation (Argon2id / PBKDF2) and HKDF-expanded symmetric keys to decrypt credentials strictly on the user's device.
- **Signal / Apple iMessage (PQ3)**: Pair classical cryptography with post-quantum key encapsulation (ML-KEM/Kyber) to defend against future quantum decryption.

#### Interactive Target

- **Selector**: `#vault-gate, #vault-create-form, #vault-unlock-form`
- **Anchor**: `50%, 44%`
- **Tour Spot**: `Vault v4 Unlock Gate`

### Piece 2: Ciphertext-Only Storage & Memory Zeroing Lifecycle

#### Summary

`engine.js` and `app.js` persist only ciphertext envelopes (`rcpw_v1_vault` and `rcpw_v1_data`), bridge per-user encryption via `storage-bridge.js` when signed in, and zero unwrapped key buffers in memory on lock, `pagehide`, and `unload`.

#### Professor Ri's Blackboard Lesson

Professor Ri taps his chalk stick on the eraser icon: encrypting data at rest is only half the battle. Wiping plaintext key buffers when locking or closing the tab dramatically shrinks the window an attacker has to inspect browser memory.

```text
[Unlock] -> [Unwrap Key in RAM] -> [Decrypt Records in Memory]
[Lock / pagehide / unload] -> [Zero Key Buffers + Clear Plaintext UI]
```

#### Software Company Infrastructure & Architecture Examples

- **KeePassXC**: Clears derived key bytes and auto-locks vault sessions on idle, suspend, or window close to minimize RAM exposure.
- **1Password**: Uses zero-knowledge client-side decryption and automatic vault locking timers so unlocked secrets never linger indefinitely.
- **HashiCorp Vault**: Enforces strict key-lease lifecycles and memory hygiene to limit credential blast radius on runtime nodes.

#### Interactive Target

- **Selector**: `#btn-lock-vault, #btn-export-backup, #btn-import-backup`
- **Anchor**: `84%, 12%`
- **Tour Spot**: `Lock & Backup Controls`

### Piece 3: CSPRNG Generator, Groups & Instant Search

#### Summary

`app.js` implements a `crypto.getRandomValues` CSPRNG password generator, masked credential display with show/hide and clipboard copy, group CRUD (deleting a group moves items safely to Ungrouped), and instant case-insensitive client-side search across decrypted entries.

#### Professor Ri's Blackboard Lesson

Professor Ri writes `Math.random() != Crypto` in bright yellow chalk: `Math.random()` is predictable! Always draw generated passwords from the OS-backed CSPRNG (`crypto.getRandomValues`) with rejection sampling so every character position is uniformly random.

```text
[crypto.getRandomValues] -> [Rejection Sample Charset] -> [Strong Password]
[In-Memory Entries]      -> [Group Filter + Search]    -> [Safe DOM textContent]
```

#### Software Company Infrastructure & Architecture Examples

- **Bitwarden / 1Password**: Generate passwords locally using platform CSPRNG entropy and perform instant search purely across the already-decrypted local index.
- **Apple Passwords**: Organizes credentials into shared groups/folders while preserving non-destructive reassignment rules when groups change.
- **Google Chrome Password Manager**: Runs local search and masking toggles purely on the client without re-transmitting plaintext fields over the network.

#### Interactive Target

- **Selector**: `#search-input, #new-group-form, #create-passphrase, #unlock-passphrase`
- **Anchor**: `34%, 32%`
- **Tour Spot**: `Generator, Groups & Search`

### Piece 4: Redacted AI Metadata Boundary

#### Summary

`Password Manager` enforces `protected: true` in `CarnSiAI` / WebMCP (`apps/password-manager/openapi.json`), exposing only metadata-safe read actions (`getVaultStatus`, `listGroups`, `listEntries`) that **never** expose plaintext passwords or notes to AI agents.

#### Professor Ri's Blackboard Lesson

Professor Ri draws a thick chalk wall between the Vault and the Agent API: an assistant can check whether your vault is locked or count entries in a group — it never receives secret password values. Least-privilege boundaries keep AI tools helpful without turning them into exfiltration channels.

```text
[Vault Decrypted State] -> [Redaction Filter] -> { id, title, group } only
                          (passwords & notes ALWAYS stripped)
```

#### Software Company Infrastructure & Architecture Examples

- **AWS Secrets Manager / IAM**: Separates `ListSecrets` (metadata discovery) from `GetSecretValue` (sensitive payload read) so automated monitors never need plaintext access.
- **HashiCorp Vault**: Enforces policy-scoped metadata endpoints allowing CI/CD observers to audit key names and rotation status without viewing secret values.
- **GitHub Actions**: Masks secret values and prevents automation logs/APIs from exposing stored repository secret plaintexts.

#### Interactive Target

- **Selector**: `#btn-import-backup, #vault-gate`
- **Anchor**: `66%, 14%`
- **Tour Spot**: `Vault Workspace & Restore`

## Interactive Tutorial Implementation Checklist

- [x] Create `apps/password-manager/tutorialimplementationplan.md`.
- [x] Connect Professor Ri perch & click-to-tutorial modal for `password-manager`.
- [x] Add optional highlights on the vault lock toggle, CSPRNG generator, and group filter sidebar.
- [x] Verify all 4 pieces display cleanly in Professor Ri's blackboard modal.
