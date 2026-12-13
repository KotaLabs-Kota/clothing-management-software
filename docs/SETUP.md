# Administrator setup and safe rollout

This replaces the old Firebase/local-only setup **for the active notebook UI**. An administrator handles cloud configuration; the shop owner should not edit source code, SQL, or exported data files. This is a release checklist, not a claim that deployment is complete.

## 1. Preserve and inspect before changing production

1. Keep the current app installed, its original domain/browser profile and its IndexedDB data. Do not clear storage, uninstall, reset databases or delete Firebase data. Take the old app's existing backups before upgrading.
2. Export the live Firebase collections/auth/workspace mapping through the existing authorised administrator tooling. Preserve original bill-image files on every device: Firestore never contained those local binaries.
3. The former Reports backup and older-device recovery controls were removed at the owner's request. They are not available in the shop, Admin or Super Admin. Legacy source helpers remain for preservation compatibility, but no active screen calls them. Existing on-device databases, cloud records and photos are untouched. Do not clear storage or uninstall an older app as part of this UI change.
4. Inspect the real Supabase project, `public` tables/functions/sequences/policies and Auth users. The authorised project was subsequently inspected before migration: it had no public tables or sequences and no existing migrations. For any different project, repeat this review before applying SQL. Save a database backup first. Resolve any name conflict by reviewing a new migration; do not drop existing tables to make this migration work.
5. Reconcile customer counts, unique mobile numbers, typed historical measurements, orders, bill originals and timestamps. Old typed measurements do **not** become notebook photos automatically. Do not fabricate images or throw away these records. Keep the legacy archive readable with the previous app/administrator tools until a reviewed mapping/import and reconciliation are approved. No automatic import or restore is provided.

## 2. Supabase

1. Use the intended production project, enable email/password Auth, disable public signup in the project (not merely the UI), and provision the owner's account securely. Password reset/account recovery currently uses the administrator's Supabase tools. Never share credentials in chat.
2. **Already applied to project `hlesckaokwqsotbflrfr` as migration `20261130122255` (`notebook_initial_schema`); do not run it again there.** For a different reviewed project, apply **once** `supabase/migrations/20261130122255_notebook_initial_schema.sql` using the Supabase SQL editor/CLI. It is a transaction with additive tables, indexes, RLS, grants and atomic bill/order functions. Name conflicts fail instead of silently changing another schema. It does not touch Firebase/IndexedDB. Snapshot rollback plan: roll back the deployment and retain newly captured cloud records; do not drop tables containing new data.
3. Verify owner A cannot read or mutate owner B's records using real authenticated requests. Anon must not read tables or call saving RPCs. Check the bill RPC rejects mismatched order/customer, invalid totals/items and duplicate-request payload changes.
4. Use the public project URL and **anon** key for frontend configuration. The Worker alone gets the service-role secret; never a `VITE_` variable or git-tracked value. This implementation expects a legacy JWT-style public anon key for the REST `apikey` header.

## 3. Private Cloudflare R2 + Worker

No separate Node server is needed. The Worker is the authenticated media boundary. For the already-created dashboard Worker/bucket, follow [the step-by-step dashboard handover](CLOUDFLARE_DASHBOARD.md); `npm run worker:bundle` prepares the no-credentials JavaScript file without deploying anything.

1. Create a private R2 bucket. Disable `r2.dev` public access and any public custom domain. Do not add browser R2 credentials or public object links.
2. Configure the bucket binding and non-secret variables in `workers/measurements/wrangler.toml`: `MEASUREMENTS`, `SUPABASE_URL`, and `ALLOWED_ORIGINS` (comma-separated exact origins). Include the actual production origin, approved preview origins individually, and `https://localhost` only if shipping the Capacitor app. Do not use a wildcard allowlist.
3. Supply the Worker secret through Cloudflare's secret store:

   ```sh
   npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY --config workers/measurements/wrangler.toml
   npx wrangler deploy --config workers/measurements/wrangler.toml
   ```

