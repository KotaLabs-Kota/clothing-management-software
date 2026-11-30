# Order designs and drawing pad

The former garment studio remains removed from active navigation. There are no templates, fabrics or separate design gallery to configure.

In **New Order**, after choosing the customer's measurement photograph:

1. Use **Choose design images** to select several gallery photos at once, or **Take design photo** repeatedly to add camera shots one at a time. Camera capture depends on the device/browser; desktop may offer a file picker.
2. New selections append rather than replace earlier images. Review thumbnails and use **Remove design N** to remove a draft attachment. Photos use the existing JPEG preparation settings. Processing is sequential; invalid files report errors without discarding valid ones.
3. Alternatively, draw with finger/stylus. Pen/eraser, basic colour/thickness and undo/redo work per gesture. The pad's **Add design photo** changes its single background; the separate controls above add independent attachments.
4. **Use this design** adds a PNG drawing to the selection; repeat to add another drawing. Clear affects the pad, not already selected images. Only selected images are uploaded, and only on **Save order**.
5. Choose **Continue with designs**, enter notes, review all images, and **Save order**. All selected uploads must be confirmed and atomically linked before the order is shown as saved. Partial failures keep the draft and stable retry IDs. Do not close the app mid-retry.
6. In **Create Bill**, explicitly select that order under **Link an order (optional)**. Reopening the bill under Customers → Bills shows the saved designs for exactly that order. Full-size viewing/download works privately. A bill with no linked order has no design attachments; an old order without saved designs shows an honest empty state.

The bill's **in-app view** shows saved designs. The existing downloadable/shared **PDF contains billing details only**, not images or a public access link. This is not a customer portal or an unauthenticated bill URL.

## Persistence and privacy

Supabase `order_designs` stores owner/customer/order references, position, MIME type, key/hash and pending/ready state; actual JPEG/PNG bytes live in the existing private R2 bucket. Authenticated Worker `/designs/{uuid}` checks the end user's permission through `notebook_design_access` on every request. Owner isolation, pause denial and audited read-only admin inspection apply to designs as to measurements. No new paid integration is introduced, but stored designs add R2 storage/upload/read usage and database activity.

Unsaved selections and unselected canvas/backgrounds remain memory-only. Previously discarded temporary designs cannot be recovered. No automatic deletion/retention is introduced. Uploaded but unlinked reservations can remain if an order save fails or a draft is abandoned; these are hidden from normal viewing and retained for retry rather than silently deleted. Do not assume abandoning a partially uploaded draft frees storage. Once linked, image associations are immutable through the API.

Reports record backups include design references; saved-design image batches are downloaded separately from measurement batches. Shared/exported copies remain the recipient/device owner's responsibility. Existing legacy studio files are not converted or deleted.

## Rollout and acceptance

Apply the additive `notebook_order_designs` migration once. Update the existing Worker with the freshly compiled bundle; preserve its existing binding/variables/secrets. `/control-version` must retain `protocol: notebook-control-v1` and include `features: [order-designs-v1]`. The app refuses design saves against an older Worker rather than silently losing images. No-design order saves remain possible. Do not change the administrator's current pause state during rollout.

Automated coverage includes real SQL linking/retry/rollback/RLS/pause/admin audit, Worker JPEG/PNG validation and private delivery, and mocked-browser multi-select/camera append, mixed invalid input, retry IDs, bill reopening after reload, correct order filtering and old-Worker failure. Physical Android camera/WhatsApp and live R2 upload/reopen checks remain required.
