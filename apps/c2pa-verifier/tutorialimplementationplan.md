# Tutorial Implementation Plan — C2PA Verifier

## Application Summary

C2PA Verifier (`apps/c2pa-verifier/`) is a 100% client-side Content Credentials provenance inspector, EXIF/XMP/GPS metadata viewer, and lossless metadata sanitizer for JPEG, PNG, WebP, and MP4/MOV files. Using zero uploads and ephemeral in-memory state, it parses JUMBF manifests, verifies `COSE_Sign1` signatures and hard-binding hashes via Web Crypto, separates cryptographic validity from offline root trust, and strips metadata boxes safely.

## Mascot Presentation: Professor Ri

Whenever C2PA Verifier is focused on the desktop, Ri leaps onto the top windowpane with both gloved arms draped over the frame. Clicking Ri launches Professor Ri directly inside the application window wearing glasses and a mortarboard teacher cap with a swaying gold tassel. Professor Ri walks to each part of the app, points at it with a chalk pointer and highlight ring, explains what it does alongside optional blackboard diagrams and software company architecture examples, and provides `<` (previous), a numbered list icon button (full `1..N` app breakdown), and `>` (next) icon buttons right beneath the mascot.

## Application Pieces

### Piece 1: Binary Container Scanners & JUMBF Tree Parser

#### Summary

`jumbf-parse.js` and `worker.js` scan binary media containers off the main thread — handling multi-segment JPEG `APP11`, PNG `caBX`, WebP `C2PA`, and ISOBMFF `uuid` boxes using `Blob.slice()` streaming scans for large MP4/MOV files.

#### Professor Ri's Blackboard Lesson

Professor Ri adjusts his glasses and sketches a media container on the blackboard: image and video formats are nested length-prefixed boxes. By parsing byte offsets in a Web Worker with `Blob.slice()`, even multi-hundred-megabyte videos can be inspected without freezing the browser tab.

```text
[JPEG/PNG/WebP/MP4] -> [Blob.slice() Worker] -> [Box / Segment Scanner]
                                                       |
                     [JUMBF Box Tree] <----------------+
```

#### Software Company Infrastructure & Architecture Examples

- **Adobe**: Co-founded C2PA and builds Content Credentials parsing into Photoshop, Lightroom, and Content Authenticity tools across JPEG, PNG, and MP4 container boxes.
- **Cloudflare**: Streams media container headers in edge workers using bounded range reads so metadata inspection and transforms do not buffer entire multi-gigabyte videos in RAM.
- **YouTube (Google)**: Parses ISOBMFF/MP4 atom trees in distributed ingestion pipelines to validate tracks, captions, and provenance metadata before transcoding.

#### Interactive Target

- **Selector**: `#dropzone, #tab-manifests, #upload-section`
- **Anchor**: `50%, 34%`
- **Tour Spot**: `Media Dropzone & Manifests`

### Piece 2: Bounded CBOR, COSE_Sign1 & X.509 DER Decoding

#### Summary

`cbor-cose.js` implements a pure-JS RFC 8949 CBOR decoder, RFC 9052 `COSE_Sign1` envelope parser, and minimal ASN.1 DER X.509 certificate reader with strict nesting-depth and size limits.

#### Professor Ri's Blackboard Lesson

Professor Ri taps the chalk warning box: binary decoders sit directly on untrusted user files. Enforcing strict depth, byte-length, and canonical rules stops malformed payloads from triggering infinite loops or memory exhaustion.

```text
[JUMBF Payload] -> [Bounded CBOR] -> [COSE_Sign1 Envelope]
                                          |-- protected headers
                                          |-- x5chain -> [X.509 DER]
                                          +-- signature bytes
```

#### Software Company Infrastructure & Architecture Examples

- **Mozilla**: Hardens binary media and ASN.1/CBOR parsers in Firefox with strict bounds checks and fuzz testing (OSS-Fuzz) to isolate untrusted web content.
- **Apple**: Uses DER/ASN.1 and CBOR-based compact envelopes in Secure Enclave attestations and PassKit/WebAuthn subsystems where constrained parsers minimize attack surface.
- **Signal**: Relies on tightly bounded, schema-checked binary serialization to ensure cryptographic message verification stays predictable and tamper-resistant.

#### Interactive Target

- **Selector**: `#tab-certs, #btn-browse-file, #dropzone`
- **Anchor**: `36%, 56%`
- **Tour Spot**: `Certificate & CBOR Inspector`

### Piece 3: Web Crypto Verification & Offline Trust Separation

#### Summary

`verify-crypto.js` and `data/trust-roots.json` verify `COSE_Sign1` signatures (`ECDSA`, `RSA-PSS`, `Ed25519`), compute incremental `SHA-256` `c2pa.hash.data` hard bindings with exclusion merging, and output a 4-state verdict separating math validity from root trust (`VERIFIED_TRUSTED`, `CRYPTO_VALID_UNTRUSTED`, `INVALID_TAMPERED`, `NO_MANIFEST`).