4. Worker routes: `PUT /measurements/{uuid}` with the user's Supabase Bearer token, prepared JPEG and encoded metadata; `GET /measurements/{uuid}` with the same authentication. It validates the live token through Supabase Auth, customer ownership, image size/signature, metadata and SHA-256. Selected order designs now use authenticated `PUT/GET /designs/{uuid}` (JPEG or canvas PNG) and the separate `notebook_design_access` RPC. Apply the additive `notebook_order_designs` migration and update the Worker; `/control-version` must include the `order-designs-v1` feature. See DESIGN_STUDIO.md. Responses use `private, no-store`.
5. Test invalid/expired tokens, wrong owner IDs, disallowed origins, absent objects, upload interruption/retry, duplicate photo and metadata confirmation failure. Confirm a bucket object URL cannot be opened publicly. Restrict Worker administration and rotate secrets through the provider if exposed.
6. Monitor R2 storage/read/write, Worker request and Supabase DB/egress quotas; configure provider budget/usage alerts. Ten to fifteen 300–500 KiB photographs daily is roughly 90–225 MiB/month before backups and larger readability-preserving images. Free tiers are finite. Never add automatic deletion/lifecycle rules without the owner's exact retention approval.

## 4. Existing Vercel project

Use the **existing** `clothing-management-software` project/domain, not a new app. Preview first; do not promote an unconfigured build over the shop.

Public build-time variables in Vercel:

| Name                        | Value                                                          |
| --------------------------- | -------------------------------------------------------------- |
| `VITE_SUPABASE_URL`         | Intended Supabase project HTTPS URL                            |
| `VITE_SUPABASE_ANON_KEY`    | Public anon key, never service-role                            |
| `VITE_MEASUREMENTS_API_URL` | Deployed private photo Worker's HTTPS origin, no trailing path |

Framework Vite; install `npm ci`, build `npm run build`, output `dist`. Set variables separately for approved preview/production environments and redeploy after changing them. Remove obsolete Firebase/local-only variables from the new active build only after backups; do not delete the old cloud project. `vercel.json` retains routing/security headers and permits same-origin camera/microphone. Worker CORS must explicitly allow the actual Vercel origin. Secrets must never appear in source maps, frontend assets or browser requests.

### Production configuration after PR #3

The first merged production build showed the setup-only dashboard because all three `VITE_` variables existed only as branch-specific **Preview** settings. The same public-client settings have now also been added separately to **Production**, and the already-merged release has been rebuilt. No database migration, data reset, key rotation or photo deletion was needed. Preview settings were retained unchanged. The production root was checked to show the normal sign-in screen instead of the setup notice; authenticated production record/photo checks still require the owner's sign-in.

The Vite config now validates hosted Vercel builds before bundling: all three settings must be present, endpoints must be HTTPS origins, and the client key must have the public `anon` JWT role. A failed validation prints variable names/instructions only, never their values, and prevents a new incomplete deployment from replacing the working site. Local development and intentional unconfigured local builds retain their setup screen. Variables are compiled into the bundle, so changing a target's settings always requires a fresh build; promoting an old unconfigured artifact cannot repair it. Keep exact production/preview origins in the Worker's CORS allowlist. Browser sign-in sessions do not transfer from the preview origin to the production origin; sign in normally on the main domain. Do not clear browser storage or uninstall to repair a deployment setting.

Historical initial connection checkpoint: the initial migration is applied to `clothing-management-software` (`hlesckaokwqsotbflrfr`, Singapore). The owner confirmed sign-in and real photo storage/viewing on the Vercel branch preview after manually deploying the Cloudflare Worker. All three public VITE variables are branch-preview scoped; production was not promoted. Data now exists (at the administrator-migration checkpoint: 1 customer, 2 measurement references, 2 orders, 1 bill); no sample records were added by these migrations. Cloudflare connector remains unsupported, so Worker changes require dashboard handover. The additive `20261130161615 / notebook_admin` migration is also applied; the shop stays active, administrator membership is initially empty and pausing is locked pending the updated Worker's verification. See [private administrator provisioning and rollout](ADMIN.md). User-reported photo success is not a two-owner, pause-enforcement or physical Android acceptance test. Use authorised provider access, not credentials in chat.

## 5. Owner operation and backups

