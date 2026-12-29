import test from "node:test";
import assert from "node:assert/strict";
import type Stripe from "stripe";
import { stripeKeyMatchesEnvironment } from "../src/lib/stripe";
import {
  checkoutAuthPath,
  checkoutSelection,
  getCheckoutPlan,
  getCheckoutAccountConflict,
  getCheckoutCustomer,
  getCheckoutPriceId,
  getMissingAuthenticatedCheckoutEnvVars,
  getMissingCheckoutEnvVars,
  getStripeAutomaticTaxConfig,
  getStripeTaxCheckoutConfig,
  isPaidCheckoutEnabled,
  matchesCheckoutPrice,
  verifiedCheckoutEmail,
  parseCheckoutPlanId,
  paidCheckoutEnabledEnvVar,
  stripeAutomaticTaxEnabledEnvVar,
} from "../src/lib/checkout";

test("sign-in and signup carry the original plan and quote without initiating payment", () => {
  for (const [id, amount] of [["lifetime", 500], ["lifetime", 5900], ["lifetime", 8900]] as const) {
    for (const action of ["sign-in", "sign-up"] as const) {
      const auth = new URL(checkoutAuthPath(action, id, amount), "https://getdenominated.com");
      assert.equal(auth.pathname, "/" + action);
      const target = new URL(auth.searchParams.get("redirect_url")!, auth);
      assert.equal(target.origin, auth.origin);
      assert.equal(target.pathname, "/plans");
      assert.equal(target.hash, "#checkout-" + id);
      assert.deepEqual(checkoutSelection(target.searchParams.get("plan"), target.searchParams.get("quote")), { id, amount });
    }
  }
});

test("untrusted redirects, duplicate values and made-up discounts cannot select a checkout", () => {
  for (const input of [
    ["proMonthly", "299"], ["proAnnual", "2900"], ["//example.com", "299"], ["proAnnual", "299"], ["lifetime", "1"],
    ["proMonthly", ["299"]], [["proMonthly"], "299"], ["lifetime", "5900&redirect_url=//other.test"],
  ]) {
    assert.equal(checkoutSelection(input[0], input[1]), null);
  }
});

test("parseCheckoutPlanId accepts known checkout plans only", () => {
  assert.equal(parseCheckoutPlanId("proMonthly"), "proMonthly");
  assert.equal(parseCheckoutPlanId("proAnnual"), "proAnnual");
  assert.equal(parseCheckoutPlanId("lifetime"), "lifetime");
  assert.equal(parseCheckoutPlanId("enterprise"), null);
  assert.equal(parseCheckoutPlanId(null), null);
});

test("checkout plans map to Stripe modes and entitlement tiers", () => {
  assert.equal(getCheckoutPlan("proMonthly").mode, "subscription");
  assert.equal(getCheckoutPlan("proAnnual").mode, "subscription");
  assert.equal(getCheckoutPlan("lifetime").mode, "payment");
  assert.equal(getCheckoutPlan("lifetime").tier, "lifetime");
});

test("only new Lifetime buyers need explicit Stripe customer creation", () => {
  const email = "test@example.com";
  const lifetime = getCheckoutPlan("lifetime");
  assert.deepEqual(getCheckoutCustomer(lifetime, email), {
    customer_email: email,
    customer_creation: "always",
  });
  for (const id of ["proMonthly", "proAnnual", "lifetime"] as const) {
    const plan = getCheckoutPlan(id);
    assert.deepEqual(getCheckoutCustomer(plan, email, "cus_existing"), {
      customer: "cus_existing",
    });
    if (id !== "lifetime") {
      assert.deepEqual(getCheckoutCustomer(plan, email), { customer_email: email });
    }
  }
});

test("checkout env helpers resolve configured and missing values", () => {
  const plan = getCheckoutPlan("proMonthly");
  const env = {
    STRIPE_SECRET_KEY: "sk_test_123",
    STRIPE_PRO_MONTHLY_PRICE_ID: "price_monthly",
  };

  assert.equal(getCheckoutPriceId(plan, env), "price_monthly");
  assert.deepEqual(getMissingCheckoutEnvVars(plan, env), []);
  assert.deepEqual(getMissingCheckoutEnvVars(plan, {}), [
    "STRIPE_SECRET_KEY",
    "STRIPE_PRO_MONTHLY_PRICE_ID",
  ]);
});

test("authenticated checkout env helper requires auth, storage, and Stripe", () => {
  const plan = getCheckoutPlan("proAnnual");

  assert.deepEqual(getMissingAuthenticatedCheckoutEnvVars(plan, {}), [
    "CLERK_SECRET_KEY",
    "CLERK_JWT_ISSUER_DOMAIN",
    "NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY",
    "NEXT_PUBLIC_CONVEX_URL",
    "STRIPE_SECRET_KEY",
    "STRIPE_PRO_ANNUAL_PRICE_ID",
  ]);
  assert.deepEqual(
    getMissingAuthenticatedCheckoutEnvVars(plan, {
      CLERK_SECRET_KEY: "sk_test_clerk",
      CLERK_JWT_ISSUER_DOMAIN: "https://clerk.test",
      NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_test_clerk",
      NEXT_PUBLIC_CONVEX_URL: "https://convex.test",
      STRIPE_SECRET_KEY: "sk_test_stripe",
      STRIPE_PRO_ANNUAL_PRICE_ID: "price_annual",
    }),
    [],
  );
});

test("paid checkout requires an explicit launch flag", () => {
  assert.equal(isPaidCheckoutEnabled({}), false);
  assert.equal(
    isPaidCheckoutEnabled({
      [paidCheckoutEnabledEnvVar]: "true",
    }),
    true,
  );
  assert.equal(
    isPaidCheckoutEnabled({
      [paidCheckoutEnabledEnvVar]: "false",
    }),
    false,
  );
});

