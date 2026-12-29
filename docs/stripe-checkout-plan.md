# Denominated Stripe Checkout Plan

> Historical design. DEN-151 replaces new subscription sales and introductory
> pricing with $5 USD Lifetime only. For current setup and release criteria use
> the [QA runbook](paid-v2-preview-runbook.md) and [launch gate](paid-production-launch-gate.md).
> Subscription references below describe legacy handling, not new offers.

This is the implementation plan for `DEN-84`. It defines how Denominated should
support Pro subscriptions and Lifetime purchases while keeping the calculator
free.

Checkout plumbing now exists behind `/api/checkout/stripe`, but it is not live
until Stripe environment variables and real account identity are configured.

Paid checkout is also protected by `DENOMINATED_ENABLE_PAID_CHECKOUT`. Keep that
flag unset for the free public launch.
Billing state, webhook persistence, and the authenticated billing portal now
exist as paid V2 Preview plumbing, but they remain unverified until the Preview
runbook passes with Stripe test-mode payments.

For the paid V2 Preview verification sequence, see
`docs/paid-v2-preview-runbook.md`.

## Product And Price Structure

Create three Stripe Prices under two Stripe Products.

### Product: Denominated Pro

Recurring subscription for the full recurring-use product.

- Monthly price: `$2.99/month`
- Annual price: `$29/year`
- Stripe billing mode: subscription
- App tier after active payment: `pro`
- App tier when canceled at period end but still active: `pro` until
  `current_period_end`
- App tier after cancellation period ends: `freeAccount`

Recommended Stripe metadata:

| Key | Value |
| --- | --- |
| `denominated_plan` | `pro` |
| `billing_interval` | `month` or `year` |
| `entitlement_tier` | `pro` |

### Product: Denominated Lifetime

One-time payment for Pro access for the life of the product, with no recurring fee.

- Standard one-time price: `$89`.
- First 168 hours from paid launch: `FOUNDING30` automatically applies a
  product-restricted $30 discount ($59 before applicable taxes). Validate the
  promotion in Stripe before creating the session. Reject a stale browser
  quote instead of silently charging the higher price.
- Stripe billing mode: payment
- App tier after completed payment: `lifetime`
- App tier after subscription cancellations or failed Pro payments:
  `lifetime` should continue to win if the user owns Lifetime

Recommended Stripe metadata:

| Key | Value |
| --- | --- |
| `denominated_plan` | `lifetime` |
| `billing_interval` | `one_time` |
| `entitlement_tier` | `lifetime` |

## App Billing State

The server-side user/account record should store a normalized billing snapshot
that can be converted to `PlanTier` from `src/lib/entitlements.ts`.

Recommended user billing fields:

| Field | Purpose |
| --- | --- |
| `planTier` | `freeAccount`, `pro`, or `lifetime` |
| `convexAccountId` | Convex account identifier from checkout metadata |
| `stripeCustomerId` | Stripe customer identifier |
| `stripeSubscriptionId` | Active or most recent Pro subscription |
| `stripePriceId` | Current Pro monthly/annual price or Lifetime price |
| `subscriptionStatus` | Stripe subscription status |
| `currentPeriodEnd` | End of paid Pro access when subscription remains active |
| `cancelAtPeriodEnd` | Whether Pro is scheduled to cancel |
| `lifetimePurchasedAt` | Timestamp proving Lifetime ownership |
| `billingUpdatedAt` | Last webhook or checkout sync timestamp |

Entitlement resolution should follow this order:

1. If `lifetimePurchasedAt` exists, return `lifetime`.
2. If subscription status is `active` or `trialing`, return `pro`.
3. If subscription is `past_due`, keep `pro` only during a short grace period
   if the product owner chooses one.
4. Otherwise, return `freeAccount` for signed-in users.
5. Return `noAccount` for anonymous users.

The free calculator, examples, learn content, and copy/share result actions must
remain available regardless of billing status.

## Checkout Flow

Checkout should eventually be reachable from:

- `/plans` tier cards.
- Pro upgrade prompts on dashboard/watchlist/report surfaces.
- Save-limit messaging when a free account reaches one saved scenario.

Do not launch checkout from the first calculator scenario or from basic
copy/share actions.

Flow:

1. User runs scenarios freely.
2. User creates a free account or already has one.
3. User clicks a Pro or Lifetime CTA from `/plans` or a gated feature prompt.
4. App creates a Stripe Checkout Session server-side.
5. Stripe redirects user to hosted Checkout.
6. Stripe returns user to a success page.
7. Webhook confirms payment state and updates server-side user billing state.
8. UI receives normalized `PlanTier` and unlocks Pro/Lifetime features through
   the existing entitlement helpers.

