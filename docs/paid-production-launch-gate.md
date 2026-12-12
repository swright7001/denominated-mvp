# Paid Production Launch Gate

The paid Preview can use Stripe test mode while paid Production remains fail-closed.
Production returns `PAID_CHECKOUT_DISABLED` with the checkout flag off. If the
flag is on prematurely it returns `PAID_PRODUCTION_NOT_READY` until the required
provider and business settings pass validation.

## Required production decisions

Set these only after the corresponding work is complete. Boolean approvals must
be the literal value `true`.

| Environment variable | Evidence required before setting it |
| --- | --- |
| `DENOMINATED_VERIFIED_COMMERCIAL_PROJECT_ID` | Verified commercial hosting project from DEN-147 below. Must match Vercel's system-provided `VERCEL_PROJECT_ID`. |
| `DENOMINATED_STRIPE_BRANDING_CONFIRMED` | Stripe Checkout and Billing Portal show Denominated branding, support details, and accurate legal identity. |
| `DENOMINATED_LEGAL_SIGNOFF` | The owner or a qualified legal professional has approved the paid Terms, Privacy, and Refund policies. |
| `DENOMINATED_OPERATOR_NAME` | Accurate legal/operator identity for the published policies. |
| `DENOMINATED_LEGAL_EFFECTIVE_DATE` | Effective date for the approved policies in `YYYY-MM-DD` format. |
| `DENOMINATED_GOVERNING_JURISDICTION` | Approved governing jurisdiction displayed in the Terms. |
| `DENOMINATED_REFUND_WINDOW_DAYS` | Approved initial-purchase refund request window from `0` through `365` days. |
| `DENOMINATED_TAX_SIGNOFF` | The owner or tax professional has recorded the Stripe Tax, registration, and bookkeeping decision. |
| `DENOMINATED_STRIPE_AUTOMATIC_TAX_ENABLED` | Explicit `true` or `false` decision for automatic tax on API-created Stripe Checkout Sessions. |
| `DENOMINATED_SUPPORT_EMAIL` | Monitored customer support email for billing, refunds, and account access. |
| `DENOMINATED_SUPPORT_EMAIL_VERIFIED` | Set to `true` after testing inbound delivery to support. |
| `NEXT_PUBLIC_SUPPORT_URL` | Use the verified `https://getdenominated.com/support` page linked from Checkout. |
| `DENOMINATED_EMAIL_FROM` | Verified customer-facing Resend sender, such as `Denominated <reports@approved-domain>`. |

These values do not replace the provider variables reported by
`getProductionReadinessChecks`. Production also needs live Clerk, Convex,
Stripe, webhook, Resend, and canonical app URL configuration.

Production readiness validates provider values, not only their presence:

- Clerk keys must be live-mode keys.
- Live billing targets are pinned to `prod:handsome-tortoise-483`, its matching
  `https://handsome-tortoise-483.convex.cloud` URL, the issuer
  `https://clerk.getdenominated.com` and `https://getdenominated.com`.
  Verify the actual deployment, issuer, rendered client configuration and
  data before switching. A different target requires a reviewed update
  to the same allowlist and tests. The free site
  currently uses a development-typed deployment. Treat it as live. Verify
  backup, migration, identity mapping, saved data counts, billing links and
  rollback before switching. Follow the [DEN-142 write freeze and delta
  check](./convex-cutover.md). Never just rename a deployment or swap URLs.
