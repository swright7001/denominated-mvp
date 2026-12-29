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
| `DENOMINATED_STRIPE_BRANDING_CONFIRMED` | Stripe Checkout and Billing Portal show Denominated branding, support details, and accurate legal identity. |
| `STRIPE_BILLING_PORTAL_CONFIGURATION_ID` | Verified non-default Denominated `bpc_...` in the same Stripe mode. Required for live sales and portal access even while new sales are paused. |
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
- Prefer a restricted live Stripe key (`rk_live_`) for Lifetime-only sales.
  Allow Checkout Sessions and Customer Portal writes and Customers, Prices and
  Subscriptions reads. No payouts, refunds or account administration. Verify
  no active recurring customers need automatic cancellation before using
  read-only Subscriptions; the legacy renewal handler requires write access.
  The prefix check does not verify permissions. Keep live keys out of drafts.
- Stripe must use a live secret key, a matching $5 one-time USD Price and a separate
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
  Leave Studio's defaults and account-wide receipt, support, policy and webhook
  settings unchanged. Create a separate [portal configuration](https://docs.stripe.com/api/customer_portal/configurations/create)
  for Denominated in each mode. Set a Denominated headline, canonical
  `/legal/privacy` and `/legal/terms` links and `/billing` return. Enable invoice
  history, payment method updates and end-of-period cancellation. Disable plan
  changes and pauses. Verify the ID, mode, active status and policy links before
  binding the configuration ID. Test from a linked customer. Do not activate a
  public no-code portal link. Account-wide receipt fields are still shared.
  Stripe may display only its own policies in the hosted footer. Verify the
  Denominated links on the app's Billing page and the return from Stripe.
- Confirm `STRIPE_LIFETIME_PRICE_ID` is a new, one-time $5 USD Price.
  No launch discount or recurring checkouts. Verify in sandbox first.
  Set `DENOMINATED_PAID_LAUNCH_AT` in UTC (YYYY-MM-DDTHH:mm:ssZ) for the
  actual opening. Do not reuse sandbox credentials, price IDs or timestamps.
  Preserve historical Pro price mappings and use `STRIPE_LEGACY_LIFETIME_PRICE_ID`
  for any earlier $89 Price including $59 discounted sales. Reconcile outstanding
  sessions before switching. Previously tested amounts do not validate $5.
  Stopping sales does not stop webhook fulfillment or the Billing Portal
  on the approved target. Recheck both before and after a pause.
- Use `Denominated <reports@reports.getdenominated.com>` as the verified
  reporting sender and check the new Price is distinct from any historical IDs.
- The canonical app, Convex, Clerk issuer, and support URLs must be public HTTPS
  URLs.
- The legal effective date must be a real `YYYY-MM-DD` date, and the support
  email/URL pair must pass the same validation used by `/support`.

## Hosting review (DEN-147)

Before opening sales, confirm that the production host permits commercial use
and record the decision on DEN-102. Check the [hosting terms](https://vercel.com/legal/terms)
again after an ownership, host or plan change. This is a manual review, not
a checkout setting. Get owner approval for any expense or project transfer.

## Netlify release

1. Use a separate Free site with no Git integration, custom domain, live data,
   live keys or scheduled sends. Run `netlify build --context deploy-preview`
   and a draft deployment. Keep sales off for the first smoke test. Confirm
   no indexing, the calculator, account fallback, and disabled purchases.
   For sandbox QA use the site's main HTTPS netlify.app URL as
   `NEXT_PUBLIC_APP_URL`, the isolated QA Convex URL and matching deployment,
   development Clerk, sandbox Stripe prices and a separately signed endpoint.
   Set environment values in Netlify at build **and** function runtime, not
   in version control. Never reuse a disabled, expiring or live QA target.
2. The [Free plan](https://www.netlify.com/pricing/) can pause **all** team
   sites at the usage cap, including webhooks. Check credit headroom and usage
   alerts before launch. No auto recharge or paid add-ons. Pause new sales if
   headroom is insufficient. Preserve the handler for paid subscriptions;
   reconcile Stripe event deliveries and account access after any interruption.
3. Only after verifying QA and receiving cutover approval, prepare a separate
   production site. Keep Git auto-publish off. Use a production-context build
   with `DENOMINATED_ENV=production` and Netlify's primary URL exactly
   `https://getdenominated.com`. Never substitute `VERCEL_ENV`. Netlify's
   [function variables](https://docs.netlify.com/build/functions/environment-variables/)
   omit build context, so Next inlines only the non-secret build context.
   No QA secrets, no paid flag yet. Follow [data cutover](convex-cutover.md).
   Verify client and server bindings, TLS, Clerk redirects, save/reload, the
   canonical webhook and billing return before opening. Keep mail and Clerk
   DNS records intact. Record old web DNS targets and the recovery deployment.
4. Rollback before writes: keep purchases disabled, restore the previous
   web records and confirm the free site. After writes or charges, do not
   revert storage or send customers to a host without webhook support.
   Disable new purchases, redeploy, preserve the active data target, Portal
   and signed fulfillment, and reconcile pending events before resuming.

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
