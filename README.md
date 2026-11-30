# KotaLabs · Tailoring notebook

Tablet-first, mobile-responsive redesign of the existing React/TypeScript/Vite/PWA and Capacitor app. Exactly five sections: **Dashboard, Customers, New Order, Create Bill, Reports**.

## What it does

- Customers with generated IDs, duplicate-mobile detection, editing, confirmed archive, photo/order/bill history and paginated search.
- Camera/gallery **photographs of physical measurement notebook pages**. Preview/replace and readability confirmation before explicit upload; compressed JPEGs in private Cloudflare R2, references only in Supabase. Old photographs are not overwritten.
- Orders: customer → measurement photograph → optional temporary drawing/gallery background → typed or browser voice instructions → preview → save and share. Blank pen/eraser canvas with undo/redo, colours, thickness and download; drawings/design photos are never stored in the database or R2.
- Native/Web Share actual image/PDF attachments to any contact chosen by the user, with separate text/download fallback. Opening the chooser is not delivery. No WhatsApp API, tailor database, paid AI, templates or complex studio.
- Itemised bills with server-calculated integer-paise amounts, unique numbers, PDFs and sharing; date-filtered PDF/CSV reports and record/photo ZIP backup batches.
- Supabase email/password authentication, owner-isolated PostgreSQL/RLS and private authenticated photo Worker. No frontend cloud secrets. No sample records, automatic retention or destructive legacy migration.

## Run and validate

```sh
npm ci
cp .env.example .env.local   # administrator supplies public values; never service-role keys
npm run dev                 # 0.0.0.0:5173
npm test
npm run test:e2e             # install Playwright Chromium first
# PACKAGED_CHROMIUM=1 npm run test:e2e  # restricted Linux alternative
npm run build
npx tsc -p workers/measurements/tsconfig.json
npm run format:check
```

Without cloud configuration the app shows a setup notice, **not** a working local/demo shop. Browser tests use isolated mocked services; they do not change real customer records.

## Administrator handover

- [Setup, safe migration, deployment and release checklist](docs/SETUP.md)
- [Architecture, privacy, limits and backup semantics](docs/ARCHITECTURE.md)
- [Android build and physical-device acceptance](docs/PHONE_APP.md)
- [Inspection and implementation sequence](docs/NOTEBOOK_PLAN.md)

**Release status:** the initial Supabase migration is now applied to the authorised project, and live catalog checks confirm RLS, owner predicates, anonymous-access denial and limited Worker grants. End-user sign-in/two-owner flows, R2, Worker deployment, Vercel environment and physical Android camera/WhatsApp paths remain unverified. Do not replace the live shop before the checklist is complete. Existing legacy IndexedDB/Firebase records and original local bill photographs must be exported and reconciled; they are not automatically imported or deleted. The prior APK predates this notebook redesign.
