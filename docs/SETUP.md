# Setup, deployment and device handover

**Current delivery: local-only phone edition for Vivo T4x.** See [PHONE_APP.md](PHONE_APP.md) first. Firebase/backend setup below is optional future work, not required for the phone app. The Android build deliberately ignores Firebase configuration and starts an empty shop.

## 1. Local development / honest demo mode

Requires Node 22+ and npm.

```sh
npm ci
npm run dev
```

Open the displayed preview. Without Firebase environment variables, the app explicitly says **Demo workspace** and seeds fictional sample records. Local demo records persist in IndexedDB. Reset them from Settings. Never use this unauthenticated preview mode for real customer data.

`postinstall` copies the Tesseract worker, WASM kernels and English trained-data from npm into ignored `public/ocr/`. They are self-hosted; no OCR request goes to a third party. Do not skip install scripts unless you manually run `node scripts/copy-ocr.mjs` afterward. Fonts and icons are also self-hosted.

```sh
npm test                  # domain, OCR parsing, backup validation, IndexedDB atomicity
npm run build             # strict TypeScript + production assets + PWA service worker
npm run preview           # production build, 0.0.0.0:4173
npx playwright install --with-deps chromium
npm run test:e2e
```

For the restricted Linux sandbox, `PACKAGED_CHROMIUM=1 npm run test:e2e` uses the npm-packaged headless browser and its bundled libraries rather than Playwright's external download host. `TEST_URL=http://localhost:4173` runs workflows against an already-running production preview.

## 2. Connect a real Firebase Spark project

1. Create/select a Firebase project, add a **web app**, and enable **Cloud Firestore** in production mode. Choose the data region deliberately; changing it later is a migration. Choose India or an appropriate nearby region based on your privacy and latency requirements.
2. Enable **Authentication → Email/Password**. Create each staff account in the Firebase console. There is no public sign-up in this application.
3. Copy `.env.example` to `.env.local` and populate the public web-app configuration from Firebase. Use a stable workspace ID, e.g. `kotalabs`.
4. In Firestore, manually create `workspaces/kotalabs/members/ACTUAL_STAFF_AUTH_UID` with:

   Set the field **active** to boolean **true** and **role** to the text **staff**.

   Use the account's actual UID from Authentication. An owner may be `admin`; currently both roles operate shop records. Membership creation/editing is denied to all browser clients, including admins. Maintain it through the console or separately secured administrative tooling.

5. Deploy the provided rules and index exclusions using an authorized Firebase CLI installation:

   ```sh
   npx firebase-tools login
   npx firebase-tools deploy --only firestore:rules,firestore:indexes --project YOUR_PROJECT_ID
   ```

   These commands are operator setup instructions; do not put service-account files, admin keys or passwords in the frontend or repository. The `VITE_FIREBASE_*` identifiers are public web-app configuration; **security rules and membership**, not hiding a web API key, protect the data.

6. Rebuild/restart. The live app requires staff sign-in and starts with an empty, separate UID-scoped local database. Fictional demo records are never seeded into Firestore. Demo backups are explicitly rejected in live mode.
7. Add the deployment hostname to Firebase Authentication's authorized domains as needed. Use HTTPS in production. Email/password login uses Firebase directly; no application backend is needed.
8. After login, create one real/test-approved customer and measurement; verify both in the Firebase console. Use a second authorized account/device to check sync. Remove this test data through administrator tooling only when appropriate—there is no delete workflow in the client.

### Rules release gate (required)

The sandbox has no configured Firebase project, Java or Firestore emulator. Live sign-in, cloud transactions, actual deployed rules and emulator enforcement **have not been exercised here**. Before customer rollout, run Firebase Emulator Suite/rules tests in an environment with Java 21+ and verify:

- Unauthenticated users, nonmembers, inactive members and other-workspace members cannot read/write shop collections.
- A staff account cannot create/update its own membership or inject unknown top-level image fields.
- Valid customer + exclusive phone claims commit; a competing customer ID cannot claim the same number.
- Phone edits release the old claim; a missing claim prevents an unclaimed customer write.
- Measurement creates need an existing customer; measurement edits/deletes are denied; idempotent retry is permitted.
- Orders cannot reference another customer's measurement or a missing tailor.
- Cloud timestamps are assigned by the server, not invented client cursor values.

Keep an export before changing rules in a live shop. A permission failure retains the outgoing local queue and shows an actionable sync error in Settings.

## 3. Web deployment / PWA installation

Build output is `dist/`. Deploy it as a static HTTPS site (Firebase Hosting, Vercel or equivalent). Repository configs for Firebase Hosting and Vercel are supplied. Set the public Firebase environment variables in the build environment and rebuild. No serverless functions, paid plan or custom Node backend are required.

For Firebase Hosting:

```sh
npm run build
npx firebase-tools deploy --only hosting --project YOUR_PROJECT_ID
```

On Android Chrome, open the HTTPS URL, sign in and use **Install app / Add to Home screen**. The manifest includes 192px and 512px icons. The app shell/fonts are precached by the production service worker. OCR workers/models are cached after a successful first scan; test a second scan in airplane mode before relying on offline operation. Development mode does not install a service worker.

The browser asks for camera/file access on a user action; `<input capture="environment">` launches the supported camera picker. Not every desktop/browser exposes a camera. Uploading an image remains available. The PWA can use Web Share file attachments only in browsers/devices that support it and in a secure context. In embedded previews, permission policy may restrict camera or sharing; open the deployed page directly on the tablet for acceptance testing.

PWA updates are prompted instead of forced. Export temporary drawings and complete active forms before updating/reloading.

## 4. Native Android app: ML Kit and Android sharing