If the user is not signed in at checkout time, require account creation before
creating a Checkout Session so the Stripe customer can map to a user.

## Checkout Session Requirements

On the shared Stripe account, leave `client_reference_id` unset: another
application interprets that field as a lead ID. New sessions use the
`denominated_checkout=v2` marker, Convex account and reservation IDs, plan,
price, tier and expected amount in server-generated metadata. Do not duplicate
email or Clerk IDs in metadata. Only legacy sessions with the matching original
account reference are accepted without the marker. The server checks the
reservation and Stripe session before linking a customer. Account-wide event
delivery still occurs; verify both destinations before allowing live traffic.

Pro monthly and annual:

- `mode: "subscription"`
- One line item with the selected recurring Price ID
- Include user ID and desired tier in `metadata`
- Success URL should return to `/dashboard?checkout=success`
- Cancel URL should return to `/plans?checkout=cancelled`

Lifetime:

- `mode: "payment"`
- One line item with the Lifetime Price ID
- Include user ID and `entitlement_tier=lifetime` in `metadata`
- Success URL should return to `/dashboard?checkout=success`
- Cancel URL should return to `/plans?checkout=cancelled`

## Webhook Events

Handle Stripe webhooks server-side and verify signatures with
`STRIPE_WEBHOOK_SECRET`.

| Event | Behavior |
| --- | --- |
| `checkout.session.completed` | Link a paid checkout to its verified account. Ignore unpaid completions. |
| `checkout.session.async_payment_succeeded` | Apply the same checks after delayed settlement. |
| `checkout.session.async_payment_failed` | Release only the matching unpaid reservation. |
| `checkout.session.expired` | Release only the matching expired unpaid reservation. |
| `customer.subscription.created` | Refresh the linked subscription. Unlinked events cannot authorize a purchase. |
| `customer.subscription.updated` | Refresh status, current period end, cancellation flags and tier. |
| `customer.subscription.paused` | Refresh the linked subscription; suspend Pro only when Stripe has actually paused it. |
| `customer.subscription.resumed` | Refresh the linked subscription; do not grant access based on a resume date or a stale event. |
| `customer.subscription.deleted` | Refresh status and preserve Lifetime ownership. |
| `invoice.payment_succeeded` | Refresh the linked subscription, never grant from the invoice alone. |
| `invoice.payment_failed` | Refresh the linked subscription; keep the free calculator available. |

