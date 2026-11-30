# Android tablet and phone acceptance

The active notebook build is now **tablet-first with responsive phone layouts and Supabase/private R2**, not the previous local-only phone edition. Existing app ID `in.kotalabs.tailor` is retained. Do not uninstall the previous installation or clear its storage before verified original-record/bill-image backups. The previously produced APK predates this redesign and does not validate it.

## Build (administrator)

1. Complete cloud setup in SETUP.md. Set the three public `VITE_` values in the build environment; never embed service-role/R2 secrets. Allow the app origin `https://localhost` in the Worker when using Capacitor's configured HTTPS Android scheme.
2. Use Node 22, Java 21 and the Android SDK. `npm ci`, `npm run android:sync`, `npm run android:open` (Android Studio), or `npm run android:apk` for a debug build. Debug is not production-signed/store-ready.
3. The GitHub Android workflow reads public values from repository/environment variables named `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_MEASUREMENTS_API_URL`. Missing values produce only the explicit setup screen, not an operational local shop. It cannot provision cloud services.
4. Check final package signature/update compatibility with the old installed app before installing over it. Export first, preserve original APK and protected backups. Upgrade must not erase local data. Publish production-signed builds only after acceptance.

## Physical-device checks (not yet performed)

Use the owner's actual Android tablet plus target phone (including Vivo T4x if still used), connected to the intended preview/staging services with test-owner records. Record device model/Android/browser/build, date, result and screenshots without private customer details. Do not record production credentials.

- [ ] Portrait/landscape: five labelled nav entries, large touch targets, readable forms, no horizontal overflow, safe status/navigation insets and keyboard overlap.
- [ ] Supabase sign-in/out, reset via owner, expired session; another account cannot see the first owner's records/photos.
- [ ] Customer add/duplicate redirect/edit/archive confirmation; archive does not remove historical photographs, orders or bills.
- [ ] Rear-camera permission allow/deny, gallery picker/cancellation, 12MP notebook photo orientation, replace preview before upload, readable small handwriting after compression, explicit upload/progress.
- [ ] Disable connectivity mid-upload, retry and reconnect; one ready reference/object, no overwritten old history or false success. Fullscreen/zoom/download a previously saved photograph.
- [ ] Finger/stylus pen, eraser, pressure where supported, undo/redo, clear confirmation, gallery background and download. Rotate and navigate away/back; unselected canvas does not upload. Select a drawing and gallery/camera images, save the order, link a bill and reopen it after reload: only those saved selections should appear privately. Unsaved work is discarded after warning.
- [ ] Type long English/Hindi notes; microphone allow/deny, unsupported speech recognition manual fallback, recognition stop and review; no silent recording in another section.
- [ ] Full order preview: correct name/mobile/date/measurement/design/notes. Save once, then native share: choose WhatsApp and any contact, confirm both actual images arrive and note if WhatsApp strips combined text. Cancel sheet: no delivery claim.
- [ ] Separate fallback text then actual images; downloads available if native combined sharing fails. Recipient chooses the contact, no preselected tailor required.
- [ ] Bill with several work items/discount/advance, correct total/balance; saved customer/order association. PDF opens in an external viewer with readable English/Hindi, no clipped amounts. Share actual PDF through WhatsApp to chosen test contact; cancel is not delivery.
- [ ] Date-filtered reports PDF/CSV, all-record ZIP and every photo ZIP; verify saved files on another device. Android share chooser alone is not a durable save.
- [ ] Android back button, external viewer return, app kill/restart, PWA refresh/update and offline notice. Check native file chooser/capture behavior, which browser mocks cannot guarantee.
- [ ] Original legacy recovery at original app origin: counts, deleted flags, queues and original bill blobs survive export; do not reuse a customer as a fabricated migration photo.

No physical camera, native picker/stylus, microphone, actual WhatsApp delivery, or new APK execution has been verified in this session. Automated browser share mocks and older APK workflow results do not satisfy this list.