A Capacitor Android project is included. Native platform detection switches the same OCR review workflow to the real `@capacitor-mlkit/text-recognition` plugin (`processImage`, Latin script). Its ML Kit models are bundled by Gradle for on-device recognition; the browser's Tesseract is a fallback for the PWA, not a pretend ML Kit web implementation.

```sh
npm ci
npm run android:sync      # LOCAL-ONLY phone build + Capacitor plugin/asset sync
npm run android:open      # open Android Studio
```

Use Android Studio with JDK 21, Android SDK/API 36 and the generated Gradle wrapper. The native min SDK is 24 (Android 7+). The first physical-device target is the Vivo T4x; test its installed Android/WebView version. Resolve the native dependencies over an unrestricted development connection, select the tablet, build a debug APK for acceptance testing, then create a properly signed release APK/AAB using your own signing key. Keep signing files out of Git. The sandbox lacks the Android SDK/JDK; the Android phone preview workflow builds the debug APK on GitHub. Check that workflow for the actual build outcome. Physical-device testing is still required.

Native sharing writes PNG/exports into private cache folders and opens Android's share/save sheet. Select WhatsApp and the tailor there. Android cannot guarantee which installed apps accept text + image together; the UI also offers a direct text-only `wa.me` link. The web cannot preselect a WhatsApp contact for an image. Confirm the actual send in WhatsApp; the app does not claim delivery or automatically advance order status.

Native exports use the share/save sheet instead of unsupported WebView blob downloads. Select Files/a trusted offline destination for backups. Native cache copies older than 24 hours are removed on a later launch, so the receiving app has time to read shared URI grants. Original bills remain in IndexedDB, not in that temporary share cache.

Native protections: OS application backups disabled, cleartext network traffic disabled, scoped file-provider paths, screenshots/recording/task-preview protection through `FLAG_SECURE`. Browser/PWA screenshots cannot be universally prevented. There are no broad external-storage permissions or exposed file providers. Review these settings during device acceptance testing, especially the system camera chooser and file sharing.

## 5. Backup & restore policy

**Spark does not supply automatic backups for this app.** The shop must operate its own manual backup routine.

- End of each working day: export a shop backup using Settings → Save backup and copy it to a trusted encrypted drive/device.
- Export CSVs for spreadsheet/report use; they are not the lossless restore format. CSV values are quoted and spreadsheet formula prefixes neutralized.
- Export local bill images separately as ZIP. Large libraries are split into individually selectable batches (up to 25 photos / 50 MB). **Download every batch.** This avoids a single multi-gigabyte ZIP exhausting an Android tablet's memory when migrating ~2,000 bills.
- Backups are not application-encrypted. They contain customer personal information; restrict access, use encrypted destinations, and do not casually send them through WhatsApp or public links.
- On a replacement tablet, sign in to the same workspace and wait for cloud sync, then restore missing shop records using a saved backup file and restore **each** bill ZIP. Bill IDs reconnect original photographs to measurement records.
- Backup restore is schema/reference validated, reviewed first, additive, and atomic locally. Existing IDs are kept unchanged. Conflicting phone IDs are rejected. This is deliberately not a destructive overwrite/rollback tool.
- If live Firestore itself was lost, an administrator must first restore memberships/rules, then restore a shop backup into an empty workspace and allow the outgoing queue to finish.
- ZIP restores validate manifest, image MIME types, IDs and size limits. Limit each archive to 250 MB. Do not import files from untrusted sources.
- Open several restored customer histories and original bill images before retiring the old tablet.
- Drawings are intentionally temporary and not included in structured or bill backups. Export designs when they need to be retained.

## 6. Quota and operating guidance

At roughly 50 new customers/day, the core structured writes are modest, but transaction reads, multiple staff devices and history hydration all consume Firestore quota. Security-rule document lookups also count. Review the current Spark limits in your Firebase console; no assumption of unlimited free capacity is made.

Sync uses server timestamps, page size 250 and incremental per-collection cursors, not recurring full collection listeners. Each new tablet or staff UID hydrates a separate offline cache. At 20,000 customers plus extensive measurement/order history, cold hydration can exceed the free daily read quota. Stage migration over appropriate windows, retain the trusted tablet's cache, monitor usage and reassess the free architecture before adding many tablets. Paid Firebase capacity is optional, not silently enabled; another free alternative for a single-device shop is local-only use with disciplined manual backups, but the demo mode should not be repurposed for confidential records.

Recommended trusted-device controls: encrypted Android storage, strong screen lock, auto-lock, dedicated staff profile, up-to-date Chrome/WebView, restricted Downloads, reliable disk space, no private/incognito mode. Local browser storage is not a separate encrypted vault. Signing out does not wipe bill images or the UID's cached records; it avoids destroying the business's only local originals. A managed-device administrator must handle lost/stolen device response and secure erasure.

## 7. Shop acceptance checklist

- [ ] Deploy and test rules/auth; provision only approved staff memberships.
- [ ] Validate Firebase sign-in, two-device sync, loss of network, reconnect and interrupted saves.
- [ ] Test real printed/handwritten bills; always verify every handwritten number. Recognition is never guaranteed.
- [ ] Check actual camera/file-picker permissions on the existing tablet.
- [ ] Test stylus pressure, pointer capture, finger mode, palm rejection using stylus-only mode, erasing, text/arrows, undo/redo, PNG export.
- [ ] Test WhatsApp text and PNG with the real saved tailor contact. Confirm attachments and recipient manually.
- [ ] Test order filters, all six status transitions and customer histories.
- [ ] Test restore of shop-record backups and **all image ZIP batches** on a second tablet.
- [ ] Confirm local storage capacity, daily backup responsibility, privacy policy and retention/access procedures.
- [ ] Native option: build/sign/install APK and verify ML Kit and Android sharing offline.