Require [paid status](https://docs.stripe.com/api/checkout/sessions/object)
and matching mode, configured plan, price and account reference. For Lifetime
verify one actual line item and a Stripe customer. A failed delayed payment
does not grant access. Never link accounts by email or by the return URL.

[Stripe event ordering](https://docs.stripe.com/webhooks#event-ordering) is
not guaranteed. Re-read the current subscription on Pro and invoice events.
Apply only linked updates, retaining one receipt per processed event ID in
Convex. Duplicate deliveries do not reapply access. Investigate sync failures
before replaying the original event. Keep webhook delivery active if new
checkouts are paused.

## Portal Pause And Lifetime

The [Stripe customer portal](https://docs.stripe.com/customer-management/pause-subscriptions)
can schedule a pause while the subscription is still active. Keep access until
the status changes. A scheduled resume is not proof of payment. Consume the
current subscription status, including on ordinary subscription updates.
Do not change access from a schedule notification alone.

Do not start or reopen Lifetime checkout while a subscription has a schedule,
pause or pending update. The owner can review the change in Billing. If it
appears after checkout opens, keep the paid Lifetime grant. A renewal conflict
returns 503 for retry. Check the signed receipt, linked customer, subscription,
schedule and next invoice before the next charge. Resolve the conflict with
the customer before retrying the original event. Never silently release a
schedule, force a resume or charge again. Confirm renewal is off in Stripe.

## Cancellation And Failed Payment Behavior

Cancellation:

- If Pro is canceled at period end, keep `pro` until `current_period_end`.
- After the period ends, downgrade to `freeAccount` unless Lifetime exists.
- Saved scenarios beyond the free limit should not be deleted. They should
  remain stored but locked/hidden behind Pro upgrade prompts.

Failed payment:

- If Stripe marks the subscription `past_due`, show a gentle billing issue
  message inside account/billing surfaces once those exist.
- Do not block calculator access.
- Decide before launch whether to allow a short Pro grace period.
- When Stripe marks subscription `unpaid`, `canceled`, or deleted, downgrade to
  `freeAccount` unless Lifetime exists.

Lifetime:

- Lifetime ownership does not expire.
- After confirmed payment, stop renewal of the verified owner's existing Pro
  subscription at period end. No automatic refund, write-off or proration.
  On failure the webhook returns 503; after checking the customer, subscription,
  product and receipt, retry the original event. The receipt prevents a second
  grant and allows renewal reconciliation to continue. Check renewal status
  before the next invoice. Unresolved subscriptions recover via Billing.
- Concurrent requests reuse the same account reservation and Stripe idempotency
  key. A subscription or Lifetime payment pending settlement blocks another
  plan. If checkout fails, verify the actual Stripe session status and event
  delivery before releasing anything. Never clear a pending payment by age.
- Lifetime should override subscription cancellation or failed Pro payment.
- Refund behavior needs a launch policy before checkout goes live.

## Test Mode Setup

Use Stripe test mode before any production launch.

Recommended setup:

1. Install Stripe through the Vercel Marketplace or configure Stripe manually.
2. Create test products and prices:
   - Pro monthly
   - Pro annual
   - Lifetime
3. Add Vercel environment variables for Preview and Development first.
4. Use Stripe CLI for local webhook forwarding.
5. Test Checkout with Stripe test cards.
6. Verify webhooks update app billing state.
7. Verify entitlement resolution returns `pro` and `lifetime`.
8. Verify cancellation, failed payment, and Lifetime override behavior.
9. Repeat in Vercel Preview before Production.
10. Keep `DENOMINATED_ENABLE_PAID_CHECKOUT=true` out of Production until the
    paid V2 Preview runbook has passed.

## Vercel Environment Variables

Expected future env vars:

| Env var | Scope | Purpose |
| --- | --- | --- |
| `STRIPE_SECRET_KEY` | Server only | Create checkout sessions and verify Stripe state |
| `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | Client safe | Stripe client initialization if needed |
| `STRIPE_WEBHOOK_SECRET` | Server only | Verify webhook signatures |
| `DENOMINATED_STRIPE_WEBHOOK_SYNC_SECRET` | Server only, also set in Convex | Authorize the verified Next.js webhook route to persist billing snapshots in Convex |
| `DENOMINATED_ENABLE_PAID_CHECKOUT` | Server only | Explicitly enables paid Checkout Session creation when set to `true` |
| `STRIPE_PRO_MONTHLY_PRICE_ID` | Server only | Pro monthly Checkout line item |
| `STRIPE_PRO_ANNUAL_PRICE_ID` | Server only | Pro annual Checkout line item |
| `STRIPE_LIFETIME_PRICE_ID` | Server only | Lifetime Checkout line item |
| `NEXT_PUBLIC_APP_URL` | Client/server | Success and cancel URL origin |

If installed through Vercel Marketplace, Stripe may auto-provision the core
Stripe keys. Product price IDs should still be explicitly configured.

## Legal, Tax, And Accounting Review

Before production checkout:

- Confirm refund policy for Lifetime and subscriptions.
- Confirm whether Lifetime should be described as "ownership", "access", or
  another legally safer term.
- Confirm sales tax/VAT treatment for digital subscriptions and digital
  one-time purchases.
- Confirm Stripe Tax setup or accounting workflow.
- Confirm terms of service and privacy policy are present.
- Confirm financial disclaimer remains visible and clear.
- Confirm pricing is final, not placeholder, before transactional CTAs go live.

## Implementation Boundaries

Implemented as setup-safe paid V2 plumbing:

- `/api/checkout/stripe` requires Clerk auth, Convex account lookup, the
  explicit paid checkout flag, and Stripe price configuration before creating
  Checkout Sessions.
- `/plans` can start Pro monthly, Pro annual, or Lifetime checkout.
- Missing Stripe env vars return a setup-required response instead of creating
  a fake payment.
- `/api/webhooks/stripe` verifies the Stripe signature and persists normalized
  billing snapshots through Convex.
- `/api/billing/portal` opens the Stripe Billing Portal for the authenticated
  account's stored Stripe customer. The email-based portal test helper is
  restricted to localhost only.

Do implement or verify before Production:

- Full Clerk/Convex/Stripe Preview environment configuration.
- Stripe test-mode Pro monthly, cancellation, failed-payment, and Lifetime
  verification on Preview.
- Billing success/cancel polish and support states.
- Final pricing, refund, support, tax/accounting, and legal approval.
- B2B billing.
- SMS billing.
- Crypto payments.

## Open Decisions

- Final monthly Pro price.
- Final annual Pro price.
- Final Lifetime launch and standard price.
- Whether Pro has a free trial.
- Whether `past_due` keeps Pro access during a grace period.
- Exact refund policy for Lifetime.
- Whether Stripe Tax is required at launch.
- Whether Billing Portal ships with the first paid launch or after checkout.
