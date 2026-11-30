# Finish the private measurement-photo Worker in Cloudflare

This is the dashboard route for the already-created `kotalabs-private-measurements` Worker and `kotalabs-measurements-private` bucket. No R2 API token or access-key pair is needed: the Worker uses a bucket binding. Keep the bucket private; the Worker itself has a public HTTPS address but authenticates photo requests. The initial Hello World deployment is not yet a photo service.

## 1. Bind the existing bucket

Open **Workers & Pages → kotalabs-private-measurements → Bindings → Add binding**. Choose **R2 bucket**:

- Variable/binding name: `MEASUREMENTS` (case-sensitive)
- Bucket: `kotalabs-measurements-private`

Save/deploy the binding if prompted. Do not enable the bucket's public `r2.dev` access or a public custom domain. Do not configure automatic deletion/retention rules.

## 2. Add Worker variables and secret

Open the Worker's **Settings → Variables and Secrets → Add** (labels may vary slightly):

| Type   | Name                        | Value                                                                                                                                                       |
| ------ | --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Text   | `SUPABASE_URL`              | `https://hlesckaokwqsotbflrfr.supabase.co`                                                                                                                  |
| Text   | `ALLOWED_ORIGINS`           | `https://clothing-management-software-git-arena-df8-8d692a-kotalabs-kota.vercel.app`                                                                        |
| Secret | `SUPABASE_SERVICE_ROLE_KEY` | Copy the intended project's legacy **service_role** key directly from its API Keys settings into this Cloudflare secret field. Never use the anon key here. |

Do not put the secret into code, screenshots, messages, Vercel frontend variables or git. Save/deploy settings if prompted. Do not create a new auth user or change the database migration. For now only the known Vercel **branch alias** is allowed, not every randomly generated deployment origin. Later add the exact approved production/mobile origins, comma-separated with no URL paths; never `*`.

## 3. Replace Hello World with the prepared JavaScript

The owner does not need to write or modify code. The developer prepares a dashboard-ready file with:

```sh
npm run worker:bundle
```

This is a **local dry run**, not a remote deployment. It creates `artifacts/kotalabs-measurements-worker.js`, compiled from the tested TypeScript source. It contains no credentials or environment-specific key values, and exports only the default module Worker handler. Artifacts are intentionally ignored by git.

In the Cloudflare Worker, choose **Edit code**. Open the main code file (often `worker.js` or `index.js`), select all of the Hello World source, and replace it with the **complete contents** of the prepared `kotalabs-measurements-worker.js`. Do not paste the TypeScript source, a file path, a Markdown code fence, or only part of the file. Do not change variable names or insert keys into the file. Use the editor's upload/import option instead if available. Select **Deploy**.

If anything is unclear, stop and show the code editor screen **without revealing secret values**; do not guess at deployment options. The developer can re-create the file from the same reviewed source as needed.

## 4. Verify before connecting the frontend

- The known Worker address from the user's dashboard is `https://kotalabs-private-measurements.vanshkhandelwal.workers.dev`. Confirm the dashboard still displays that exact address after deployment.
- Opening the root should return a JSON photograph-not-found error (404), **not Hello World**. This alone does not test Auth, R2 or database privileges.
- A GET to `/measurements/00000000-0000-4000-8000-000000000001` without Authorization should return 401. A missing configuration returns a safe 503 setup error.
- OPTIONS from the approved frontend origin should allow GET/PUT and the required authorization/metadata headers. A different origin should get 403.
- Only after deployment/configuration are confirmed, set `VITE_MEASUREMENTS_API_URL` to the Worker's HTTPS origin on the existing Vercel project's branch-scoped preview and redeploy. This action is separate from Worker deployment and does not require putting the service-role key in Vercel.
- In the signed-in preview, create/select a real authorised customer, upload a non-sensitive notebook photograph, open it fullscreen/download, and retry/reselect the same photo to check duplicate handling. Confirm one ready metadata reference and one private R2 object. Test an unauthorised/second-owner request before rollout. Do not claim these tests passed from placeholder availability or local mocks.

## Current boundaries

The owner confirmed a budget alert was created. Alerts do not impose an R2 spending cap. Keep usage monitoring enabled; no app-level budget cap or automatic photo deletion has been implemented. The owner subsequently confirmed preview sign-in and real photo upload/viewing after dashboard deployment of the first Worker. The new administrator controls require **another Worker code deployment** to enforce pause and allow audited admin photo viewing: see [ADMIN.md](ADMIN.md) for the version check and interlock. Do not enable pausing until that updated Worker is verified. No production promotion, two-owner network test or physical Android acceptance is implied by these steps.
