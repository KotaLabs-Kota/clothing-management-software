# Notebook caching policy

The existing React notebook screens now share TanStack Query v5. This is a frontend-only change: no SQL migration, R2 bucket change, paid service, or Worker redeployment is required. Supabase/RLS and the private authenticated media Worker remain the authority.

## What is cached

| Content                        | Freshness       | Behaviour                                                                                                                                                                                                       |
| ------------------------------ | --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Customer search/page/detail    | 2 minutes       | Query key includes signed-in owner, search, page and archive filter. A fresh full customer-list row can supply its detail.                                                                                      |
| Measurement/order/bill history | 2 minutes       | Customer/table/page-specific; only the selected history tab loads. Hidden order and billing drafts do not fetch lists/history.                                                                                  |
| Dashboard                      | 2 minutes       | Reuses the customer-list query rather than requesting another customer count. Day is included in its key.                                                                                                       |
| Reports                        | 2 minutes       | Exact start/end range; first fetch stays behind Show records. Loaded reports observe invalidation and stale focus/reconnect refreshes. Exports use the displayed results.                                       |
| Saved-design manifest          | 2 minutes       | Exact linked order and page; no cross-order lookup.                                                                                                                                                             |
| Measurement/design image blobs | 1 hour          | Stable private image ID + kind + owner. Gallery, full viewer, order preview, sharing and backup reuse the same download. Measurement/design cards load near the viewport. Newly uploaded images seed the cache. |
| Static app files               | Versioned build | Existing Workbox precache uses the browser Cache API for JS, CSS, shell, icons and fonts. No Supabase, authentication, admin RPC or private Worker runtime caching rules.                                       |

Queries coalesce concurrent reads, do not poll business data and do not automatically retry failed requests. Stale observed data refreshes on mount/focus/reconnect; inactive data waits until needed. Existing explicit actions can retry. A failed refresh does not falsely confirm a save; previous results may remain visible alongside the error. There is no offline write queue or fake offline success.

Successful writes publish returned customer/history records immediately, invalidate affected list/dashboard/report/history keys and reconcile active views once. Historical private image blobs remain reusable because their IDs are immutable. Duplicate customer detection does not invalidate unchanged lists. A same-origin BroadcastChannel announces invalidation, not customer content, to other open tabs. Full record backups and photo-batch metadata remain fresh, on-demand server reads; backup image bytes may reuse the private image cache.

## Bounded private IndexedDB, not public image caching

`kotalabs-private-cache-v1` holds AES-256-GCM encrypted snapshots, random IVs, hashed session-specific keys, and small expiry/LRU metadata. It stores no bearer tokens, names, phone numbers, photo bytes or query arguments in plaintext. The encryption key is non-extractable and exists **only in the current page's memory**. It is not stored in localStorage, IndexedDB or Cache Storage. This protects residual browser storage, not against malicious code already running inside the signed-in page.

The persistent tier is useful when TanStack memory entries are evicted during a long tablet session: revisiting a photo can decrypt its IndexedDB copy without downloading again. For privacy, it deliberately **does not restore customer data across full reloads, browser restarts, sign-out or account changes**. Initial authentication clears inaccessible old ciphertext. This is not an offline customer database. Existing draft/legacy databases are untouched; no cloud photos or business records are deleted.

Limits: 64 MiB encrypted disk data, at most 199 entries, at most 8 MiB plaintext per entry, LRU/expiry eviction. Memory keeps at most 200 inactive/active query entries where possible and evicts unobserved image blobs above 12 MiB. Active displayed data cannot be evicted beneath its observer. Unobserved photo entries also have a one-minute garbage-collection window; other query entries have ten minutes. Eviction scans small metadata, not every encrypted image body. IndexedDB/quota/Web Crypto failure falls back to authenticated server reads/in-memory caching. Browser eviction can always cause a later re-download.

## Access control takes priority

- Every imperative cached read checks a short access lease **before** even returning a fresh Query value; React observers run beneath the verified AccessBoundary.
- The existing small `notebook_access` security check remains every 15 seconds while visible and online, plus focus/visibility/online events. This is intentionally separate from business-data polling, so remote pause continues to work. Offline or failed access verification fails closed.
- Pause, access-verification failure, sign-out and account changes cancel queries, clear private memory/disk caches and discard the encryption key. A generation check rejects late server responses from an old session. Pause retains the existing reason-only screen. Permission/authentication denial from private media or protected data also invalidates access.
- Administrator inspection is not persisted in the shop cache. Each admin media view still reaches the Worker and its audited authorization path. No authorization RPC is replaced with cached shop content.
- Backend RLS/Worker checks remain mandatory for reads and mutations. No public bucket, signed URLs, service-role client keys, retention rule or compression change was introduced.

## Verification

`src/notebook/cache.test.ts` covers request coalescing, TTL (including restored snapshot expiry), encrypted image reuse after memory eviction, mutation invalidation, immutable-image reuse, pause/failure/sign-out/account isolation, late-response cancellation and retry after a failed read.

`tests/cache.spec.ts` measures browser requests across dashboard/customer/history/gallery/full-view/revisit, verifies date-range report reuse and refreshed names after edits, and checks encrypted browser storage is cleared on remote pause. Existing browser suites cover measurement uploads, order/design persistence and retries, billing/PDF/report/backup flows, responsive layouts, auth and read-only admin. `tests/pwa.spec.ts` separately exercises real production service-worker registration/update flows.

These automated tests use mocked Supabase/Worker services. Physical Android tablet performance, browser storage-pressure behaviour and real-device sharing still require device verification; they must not be claimed as tested here.
