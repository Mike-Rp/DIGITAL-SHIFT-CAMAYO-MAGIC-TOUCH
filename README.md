# DigitalShift

DigitalShift foundation and printing-services POS, production queue, and inventory workspace for Camayo Magic Touch Computer Services. React 18, TypeScript, Vite, Tailwind CSS v4, Radix UI, Lucide, and Supabase.

## Run locally

1. Use Node.js 24 and pnpm 11 (tested with Node 24.19.0 and pnpm 11.23.0).
2. Copy `.env.example` to `.env.local` and set the existing Supabase project's URL and **publishable** key. This workspace already has a local ignored file for the connected project.
3. Run `pnpm install`, then `pnpm dev`.

The public home page sends visitors without a session to `/preview/pos`, a sign-in-free, view-only POS design preview. The Dashboard, `/preview/pos`, `/preview/print-jobs`, and `/preview/inventory` use clearly labeled local demonstration data and make no account or business-record requests. Preview transactions, production actions, and stock edits are disabled. Employees can sign in at `/login`; the live `/pos`, `/print-jobs`, and `/inventory` routes still require Supabase Auth. Direct nested routes on Vercel are served through the SPA rewrite in `vercel.json`.

Validation: `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`.

The `.env.local` file is ignored by Git. Never put secret/service-role keys or database passwords in `VITE_` variables.

## Typography

The app self-hosts the supplied Clash Grotesk variable WOFF2 at `public/fonts/clash-grotesk/`. It supports weights 200–700, including Regular, Medium, Semibold, and Bold. The font is registered with `font-display: swap` and is the Tailwind v4 default sans-serif font. Its supplied Fontshare license is kept beside the font file.

All visible text must be at least **14px**, including chart SVG labels, tooltips, forms, badges, tables, and mobile navigation. Tailwind's `text-xs` and `text-sm` tokens both resolve to 14px. Use 16px for body copy, 15px for navigation and buttons, 20px for section headings, 28–32px for page titles, and 26–36px for dashboard metrics. The Node typography test guards fixed-size declarations in future modules; review responsive wrapping and third-party UI visually as well.

## First Manager

There are currently no Auth users. Create the first real account using **Supabase Dashboard → Authentication → Users → Add user → Send invitation**. Let the recipient complete the invitation and choose a password. Database triggers grant a DigitalShift profile and Employee role only after Supabase marks the Auth identity as invited.

In the Supabase SQL Editor, use the invited user's exact Auth UUID to grant the first Manager role. This operation requires project-owner SQL access; the browser client cannot do it.

```sql
select id, email, invited_at from auth.users where email = 'manager@example.com';
-- Replace the UUID below with the verified result. Do not elevate an unknown account.
update public.user_roles
set role = 'manager'
where user_id = 'REPLACE-WITH-VERIFIED-USER-UUID'::uuid
  and role = 'employee';
```

Verify one row was updated, then sign in at `/login`. Future employees should be invited by a trusted Manager-only Edge Function using Supabase Auth Admin APIs. That onboarding endpoint is a Phase 02 task and must keep its secret key on the server. The app has no public sign-up form. Uninvited Auth identities receive no DigitalShift profile or role and cannot enter the app. The project's generic Auth sign-up setting is currently enabled; turn it off in Supabase Auth settings if you also want to prevent unused Auth identities from being created.

## Security model

- `profiles`: Auth-linked identity, display name, account status, timestamps.
- `user_roles`: Manager or Employee. Authenticated clients can read authorized rows but cannot change roles.
- `employee_permissions`: overrides for POS, Print Jobs, Inventory, and Transactions. Managers change these through checked RPCs.
- RLS protects every application table. Security-definer role helpers live outside the exposed API schema to avoid recursive policies. Manager RPCs validate the caller and only target Employees.
- The `digitalshift-artwork` and `digitalshift-payment-proofs` Storage buckets are private. POS staff with active access can upload to their own user folder and retrieve short-lived signed URLs; no public object URLs are used.

SQL migrations live in `supabase/migrations`. Phase 01, POS, Print Jobs, and Inventory migrations through `202610230036_inventory_action_guard.sql` were applied to the connected **CAMAYOMAGICTOUCH** project. The connector recorded its own migration versions; the filenames are the source-controlled ordering for this app.

## POS setup and behavior

The live POS reads categories, services, variants, finishings, and material rules from Supabase. No business prices or services were seeded. After provisioning the first Manager, use **Point of Sale → Configure catalog** to enter a real service and its rate. For a service that consumes stock, create its material in **Inventory**, record actual opening stock or a receipt, then configure the service material rule from Material Details. A service with no material rule is visibly marked as needing setup and cannot be added. A Manager may explicitly mark a service as not consuming physical material. The earlier POS material-creation RPC is retired so opening stock uses the auditable Inventory operation.

Checkout RPCs recalculate every line from current catalog rates, validate dimensions and quantities, and commit the order, payment, print job, audit event, and stock movement in one PostgreSQL transaction. Repeated request IDs return the saved order. A price change requires review before resubmitting. Cash is confirmed immediately; bank transfers stay pending until a Manager checks the shop bank record and verifies them in **Orders & production**. Pending transfers never count as confirmed paid balance. Quick-sale stock is consumed only on confirmed payment, with configured estimated waste recorded separately. Print-job stock is reserved on order creation. Staff enter actual material use and waste when they finish production; that step releases the estimate and records real consumption. Jobs requiring inspection then enter Quality Check. Drafts record neither payment nor stock changes and can be resumed from **Orders & production**.

