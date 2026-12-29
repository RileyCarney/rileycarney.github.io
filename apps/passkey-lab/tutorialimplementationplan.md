# Tutorial Implementation Plan — Passkey Lab

## Application Summary

Passkey Lab (`apps/passkey-lab/`) is a 100% client-side, strictly ephemeral debugger for WebAuthn Level 3 / Passkeys, JWT / JWK, and SAML / OIDC assertions. With `connect-src 'none'`, zero persistent storage, and one-click session wiping, engineers can test synthetic passkey ceremonies, decode CBOR/COSE structures byte-by-byte, verify JWT signatures with Web Crypto, and inspect SAML XML / HTTP-Redirect DEFLATE payloads without pasting secrets into third-party sites.

## Mascot Presentation: Professor Ri

Whenever Passkey Lab is focused on the desktop, Ri leaps onto the top windowpane with both gloved arms draped over the frame. Clicking Ri launches Professor Ri directly inside the application window wearing glasses and a mortarboard teacher cap with a swaying gold tassel. Professor Ri walks to each part of the app, points at it with a chalk pointer and highlight ring, explains what it does alongside optional blackboard diagrams and software company architecture examples, and provides `<` (previous), a numbered list icon button (full `1..N` app breakdown), and `>` (next) icon buttons right beneath the mascot.

## Application Pieces

### Piece 1: Live Passkey Ceremony Lab

#### Summary

`webauthn-live.js` probes `PublicKeyCredential.getClientCapabilities()`, builds WebAuthn Level 3 JSON options, runs synthetic in-memory `create()` / `get()` ceremonies on the current origin, and offers a standalone `<a target="_top">` link when sandboxed inside an iframe.

#### Professor Ri's Blackboard Lesson

Professor Ri adjusts his glasses and sketches the RP-to-Authenticator triangle: passkeys never send passwords over the wire! The browser binds a fresh cryptographic challenge to the exact origin (`rpId`), making phishing domains mathematically incapable of replaying credentials.

```text
[Challenge + rpId] -> [navigator.credentials.create/get()]
                                |
           [Signed Assertion (bound to origin)] <+
```

#### Software Company Infrastructure & Architecture Examples

- **Apple / Google / Microsoft**: Co-authored Passkeys and FIDO2/WebAuthn Level 3 APIs to replace phishable passwords with device-bound public-key credentials synced safely across ecosystems.
- **GitHub**: Supports WebAuthn passkeys and hardware security keys for developer authentication with origin-bound assertion verification.
- **Cloudflare**: Uses FIDO2/WebAuthn hardware keys internally across Zero Trust access to enforce phishing-resistant MFA.

#### Interactive Target

- **Selector**: `#tab-live, #panel-live, #btn-live-create`
- **Anchor**: `24%, 22%`
- **Tour Spot**: `Live Passkey Ceremony Lab`

### Piece 2: Bounded CBOR, ASN.1 DER & WebAuthn Inspector

#### Summary

`cbor-der.js` and `webauthn-decode.js` decode `attestationObject` and `authenticatorData` byte-by-byte — inspecting bitfields (`UP`, `UV`, `BE`, `BS`, `AT`, `ED`), AAGUID, Sign Count, RP ID Hash, COSE-to-JWK conversion, and ECDSA `DER -> P1363` assertion verification while rejecting duplicate CBOR keys.

#### Professor Ri's Blackboard Lesson

Professor Ri writes `DER (ASN.1) -> P1363 (r||s)` on the blackboard: WebAuthn authenticators sign ECDSA assertions in ASN.1 DER format, whereas the browser's Web Crypto API expects raw fixed-width `r || s` bytes! Converting cleanly (and rejecting duplicate CBOR map keys) prevents subtle verifier bugs.

```text
[authenticatorData] -> [Flags: UP|UV|BE|BS|AT|ED] + [RP ID SHA-256] + [COSE Key]
[ECDSA Signature]   -> [DER -> P1363] -> [Web Crypto verify()]
```

#### Software Company Infrastructure & Architecture Examples

