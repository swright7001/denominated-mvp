import test from "node:test";
import assert from "node:assert/strict";
import { checkoutMetadata, checkoutPlans, matchCheckoutSession } from "../src/lib/checkout";
import {
  getBillingStatusNotice,
  getMissingBillingPortalAuthEnvVars,
  getMissingBillingPersistenceEnvVars,
  getMissingBillingEnvVars,
  isBillingPortalLocalTestEnabled,
  isBillingPortalLocalTestRequest,
  mapStripeEventToBillingSnapshot,
  mapStripeEventToBillingResult,
  resolveBillingPlanTier,
  resolveStripeBillingSnapshot,
} from "../src/lib/billing";

test("resolveBillingPlanTier gives lifetime precedence", () => {
  assert.equal(
    resolveBillingPlanTier({
      planTier: "pro",
      subscriptionStatus: "canceled",
      lifetimePurchasedAt: "2026-06-18T00:00:00.000Z",
    }),
    "lifetime",
  );
});

test("resolveBillingPlanTier maps active subscriptions to pro", () => {
  assert.equal(resolveBillingPlanTier({ subscriptionStatus: "active" }), "pro");
  assert.equal(resolveBillingPlanTier({ subscriptionStatus: "trialing" }), "pro");
  assert.equal(resolveBillingPlanTier({ subscriptionStatus: "canceled" }), "freeAccount");
});

test("billing status notice explains failed payment without blocking free tools", () => {
  assert.deepEqual(
    getBillingStatusNotice({
      planTier: "freeAccount",
      subscriptionStatus: "past_due",
    }),
    {
      title: "Payment needs attention",
      body: "Your latest Pro payment did not go through, so this account is using Free Account access for now. The calculator, examples, Learn, and sharing remain available while you update billing.",
    },
  );
});

test("billing status notice stays hidden for healthy and Lifetime access", () => {
  assert.equal(
    getBillingStatusNotice({
      planTier: "pro",
      subscriptionStatus: "active",
    }),
    null,
  );
  assert.equal(
    getBillingStatusNotice({
      planTier: "lifetime",
      subscriptionStatus: "past_due",
    }),
    null,
  );
});

test("billing env helper requires Stripe secret and webhook secret", () => {
  assert.deepEqual(getMissingBillingEnvVars({}), [
    "STRIPE_SECRET_KEY",
    "STRIPE_WEBHOOK_SECRET",
  ]);
  assert.deepEqual(
    getMissingBillingEnvVars({
      STRIPE_SECRET_KEY: "sk_test_123",
      STRIPE_WEBHOOK_SECRET: "whsec_123",
    }),
    [],
  );
});

const prices = {
  STRIPE_PRO_MONTHLY_PRICE_ID: "price_test",
  STRIPE_PRO_ANNUAL_PRICE_ID: "price_year",
  STRIPE_LIFETIME_PRICE_ID: "price_lifetime",
};

test("billing persistence requires Convex, the price allowlist and sync secret", () => {
  assert.deepEqual(
    getMissingBillingPersistenceEnvVars({
      STRIPE_SECRET_KEY: "sk_test_123",
      STRIPE_WEBHOOK_SECRET: "whsec_123",
    }),
    ["NEXT_PUBLIC_CONVEX_URL", "DENOMINATED_STRIPE_WEBHOOK_SYNC_SECRET", "STRIPE_LIFETIME_PRICE_ID"],
  );
  assert.deepEqual(
    getMissingBillingPersistenceEnvVars({
      STRIPE_SECRET_KEY: "sk_test_123",
      STRIPE_WEBHOOK_SECRET: "whsec_123",
      NEXT_PUBLIC_CONVEX_URL: "https://convex.test",
      DENOMINATED_STRIPE_WEBHOOK_SYNC_SECRET: "sync_123",
      ...prices,
    }),
    [],
  );
});

test("billing portal local test mode is explicit", () => {
  assert.equal(isBillingPortalLocalTestEnabled({}), false);
  assert.equal(
    isBillingPortalLocalTestEnabled({
      DENOMINATED_ENABLE_LOCAL_BILLING_TESTS: "true",
    }),
    true,
  );
});

