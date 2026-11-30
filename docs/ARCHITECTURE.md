# Notebook architecture

## Reused application

Same React 19/TypeScript/Vite entry, reusable controls, PWA and Capacitor Android shell. `src/App.tsx` gates the five-section workspace behind Supabase Auth. No public signup or sample seed. Unconfigured builds show a setup notice and cannot save cloud data. Internal navigation keeps open order/bill drafts; reload/sign-out loses temporary work and prompts where appropriate. Old measurement/studio/settings bookmarks resolve into the simplified sections.

`src/notebook/` contains the domain/repository, customer/photo flows, temporary canvas, order wizard, billing, documents and reports. Removed active legacy pages/studio no longer boot or sync. `src/db.ts`, legacy models/backups/files and tests remain for data-preservation compatibility, not active storage. `legacy.ts` separately reads existing local databases without creating or mutating them. Retained Firebase/OCR dependencies support the old adapters/native shell only; the notebook does not run OCR or typed measurements.

## Shared read cache

TanStack Query shares customer, history, dashboard, bill, report and saved-design reads across the existing screens. Private blobs and useful query snapshots have a bounded, session-key-encrypted IndexedDB tier; Workbox Cache Storage remains static-files-only. Successful mutations update/invalidate related views. See [Caching policy](CACHING.md) for TTLs, limits, security gates and verification. No database or Worker change is needed for this layer.

## Storage boundaries

| Data                       | Location                              | Rules                                                                  |
| -------------------------- | ------------------------------------- | ---------------------------------------------------------------------- |
| Owner identity/session     | Supabase Auth / SDK browser session   | Owner-managed accounts; secure device required                         |
| Customers                  | Supabase `customers`                  | Unique owner/mobile, generated ID, timestamps, confirmed soft archive  |
| Measurement metadata       | Supabase `measurements`               | Customer/date/notes/key/hash/pending-ready, no image bytes             |
| Measurement JPEGs          | Private R2                            | Authenticated Worker only; no public URLs                              |
| Orders                     | Supabase `orders`                     | Pinned customer/measurement, date/instructions, idempotent RPC         |
| Bills/items                | Supabase `bills`, `bill_items`        | Atomic validated RPC, integer paise, generated balance/number          |
| Selected order designs     | Private R2 + Supabase `order_designs` | Saved explicitly with order; linked bills show the same private images |
| Unselected canvas/draft    | Component memory                      | Lost on reload unless selected and saved with order                    |
| Old records/bill originals | Original IndexedDB/Firebase           | Not deleted or automatically imported                                  |
| Export/share copies        | User destination / native share cache | Outside database retention controls; protect recipients/backups        |

Supabase RLS scopes owner reads. Column grants limit customer updates; no frontend DELETE grant. Orders, bills and photo history have no general frontend update/delete permission. Composite foreign keys prevent cross-customer/owner associations. Bill/order functions validate `auth.uid()`, ownership and idempotent payload; no image payload is accepted. Worker uses a server-only service-role secret but explicitly validates the caller with Supabase Auth and filters every database lookup by owner. R2 binding credentials stay server-side. Auth and network transport require HTTPS.

Selected designs use a new `save_notebook_order_designs` RPC: ready private upload reservations are locked/validated and linked atomically to the order in selection order. Stable retry IDs and the order manifest prevent duplicate or changed retry payloads. Bills reference that exact order; no cross-customer fallback is used. Designs use the same live pause/owner checks as measurements, with audited read-only admin viewing. JPEG photographs use the existing compression path; selected canvas exports remain PNG. See DESIGN_STUDIO.md for rollout and pending-reservation behavior.

## Upload and historical preservation

Browser accepts JPG/PNG/WebP up to 20 MiB and 40 megapixels, or camera capture. It renders oriented JPEG with a white background, maximum 2400px edge, varying quality toward 500 KiB without forcing an unreadable thumbnail. Some photographs remain larger; upload hard limit is 8 MiB. Owner must inspect/confirm readability. JPEG re-encoding avoids carrying original EXIF metadata. A small camera image can naturally be less than 300 KiB; quality/readability matters more than hitting a byte target.

Upload uses explicit action, progress and a stable request ID. Worker validates JPEG boundaries, metadata, size and SHA-256; reserves a pending row, stores bytes, then marks ready. Retrying a failed confirmation uses the same row/key. Duplicate content for the same customer reuses the existing photo instead of replacing history. Same content with different notes/date does not create another entry; existing metadata wins. Existing ready objects are never overwritten by this code. Invalid JPEG interiors beyond boundary checks depend on the browser's decode/re-encode path; administrators should monitor abusive authenticated uploads/quotas.

The initial workload is about 200 customers and 10–15 daily photos; list queries paginate and thumbnails fetch only when visible. Full photo bytes are used for previews, so large histories still consume bandwidth; monitor provider egress. Native/Web Share caches contain copies on the trusted device; 24-hour cleanup on startup removes temporary share/export cache only, never originals or R2 history. No automatic business-data retention policy exists.

## Sharing, PDF and reports

Native Capacitor Share or Web Share receives actual `File`/URI attachments. User chooses any contact. Unsupported browsers expose text-first plus individual downloads/shares. No WhatsApp API, delivery tracking or tailor database. Browser speech recognition is optional and may use the browser/provider's online service; manual typing remains available.

In-app bills show saved designs for their linked order; bill PDFs still contain billing details only, not design images/public URLs. Client PDFs render local-font Unicode text onto paginated canvas pages via jsPDF (English/Hindi fonts bundled); output text is rasterised, not a selectable accessible text PDF. Reports use explicit date semantics, formula-escaped CSV and no linked-order double counting. PDFs cap report rows at 2,000; CSV permits larger exports within repository safety limits. Backups page through all owner tables (including design references), and export measurements and saved designs in separate batches of 25; they are manual snapshots, not transactional point-in-time/provider backups. Restore is an administrator-reviewed process, not an automatic UI action.

## Offline, privacy and release limits

PWA caches the application shell/static fonts only, not Supabase or Worker responses. There is no offline cloud-write queue. Offline UI warns; failed writes must not appear successful. Memory may retain an open draft until reload; photos/orders are saved only after service confirmation. Service-worker updates prompt before reload. Do not cache API/photo responses at a CDN or add permissive CORS.

This is not an app-encrypted vault: Supabase sessions, device files, screenshots, exported archives and share destinations require an encrypted access-controlled device and owner policy. Legacy native screenshot protection remains, but physical behavior is not verified in this redesign. No automatic cloud backup, exact retention policy, production signing or unverified provider quota guarantee is claimed.

## Validation

`model.test.ts` covers money/date/CSV rules; `schema.test.ts` runs the actual migration/RLS/RPC against embedded PostgreSQL; `worker.test.ts` tests authenticated media security/retry; `legacy.test.ts` checks read-only original-file recovery. Retained legacy unit tests protect existing backup/repository code. `tests/notebook.spec.ts` uses mocked Supabase/media boundaries with real browser UI, canvas, file preparation, PDF/download and responsive flows. These tests cannot establish actual provider configuration or real Android/WhatsApp behavior. See SETUP.md and PHONE_APP.md for mandatory external checks.