- Stripe must use a live secret key, three matching USD prices and a separate
  live webhook at `https://getdenominated.com/api/webhooks/stripe`. Configure
  all [eleven events](./stripe-checkout-plan.md#webhook-events), including
  delayed success and subscription pause/resume. Verify each destination's
  event list separately. The signing secret is specific to the destination; use a
  separate shared sync secret between the live app and the live backend.
  Complete DEN-101 in the sandbox before activating any live product or price.
  Inspect every account-level destination. A second app listening for the
  same event types receives customer data even if it rejects the event.
  Require approved isolation or explicitly authorized routing and verified
  cross-product handling before opening checkout. Do not disable another
  project's endpoint as part of this release.
- Check a new hosted Checkout session for the Denominated name, icon, colors,
  support and policy links. These overrides are session-specific. Verify the
  Portal, return link and receipt identity separately before confirming branding.
  Do not change the other project's shared support or policy fields by default.
- Confirm $2.99 monthly, $29 yearly and $89 Lifetime in USD. Configure
  `DENOMINATED_PAID_LAUNCH_AT` in UTC to the second (YYYY-MM-DDTHH:mm:ssZ)
  for the actual paid opening. Set `STRIPE_FOUNDING_PROMOTION_CODE_ID` to the
  matching live FOUNDING30 ID with expiry exactly seven days later. Do not
  reuse sandbox timestamps, credentials, coupons or price IDs. Test $59 at
  opening, $89 after expiry, and a stale quote in the sandbox.
  All new production purchases wait for the scheduled opening. During
  launch week they require a promotion ID, not the code text or coupon ID.
  Only Lifetime checkout verifies the promotion with Stripe. Verify the
  actual live offer separately; environment checks alone cannot prove it.
  Stopping sales does not stop webhook fulfillment or the Billing Portal
  on the approved target. Recheck both before and after a pause.
- Use `Denominated <reports@reports.getdenominated.com>` as the verified
  reporting sender and check all three price IDs are distinct.
- The canonical app, Convex, Clerk issuer, and support URLs must be public HTTPS
  URLs.
- The legal effective date must be a real `YYYY-MM-DD` date, and the support
  email/URL pair must pass the same validation used by `/support`.

## Commercial hosting (DEN-147)

The existing free site's shared team was on [Hobby](https://vercel.com/legal/terms)
at the preflight check. Do not activate sales there. Get owner approval for
the host, cost, spend controls and any transfer before making changes. Do
not upgrade unrelated projects. Moving off Vercel requires a separate review
of environment detection, billing, reports, authentication and webhooks.

With checkout still off, use the authenticated Vercel CLI for a read-only check:

```sh
node --import tsx scripts/verify-commercial-hosting.ts "$VERCEL_TEAM_SLUG"
```

Require exit 0. The production domain must map directly to the ready production
deployment of `denominated-mvp` on that team with an active non-trial Pro or
Enterprise plan. Confirm the actual contract and spend alerts, test domain,
auth, data bindings, webhook and rollback paths, then record the evidence on
DEN-102 before setting the verified project ID in Production only. Never set
the system project ID yourself. Recheck after deployment and before opening.

The project ID is an operator attestation, not continuous plan monitoring.
Before any owner, plan or host change, disable checkout, clear the attestation,
redeploy and verify new purchases are blocked. Recheck eligibility from scratch.
Existing webhook processing and portal access do not require this signoff.

## Release sequence

Recurring email is part of the initial paid launch. DEN-104 and DEN-109 must
be complete before release: an approved dedicated Denominated sender, an
automatic weekly delivery schedule, paid eligibility and opt-in enforcement,
opt-out handling, duplicate prevention, and recorded inbox delivery evidence.
The Convex cron now queues automatic reports each Monday at 13:00 UTC. It stays
disabled until `DENOMINATED_ENABLE_RECURRING_EMAIL=true` is set in the intended
Convex environment. Follow [recurring email activation](./recurring-email.md)
and keep the paid PR in draft until sender and real inbox delivery verification
are complete. Preserve the existing Hard Money Hustlers sender.

1. Keep `DENOMINATED_ENABLE_PAID_CHECKOUT` disabled in Production.
2. Complete DEN-99, DEN-100, DEN-101, DEN-104, DEN-109, and DEN-147 and record evidence in Linear.
3. Configure live provider credentials and the decision variables above.
4. Deploy the paid branch to Preview and rerun auth, storage, checkout, webhook,
   entitlement, Billing Portal, cancellation, and failed-payment tests.
5. Merge only after explicit paid-release approval.
6. Verify payment, cancellation and refund behavior with sandbox payment
   methods. [Stripe prohibits live-mode testing with real payment details](https://docs.stripe.com/testing).
   Never place a live test order or prearrange a purchase just to refund it.
7. After explicit opening approval, monitor the first genuine customer order.
   Match price, tax, receipt, signed webhook, persisted access and payout.
   Reconcile any legitimate, separately authorized refund against the original
   payment. Open items stay open until supported by actual evidence.

Never copy test-mode Stripe price IDs, webhook secrets, or test Clerk/Convex
credentials into Production.

Stripe Tax account activation is not sufficient by itself. Before setting the
automatic-tax decision, confirm the Denominated products' tax code, each
Price's tax behavior, required registrations, customer-location collection,
and the bookkeeping/reconciliation workflow. Current test-mode products and
Prices must not be treated as classified merely because Stripe Tax is enabled
in the Dashboard.

## Reconciliation

Monthly, the designated owner compares Stripe's itemized balance and payout
reports with the approved USD destination and actual deposits. Separate Pro
monthly and annual sales (subscription revenue) from Lifetime sales (Lifetime
software revenue). Match invoice/payment IDs to product, billed interval,
discount, tax, gross, fees, refunds, disputes and net. Account for pending
funds and timing differences instead of forcing a match. Compare signed event
receipts to account access; flag unfulfilled paid orders, duplicate renewals
and refunds with unresolved access for manual review. Refunds do not by
themselves prove that a subscription has stopped or an entitlement changed.
Keep statements and customer details out of issue comments and Git.

### Refund access review

1. The operator must approve the refund independently. In the matching
   Stripe environment, check the original charge, PaymentIntent, customer,
   Checkout Session, price and paid event. Verify the **entire** amount paid
   (after discounts, including tax) has been refunded successfully. Do not
   use a refund request, partial refund, pending status or disputed payment.
2. Compare the grant event and timestamp to the current Convex account and
   check the subscription directly in Stripe. Stop for mismatches, multiple
   grants, gifted access, unknown subscription state or ambiguous history.
   For a Pro invoice, review any cancellation separately in Stripe, wait for
   the signed subscription update and verify the paid-through date and tier.
   Never cancel a subscription or restart a renewal just because of a refund.
3. For a fully refunded Lifetime purchase only, use the authenticated Convex
   operator console on the verified deployment. Run internal
   `billing:reconcileLifetimeRefund` with `grantEventId` (the paid Checkout
   event), `customerId`, `lifetimePriceId`, `refundId` and `apply: false`.
   This is a manual attestation, not a Stripe lookup or money movement.
   Verify the proposed tier: Pro for remaining active/trial access, otherwise
   Free Account. A duplicate means the refund was already processed.
4. Once authorized, rerun with the same identifiers and `apply: true`. Verify
   the linked receipt, account tier, unchanged cancellation and saved data.
   If the result is unexpected, stop, preserve both receipts and escalate to
   the operator. Do not edit historical billing records or replay a charge.
