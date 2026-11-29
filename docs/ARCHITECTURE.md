# KotaLabs architecture & data contract

## Boundaries

```
React + TypeScript + Tailwind / custom design system
 ├─ customer / measurement / order / tailor forms
 ├─ OCR review → explicit staff verification → new measurement
 ├─ SVG studio → in-memory design/history → local design files / temporary PNG → OS share / download
 └─ StoreProvider
     ├─ IndexedDB structured collections + atomic outgoing queue
     ├─ IndexedDB bills (original image Blobs; never queued)
     └─ authenticated sync → Firestore workspaces/{workspaceId}/…

OCR: Android Capacitor → bundled ML Kit; browser PWA → self-hosted Tesseract WASM
Sharing: Android Capacitor Share + private cache URI; PWA → Web Share / wa.me / download
```

No Node server, paid OCR endpoint, AI generation, WhatsApp API, Firebase Storage, service account or admin SDK is included in the client. Vite is a development/build tool, not a production application backend. Native plugins are free/open-source dependencies; Android ML Kit model artifacts are resolved by Gradle at build time.

## Repository map

- `src/types.ts`: canonical TypeScript contracts, phone/field validation, message formatting.
- `src/db.ts`: IndexedDB stores, phone uniqueness index, atomic queue and incremental Firestore sync.
- `src/store.tsx`: auth lifecycle, data cache, O(1) entity lookups, online/sync feedback.
- `src/pages/`: the eight workspace modules.
- `src/components/forms.tsx`: working create/edit/revision/order/share flows.
- `src/ocr.ts`: conservative, testable labelled-bill parsing; never saves on its own.
- `src/native.ts`: platform-gated ML Kit, Android file sharing/export and cache cleanup.
- `src/backup.ts`: restore schema, relationship/duplicate checks, safe CSV encoding.
- `scripts/copy-ocr.mjs`: self-hosts models/workers from pinned npm dependencies at install time.
- `android/`: Capacitor Android project, scoped file-provider paths, backups disabled, screen-capture protection.
- `firestore.rules`, `firestore.indexes.json`: deployable database access policy/index exclusions.
- `tests/`, `src/*.test.ts`: browser workflows and repository/domain tests.

## Firestore schema

Records live under `workspaces/{workspaceId}`. Nesting provides a shop boundary, rather than exposing global collections to every signed-in account. The workspace parent document itself is not required.

All structured entities have `id`, `createdAt` (ISO string), `updatedAt` (ISO client edit time), and `syncedAt` (Firestore **server** timestamp, assigned only on upload). Client clocks do not drive the cloud sync cursor. No physical deletion is exposed. Historical measurement documents are immutable; an edit creates a new ID.

| Collection                  | Business fields                                                                                                                                         |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `customers/{id}`            | `name`, normalized 10-digit `phone`, `address`, `notes`                                                                                                 |
| `measurements/{id}`         | `customerId`, `garmentType`, `unit: in\|cm`, `date: YYYY-MM-DD`, `fields: [{label,value,required}]`, `notes`, optional `source`, `billId`, `previousId` |
| `orders/{id}`               | `customerId`, `measurementId`, `garmentType`, `tailorId` (or empty), `status`, `orderDate`, `deliveryDate`, `instructions`                              |
| `tailors/{id}`              | `name`, `phone`, `specialty`                                                                                                                            |
| `settings/business`         | `businessName`, `templates: [{garment,fields:[{label,required}]}]`                                                                                      |
| `phones/{normalizedPhone}`  | `customerId`; exclusive transactional claim for duplicate prevention                                                                                    |
| `members/{firebaseAuthUid}` | `active: boolean`, `role: staff\|admin`; **console/admin-managed only**                                                                                 |

Order statuses are exactly: New, Measurements Completed, Sent to Tailor, Stitching in Progress, Ready, Delivered. An order pins a specific immutable measurement ID. Selecting a newer measurement is an explicit edit, never a silent replacement.

### Local-only data

The database name includes workspace and authenticated UID. Demo data has a separate `demo` database. Object stores: the five structured collections, `queue`, `meta` (sync cursors), and `bills` (`{id, blob, createdAt}`). Original bill IDs may be referenced in measurements, but image content never enters the queue. Bill originals are saved immediately on capture, before OCR/verification; incomplete scans remain recoverable through Settings → local files. Original files are retained unchanged.

