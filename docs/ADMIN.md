# Private administrator access

## Scope

The owner requested private super-admin sign-in, server-enforced pause/resume and read-only inspection of customer/measurement/order/bill/item records and private photographs. There is no administrator link in the five-section shop navigation. The private route is `#super-admin` on the approved preview origin; the URL is not an access credential and cannot grant a role. This is email/password Auth, not a newly configured Google OAuth integration.

No photo deletion, latest-two filtering, bill attachment persistence or compression changes are included in this change. The owner explicitly paused that work. No records or photos are deleted on pause/resume.

## Role provisioning (administrator tooling only)

1. Create the exact owner-approved, separate administrator email in the existing project's **Authentication → Users → Add user**. Set a strong unique password directly in the provider UI, never chat/source. Confirm the email through the approved provider process. Do not reset/change the existing shop-owner account or enable public sign-up.
2. Through the authorised provider connection, look up the exact requested email and inspect its UUID and confirmation state. Verify it is not the shop owner's UUID. No password/hash/token retrieval is necessary.
3. Grant **only that verified UUID** in `notebook_private.admins(user_id)`. The live migration deliberately creates **zero administrators**; neither knowing the URL nor providing an email in the browser can grant privileges. Never base the grant on editable `user_metadata`, a frontend email list or a VITE secret.
4. For revocation remove that UUID from the private membership table through the provider's administrative connection. Each admin RPC rechecks membership and confirmed Auth identity, so an existing JWT cannot retain the role after revocation. Do not remove the last recovery administrator while a shop is paused without a trusted provider recovery path.

The approved email was supplied in the private conversation and is intentionally not published in this public repository. The account did not yet exist at preflight. No grant was made to a different account.

## Deployment order / safety interlock

Migration `20261130161615 / notebook_admin` is additive and **already applied** to project `hlesckaokwqsotbflrfr`. Do not reapply it. It adds private controls/audit/membership, restrictive owner policies, guarded saves and the media authorization RPC. Existing record counts were unchanged at verification (1 customer, 2 photos, 2 orders, 1 bill). The singleton starts `paused=false`, `media_verified=false`; the shop remains active. There is one shop-wide pause switch, not per-customer/per-owner subscriptions.

1. Deploy the tested frontend on the existing branch preview only. It checks `notebook_access` after Auth and every 15 seconds/on focus/online. Owner clients are blocked while paused; the administrator can still inspect and resume. A denied/unavailable access check fails closed. There is no claim that previously downloaded files, already-rendered information, screenshots or old offline clients can be recalled.
2. Build the updated Cloudflare module with `npm run worker:bundle` (dry-run only). Replace the existing Worker's complete dashboard code and deploy, retaining the same binding and variables/secret. The `/control-version` response must be `{"protocol":"notebook-control-v1"}`. Root still returns photograph-not-found. The old Hello World replacement did not implement these checks, so do not enable pause merely because root returns 404.
3. Verify normal authenticated photo upload/reopen still works and the updated Worker checks `notebook_media_access` with the **end-user** bearer token before R2 access. Admin reads use only the owner/object key returned by that database decision. No-token requests must fail; foreign-owner requests must reveal no photo. RPC failure fails closed.
4. Only after the actual deployed Worker version and behavior are verified, mark `notebook_private.control.media_verified=true` using the authorised provider connection. There is no frontend RPC or service-role permission to change this flag. Until then the database **rejects attempts to pause** and the admin UI disables both pause and admin photo viewing. Existing normal owner photos remain usable on the earlier Worker while unpaused.
5. Provision the verified admin UUID and test sign-in at the preview `#super-admin`. Normal owners must get Access denied there. In an agreed maintenance window test admin pause → owner table/save/media denial → administrator read-only inspection and resume → owner recovery. Do not simulate pause on the live shop without the owner's maintenance approval. No production promotion is included.

If the Worker is rolled back to pre-control code after verification, first resume the shop and clear `media_verified` through trusted provider tooling; do not leave a misleading pause guarantee. A provider administrator can recover access with the audited operational process. Do not delete data or drop tables to roll back.

## Server boundaries

- Private schema has no API-role usage/table/sequence grants and RLS is enabled. Only a provisioned **confirmed Auth user UUID** is an admin. API clients cannot edit membership, control flags or audit rows.
- Restrictive RLS supplements the original owner predicates on all five public tables. Administrators do not get normal cross-owner table access or shop-writing privileges.
- Public order/bill RPC wrappers check access on every call, including idempotent retries. The original implementations are moved to the private schema with API execution revoked. Pause also blocks service-role row writes through triggers, since service_role bypasses RLS.
- Admin RPCs allow only five fixed record types, cap pages at 25 rows, and omit object keys/content/request hashes from inspection. Successful record inspections, photo authorizations and pause/resume actions append an audit row. Audit reads are not recursively logged; failed rolled-back calls are not advertised as persistent audit events. Read-only inspection is not owner impersonation.
- Every media request uses live Supabase Auth validation and a user-scoped permission RPC before touching R2. A photo authorization made just before pause/revocation may finish in flight; an already-started response cannot be revoked. Database policies/wrappers reject subsequent owner requests immediately; the UI updates on its next access check.
- Pausing access does not pause the Supabase project, stop Cloudflare services or impose a billing cap. Existing budget alerts and private storage settings remain unchanged. MFA is not implemented by this change; keep the admin account secure and limit provider administrators.

