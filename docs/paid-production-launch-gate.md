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
| `DENOMINATED_LEGAL_SIGNOFF` | The owner or a qualified legal professional has approved the paid Terms, Privacy, and Refund policies. |
| `DENOMINATED_OPERATOR_NAME` | Accurate legal/operator identity for the published policies. |
| `DENOMINATED_LEGAL_EFFECTIVE_DATE` | Effective date for the approved policies in `YYYY-MM-DD` format. |
| `DENOMINATED_GOVERNING_JURISDICTION` | Approved governing jurisdiction displayed in the Terms. |
| `DENOMINATED_REFUND_WINDOW_DAYS` | Approved initial-purchase refund request window from `0` through `365` days. |
| `DENOMINATED_TAX_SIGNOFF` | The owner or tax professional has recorded the Stripe Tax, registration, and bookkeeping decision. |
| `DENOMINATED_STRIPE_AUTOMATIC_TAX_ENABLED` | Explicit `true` or `false` decision for automatic tax on API-created Stripe Checkout Sessions. |
| `DENOMINATED_SUPPORT_EMAIL` | Monitored customer support email for billing, refunds, and account access. |
| `DENOMINATED_SUPPORT_EMAIL_VERIFIED` | Set to `true` after testing inbound delivery to support. |
| `NEXT_PUBLIC_SUPPORT_URL` | Published customer support URL configured in both the app and Stripe. |
| `DENOMINATED_EMAIL_FROM` | Verified customer-facing Resend sender, such as `Denominated <reports@approved-domain>`. |

These values do not replace the provider variables reported by
`getProductionReadinessChecks`. Production also needs live Clerk, Convex,
Stripe, webhook, Resend, and canonical app URL configuration.

Production readiness validates provider values, not only their presence:

- Clerk keys must be live-mode keys.
- Convex must use a `prod:` deployment and public HTTPS URLs. The free site
  currently uses a development-typed deployment. Treat it as live. Verify
  backup, migration, identity mapping, saved data counts, billing links and
  rollback before switching. Never just rename a deployment or swap URLs.
- Stripe must use a live secret key, three matching USD prices and a separate
  live webhook at `https://getdenominated.com/api/webhooks/stripe`. Configure
  all [nine events](./stripe-checkout-plan.md#webhook-events), including
  delayed success. The signing secret is specific to the destination; use a
  separate shared sync secret between the live app and the live backend.
  Complete DEN-101 in the sandbox before activating any live product or price.
- Confirm $2.99 monthly, $29 yearly and $89 Lifetime in USD. Configure
  `DENOMINATED_PAID_LAUNCH_AT` in UTC to the second (YYYY-MM-DDTHH:mm:ssZ)
  for the actual paid opening. Set `STRIPE_FOUNDING_PROMOTION_CODE_ID` to the
  matching live FOUNDING30 ID with expiry exactly seven days later. Do not
  reuse sandbox timestamps, credentials, coupons or price IDs. Test $59 at
  opening, $89 after expiry, and a stale quote. Supersede the old $7 test
  instructions; obtain action-time approval for the actual total and refund.
- The canonical app, Convex, Clerk issuer, and support URLs must be public HTTPS
  URLs.
- The legal effective date must be a real `YYYY-MM-DD` date, and the support
  email/URL pair must pass the same validation used by `/support`.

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
2. Complete DEN-99, DEN-100, DEN-101, DEN-104, and DEN-109 and record evidence in Linear.
3. Configure live provider credentials and the decision variables above.
4. Deploy the paid branch to Preview and rerun auth, storage, checkout, webhook,
   entitlement, Billing Portal, cancellation, and failed-payment tests.
5. Merge only after explicit paid-release approval.
6. Enable Production checkout and run one controlled live transaction followed
   by refund/reconciliation verification.

Never copy test-mode Stripe price IDs, webhook secrets, or test Clerk/Convex
credentials into Production.

Stripe Tax account activation is not sufficient by itself. Before setting the
automatic-tax decision, confirm the Denominated products' tax code, each
Price's tax behavior, required registrations, customer-location collection,
and the bookkeeping/reconciliation workflow. Current test-mode products and
Prices must not be treated as classified merely because Stripe Tax is enabled
in the Dashboard.