test("billing portal local test mode only works for localhost requests", () => {
  const env = { DENOMINATED_ENABLE_LOCAL_BILLING_TESTS: "true" };

  assert.equal(
    isBillingPortalLocalTestRequest({
      requestUrl: "http://localhost:3000/api/billing/portal",
      env,
    }),
    true,
  );
  assert.equal(
    isBillingPortalLocalTestRequest({
      requestUrl: "http://127.0.0.1:3000/api/billing/portal",
      env,
    }),
    true,
  );
  assert.equal(
    isBillingPortalLocalTestRequest({
      requestUrl: "https://denominated-preview.vercel.app/api/billing/portal",
      env,
    }),
    false,
  );
  assert.equal(
    isBillingPortalLocalTestRequest({
      requestUrl: "not a url",
      env,
    }),
    false,
  );
});

test("billing portal auth env helper requires Clerk, Convex, and Stripe", () => {
  assert.deepEqual(getMissingBillingPortalAuthEnvVars({}), [
    "CLERK_SECRET_KEY",
    "CLERK_JWT_ISSUER_DOMAIN",
    "NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY",
    "NEXT_PUBLIC_CONVEX_URL",
    "STRIPE_SECRET_KEY",
  ]);
  assert.deepEqual(
    getMissingBillingPortalAuthEnvVars({
      CLERK_SECRET_KEY: "sk_test_clerk",
      CLERK_JWT_ISSUER_DOMAIN: "https://clerk.test",
      NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_test_clerk",
      NEXT_PUBLIC_CONVEX_URL: "https://convex.test",
      STRIPE_SECRET_KEY: "sk_test_stripe",
    }),
    [],
  );
});

test("Stripe checkout session events map to entitlement actions", () => {
  const result = mapStripeEventToBillingResult({
    type: "checkout.session.completed",
    data: {
      object: {
        customer: "cus_123",
        mode: "payment",
        payment_status: "paid",
        metadata: {
          entitlement_tier: "lifetime",
        },
      },
    },
  } as never);

  assert.equal(result.action, "grant-lifetime");
  assert.equal(result.planTier, "lifetime");
  assert.equal(result.stripeCustomerId, "cus_123");
});

test("Stripe checkout session maps to a durable lifetime billing snapshot", () => {
  const snapshot = mapStripeEventToBillingSnapshot(
    {
      id: "evt_123",
      type: "checkout.session.completed",
      created: 1790000000,
      data: {
        object: {
          customer: "cus_123",
          customer_email: "USER@Example.COM",
          mode: "payment",
          payment_status: "paid",
          metadata: {
            entitlement_tier: "lifetime",
            convex_account_id: "account_123",
            stripe_price_id: "price_lifetime",
          },
        },
      },
    } as never,
    new Date("2026-06-27T12:00:00.000Z"),
  );

  assert.deepEqual(snapshot, {
    stripeEventId: "evt_123",
    stripeEventType: "checkout.session.completed",
    lastWebhookAction: "grant-lifetime",
    billingUpdatedAt: "2026-06-27T12:00:00.000Z",
    planTier: "lifetime",
    convexAccountId: "account_123",
    email: "user@example.com",
    stripeCustomerId: "cus_123",
    stripePriceId: "price_lifetime",
    lifetimePurchasedAt: "2026-09-21T14:13:20.000Z",
  });
});

function stripeFixture(status = "active", priceId = "price_test", customer = "cus_test") {
  return {
    subscription: async (id: string) => {
      assert.equal(id, "sub_test");
      return {
        id, customer, status, cancel_at_period_end: false,
        items: { data: [{ price: { id: priceId }, quantity: 1, current_period_end: 1791000000 }] },
      } as never;
    },
    lifetimePrice: async (id: string) => {
      assert.equal(id, "cs_once");
      return priceId;
    },
  };
}

test("shared Stripe metadata is scoped to the plan and does not duplicate identity fields", () => {
  for (const plan of Object.values(checkoutPlans)) {
    const priceId = prices[plan.priceEnvVar as keyof typeof prices];
    const metadata = checkoutMetadata(plan, "owner", "reservation", priceId, plan.amountCents);
    const session = { mode: plan.mode, metadata, client_reference_id: null };
    assert.equal(matchCheckoutSession(session, prices), plan);
    for (const key of ["account_email", "clerk_user_id", "leadId"]) {
      assert.equal(key in metadata, false);
    }
    assert.equal(matchCheckoutSession({ ...session, client_reference_id: "owner" }, prices), null);
    const invalid: Record<string, string>[] = [
      { denominated_checkout: "unknown" }, { denominated_plan: "other" },
      { stripe_price_id: "foreign" }, { reservation_id: "" }, { convex_account_id: "" },
    ];
    for (const change of invalid) {
      assert.equal(matchCheckoutSession({ ...session, metadata: { ...metadata, ...change } }, prices), null);
    }
  }
});