## Verification

Automated real-PostgreSQL (PGlite) coverage exercises grants, role/confirmation checks, metadata spoofing resistance, restrictive RLS, save retries/service-role mutation denial while paused, admin read-only inspection/audit, two-owner media checks, interlock and resume without record deletion. Worker tests cover authenticated authorization, no R2 access on denial and fail-closed RPC outage. Browser tests cover the hidden route, owner denial, pause screen, admin inspect/photo/pause/resume and verification lock, alongside the original five-section flows. These are not claims of live credential/device acceptance.

## Current handover and pause-message update

The approved separate account was subsequently verified and provisioned by UUID; the owner confirmed live administrator sign-in. The owner also confirmed the dashboard Worker's `/control-version` reports `notebook-control-v1` and that normal-owner photos reopen full-size. The media interlock was then enabled without pausing the shop. The owner subsequently exercised pause and supplied the paused-owner screenshot. A successful live resume/direct-media-denial check has not yet been reported.

Migration `20261130164734 / notebook_pause_message` is now applied. Signed-in access status returns only the most recent shop-pause reason while paused, not the private audit trail or resume reasons. The owner-facing paused screen contains **only that reason as bold red text**, without a card, explanations, navigation or sign-out button. It still rechecks access so it can recover automatically on resume. Messages render as plain text (including Unicode/line breaks), never HTML. A generic text fallback applies only if an administrator has manually paused controls without any recorded reason. The private administrator page retains its controls and required audit reason, which is explicitly identified as visible to the shop on pause. This update does not change pause state or require another Worker deployment.

### Cached pre-update screens

A subsequent owner screenshot showed the old pause card and old admin placeholder after the reason-only release. Diagnosis confirmed the live database had the pause reason and the updated status function. The PWA registration/update hook was mounted only inside Workspace, so paused owners and administrator-only sessions could remain stuck on old precached HTML/JS without registering/checking a new service worker.

Registration now runs at App startup on every screen, with update checks on focus/online and every five minutes. A paused non-admin (whose shop workspace is already unmounted) activates a waiting update without adding any visible controls to the reason-only screen. Active workspaces keep the explicit update/discard confirmation; the admin panel has its own update confirmation so an unsaved reason is not silently discarded. No data storage is cleared or reset. Existing pre-fix installations may need a **one-time hard refresh** to bootstrap this fix: close all tabs/windows for this app, reopen the approved branch alias, then use Ctrl+Shift+R. Do not clear site data, localStorage or IndexedDB to fix an app-shell cache.

Production-service-worker regression checks (not merely Vite dev mocks): build with the mock public Supabase/photo endpoints, then run `TEST_BUILT_PWA=1 PACKAGED_CHROMIUM=1 npm run test:e2e -- tests/pwa.spec.ts`. They verify gated-screen registration, automatic waiting-worker activation/reload while paused with only the reason still visible, and an active shop waiting for explicit update confirmation. The normal browser suite intentionally skips these three production-only tests.

## Saved order designs rollout

The additive `20261130174520_notebook_order_designs.sql` migration is applied to the existing Supabase project. It adds `order_designs`, an immutable order attachment manifest and authenticated save/media RPCs, plus audited admin inspection for the new table. No existing business data is deleted or migrated into designs, and no shop pause/resume operation is part of this rollout.

The existing Cloudflare Worker must be manually updated using the freshly compiled `artifacts/kotalabs-measurements-worker.js` module (provide the full compiled JavaScript directly in chat for dashboard copy/paste). Keep the existing `MEASUREMENTS` binding, actual bucket, `SUPABASE_URL`, exact CORS origins and server-only secret unchanged. Do not deploy the wrangler template's empty Supabase URL or placeholder bucket settings. This is the same Worker/bucket, not a new service.

After deployment, `/control-version` retains `notebook-control-v1` and advertises `features: ["order-designs-v1"]`. The frontend checks this before design uploads and fails honestly against an older Worker. Existing measurement operations remain backward-compatible. Test new JPEG/photos and PNG/drawings, save an order, create a bill linked to it, reload and reopen that bill. Verify unrelated orders' designs do not appear. A bill without an order or an old order without saved images has no designs; earlier temporary images are unrecoverable. In-app bill designs are not embedded in the PDF and no public customer portal is created.

Pending/unlinked uploads may remain after interrupted/abandoned saves. They are not displayed or automatically deleted. Record backups include references; saved-design image batches are separate from measurement batches. No retention/deletion work was introduced.