Design documents and undo history live in React memory and survive navigation inside the open workspace. Refresh/closing the page discards them (a browser unload warning is requested after edits). Saved design files is explicitly downloaded/imported by the user; it is not an autosave or part of structured/bill backups. Strict schema validation rejects unknown properties, external image/markup inputs, duplicate IDs and out-of-range geometry. See `src/design/` for the typed model, vector garment templates, inspector, standalone presentation and lazy-loaded SVG-to-PNG export. A complete pointer gesture commits one history entry; cancelled gestures roll back. Inactive navigation disables studio keyboard handlers. Base-fabric colours/regions are shared across front/back; added element layers belong to one view. PNG exports and share payloads never enter Firestore or IndexedDB. Native image sharing writes an OS-private cache file and grants the receiving app access; exports use the same mechanism. Files older than 24 hours are cleaned on a subsequent launch. The receiving app controls copies it keeps.

## Sync and failure semantics

1. Save the entity and its outgoing queue item in **one IndexedDB transaction**. Multi-entity OCR/restore saves use one transaction too. A unique local phone index provides an additional duplicate barrier.
2. Render from local storage; a success toast means **saved locally**, not WhatsApp delivered or necessarily cloud-synced.
3. Online sync runs after saves, reconnect and every minute. Upload dependencies in order: customers, tailors, measurements, orders, settings. Repeated edits coalesce by collection/ID.
4. Cloud customer writes use a Firestore transaction claiming the normalized phone. A conflicting customer ID is rejected rather than creating a duplicate. Queue items remain until acknowledged, including on auth, quota, network and validation failures.
5. Do not remove a queue item if a newer edit occurred during its upload.
6. Pull each structured collection in pages of 250 ordered by `(syncedAt, document ID)`. Advance the persisted cursor only in the same transaction that applies that page. Pending local edits are not overwritten by a pull. On subsequent syncs only changes since the cursor are read.

A cold device hydrates the shop's structured dataset once, then searches locally for offline functionality. Lists are paginated (8 rows), customer pickers render at most 40 matches, sharing pickers at most 100 matches, and entity lookups use maps instead of repeated quadratic scans. A browser test exercises 20,000 customers plus 20,000 measurement records; this is a local scalability test, **not a Firestore quota/load certification**.

### Current operational limits

- This initial architecture favors the requested single trusted tablet. On multiple tablets, ordinary customer/order/settings edits use last successful cloud write wins. Immutable measurements keep history. There is no full cross-device conflict review/audit log.
- Concurrent offline creation of the same phone on different tablets is blocked at server sync. An administrator must export pending data and resolve the conflicting IDs; the system does not silently merge potentially different people. Do not clear local data while resolving a queue error.
- Cold-device full hydration reads every structured record. At large histories, that can exceed Spark's daily read allowance, even though subsequent incremental use is small. See setup docs for quota planning; no unlimited/free-scale claim is made. Initial sync is not a realtime server-side customer search service.
- Membership revocation cannot retract already cached offline records. Device access controls and a managed-device policy remain essential.
- Top-level keys, access, phone claims, relationships, status enums, lengths and list sizes are enforced in rules. Client/restore schemas additionally validate individual dynamic measurement/template values. Do not turn this trusted-staff app into a public, untrusted self-service API without extending nested-field validation and abuse controls.
- No record deletion UI, payments/accounting, audit-log service or automatic scheduled backup is included.

## Local phone edition

`VITE_LOCAL_ONLY=true` and native Android platform detection disable Firebase initialization even when public Firebase values are present. A separate `local-device` store starts empty (no demo seeding); writes persist locally without a cloud-upload queue. Native mobile build/sync scripts always select this mode. This is local persistence, not a configured backend or multi-device sync. Do not clear/uninstall the app without backups. Future cloud migration must be explicit and reviewed rather than automatically uploading local records.

Owner-facing backup/design files are ZIP packages containing validated records, created/opened automatically by the app. Legacy file imports remain supported. Package readers cap input and streamed expanded content to resist decompression bombs. Technical serialization is an internal detail, not a shop-owner workflow. Native export uses the OS share/save sheet; choosing a durable destination is required because temporary cache files are cleaned.

Android system-bar/cutout/keyboard insets are applied natively to the content view, including fixed dialogs; phone navigation remains below the content. Test this on the target device before rollout.
