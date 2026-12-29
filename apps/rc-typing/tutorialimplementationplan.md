# Tutorial Implementation Plan — Typist (rc-typing)

## Application Summary

Typist (`apps/rc-typing/`) is a client-side typing practice application with real-time WPM and accuracy metrics across prose, code, and symbol-heavy passages, historical performance tracking, password-protected encrypted document vaults, and verifiable cryptographic `.json` completion/performance certificates. All processing, storage, and cryptography run locally with zero backend required.

## Mascot Presentation: Professor Ri

Whenever Typist is focused, Ri leaps onto the windowpane with both arms draped over the frame. Clicking Ri opens Professor Ri wearing glasses and a mortarboard teacher cap beside a slate blackboard radiating chalk text explaining each part of the trainer.

## Application Pieces

### Piece 1: Keystroke Engine & WPM / Accuracy Telemetry

#### Summary

`index.html` and `assets/` run the real-time keystroke comparison loop across varied text categories (including code and symbols), tracking gross/net WPM, character-level accuracy, error streaks, and session timing locally.

#### Professor Ri's Blackboard Lesson

Professor Ri adjusts his glasses and writes the classic formula on the blackboard: `WPM = (chars / 5) / minutes`. Measuring per-keystroke accuracy alongside word speed lets learners improve precision without rewarding frantic typo-heavy typing.

```text
[Keydown Event] -> [Compare Target Char] -> [Update Error Count + Timer]
                                                   |
                         [Live WPM & Accuracy%] <--+
```

#### Software Company Infrastructure & Architecture Examples

- **Monkeytype**: Evaluates raw vs adjusted WPM and character-level error histograms strictly on the client for zero-latency keystroke feedback.
- **TypingClub / Keybr**: Compute adaptive per-key accuracy statistics to highlight weak characters and symbol transitions dynamically.
- **VS Code**: Processes every keystroke synchronously on a low-latency local editor pipeline before syncing non-blocking telemetry asynchronously.

### Piece 2: Historical Results & Protected Persistence

#### Summary

Session results and practice history persist locally through `window.RCSecureStore`, keeping personal stats isolated per signed-in user and honoring `VAULT_LOCKED` semantics when vault-only storage is locked.

#### Professor Ri's Blackboard Lesson

Professor Ri taps his chalk pointer on the trend line: tracking sessions locally builds a personal learning curve over time without shipping keystroke timing metadata (which can leak typing biometrics) to external servers!

```text
[Completed Run] -> { wpm, accuracy, category, timestamp } -> [RCSecureStore]
```

#### Software Company Infrastructure & Architecture Examples

- **Monkeytype / TypeRacer**: Persist session summaries (rather than raw keystroke logs) so progress charts stay compact and privacy-preserving.
- **Duolingo**: Records compact daily practice streaks and accuracy snapshots locally for instant dashboard rendering.
- **Apple Health / Screen Time**: Aggregates behavioral telemetry locally inside encrypted device storage rather than streaming raw event logs to the cloud.

### Piece 3: Password-Protected Encrypted Document Vaults

#### Summary

Typist lets users save and encrypt documents locally inside password-protected vaults using client-side browser cryptography so private drafts and practice texts remain unreadable without the passphrase.

#### Professor Ri's Blackboard Lesson

Professor Ri draws a padlock over the document box: encrypting drafts client-side before storing them ensures that inspecting `localStorage` or exporting a backup reveals only opaque ciphertext without the user's passphrase.

```text
[Plaintext Document + Passphrase] -> [KDF + Authenticated Encryption]
                                            |
                          [Ciphertext Vault Blob]
```

#### Software Company Infrastructure & Architecture Examples

- **1Password / Bitwarden**: Encrypt user notes and documents client-side with authenticated ciphers so stored blobs never contain plaintext.
- **Standard Notes / Obsidian (E2EE)**: Separate local document editing from passphrase-derived encryption envelopes for private writing workflows.
- **Proton Drive**: Performs client-side authenticated encryption before storing or exporting user files.

### Piece 4: Cryptographic `.json` Certificates & Verification

#### Summary

Typist issues downloadable cryptographic `.json` completion/performance certificates and verifies them locally (also exposed via `CarnSiAI` read actions `getStats` and `verifyCertificate`), detecting even single-byte tampering.

#### Professor Ri's Blackboard Lesson

Professor Ri underlines `TAMPER-EVIDENT`: signing a certificate payload turns a plain JSON file into a verifiable credential. Changing WPM from `65` to `120` in a text editor breaks the cryptographic check immediately!

```text
[Run Stats] -> [Sign / Hash Payload] -> [certificate.json]
[Verify]    -> [Recompute & Compare] -> VALID | TAMPERED
```

#### Software Company Infrastructure & Architecture Examples

- **Credly / Open Badges**: Issue portable JSON credentials carrying verifiable cryptographic proofs so employers can confirm achievements independently.
- **Let's Encrypt / Sigstore (Cosign)**: Sign release artifacts and provenance manifests so verifiers detect any post-issue modification offline.
- **GitHub (Commit / Attestation Signing)**: Attaches cryptographic signatures to commits and build outputs for tamper-evident verification.

## Interactive Tutorial Implementation Checklist

- [x] Create `apps/rc-typing/tutorialimplementationplan.md`.
- [x] Connect Professor Ri perch & click-to-tutorial modal for `rc-typing`.
- [ ] Add optional highlights on the text category picker, live WPM readout, and certificate verifier.
- [ ] Verify all 4 pieces display cleanly in Professor Ri's blackboard modal.