- Create a customer or find the existing mobile. Add a photo, inspect the readable preview, tick the confirmation and explicitly upload. A replaced preview does not replace historical entries.
- Orders can reuse an older measurement photo. Save an order before sharing; choose WhatsApp/contact in the OS sheet. Review voice transcription and attachments. A successful chooser is not a sent/delivered receipt.
- Reports: choose start/end, **Show records**, then PDF/CSV. Bill date selects bills; order date selects unbilled orders. Customers added in range appear if they have no included activity. Linked orders are not double-counted.
- Full-record ZIP, photo/design-batch backup and older-device recovery controls are no longer offered in any app screen, by owner request. PDF/CSV date reports remain available. This removal does not delete or migrate any existing data and does not add a replacement or automatic backup service.
- Any full backup or recovery must be arranged separately through authorised provider/device tooling; a report export is not a full photo backup.

## 6. Required release acceptance

- [ ] Backups of every older device and cloud data verified; migration mapping signed off.
- [x] Authorised project schema inspected; initial migration applied and live catalog access rules verified.
- [ ] Real authenticated two-owner/anon API tests pass.
- [ ] Owner sign-in/out/recovery and expired session tested in real environment.
- [ ] Private bucket/Worker/auth/CORS verified; image is unreadable without authentication.
- [ ] Capture, gallery, replace preview, readable compression, retry without duplicate, old-photo fullscreen/download verified.
- [ ] Customer duplicate/edit/confirmed archive and preserved history verified.
- [ ] Order/canvas/notes/preview and real WhatsApp image + text or explicit fallback verified.
- [ ] Itemised bill/advance/balance, PDF Hindi/English readability and actual WhatsApp PDF verified.
- [ ] Date reports/PDF/CSV verified; any separately arranged full backup reconciled.
- [ ] Real Android tablet and phone portrait/landscape, stylus, microphone denial, camera denial, picker cancellation, keyboard and back button tested (see PHONE_APP.md).
- [ ] Existing Vercel preview/env/security/offline/update behavior checked; production promotion explicitly approved.

Do not mark real-device or deployed-service tests passed because automated mocks passed.

## Linked-order billing safety

Applied to `hlesckaokwqsotbflrfr` as migration **20261201092825 / notebook_one_bill_per_order**; do not rerun there. New linked bills lock their parent order row and reject a second bill with a different ID for that same order. Existing bills/items are never deleted or rewritten. Standalone bills with no linked order remain allowed; the app cannot infer which job such a bill covers.

Create Bill loads bill status with each order page, marks billed orders **Done — View bill**, and opens the saved document rather than an editable duplicate. If a stale list races another device, a duplicate rejection triggers a fresh owner/customer/order-scoped lookup of the original bill and opens it. If historical duplicates exist, the list opens the earliest saved bill deterministically; all originals stay accessible in the customer Bills history. Saving a new bill invalidates both bill and order history caches. No Cloudflare Worker update is needed.

## Daily expenses and monthly profit (migration applied)

The additive migration
`supabase/migrations/20261205133030_notebook_expenses.sql` has been applied to the
live project as version **20261205133030** (`notebook_expenses`). **Do not reapply
it or the older migrations.** It adds the private `expenses` table,
`save_notebook_expense` and `notebook_finance` RPCs. The API schema cache was
notified to reload. No Worker changes, credentials or new environment settings
are needed.

Verification after applying: 7 customers, 15 orders and 6 bills remained
unchanged; 0 expenses (no test expense inserted). Expense RLS and both policies
are enabled; authenticated reads/RPC access are allowed, anonymous finance RPC
access and direct client expense inserts are denied.

- Expenses have just date, positive amount, and an optional note. Money is stored
  as integer paise. Saves use a stable request UUID so a retry does not add twice.
- Owner RLS, restrictive pause/admin policies and server checks protect reads,
  aggregates and writes. There is no direct client update/delete permission;
  amount edits use the guarded RPC described below.
- Dashboard month means the browser's current calendar month. **Total stitching**
  is the sum of final bill totals (after discount) by bill date, including unpaid
  amounts and standalone bills. It is billed income, not cash collected.
  **Total expenses** uses expense date; **Profit** is income minus expenses and
  may be negative. Totals are server aggregates, not page-sized client sums.
- The Expenses screen lists saved expenses in pages of 25, with all recorded
  month-wise expense totals below, newest month first.
- PDF reports finish with a total of billed prices across the selected report,
  not only the visible page. Unbilled orders add nothing to this total. Detailed
  CSV downloads also finish with a Total row in the Total INR column.
- The live database is ready for the frontend. Existing customer,
  order, photo and bill records are not rewritten or deleted.

