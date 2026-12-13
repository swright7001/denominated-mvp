# Denominated Paid V2 Provider Setup Worksheet

Use this worksheet before running `DEN-98`. Do not paste real secrets into this
file or commit provider values.

Do not use default Preview values for paid testing. Confirm that the target
deployment is isolated from the database serving the public site (DEN-136).

## Isolated Preview Values

Use only the isolated paid Preview environment for `codex/paid-launch-finalize`.

| Env var | Source | Expected shape | Notes |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Clerk dashboard | `pk_test_...` | Public browser key for the Clerk test/preview app. |
| `CLERK_SECRET_KEY` | Clerk dashboard | `sk_test_...` | Server key for the same Clerk app. |
| `CLERK_JWT_ISSUER_DOMAIN` | Clerk dashboard JWT issuer | `https://...clerk.accounts.dev` or custom issuer URL | Must match Convex `auth.config.ts` provider domain. |
| `CONVEX_DEPLOYMENT` | Convex dashboard or CLI | deployment name | Needed by Convex tooling/deploys. |
| `NEXT_PUBLIC_CONVEX_URL` | Convex dashboard | `https://...convex.cloud` | Public Convex URL used by the browser client. |
| `STRIPE_SECRET_KEY` | Stripe test mode | `sk_test_...` | Use test mode only for Preview. |
| `STRIPE_PRO_MONTHLY_PRICE_ID` | Stripe test mode Price | `price_...` | Recurring monthly Pro price. |
| `STRIPE_PRO_ANNUAL_PRICE_ID` | Stripe test mode Price | `price_...` | Recurring annual Pro price. |
| `STRIPE_LIFETIME_PRICE_ID` | Stripe test mode Price | `price_...` | One-time Lifetime price. |
| `STRIPE_WEBHOOK_SECRET` | Stripe webhook endpoint | `whsec_...` | Signing secret for the Preview webhook endpoint. |
| `STRIPE_BILLING_PORTAL_CONFIGURATION_ID` | Denominated test portal | `bpc_...` | Dedicated, active, non-default configuration in the same sandbox. |
| `DENOMINATED_STRIPE_AUTOMATIC_TAX_ENABLED` | Sandbox tax verification | `true` | Test location collection on all three plans. |
| `DENOMINATED_STRIPE_WEBHOOK_SYNC_SECRET` | Generate locally | random secret string | Same exact value must also be set in Convex. |
| `RESEND_API_KEY` | Resend dashboard | `re_...` | Required before paid/account email flows are launch-ready. |
| `DENOMINATED_EMAIL_FROM` | Resend verified sender | `Denominated <reports@domain>` | Preview may use `onboarding@resend.dev`; Production may not. |
| `NEXT_PUBLIC_APP_URL` | Stable isolated test site | HTTPS URL | Netlify QA: exact primary netlify.app URL. Existing Vercel QA: the approved stable Preview alias only. |

For a new isolated backend, generate a random 32-byte Preview webhook sync
secret and set it through the provider dashboards in Preview and its matching
test database. For an existing backend, coordinate updates with all clients.
Use a unique endpoint signing secret per Stripe destination. Keep only one
fulfillment path active per sandbox/backend when rehearsing checkout.
Never use default CLI targets, put credentials in commands, or reuse live keys.

## Clerk Setup

1. Create or choose the Clerk app used for Denominated Preview.
2. Add the exact test site URL to the development app's allowed origins.
3. Create the Convex JWT template with audience/application ID `convex`.
4. Copy the Clerk issuer URL into `CLERK_JWT_ISSUER_DOMAIN`.
5. Confirm `/sign-up` and `/sign-in` render Clerk instead of the local fallback
   after Preview env vars are deployed.

## Convex Setup

1. Confirm Convex project: `denominated-mvp`.
2. Confirm `convex/auth.config.ts` trusts the Clerk issuer from
   `CLERK_JWT_ISSUER_DOMAIN`.
3. Set `DENOMINATED_STRIPE_WEBHOOK_SYNC_SECRET` in Convex with the same value as
   the isolated Preview.
4. After redeploy, verify signed-in users can save scenarios to Convex account
   storage.

## Stripe Test Mode Setup

Create test-mode products and prices only.

### Product: Denominated Pro

- Monthly recurring price: `$2.99/month`
- Annual recurring price: `$29/year`

Recommended price metadata:

| Key | Monthly value | Annual value |
| --- | --- | --- |
| `denominated_plan` | `pro` | `pro` |
| `billing_interval` | `month` | `year` |
| `entitlement_tier` | `pro` | `pro` |

### Product: Denominated Lifetime

- One-time price: `$89`, $59 during the test offer
- Use a once-only $30 USD off coupon restricted to the Lifetime product.
  Create a FOUNDING30 promotion code, unrestricted by customer, with an
  expiry exactly 168 hours after the sandbox `DENOMINATED_PAID_LAUNCH_AT`
  UTC timestamp. Set `STRIPE_FOUNDING_PROMOTION_CODE_ID` to its promo ID.

Recommended price metadata:

| Key | Value |
| --- | --- |
| `denominated_plan` | `lifetime` |
| `billing_interval` | `one_time` |
| `entitlement_tier` | `lifetime` |

## Stripe Webhook Setup

Create a Stripe test-mode webhook endpoint for the active paid Preview URL:

```text
https://<paid-preview-url>/api/webhooks/stripe
```

Subscribe to:

- `checkout.session.completed`
- `checkout.session.async_payment_succeeded`
- `checkout.session.async_payment_failed`
- `checkout.session.expired`
- `customer.subscription.created`
- `customer.subscription.updated`
- `customer.subscription.deleted`
- `customer.subscription.paused`
- `customer.subscription.resumed`
- `invoice.payment_succeeded`
- `invoice.payment_failed`

Store only this endpoint's signing secret in the isolated test site as
`STRIPE_WEBHOOK_SECRET`.

## Checkout Flag Order

Do not set `DENOMINATED_ENABLE_PAID_CHECKOUT=true` until all provider setup
above is complete and the paid branch has been redeployed once with provider
env vars.

Only then enable the flag on the isolated paid Preview. Do not change the default Preview or Production values.

Redeploy Preview again after setting the flag, then run `DEN-98`.