- **Duo / Cisco**: Operate WebAuthn relying-party servers that validate `RP ID` hashes, `UV`/`UP` flags, and COSE public keys identically to this inspector.
- **Yubico**: Designs FIDO2 authenticator hardware emitting canonical CBOR/COSE structures with monotonic sign counters to detect cloned tokens.
- **Okta**: Inspects AAGUID metadata and attestation flags to enforce enterprise passkey policies (e.g., hardware-backed vs synced).

#### Interactive Target

- **Selector**: `#tab-webauthn, #panel-webauthn`
- **Anchor**: `46%, 22%`
- **Tour Spot**: `CBOR & WebAuthn Inspector`

### Piece 3: JWT / JWK Verifier & Security Linter

#### Summary

`jwt-crypto.js` breaks down `header.payload.signature`, enforces explicit algorithm pinning, verifies RS/PS/ES/Ed25519 signatures via Web Crypto, and flags vulnerabilities including `alg: "none"`, key confusion, untrusted `jku`/`x5u` headers, and `exp`/`nbf` clock skew.

#### Professor Ri's Blackboard Lesson

Professor Ri taps his chalk stick on `NEVER TRUST header.alg`: letting an incoming token pick its own verification algorithm enables classic `alg: "none"` and RSA-to-HMAC key-confusion bypasses. Always pin expected algorithms explicitly!

```text
[header.payload.sig] -> [Pin Expected alg] -> [Lint: none / jku / exp / nbf]
                                                    |
                      [Web Crypto Verify] <---------+
```

#### Software Company Infrastructure & Architecture Examples

- **Auth0 / Okta**: Enforce strict JWT algorithm allow-lists and issuer/audience verification across OIDC identity tokens to defeat key-confusion attacks.
- **Stripe**: Signs and verifies webhooks/tokens with explicit algorithm pinning and tight timestamp tolerances to stop replay attacks.
- **Google Cloud IAM**: Validates OIDC/JWT tokens against pinned JWKS keys with bounded clock skew rules before authorizing API requests.

#### Interactive Target

- **Selector**: `#tab-jwt`
- **Anchor**: `66%, 22%`
- **Tour Spot**: `JWT / JWK Security Verifier`

### Piece 4: Hardened SAML / OIDC Decoder & Ephemeral Wipe

#### Summary

`saml-parse.js`, `base64-util.js`, and `app.js` decode raw XML, Base64 `SAMLResponse`, and HTTP-Redirect raw DEFLATE payloads (capped at 1 MB decompressed via incremental reader), reject DTD/XXE entities, flag SHA-1 signatures, and support one-click **Wipe Session** / auto-clear on tab hide.

#### Professor Ri's Blackboard Lesson

Professor Ri circles the 1 MB cap and DTD guard: SAML XML combines Base64, raw DEFLATE compression, and XML parsers — three classic attack surfaces (zip bombs, XXE entities, and weak SHA-1). Safe streaming bounds plus ephemeral zero-storage wiping keep debugging safe!

```text
[SAML Redirect / POST] -> [1MB Incremental Inflate] -> [Reject DTD/XXE]
                                                            |
                       [Issuer/Audience/Authn UI] <---------+ (Wipe on Hide)
```

#### Software Company Infrastructure & Architecture Examples

- **Okta / Microsoft Entra ID**: Harden SAML SP/IdP XML parsers by disabling external DTD resolution and deprecating SHA-1 signature algorithms in favor of SHA-256+.
- **AWS IAM Identity Center**: Validates SAML `Audience`, `Conditions`, and certificate chains strictly before exchanging assertions for short-lived STS credentials.
- **jwt.io / Auth0 Tooling**: Emphasize local client-side inspection of identity tokens so secrets and assertions are not leaked to remote logging servers.

#### Interactive Target

- **Selector**: `#tab-saml, #btn-wipe-session`
- **Anchor**: `84%, 14%`
- **Tour Spot**: `SAML Decoder & Session Wipe`

## Interactive Tutorial Implementation Checklist

- [x] Create `apps/passkey-lab/tutorialimplementationplan.md`.
- [x] Connect Professor Ri perch & click-to-tutorial modal for `passkey-lab`.
- [x] Add optional highlights on the 4 tabs (Ceremony Lab, WebAuthn Inspector, JWT/JWK, SAML) and Wipe Session button.
- [x] Verify all 4 pieces display cleanly in Professor Ri's blackboard modal.