### Edit expense amount (migration applied)

`20261205134758_notebook_edit_expense_amount.sql` is applied live as
**20261205134758** (`notebook_edit_expense_amount`). Do not reapply it.
It adds only `update_notebook_expense_amount(uuid,bigint,bigint)`, with
execution granted to authenticated users only. Direct table updates/deletes
remain denied. No Worker changes are needed.

Each saved expense has **Edit amount**, **Save changes** and **Cancel**. Only
amount changes; date/note/owner/record identity stay unchanged. Amounts must be
positive integer paise within the existing range. Server checks enforce owner,
shop pause and read-only admin rules. A row lock and expected old amount prevent
silently overwriting a newer edit; retrying the same successful edit is safe.
Stale edits refresh the list so reopening uses the latest amount. Saving refreshes
expense pages, month-wise totals and dashboard profit; Cancel makes no write.

Live setup verification: 2 existing expenses totalling 60,000 paise (₹600) stayed
byte-for-byte unchanged; no live edit test was performed. The existing customer
and bill were untouched. API schema reload notified.

## Rotate a selected design before sharing

In New Order → Design, each selected gallery image, camera photo or drawing has
**Rotate** beside Remove. Each tap turns it 90 degrees clockwise. The fourth tap
restores the original file. Rotation is applied to the image pixels, so the order
preview, privately saved design and WhatsApp attachment all use that orientation.
It does not overwrite the original photo on the user's device or existing saved
order designs. Intermediate turns are rendered from the original selection to
avoid repeated JPEG compression. While preparing a turn, continue/remove/back
and other image actions are disabled. Failed rotation leaves the selected image
unchanged and allows retry. No database migration or Worker update is needed.

## Rotate a measurement photo before saving

In Add measurement photograph, choose a gallery photo or take a camera photo,
then tap **Rotate** below the preview. Each tap turns it right by 90 degrees; four
taps restore the original prepared image. Check readability again after rotating.
The actual rotated image is uploaded privately, not just turned on screen. Existing
saved measurements and the original device photo remain unchanged. Replacing the
photo starts rotation from zero. Controls are blocked while a turn is preparing;
failure keeps the previous preview and allows retry. After an uncertain save,
rotation is disabled so retry can safely use the same image and request ID; replace
the photo to start a new entry instead. No database or Worker changes required.

## Find a customer by ID

The shared customer search in Customers, New Order and Create Bill accepts a
customer ID (for example `KL-00000007`) as well as a name or mobile number.
IDs are matched without case sensitivity and can be partial (for example
`00000007`). Search runs against the server before pagination, not just the
currently visible customer page. Existing owner access rules, archived-customer
filtering and per-search caching are unchanged. No migration or Worker update
is needed.

## Smooth handwriting in the design pad

The design pad now uses **perfect-freehand 1.2.3 (MIT)** for curved, smoothed
stroke outlines instead of independent straight line segments. The existing
Pen, Eraser, Undo, Redo, Clear, colour and thickness controls stay familiar.
Mouse/finger strokes have steady width; supported pressure-sensitive pens use
real pressure. This improves stroke rendering, not handwriting recognition or
conversion to typed text. A stylus still gives better control than a mouse or finger.

Browser coalesced pointer samples are included when available, with a normal
pointer-event fallback. Drawing is scheduled once per animation frame; completed
paths and two backing ink canvases are reused instead of allocating/replaying
every old stroke on every move. The PNG is now 1400 × 1680 (the visible page keeps
its 5:6 shape), and the same renderer is used for preview and export. Ink is kept
separate from temporary photo backgrounds so erasing does not delete the photo.
Release endpoints are retained, interrupted strokes are discarded, and other
contacts are ignored while a stroke is active (not full device-level palm rejection).

Why not replace the pad with an entire classroom whiteboard?

