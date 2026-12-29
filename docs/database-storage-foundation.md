# Denominated Database Storage Foundation

This document captures the Convex storage foundation for DEN-31.

## Convex Project

- Convex project: `denominated-mvp`
- Dev deployment: `dev:strong-sandpiper-314`
- Dev URL: `https://strong-sandpiper-314.convex.cloud`

Local development uses `.env.local` for:

- `CONVEX_DEPLOYMENT`
- `NEXT_PUBLIC_CONVEX_URL`
- `NEXT_PUBLIC_CONVEX_SITE_URL`

Do not commit `.env.local`.

## Data Model

`convex/schema.ts` defines three launch tables:

- `accounts`: account profile, email preferences, and billing snapshot fields.
- `savedScenarios`: durable per-user saved calculator scenarios.
- `scenarioPresets`: preset scenario records plus source metadata fields.

Saved scenarios are owned by Convex auth identity through
`identity.tokenIdentifier`. Mutations do not accept a user ID from the client.

## Public Convex Functions

`convex/accounts.ts`:

- `getViewerAccount`
- `ensureViewerAccount`
- `updateEmailPreferences`

`convex/billing.ts`:

- `syncFromStripeWebhook`

`convex/savedScenarios.ts`:

- `list`
- `cappedCount` returns the length of the viewer's most recent 100 scenarios for the account page.
- `save`
- `importLocalWatchlist`
- `rename`
- `remove`

`convex/presets.ts`:

- `list`

Preset writes are intentionally not exposed as public signed-in mutations.
Before launch, add a controlled seed workflow with source metadata if presets
need to move into Convex.

Billing state is not client-writable. Paid plan fields on `accounts` are updated
through the Stripe webhook sync path in `convex/billing.ts`, protected by
`DENOMINATED_STRIPE_WEBHOOK_SYNC_SECRET`.

Stripe checkout metadata includes the Convex account id. Webhook persistence
matches accounts by Convex account id first, then Stripe customer id, then email
as a final fallback.

### Releasing the account count

The web and Convex deployments are independent. Production web builds start
on merge to `main`. Release the additive Convex change first and keep
`savedScenarios.list` available for older clients.

1. Before promoting the web build, check the target backend from an authenticated
   release shell with `NEXT_PUBLIC_CONVEX_URL` exported from the **web target's**
   configuration. Run the following read-only check before merging to `main`.
   For a separate test deployment, replace `--prod` with
   `--deployment <deployment-name>` and use its matching web configuration.

   ```bash
   set -o pipefail
   npx convex function-spec --prod | node scripts/check-account-queries.mjs
   ```

2. Stop on any failure. The check verifies deployment identity and the public
   query signatures for both client versions. It reads metadata only. In
   Preview, verify sign-in, an unactivated account showing zero, and a saved
   scenario appearing in both the account count and the watchlist.
3. Release the web build after these checks. If rollback is needed, restore
   the previous web build first. Keep both queries deployed so open tabs
   and cached clients still work. Production can redact missing functions
   and unrelated server failures to the same message, so the client must
   continue surfacing errors.

## Clerk Dependency

Convex authenticated writes require Clerk JWT configuration:

- `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`
- `CLERK_SECRET_KEY`
- `CLERK_JWT_ISSUER_DOMAIN`

`src/app/layout.tsx` only enables the Convex client provider when both Clerk and
Convex public environment variables exist. This preserves local MVP behavior
when auth is not configured.

`convex/auth.config.ts` intentionally ships with an empty provider list until
the production Clerk issuer exists. After Clerk is configured, update it to:

```ts
export default {
  providers: [
    {
      domain: "https://YOUR_CLERK_ISSUER_DOMAIN",
      applicationID: "convex",
    },
  ],
};
```

Then set the matching issuer value in the Convex dashboard/Vercel environment
and rerun `npx convex dev --once`.

## Local-To-Account Migration

The MVP watchlist remains stored in `denominated.savedScenarios.v1` until Clerk
is configured. `src/lib/convex-storage.ts` provides conversion helpers for:

- Importing local saved scenarios into `savedScenarios`.
- Mirroring local preset definitions into `scenarioPresets`.

When the signed-in UI is wired, call `savedScenarios.importLocalWatchlist` after
account creation/sign-in, then continue using Convex as the account source of
truth.

`savedScenarios.importLocalWatchlist` requires an account record and enforces
the same plan boundary as direct saves: Free Account can have one saved
scenario, while Pro and Lifetime can import up to the mutation batch cap.

## Remaining Launch Work

- Configure Clerk JWT templates and production domain.
- Add the Clerk issuer to `convex/auth.config.ts`.
- Wire account/watchlist/dashboard UI reads and writes to Convex when signed in.
- Set `DENOMINATED_STRIPE_WEBHOOK_SYNC_SECRET` in both Vercel and Convex.
- Link stored `billingSnapshots` to Clerk-backed accounts during account
  creation/sign-in.
- Add a controlled preset seed workflow with source metadata.
- Verify Preview and Production Vercel env vars after the domain is selected.
