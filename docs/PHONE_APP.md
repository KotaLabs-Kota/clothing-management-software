# KotaLabs on a Vivo T4x

## What this version does

This is the **phone-first, local-only preview**. Customer details, measurements, orders, settings and bill photographs stay on the phone. It starts with **no sample customers**. Internet, an account and a backend are not required for normal local record entry. The existing cloud integration is deliberately disabled in Android; tablet-specific release work and cloud setup are later tasks.

Use the bottom bar for Home, Customers, Design and Orders; **More** opens bill scanning, tailors and settings. The same source still supports web layouts, but that is not a claim of a tested tablet release.

## Installation for the shop owner

1. Open the successful **Android phone preview** build in the repository’s Actions tab and download its **KotaLabs-phone-preview** attachment. Open the downloaded archive and find `KotaLabs-phone-preview.apk`.
2. Transfer the APK to your Vivo T4x and tap it in Files/Downloads. If Android asks, allow **Install unknown apps** for that trusted Files/browser app only. Do not turn off Play Protect; cancel and ask for help if Android reports a security warning you do not understand.
3. Open **KotaLabs**. The header says **ON THIS PHONE**, not Demo. There is no login. Add one test customer and measurement first.
4. Check camera capture, verified OCR, file saving and WhatsApp sharing using non-sensitive test information before using real customer records.
5. Turn off the temporary install permission when finished.

This is a debug-signed preview, **not a Play Store/release-signed production app**. Physical-device compatibility is not proven by a successful build. Debug builds generated on separate runners may have different signatures: an update may require uninstalling, which deletes local records. **Save and verify backups before uninstalling, clearing app storage, or changing preview builds.** A stable owner-managed signing key is required before production updates. Never share signing keys or credentials in chat/source control.

## No coding or file-format knowledge

- **Settings → Save backup:** save shop records to a safe destination. **Choose backup file:** select that saved file, review it, then tap **Restore new records**. Existing records are not overwritten.
- **Save bill photos:** save originals separately. Large photo libraries are split into numbered batches; save every batch. Use **Restore images** to bring each batch back.
- **Design Studio → Save / Open → Save design:** keep a drawing for later. **Open saved design:** select the saved design file. Do not open or edit the file’s contents yourself.
- Share/export a design image for the customer/tailor. It is a 2D reference, not a cutting pattern.

Android opens its save/share chooser. Select Files or another trusted durable destination and complete the save. A preparation message in KotaLabs does not confirm that another app saved the file. Temporary export copies inside KotaLabs are cleaned after a day; your external saved copy is what protects you.

Records are **not backed up automatically**. Keep a separate protected copy, preferably off the phone. Phone loss, app uninstall or storage clearing can otherwise lose records. Backups contain personal information and are not encrypted by KotaLabs. Bill photos and studio designs are not included in the shop-record backup.

## Build instructions for the developer

The repository’s `Android phone preview` workflow uses Node 22, Java 21, Android SDK 36 and Gradle. It runs unit tests and then builds/checks a debug APK. No Firebase credentials, Android signing secrets, paid APIs or custom backend are needed.

On a development machine with those Android tools installed:

```sh
npm ci
npm run android:apk
```

APK: `android/app/build/outputs/apk/debug/app-debug.apk`. `npm run android:sync` always uses the local-only phone build. Running ordinary `npm run build` still makes the existing demo/cloud-capable web version.

For browser verification of the phone edition:

```sh
npm run build:mobile
npm run preview
LOCAL_PHONE_TEST=1 TEST_URL=http://localhost:4173 npm run test:e2e -- tests/phone-app.spec.ts
```

The restricted Linux sandbox additionally needs `PACKAGED_CHROMIUM=1`. Do not run sample-data workflow tests against the empty phone edition; use the regular web build for that suite.

## Before real use on the Vivo T4x

- Check controls and dialogs in portrait/landscape, font scaling, display cutout, system navigation and keyboard; no hidden save buttons or horizontal page overflow.
- Add customer → measurements → revision → order → tailor; close/reopen the app and verify persistence.
- Airplane mode: create/edit records, scan a printed test bill, verify every extracted value before saving. Never assume handwritten digits are correct.
- Verify originals remain available after interrupted OCR. No image goes to cloud storage.
- Save/restore shop records, every bill-photo batch and a saved design; test on a clean installation/profile before relying on the backup routine.
- Build a front/back design, reopen its saved file, export its image and share through WhatsApp. Confirm image and text in the actual chat; the app cannot confirm delivery.
- Test Android Back, interrupted forms, app backgrounding/process death and low-storage failure. Drawings are session-only until explicitly saved; unload warnings are not guaranteed on Android.
- Confirm screenshot/task-preview protection, no external-storage permission prompts, no login or misleading cloud-sync status.

Database/backend wiring, reliable cross-device sync, production signing/distribution and the dedicated tablet release remain separate work.
