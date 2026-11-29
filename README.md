# KotaLabs · The tailor’s workspace

A tablet-first tailoring management application built with React, TypeScript, Tailwind, Firebase, IndexedDB, SVG and a Capacitor Android shell. No custom backend or paid OCR/WhatsApp API.

## Run

```sh
npm ci
npm run dev
```

The preview binds to `0.0.0.0:5173`. With no Firebase configuration it is an explicitly labelled, persistent **local demo** with fictional sample records. Live workspaces require Firebase Email/Password authentication and an administrator-provisioned shop membership. Demo and staff databases are isolated.

## Implemented workflows

- Dashboard with real workspace counts, recent customers, order breakdown and due deliveries.
- Searchable, paginated customers, duplicate-phone detection, profile editing, complete measurement/order history.
- Garment-specific configurable fields, inches/cm, required/optional validation, previous-value copying and immutable measurement revisions.
- Camera/upload bill scanner; actual on-device OCR; editable review; mandatory verification; existing-customer matching; original bill images kept **locally**, including interrupted reviews.
- Garment-first 2D Design Studio: separately colourable garment sections, fabric patterns, front/back views, editable pockets/collars/cuffs/buttons, shapes, pressure-sensitive freehand and annotations. Move/resize/rotate/duplicate, manage layers, undo/redo, clean customer presentation, saved design files and PNG export/share. No paid design API or cloud image storage.
- Saved tailor contacts, formatted WhatsApp measurements, native/Web Share PNG attachments and separate-action fallbacks.
- Orders with pinned measurement versions, delivery dates, assigned tailors, search/filter and all six status transitions.
- Local-first transactional saves, persisted outgoing sync queue, server-timestamp incremental Firestore sync, offline feedback and membership-based rules.
- Simple shop-backup files, spreadsheet reports and reviewed restore, batched local-bill ZIP backup/restore, original-image viewer.
- Installable PWA with self-hosted fonts/OCR assets and a production offline app shell.
- Native Android source with real ML Kit integration, OS sharing/export, private share cache and screen-capture protection.

## Commands

```sh
npm test                         # 18 domain/repository tests
npm run test:e2e                  # browser workflows; install Playwright Chromium first
PACKAGED_CHROMIUM=1 npm run test:e2e # restricted Linux sandbox alternative
npm run build                    # TypeScript + Vite + PWA
npm run preview                  # production preview on :4173
npm run android:sync             # build + Capacitor sync
npm run android:open             # Android Studio
```

## Setup and production handover

- **[Setup, Firebase provisioning, deployment, backup/restore and acceptance checklist](docs/SETUP.md)**
- **[Architecture, data schema, sync semantics and operational limits](docs/ARCHITECTURE.md)**
- `.env.example`, `firestore.rules`, `firestore.indexes.json`, `firebase.json`, `vercel.json`

### Important, honest boundaries

The browser PWA uses self-hosted Tesseract WASM; Google ML Kit runs only in the included native Android integration. Both require employee review—handwriting is not guaranteed. WhatsApp sending still requires the employee to confirm the recipient/send; no delivery claim or paid Business API is used.

Bill photos never enter Firestore or cloud storage. Drawings remain temporary, except exported/shared copies. Local records and downloaded backups rely on a **trusted, encrypted, access-controlled tablet/destination**, not an application-encrypted vault. Firestore Spark does **not** provide automatic backups here.

The production build, unit/repository tests and seven production-browser workflows—including offline app/OCR operation, real printed-bill OCR and a 20,000-customer/20,000-measurement local search fixture—have been exercised. Firebase credentials/project, deployed-rule enforcement, physical-tablet behavior and a signed Android APK require the documented operator setup and acceptance tests before real-customer rollout. No cloud deployment or APK build is implied by the local preview.

## Working with the Design Studio

1. Choose a **Shirt, Kurta, Trousers, Blazer, Suit**, or blank canvas. Set collar, sleeve, pocket and button options.
2. Open **Fabric** for whole-garment colours and solid/stripe/check/dot previews. Select an individual section (or use the fill tool) for contrast collars, cuffs and other panels.
3. Open **Elements** to add ready-made details, shapes or instruction cards. Select a detail, drag it, and use the corner/round handles to resize/rotate. The properties panel ("Edit detail" on tablets/phones) offers exact sketch coordinates, colours, opacity, flip and layer ordering. Locked details cannot be moved/erased; the eraser removes whole added elements, never garment sections.
4. Switch **Front / Back** to edit each view independently. Sketch with a stylus or finger, add arrows/text and write tailoring instructions. Undo/redo covers fabric changes and complete gestures. Use the expand control for more space.
5. Use **Customer preview** for a clean front/back presentation. Export a PNG board, or **Send to tailor** to attach it alongside verified measurements and the design instructions via the existing native share/WhatsApp flow.
6. **Save / Open → Save design** saves a local file you can reopen. Designs survive navigation within the open workspace, but are not autosaved: closing/reloading discards them. Downloaded files are outside the app’s cleanup, backups and privacy controls; keep them on a trusted device.

These are **2D style concepts**, not 3D fitting, automatic measurement generation or scaled cutting patterns. Colours must be confirmed against real fabric. Added detail colours are independent of subsequent base-fabric changes. Changing garment clears added details on both sides (with confirmation and undo). No paid design services or new dependencies were added.

See [the studio guide](docs/DESIGN_STUDIO.md) for shortcuts, limits and design references.

## Phone edition — Vivo T4x first

The Android package now runs **local-only**, with an empty shop, persistent on-device records and a reachable phone navigation bar. It does not require sign-in or connect to Firebase; backend/sync and a dedicated tablet release are deferred. Existing cloud-ready source remains for later integration, not activated by this phone build.

Shop owners use **Save backup / Choose backup file** and **Save design / Open saved design**. Files are packaged automatically; no code editor, technical file format knowledge or manual editing is required. Older saved files are still supported. Records, bill photos and designs use separate save actions.

See [PHONE_APP.md](docs/PHONE_APP.md) for install/build instructions and the device test checklist. The Android workflow produces an installable **debug preview**, not a production-signed store release. Back up before uninstalling or replacing any test build.