test("late checkout uses current subscription state and retains the owner's account", async () => {
  const event = {
    type: "checkout.session.completed",
    id: "evt_checkout",
    data: { object: {
      mode: "subscription", payment_status: "paid", client_reference_id: "owner",
      currency: "usd", amount_subtotal: 299, total_details: { amount_discount: 0 },
      subscription: "sub_test", customer: "cus_test",
      metadata: {
        denominated_plan: "pro", entitlement_tier: "pro", convex_account_id: "owner",
        checkout_plan_id: "proMonthly", stripe_price_id: "price_test",
        reservation_id: "r1", expected_amount: "299",
      },
    } },
  } as never;
  for (const status of ["active", "canceled", "past_due"]) {
    const snapshot = await resolveStripeBillingSnapshot(event, stripeFixture(status), prices);
    assert.equal(snapshot?.convexAccountId, "owner");
    assert.equal(snapshot?.subscriptionStatus, status);
    assert.equal(snapshot?.currentPeriodEnd, "2026-10-03T04:00:00.000Z");
    assert.equal(snapshot?.planTier, status === "active" ? "pro" : "freeAccount");
  }
  await assert.rejects(resolveStripeBillingSnapshot(event, stripeFixture("active", "price_test", "other"), prices), /does not match/);
  await assert.rejects(resolveStripeBillingSnapshot(event, {
    ...stripeFixture(),
    subscription: async () => { throw new Error("retryable error"); },
  }, prices), /retryable error/);
  assert.equal(await resolveStripeBillingSnapshot(event, stripeFixture("active", "price_year"), prices), null);
});

test("only a paid matching Lifetime checkout or delayed success grants access", async () => {
  const event = (type: string, overrides = {}) => ({
    type,
    data: { object: {
      id: "cs_once", customer: "cus_once", mode: "payment", payment_status: "paid",
      currency: "usd", amount_subtotal: 500, total_details: { amount_discount: 0 },
      client_reference_id: null,
      metadata: checkoutMetadata(checkoutPlans.lifetime, "owner", "r2", "price_lifetime", 500),
      ...overrides,
    } },
  } as never);
  const stripe = stripeFixture("active", "price_lifetime");
  for (const type of ["checkout.session.completed", "checkout.session.async_payment_succeeded"]) {
    const snapshot = await resolveStripeBillingSnapshot(event(type), stripe, prices);
    assert.equal(snapshot?.stripeCustomerId, "cus_once");
    assert.equal(snapshot?.planTier, "lifetime");
    for (const change of [
      { payment_status: "unpaid" }, { payment_status: "no_payment_required" },
      { mode: "subscription" }, { client_reference_id: "other" }, { metadata: {} },
    ]) {
      assert.equal(await resolveStripeBillingSnapshot(event(type, change), stripe, prices), null);
    }
    await assert.rejects(resolveStripeBillingSnapshot(event(type), stripeFixture(), prices), /line item mismatch/);
    await assert.rejects(resolveStripeBillingSnapshot(event(type, {
      total_details: { amount_discount: 100 },
    }), stripe, prices), /amount mismatch/);
    const previous = event(type, {
      amount_subtotal: 8900, total_details: { amount_discount: 3000 },
      metadata: checkoutMetadata(checkoutPlans.lifetime, "owner", "r2", "price_previous", 5900),
    });
    assert.equal(await resolveStripeBillingSnapshot(previous, stripe, prices), null);
    assert.equal((await resolveStripeBillingSnapshot(previous, stripeFixture("active", "price_previous"), {
      ...prices, STRIPE_LEGACY_LIFETIME_PRICE_ID: "price_previous",
    }))?.planTier, "lifetime");
    assert.equal(await resolveStripeBillingSnapshot(event(type), stripe, {}), null);
  }
  assert.equal(await resolveStripeBillingSnapshot(event("checkout.session.async_payment_failed"), stripe, prices), null);
});

test("late invoices cannot reactivate canceled plans or grant access for other products", async () => {
  const event = (subscription?: string) => ({
    type: "invoice.payment_succeeded",
    data: { object: { customer: "cus_test", parent: { subscription_details: { subscription } } } },
  } as never);
  assert.equal(await resolveStripeBillingSnapshot(event(), stripeFixture(), prices), null);
  assert.equal(await resolveStripeBillingSnapshot(event("sub_test"), stripeFixture("active", "price_other"), prices), null);
  const snapshot = await resolveStripeBillingSnapshot(event("sub_test"), stripeFixture("canceled"), prices);
  assert.equal(snapshot?.planTier, "freeAccount");
  assert.equal(snapshot?.subscriptionStatus, "canceled");
});