- [Excalidraw's education page](https://plus.excalidraw.com/education) offers its
  free whiteboard for tutoring; a full editor adds tools/workflows this simple
  design-photo step does not need.
- [Excalidraw's editor package](https://github.com/excalidraw/excalidraw/blob/master/packages/excalidraw/package.json)
  itself depends on perfect-freehand. We embed that focused drawing library,
  not Excalidraw's whole UI or hosted service.
- [Perfect Freehand](https://github.com/steveruizok/perfect-freehand) provides
  pressure-aware stroke geometry with smoothing/streamlining options and an
  MIT license. The license is shipped at `/licenses/perfect-freehand.txt`.

There is no drawing service subscription, login, API key, or drawing-data upload
to a third party. Existing order saving/sharing is unchanged. No migration or
Worker update required. Browser tests simulate mouse, touch and stylus input;
physical Android/tablet handwriting feel still needs the owner's device check.

## Bill edits, deletion and order collage (pending database rollout)

The new bill controls require **20261205140000_notebook_bill_changes.sql** to be
applied once to the existing database before this release is used. It has not
been applied by this code change. It adds revision/retry markers, item positions,
private deleted-ID markers and two owner-only RPCs. Existing bill contents,
financial values, orders, photos and users are not rewritten. Do not reapply
older migrations. No Worker update is required.

Open a saved bill from Customers → Bills → View / share bill, or select a Done
order in Create Bill. **Edit bill** changes items (up to 10), prices, bill date,
discount and advance. **Save changes** replaces the same bill, keeping its number,
customer and order; earlier versions are not kept. The PDF is regenerated for the
latest data, and lists/reports/monthly totals are invalidated. Row locking plus
an expected revision prevents overwriting changes made by another device. An
uncertain save locks the form for same-request retry; cancel and reopen to check
server details before editing again.

**Delete bill** asks for confirmation, deletes only that bill and its items, and
makes a linked order available for billing again. Orders, designs, measurements
and customers stay unchanged. Already downloaded/shared PDFs cannot be recalled.
A private ID-only tombstone prevents delayed create retries resurrecting a deleted
bill. No old bill contents are retained in that table. Deletion can be retried.
The two bill-table write guards preserve the existing pause/read-only checks but
return OLD for DELETE (the legacy general guard returned NEW and suppressed
DELETE). No customer deletion capability or direct API mutation grant is added.

In New Order → Preview, a collage is generated automatically from **designs and
drawings only**, not the measurement page. Tap a photo directly in the collage to select it,
then drag with one finger/mouse, or pinch and move with two fingers. The finger
midpoint stays anchored while zooming; lifting one finger rebases the gesture
so the remaining finger can keep moving without a jump. Mouse/keyboard users
can also use +/−, Fit and arrow keys. The selected photo alone shows Change photo
and Delete photo; there are no per-photo slider panels or separate editing strip.

The **Add more photos** card accepts multiple gallery images, even if the order
started without designs. These extra images are part of the collage only; original
order designs and measurement attachments remain unchanged. Adding/replacing is
processed sequentially with clear errors; saving waits for the final file.
**More collage options → Reset collage** restores selected originals. **Remove collage** saves/shares
originals only. Originals are never altered by collage editing. Defaults fit the
whole image rather than cutting handwritten content off. The generated JPEG has
a Vastra heading and no customer name/mobile. It is stored privately as an extra
order-design attachment through the existing Worker; the same exact file goes to
WhatsApp alongside the measurement and original designs. Saved collage images
can be opened with the order's designs on a linked bill.

Collage decoding is sequential with bitmap cleanup, rapid edits cancel outdated
renders, and saving waits for the final generation. After a save attempt, the
selection is frozen for safe manifest/request retry; start a new order to discard
that attempt. Orders without designs do not generate an empty collage unless photos
are added using the collage card. A decode
failure offers Retry or Remove collage; it never reports successful sharing or
uploads an old preview as the newly edited collage.

### Delete saved expenses

Saved expenses have **Edit amount** and **Delete** actions. Delete shows the date,
amount and note and requires confirmation. Cancel changes nothing. After deleting,
expense lists, monthly totals and dashboard profit refresh; the list returns to
page one so deleting the last row of a later page cannot leave an empty page.

`20261213150000_notebook_delete_expense.sql` was applied to the existing Supabase
project as **20261213161143** (`notebook_delete_expense`). Do not reapply it there.
The owner-only RPC checks shop access and the expected amount under a row lock.
Private ID-only deletion markers make lost-response retries safe and prevent late
save retries from recreating deleted expenses. No direct delete grant is added.
The expense-only write guard retains pause/admin checks and correctly returns OLD
for deletion. Existing expenses were not changed during rollout (9 rows,
573200 paise before and after). No Worker or environment changes are needed.