#### Professor Ri's Blackboard Lesson

Professor Ri draws two distinct circles in chalk: "Valid Math" and "Trusted Issuer." A self-signed camera can produce a mathematically valid signature that still isn't in your offline trust store. Keeping those verdicts separate prevents false security assumptions.

```text
[Signature + Hash] --(Web Crypto)--> Math Valid?
[Cert Chain + trust-roots.json] ---> Issuer Trusted?
          |
          +--> VERIFIED_TRUSTED | CRYPTO_VALID_UNTRUSTED | INVALID_TAMPERED
```

#### Software Company Infrastructure & Architecture Examples

- **Let's Encrypt / DigiCert**: Operate certificate authority trust chains separating signature verification (cryptographic proof) from root-program inclusion (policy trust).
- **Meta**: Inspects C2PA and IPTC provenance metadata across uploads to label AI-generated media while guarding against forged or self-signed claims.
- **OpenAI**: Embeds C2PA Content Credentials into generated imagery so downstream verifiers can validate both payload integrity and issuer certificate identity.

#### Interactive Target

- **Selector**: `#verdict-banner, #kpi-grid, section.panel-card, #upload-section`
- **Anchor**: `52%, 22%`
- **Tour Spot**: `Crypto Verdict & Hashes`

### Piece 4: EXIF/XMP/GPS Inspection & Lossless Metadata Sanitizer

#### Summary

`exif-xmp.js` extracts read-only EXIF, GPS, XMP, and IPTC `DigitalSourceType` tags, while `sanitizer.js` losslessly strips metadata boxes, re-validates container structure, and computes a byte-diff summary.

#### Professor Ri's Blackboard Lesson

Professor Ri writes on the blackboard: stripping metadata shouldn't mean recompressing your pixels! By excising metadata boxes at container boundaries and re-parsing the result, you remove GPS/camera secrets while keeping image quality 100% lossless.

```text
[Original Bytes] -> [exif-xmp.js Inspect] -> PII/GPS Summary
                 -> [sanitizer.js Strip]  -> [Re-Validate Box Tree] -> Clean File
```

#### Software Company Infrastructure & Architecture Examples

- **Signal**: Strips EXIF/GPS metadata from user photos automatically before transmission to protect sender location and device privacy.
- **GitHub**: Removes sensitive image metadata on user-uploaded profile and issue media pipelines to reduce accidental location leakage.
- **Discord**: Sanitizes uploaded media metadata at ingestion edges so users sharing screenshots or photos do not inadvertently expose GPS coordinates.

#### Interactive Target

- **Selector**: `#tab-metadata, #tab-sanitizer, #btn-browse-file`
- **Anchor**: `74%, 56%`
- **Tour Spot**: `EXIF Metadata & Sanitizer`

### Piece 5: Ephemeral UI, Synthetic Samples & Report Exporter

#### Summary

`app.js` and `report-export.js` render an SVG provenance timeline, generate live Web Crypto synthetic samples (Valid Camera, AI-Generated, Tampered, No Manifest), and export JSON/Markdown reports with zero embedded image bytes or persistent storage writes.

#### Professor Ri's Blackboard Lesson

Professor Ri circles "Zero Bytes Persisted" in yellow chalk: audit reports should carry hashes, assertions, and verdict chains — never raw user photos. Synthetic in-browser test vectors let engineers test every failure state safely offline.

```text
[Verdict + Timeline] -> [SVG Timeline UI]
                     -> [report-export.js] -> JSON / Markdown (no image bytes)
```

#### Software Company Infrastructure & Architecture Examples

- **CrowdStrike / Wiz**: Export structured forensic JSON/Markdown verification reports containing hashes and attestation verdicts without duplicating bulky raw binaries.
- **BBC / Project Origin**: Surface visual provenance timelines and badges in newsrooms so editors can distinguish authentic captures from tampered or synthetic assets.
- **Stripe**: Provides built-in synthetic test fixtures and webhook simulators so engineers can safely exercise valid, untrusted, and tampered states before production.

#### Interactive Target

- **Selector**: `#btn-clear-file, #file-status-bar, section.panel-card`
- **Anchor**: `82%, 14%`
- **Tour Spot**: `Status Bar & Report Export`

## Interactive Tutorial Implementation Checklist

- [x] Create `apps/c2pa-verifier/tutorialimplementationplan.md`.
- [x] Connect Professor Ri perch & click-to-tutorial modal for `c2pa-verifier`.
- [x] Add optional guided highlights on the 4-state verdict banner, synthetic sample loader, and sanitizer byte-diff panel.
- [x] Verify all 5 pieces parse cleanly in `RCRiTutorial.parsePlanMarkdown`.