test("portal pauses and resumes use the current linked subscription, not the event order", async () => {
  const event = (type: string, status: string) => ({
    type, id: "evt_portal",
    data: { object: {
      id: "sub_test", customer: "cus_test", status,
      items: { data: [{ price: { id: "price_test" }, quantity: 1 }] },
    } },
  } as never);
  for (const [type, reported, current] of [
    ["customer.subscription.paused", "paused", "paused"],
    ["customer.subscription.resumed", "active", "active"],
    ["customer.subscription.paused", "paused", "active"],
    ["customer.subscription.resumed", "active", "paused"],
    ["customer.subscription.resumed", "active", "canceled"],
    ["customer.subscription.updated", "active", "paused"],
  ]) {
    const snapshot = await resolveStripeBillingSnapshot(event(type, reported), stripeFixture(current), prices);
    assert.equal(snapshot?.lastWebhookAction, "sync-subscription");
    assert.equal(snapshot?.subscriptionStatus, current);
    assert.equal(snapshot?.planTier, current === "active" ? "pro" : "freeAccount");
    assert.equal(resolveBillingPlanTier({ ...snapshot, lifetimePurchasedAt: "2026-12-10" }), "lifetime");
    assert.equal(await resolveStripeBillingSnapshot(event(type, reported),
      stripeFixture(current, "price_other"), prices), null);
  }
  const scheduled = event("subscription_schedule.created", "active");
  assert.equal(await resolveStripeBillingSnapshot(scheduled, stripeFixture(), prices), null);
});

test("Stripe subscription updates map status and period fields", () => {
  const snapshot = mapStripeEventToBillingSnapshot(
    {
      id: "evt_sub",
      type: "customer.subscription.updated",
      created: 1790000000,
      data: {
        object: {
          id: "sub_123",
          customer: "cus_123",
          status: "active",
          current_period_end: 1791000000,
          cancel_at_period_end: true,
          items: {
            data: [
              {
                price: {
                  id: "price_monthly",
                },
              },
            ],
          },
        },
      },
    } as never,
    new Date("2026-06-27T12:00:00.000Z"),
  );

  assert.equal(snapshot?.planTier, "pro");
  assert.equal(snapshot?.stripeCustomerId, "cus_123");
  assert.equal(snapshot?.stripeSubscriptionId, "sub_123");
  assert.equal(snapshot?.stripePriceId, "price_monthly");
  assert.equal(snapshot?.subscriptionStatus, "active");
  assert.equal(snapshot?.currentPeriodEnd, "2026-10-03T04:00:00.000Z");
  assert.equal(snapshot?.cancelAtPeriodEnd, true);
});

test("portal cancellation by timestamp preserves Pro and clears on reactivation", async () => {
  const end = 1828630746;
  const event = {
    type: "customer.subscription.updated",
    data: { object: {
      id: "sub_test", customer: "cus_test", status: "active",
      cancel_at: end, cancel_at_period_end: false,
      items: { data: [{ price: { id: "price_test" }, quantity: 1, current_period_end: end }] },
    } },
  };
  for (const cancel_at of [end, null, end + 86400]) {
    const snapshot = await resolveStripeBillingSnapshot(event as never, {
      ...stripeFixture(),
      subscription: async () => ({ ...event.data.object, cancel_at }) as never,
    }, prices);
    assert.equal(snapshot?.planTier, "pro");
    assert.equal(snapshot?.cancelAtPeriodEnd, cancel_at === end);
  }
});

test("failed invoice maps to a past-due Free Account snapshot", () => {
  const snapshot = mapStripeEventToBillingSnapshot(
    {
      id: "evt_failed_invoice",
      type: "invoice.payment_failed",
      created: 1790000000,
      data: {
        object: {
          customer: "cus_failed",
          customer_email: "USER@Example.COM",
          parent: {
            subscription_details: {
              subscription: "sub_failed",
            },
          },
        },
      },
    } as never,
    new Date("2026-06-27T12:00:00.000Z"),
  );

  assert.equal(snapshot?.planTier, "freeAccount");
  assert.equal(snapshot?.subscriptionStatus, "past_due");
  assert.equal(snapshot?.stripeCustomerId, "cus_failed");
  assert.equal(snapshot?.stripeSubscriptionId, "sub_failed");
  assert.equal(snapshot?.email, "user@example.com");
  assert.equal(snapshot?.lastWebhookAction, "mark-payment-issue");
});
