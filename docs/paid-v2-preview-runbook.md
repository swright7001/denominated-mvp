# Denominated Paid V2 Preview Runbook

This runbook is the launch gate for the paid V2 branch. Keep the free
calculator live, keep paid checkout off in Production, and prove the paid flow
on the intended host's isolated Preview before merging. A passing older
Vercel Preview does not verify a new Netlify deployment.

Current branch: `codex/paid-launch-finalize`

Draft PR: https://github.com/swright7001/denominated-mvp/pull/11

## Launch Rule

Do not set `DENOMINATED_ENABLE_PAID_CHECKOUT=true` in Production until all
Preview checks in this document have passed.

It is acceptable to temporarily set `DENOMINATED_ENABLE_PAID_CHECKOUT=true` for
the paid branch's isolated test site after Clerk, Convex, Stripe prices,
and Stripe webhooks are configured for Preview.

## Required Preview Environment Variables

Use only a verified isolated paid Preview. The default Preview may share the
free site's live data (DEN-136). Check the actual Convex URL, deployment type,
Clerk issuer, Stripe mode and return URL before any write.
In Preview, accounts, saves, report delivery, billing and webhook
handling require matching dev/preview deployment and cloud URL, test Clerk
credentials for Denominated's development issuer, and the stable paid Preview
app URL. On the separate Netlify QA site use its exact HTTPS netlify.app
primary URL, not a deploy permalink. Supply the same public values at build
time and runtime. Follow [host setup](paid-production-launch-gate.md#netlify-release).
Both live databases are rejected even with a dev label. Readiness
reports incorrect values as missing. This guards configuration, not the
contents or expiration of a database. Verify its actual issuer, expiry,
and empty or test-only contents separately. Never promote a Preview build.
If QA expires or fails, restore the last verified isolated deployment only
while its backend is available. Otherwise leave QA offline until a new
isolated backend has been verified.
Use `docs/paid-v2-provider-setup-worksheet.md` to identify where each value
comes from and what shape it should have.

| Area | Environment variables |
| --- | --- |
| Clerk auth | `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, `CLERK_JWT_ISSUER_DOMAIN` |
| Convex storage | `CONVEX_DEPLOYMENT`, `NEXT_PUBLIC_CONVEX_URL` |
| Stripe checkout | `STRIPE_SECRET_KEY`, `STRIPE_PRO_MONTHLY_PRICE_ID`, `STRIPE_PRO_ANNUAL_PRICE_ID`, `STRIPE_LIFETIME_PRICE_ID` |
| Stripe portal | `STRIPE_BILLING_PORTAL_CONFIGURATION_ID` (non-default sandbox configuration) |
| Offer rehearsal | `DENOMINATED_PAID_LAUNCH_AT`, `STRIPE_FOUNDING_PROMOTION_CODE_ID` |
| Stripe webhooks | `STRIPE_WEBHOOK_SECRET`, `DENOMINATED_STRIPE_WEBHOOK_SYNC_SECRET` |
| Sandbox tax | `DENOMINATED_STRIPE_AUTOMATIC_TAX_ENABLED=true` |
| Email delivery rehearsal (not Netlify QA) | `RESEND_API_KEY`, `DENOMINATED_EMAIL_FROM` |
| Netlify QA mail isolation | `DENOMINATED_ENABLE_RECURRING_EMAIL=false`; no Resend key or sender |
| App URL | `NEXT_PUBLIC_APP_URL` |
| Feature flag | `DENOMINATED_ENABLE_PAID_CHECKOUT` |

`DENOMINATED_ENABLE_PAID_CHECKOUT` should stay unset or `false` until the
Preview deployment is ready for Stripe test-mode checkout validation.

## Preview Environment Setup

Set the variables above in the isolated deployment only. Match the
Preview sync secret to the isolated Convex environment. Never use
an implicit CLI deployment target. Redeploy with checkout off and check
`/api/readiness/paid-preview` for missing configuration. The endpoint reports
variable names, not secret values, and is disabled in Production.

On Netlify QA, require `email-isolation`, not `email`. Check that POST
`/api/email/weekly-report` returns 503 `EMAIL_NOT_CONFIGURED` and that the
separate QA Convex scheduler is off. This is not delivery evidence. Verified
production sender, inbox delivery and scheduler checks remain required for launch.
Keep draft previews private. Only the isolated site's primary netlify.app
address needs public visibility for Stripe test event delivery.

Never paste live Stripe keys into Preview. Use Stripe test-mode keys, products,
prices, and webhook secrets until the paid launch is approved.

## Provider Setup

1. Configure Clerk for the Preview URL.
2. Configure the Clerk Convex JWT template with audience/application ID
   `convex`.
3. Set `CLERK_JWT_ISSUER_DOMAIN` to the Clerk issuer used by that JWT template.
4. Configure Convex env vars, including
   `DENOMINATED_STRIPE_WEBHOOK_SYNC_SECRET` with the same value used by the QA site.
5. Create Stripe test-mode products/prices:
   - Denominated Pro monthly
   - Denominated Pro annual
   - Denominated Lifetime
6. Add the three Stripe test price IDs and the Denominated sandbox portal
   configuration ID to the Preview site. Confirm returned sessions use this
   configuration, not just a default that happens to work.
7. Create a Stripe test webhook endpoint pointed at the Preview deployment:
   `/api/webhooks/stripe`
8. Subscribe the webhook endpoint to:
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

## Local Verification Before Preview

Run the normal checks before pushing a new Preview deployment:

```bash
npm test
npm run build
npm run lint
```

Run local tests without provider credentials. Never pull shared Preview
configuration into a local test or commit `.env.local` or provider secrets.

For local billing-portal tests only, `DENOMINATED_ENABLE_LOCAL_BILLING_TESTS`
may be set to `true`. That bypass is intentionally restricted to localhost
requests and should not be set in Preview or Production.

## Preview Verification

Use a fresh test user and Stripe test card data.

1. Deploy the paid branch to the isolated QA site. Check its exact build SHA,
   client/server targets and readiness. A provider count alone is not proof.
2. Confirm `DENOMINATED_ENABLE_PAID_CHECKOUT` is still off.
3. Visit the Preview URL.
4. Sign up with Clerk.
5. Sign out and sign back in.
6. Run a calculator scenario.
7. Save the scenario.
8. Confirm `/watchlist`, `/dashboard`, and `/account` read the saved scenario
   from the signed-in account.
9. Confirm the account starts as Free Account and enforces the one-saved-scenario
   limit without blocking the free calculator.
10. Enable `DENOMINATED_ENABLE_PAID_CHECKOUT=true` only for the Preview branch.
11. Redeploy or rebuild Preview so the flag is active.
12. From signed-out `/plans`, choose a plan, test the sign-in and new-account
    links and verify return to the selected plan. Review the current amount;
    returning alone must not create a payment session. Start Pro monthly.
13. Complete checkout with a Stripe test card.
14. Confirm the Stripe webhook updates Convex billing state.
15. Confirm `/account`, `/dashboard`, `/watchlist`, and gated surfaces resolve
    Pro from persisted Convex billing state.
16. Open the authenticated billing portal from `/billing`.
17. Cancel the subscription in the portal.
18. Confirm cancellation webhook state is reflected without blocking the free
    calculator.
19. Trigger a failed-payment subscription state in Stripe test mode.
20. Confirm the app handles the billing issue without trading language or hard
    blocking the free calculator.
21. Complete Lifetime checkout with a separate test user.
22. Confirm Lifetime grants access from persisted Convex billing state.
23. Confirm Lifetime continues to win over subscription cancellation or failed
    payment changes.
24. Repeat with annual Pro. Check the correct amount, interval, tax behavior,
    billing address and return URL for each plan using new verified accounts.
25. Test delayed success and failure. An unpaid completion, standalone invoice
    or redirect cannot grant access. Replay a delivered event after a later
    downgrade and confirm the downgrade persists.
26. On a linked Pro test customer, confirm an abandoned Lifetime upgrade
    leaves renewal untouched. On settlement, verify Lifetime access and
    cancellation at period end without a refund. Verify past-due users
    recover via Billing without a second subscription. Confirm the
    [launch offer](./paid-v2-provider-setup-worksheet.md#product-denominated-lifetime)
    applies only to Lifetime and matches the quoted amount.

## Production Promotion Gate

Only merge/promote the paid PR after:

- Preview auth is verified.
- Preview Convex saved scenario storage is verified.
- Preview Stripe checkout is verified for Pro and Lifetime.
- Preview Stripe webhooks persist billing snapshots.
- Billing portal opens only for the authenticated Stripe customer.
- Cancellation and failed-payment flows are verified.
- Legal, refund, support, tax/accounting, and pricing language are approved.
- All [paid launch gates](./paid-production-launch-gate.md) have evidence.
  Keep Production checkout disabled until the separately approved activation.

Until then, Production should remain the free launch.
