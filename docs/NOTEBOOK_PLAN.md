# Notebook redesign: inspected architecture and implementation plan

**Scope update:** the owner subsequently approved permanent selected design attachments. The initial temporary-only design plan below is historical, superseded by DESIGN_STUDIO.md: selected images/drawings are saved privately with the order and shown in linked in-app bills; unselected canvas/drafts remain temporary. No retention/deletion was approved.

## Inspection before changes

Existing frontend: React 19, TypeScript, Vite, Tailwind/custom CSS, hash navigation in App, Capacitor Android shell and PWA. Reusable primitives: Button, Field, ErrorBox, Modal, download/share cache helpers. Existing data: IndexedDB databases named `kotalabs-{workspace}-{demo|local-device|uid}`, Firebase Auth/Firestore, immutable typed measurements, local bill-image blobs. No Supabase schema or migration is present. No environment credentials are present in the checkout. The connected Supabase app is disconnected; Vercel project listing returned access denied. No live schema or production records could be inspected.

## Agreed implementation sequence

1. Keep the same React entry, reusable UI and Android shell. Simplify active shell/navigation/dashboard/customer profiles.
2. Introduce a photo-based notebook domain and Supabase repository, separate from legacy database names. Do not open, delete, reset or silently import legacy records. No sample seeding in the new application.
3. Add private authenticated R2 delivery/upload Worker; keep only references in SQL. Additive SQL migration, row-level ownership, idempotent upload reservations, append-only photo history.
4. Blank HTML canvas, temporary gallery image, pen/eraser/history. Nothing in design workflow is persisted remotely.
5. Customer → measurement photo → optional temporary design → typed/voice notes → preview → OS/Web Share; separate fallbacks, never delivery claims.
6. Atomic itemised bills with server-calculated amounts; client PDF generation, arbitrary-recipient sharing.
7. Date-filtered PDF/CSV reports, explicit record/photo backup exports. No retention deletion.
8. Remove obsolete active routes/features. Test model, repository boundaries, Worker authorization, UI flows and responsive layout. Keep legacy data-reading helpers only for controlled migration/export.
9. Verify Vercel preview/build/environment names when access permits. Do not promote an unconfigured build over the live shop.

## External release gates

Connect Supabase, inspect any existing remote tables before running SQL, provision owner auth, apply migration, deploy private R2 Worker with bound bucket and server-only secret, set public frontend variables, then verify live RLS, upload/download and production environment. Android camera, microphone and actual WhatsApp send require physical-device testing. No cloud or physical-device success can be inferred from mocked browser tests.

## Implementation checkpoint — 28 November 2026

Five-section UI, customer/history flows, private photo compression/upload/preview, temporary canvas, order preview/share/fallback, itemised bill/PDF, date reports and backup/recovery actions are implemented. Obsolete active screens removed; original storage is untouched. Public configuration and private Worker/migration sources are supplied, not deployed.

Validated locally: 48 unit/integration tests (including actual migration/RLS/RPC in embedded PostgreSQL and mocked Worker authorization), 8 Playwright browser scenarios with mocked cloud boundaries, production web build, strict Worker typecheck, formatting and diff whitespace checks. Tablet dashboard screenshot inspected; responsive automated checks cover phone/tablet widths and retained internal-navigation drafts. Tests include failed-upload retry with a stable request ID and no false successful save. Automated Web Share mocks do not test native Android or WhatsApp delivery.

Release remains blocked on authorised live schema/env inspection, reviewed migration and legacy-data reconciliation, deployed private Worker/R2/RLS verification, and physical Android acceptance. Follow SETUP.md and PHONE_APP.md; do not deploy/promote a setup-only build as the live shop.

## Subsequent cloud setup checkpoint

With explicit owner approval, inspected the now-accessible Supabase project `clothing-management-software` (`hlesckaokwqsotbflrfr`, Singapore) and confirmed no public tables/sequences or previous migrations. Applied `notebook_initial_schema` successfully; provider-assigned version `20261130122255` is reflected in the local migration filename. Explicit least-privilege service-role table grants support the project's disabled automatic API grants. Live catalog queries verified five RLS-enabled tables, owner predicates, no anonymous reads/RPC execution, no client DELETE, and Worker insert/confirm permissions without image-key overwrite/history-delete permission. All five tables have zero records. No Auth user or sample business record was created.

Added a local PostgreSQL role-permission regression test; 49 unit/integration tests pass. Remaining gates: owner Auth provisioning/recovery and signup configuration, live two-owner/API behavior, frontend Vercel environment/deployment, private R2/Worker and physical Android acceptance. Earlier inspection/checkpoint statements above describe the state before this approved database migration.