test("Stripe automatic tax accepts only an explicit boolean decision", () => {
  assert.deepEqual(
    getStripeAutomaticTaxConfig({
      [stripeAutomaticTaxEnabledEnvVar]: "true",
    }),
    { enabled: true },
  );
  assert.deepEqual(
    getStripeAutomaticTaxConfig({
      [stripeAutomaticTaxEnabledEnvVar]: " FALSE ",
    }),
    { enabled: false },
  );
  assert.equal(getStripeAutomaticTaxConfig({}), null);
  assert.equal(
    getStripeAutomaticTaxConfig({
      [stripeAutomaticTaxEnabledEnvVar]: "yes",
    }),
    null,
  );
});

test("automatic tax collects and persists the customer billing location", () => {
  const taxEnabled = {
    [stripeAutomaticTaxEnabledEnvVar]: "true",
  };

  assert.deepEqual(
    getStripeTaxCheckoutConfig("cus_existing", taxEnabled),
    {
      automatic_tax: { enabled: true },
      billing_address_collection: "required",
      customer_update: { address: "auto" },
    },
  );
  assert.deepEqual(
    getStripeTaxCheckoutConfig(undefined, taxEnabled),
    {
      automatic_tax: { enabled: true },
      billing_address_collection: "required",
    },
  );
  assert.deepEqual(
    getStripeTaxCheckoutConfig(undefined, {
      [stripeAutomaticTaxEnabledEnvVar]: "false",
    }),
    { automatic_tax: { enabled: false } },
  );
  assert.deepEqual(
    getStripeTaxCheckoutConfig(undefined, {}),
    {},
  );
});

test("only a verified, valid primary email can start checkout", () => {
  const emailAddress = " Test@Example.com ";
  assert.equal(verifiedCheckoutEmail(null), null);
  assert.equal(verifiedCheckoutEmail({ emailAddress, verification: null }), null);
  assert.equal(verifiedCheckoutEmail({ emailAddress, verification: { status: "unverified" } }), null);
  assert.equal(verifiedCheckoutEmail({ emailAddress: "bad", verification: { status: "verified" } }), null);
  assert.equal(verifiedCheckoutEmail({ emailAddress, verification: { status: "verified" } }), "test@example.com");
});

test("Stripe live and test keys cannot be interchanged", () => {
  for (const VERCEL_ENV of ["production", "preview", undefined]) {
    assert.equal(stripeKeyMatchesEnvironment({ VERCEL_ENV, STRIPE_SECRET_KEY: "sk_live_fixture" }), VERCEL_ENV === "production");
    assert.equal(stripeKeyMatchesEnvironment({ VERCEL_ENV, STRIPE_SECRET_KEY: "sk_test_fixture" }), VERCEL_ENV !== "production");
  }
});

test("only active, correctly priced single-unit plans in the right environment can be sold", () => {
  for (const [id, amount, interval] of [
    ["proMonthly", 299, "month"], ["proAnnual", 2900, "year"], ["lifetime", 500, null],
  ] as const) {
    const plan = getCheckoutPlan(id);
    const env = { [plan.priceEnvVar]: "price_expected" };
    const price = {
      id: "price_expected", active: true, currency: "usd", unit_amount: amount,
      billing_scheme: "per_unit", livemode: false, type: interval ? "recurring" : "one_time",
      recurring: interval && { interval, interval_count: 1, usage_type: "licensed" },
    } as Stripe.Price;
    assert.ok(matchesCheckoutPrice(plan, price, env));
    for (const change of [
      { active: false }, { currency: "eur" }, { id: "other" }, { unit_amount: 100 },
      { livemode: true }, { recurring: { ...price.recurring, interval_count: 2 } },
    ]) {
      assert.equal(matchesCheckoutPrice(plan, { ...price, ...change } as Stripe.Price, env), false);
    }
  }
});

test("active Pro accounts cannot start duplicate subscriptions", () => {
  assert.deepEqual(
    getCheckoutAccountConflict(getCheckoutPlan("proMonthly"), {
      planTier: "pro",
      subscriptionStatus: "active",
    }),
    {
      code: "ACTIVE_SUBSCRIPTION_EXISTS",
      error:
        "This account already has an active Pro subscription. Manage it from billing instead of starting another subscription.",
    },
  );
  assert.equal(
    getCheckoutAccountConflict(getCheckoutPlan("lifetime"), {
      planTier: "pro",
      subscriptionStatus: "active",
    }),
    null,
  );
});

test("unsettled subscriptions recover via billing, not a second purchase", () => {
  for (const subscriptionStatus of ["past_due", "unpaid", "paused", "incomplete", "unknown"] as const) {
    for (const id of ["proAnnual", "proMonthly", "lifetime"] as const) {
      assert.equal(getCheckoutAccountConflict(getCheckoutPlan(id), {
        planTier: "freeAccount", subscriptionStatus,
      })?.code, "SUBSCRIPTION_NEEDS_ATTENTION");
    }
  }
  assert.equal(getCheckoutAccountConflict(getCheckoutPlan("proAnnual"), {
    planTier: "freeAccount", subscriptionStatus: "canceled",
  }), null);
});

test("Lifetime accounts cannot purchase another paid plan", () => {
  assert.equal(
    getCheckoutAccountConflict(getCheckoutPlan("proAnnual"), {
      planTier: "lifetime",
    })?.code,
    "LIFETIME_ACCESS_EXISTS",
  );
  assert.equal(
    getCheckoutAccountConflict(getCheckoutPlan("lifetime"), {
      planTier: "lifetime",
    })?.code,
    "LIFETIME_ACCESS_EXISTS",
  );
});
