# Tutorial Implementation Plan — Amazon Returns

## Application Summary

Amazon Returns (`apps/amazon-returns/`) is a standalone, zero-backend return tracker persisted locally in IndexedDB. It keeps QR codes byte-for-byte intact with no compression or resizing, organizes items by return type and Amazon order ID, provides a full-screen drop-off QR lightbox with Screen Wake Lock, and supports merge-safe JSON backups.

## Mascot Presentation: Professor Ri

Whenever Amazon Returns is focused, Ri hops onto the windowpane with both arms draped over the top frame. Clicking Ri launches Professor Ri wearing glasses and a mortarboard teacher cap beside a slate blackboard with chalk text and diagrams explaining each component of the tracker.

## Application Pieces

### Piece 1: IndexedDB Persistence Layer

#### Summary

`assets/db.js` manages four client-side IndexedDB object stores (`items`, `orders`, `returnTypes`, `meta`) so return records, custom drop-off categories, and original image blobs persist locally offline with zero server dependencies.

#### Professor Ri's Blackboard Lesson

Professor Ri adjusts his glasses and draws the four object stores on the blackboard: separating items, orders, and return types lets you rename a drop-off type or collapse an order group without rewriting every image blob on disk.

```text
[UI Actions] -> [assets/db.js] -> IndexedDB
                                  |-- items (blobs + metadata)
                                  |-- orders (order ID groups)
                                  |-- returnTypes (categories)
                                  +-- meta (sequence counters)
```

#### Software Company Infrastructure & Architecture Examples

- **Amazon**: Separates immutable order/media payloads from mutable fulfillment state and return-type lookup tables across DynamoDB/S3-backed services.
- **Shopify**: Normalizes merchant orders, return reasons, and fulfillment locations as distinct entities so catalog changes do not corrupt historical return records.
- **Linear**: Uses client-side IndexedDB stores as a local-first persistence layer so list views stay instant while decoupling UI reads from network latency.

### Piece 2: QR-Safe Blob Storage & Full-Screen Lightbox

#### Summary

`assets/app.js` handles drag-and-drop, clipboard paste, and file upload of QR codes byte-for-byte without lossy re-encoding, and opens a full-screen lightbox with zoom, pan, white quiet zone padding, and Screen Wake Lock support.

#### Professor Ri's Blackboard Lesson

Professor Ri taps the chalk square on the blackboard: barcode scanners fail when JPEG compression blurs sharp module edges or when dark mode removes the white quiet zone. Storing exact binary blobs and keeping the screen awake makes counter scanning reliable.

```text
[File / Paste / Drop] -> [Raw Blob (no resize)] -> [IndexedDB]
                                                      |
[Drop-off Counter] <- [Wake Lock + White Quiet Zone Lightbox]
```

#### Software Company Infrastructure & Architecture Examples

- **Apple Wallet**: Renders passes and QR/Aztec codes with dedicated white quiet zones, brightness/orientation handling, and lossless vector/binary assets for optical scanners.
- **United Airlines**: Keeps mobile boarding pass barcodes crisp and offline-cached on the device so airport gate scanners work even without cellular signal.
- **Square**: Validates barcode geometry and contrast ratios in point-of-sale workflows to prevent scan misreads during rapid retail checkout.

### Piece 3: Return Types & Order Grouping Engine

#### Summary

`assets/app.js` and `assets/io.js` let users add, rename, reorder, and delete return types (reassigning affected items cleanly) and group returns under collapsible Amazon order IDs where deleting a group safely moves items to Unassigned.

#### Professor Ri's Blackboard Lesson

With chalk arrows pointing across the blackboard, Professor Ri highlights referential integrity: deleting a category or group should never orphan or silently destroy user data. Reassignment rules keep every return item accounted for.

```text
Delete Return Type  --> Reassign Items to Fallback Type
Delete Order Group  --> Move Items to "Unassigned"
```

#### Software Company Infrastructure & Architecture Examples

- **Stripe**: Uses explicit fallback and archival state transitions when retiring metadata categories so financial ledger items never lose traceability.
- **PostgreSQL / Supabase**: Models foreign-key `ON DELETE SET NULL` or explicit reassignment triggers to preserve child records when parent groups are removed.
- **Atlassian Jira**: Requires safe status/category migration mappings whenever administrators delete issue workflows or project components.

### Piece 4: Validation & Merge-Safe JSON Backup/Import

#### Summary

`assets/io.js` implements pure validation, base64-embedded JSON export, and import planning defaulting to **Merge** with `uid` deduplication (plus optional **Replace All**), verified by `tests/amazon-returns.test.js`.

#### Professor Ri's Blackboard Lesson

Professor Ri writes `MERGE = dedupe(uid)` in bright yellow chalk: portable JSON backups with stable unique IDs make imports idempotent. Running the same backup import twice should never duplicate your return items!

```text
[Export JSON] -> { version, returnTypes, orders, items(base64) }
[Import JSON] -> [Validate Schema] -> [Plan Merge by uid] -> [Commit DB]
```

#### Software Company Infrastructure & Architecture Examples

- **1Password**: Uses versioned, validated portable export schemas with deterministic item identifiers to prevent duplicate vault entries during migration.
- **Git**: Relies on content/ID-aware merge planning so combining two snapshots preserves unique records without clobbering existing history.
- **Stripe API**: Enforces idempotency keys on write endpoints so retrying a batch import or network request never double-creates records.

## Interactive Tutorial Implementation Checklist

- [x] Create `apps/amazon-returns/tutorialimplementationplan.md`.
- [x] Connect Professor Ri perch & click-to-tutorial modal for `amazon-returns`.
- [ ] Add optional guided callouts for `+` add item, QR lightbox quiet-zone toggle, and Merge Import preview.
- [ ] Verify all 4 pieces render clearly inside Professor Ri's blackboard modal.