## Print Jobs production workspace

The live `/print-jobs` queue reads authorized, paginated Supabase records. It includes status and overdue summaries, search, operational filters, a responsive table, and a details drawer. The New Print Job action opens POS with production services selected. POS checkout creates one linked job per production item; drafts and simple quick-sale items do not create jobs. The manager can assign eligible active staff, assign operational equipment, and set priority. Staff can progress jobs assigned to them or unassigned jobs. Every confirmed production action is validated by a guarded PostgreSQL RPC and written to the audit trail.

The workflow supports artwork submission and customer approval confirmation, production, actual material use and waste, quality pass/fail with reprints, hold/revision, cancellation, and pickup release. Reprints record a separate production cycle and additional material movements. The release RPC checks the order's confirmed balance; pending bank transfers do not satisfy it. Artwork stays in the private bucket with 60-second signed links. The bucket accepts PNG, JPEG, WebP, and PDF up to 25 MB. Configure real machines through **Print Jobs → Equipment setup** as a Manager; no equipment or material figures are seeded.

The connected database currently has no staff accounts, orders, jobs, equipment, or service catalog. Live account-based production checks and a full checkout-to-pickup transaction therefore remain unverified. The local `/preview/print-jobs` exercises layout, search, filters, drawer navigation, and theming with isolated sample records, and never writes those records to Supabase.

## Inventory workspace

The live `/inventory` page reads paginated materials, movements, and receipts through permission-checked Supabase RPCs. Managers can maintain categories, suppliers, material metadata, reorder thresholds, and service material requirements. Employees with Inventory access can receive stock, record wastage, and request a physical-count correction; opening balances and actual adjustments require Manager authorization. A Manager can approve or reject a count request in Material Details. Approval rechecks that the physical balance has not changed. Stock actions lock the material row, update the balance and append an audit movement in one database transaction. Each request carries a UUID for retry safety. Rejected delivery quantities are recorded without entering usable stock. Cost fields are returned only to Managers.

Available stock is **on hand minus reserved**. Confirmed POS production orders reserve configured estimates; finishing the linked Print Job records actual consumption and waste and releases the reservation. Quick sales consume configured stock through the existing atomic checkout. Roll-length rules use the configured roll width and artwork dimensions; the server rejects prints wider than the roll. This is a single-lane estimate, so production rules requiring multiple-up nesting or detailed cutting plans need a later extension. The Inventory drawer links to active Print Jobs for recording their actual usage.

No material categories, suppliers, materials, quantities, or service rules were seeded. The connected project has no accounts or transaction records, so an authenticated end-to-end material → receipt → POS order → job reservation → consumption workflow could not be run. SQL helper calculations and database privileges were checked on the connected project; the local `/preview/inventory` supports visual and filter checks with isolated sample records.

The POS currently has no real service records or staff accounts, so an end-to-end live transaction has not been run. The Dashboard and other module shells were intentionally left outside this POS request.

## Structure

```text
src/
  auth/          Session, roles, permissions, route guards
  components/    Navigation and reusable UI
  hooks/         Theme state
  layouts/       Responsive application shell
  lib/           Supabase client
  modules/       Dashboard, POS, Print Jobs, Inventory, and staff features
  pages/         Login, module shells, settings
  routes/        Route and navigation definitions
  types/         Database-facing types
supabase/migrations/  Versioned SQL
tests/                Node.js business-logic tests
```

The live Dashboard keeps its existing unavailable state until its authorized queries are implemented in a separate request. POS preview fixtures are isolated in `src/modules/pos/posPreview.ts` and never write to Supabase. Recharts powers the Dashboard preview's line and bar charts.

## Repository overview

This repository contains the React client, versioned Supabase SQL migrations, and Node business-rule tests. The public home page is a view-only demonstration; authorized staff use live modules after signing in.

## Local prerequisites

Use Node.js 24 and pnpm 11. Keep the checked-in lockfile and run `pnpm install --frozen-lockfile` when reproducing a CI or production build.

## Environment variable reference

The browser needs `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` for live routes. Copy `.env.example` into an ignored `.env.local`. Never put privileged Supabase credentials in a `VITE_` variable.

## Command reference

| Command | Purpose |
| --- | --- |
| `pnpm dev` | Start the local Vite server |
| `pnpm typecheck` | Check TypeScript types |
| `pnpm lint` | Run ESLint |
| `pnpm test` | Run Node tests |
| `pnpm build` | Produce a checked production bundle |

## Deployment notes

Vercel builds the `main` branch as a Vite app. `vercel.json` serves client-side routes through `index.html`. The public preview never substitutes for authenticated live access.

## Repository map

`src/auth` owns sessions and permissions; `src/modules` holds Dashboard, POS, Print Jobs, and Inventory; `src/components` holds shared UI; `supabase/migrations` contains database changes; `tests` contains Node tests; `public` contains brand and font assets.

## Technology versions

The client uses React 18, TypeScript 5, Vite 6, Tailwind CSS 4, React Router 6, Radix UI, Lucide React, Recharts, and Supabase JS 2. Exact versions are pinned in `package.json` and `pnpm-lock.yaml`.

## Contributing and security

Read `CONTRIBUTING.md` before changing code and `SECURITY.md` before reporting a vulnerability. Keep business data and credentials out of commits and test fixtures.
