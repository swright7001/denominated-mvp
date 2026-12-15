import test from "node:test";
import assert from "node:assert/strict";
import type Stripe from "stripe";
import { checkoutPlans, formatPlanPrice, lifetimeOffer } from "../src/lib/checkout";
import { verifiedFoundingDiscount } from "../src/lib/stripe-offer";
import { needsRenewalReview, stopLifetimeRenewal } from "../src/lib/stripe-renewal";
import { POST } from "../src/app/api/checkout/stripe/route";

const launch = "2026-12-12T16:00:00Z";
const start = Date.parse(launch);
const end = start + 7 * 86_400_000;
const env = { DENOMINATED_PAID_LAUNCH_AT: launch, DENOMINATED_ENABLE_PAID_CHECKOUT: "true" };

test("one seven-day launch window, no clock from build time or missing configuration", () => {
  assert.deepEqual(Object.values(checkoutPlans).map(p => formatPlanPrice(p.amountCents)), ["$2.99", "$29", "$89"]);
  for (const date of ["", "2026-02-30T00:00:00Z", "2026-12-12", "nonsense"]) {
    assert.equal(lifetimeOffer({ ...env, DENOMINATED_PAID_LAUNCH_AT: date }, start).available, false);
  }
  assert.equal(lifetimeOffer({ ...env, DENOMINATED_ENABLE_PAID_CHECKOUT: "false" }, start).available, false);
  assert.equal(lifetimeOffer(env, start - 1).available, false);
  for (const now of [start, end - 1]) {
    assert.deepEqual(lifetimeOffer(env, now), { available: true, amount: 5900, ends: end });
  }
  assert.deepEqual(lifetimeOffer(env, end), { available: true, amount: 8900, ends: null });
});

test("a stale $59 quote never opens a full-price checkout", async () => {
  const previous = process.env;
  try {
    process.env = { ...previous, ...env, VERCEL_ENV: "preview", DENOMINATED_PAID_LAUNCH_AT: "2020-01-01T00:00:00Z" };
    const response = await POST(new Request("https://qa.example.test/api/checkout/stripe", {
      method: "POST", body: JSON.stringify({ planId: "lifetime", expectedAmount: 5900 }),
    }));
    assert.equal(response.status, 409);
    assert.equal((await response.json()).code, "REFRESH_PRICE");
  } finally {
    process.env = previous;
  }
});

test("only the specified one-time Lifetime coupon is applied to the matching product", async () => {
  const promo = {
    id: "promo_test", active: true, code: "FOUNDING30", livemode: false,
    expires_at: end / 1000, promotion: { coupon: "co_test" }, restrictions: {},
  };
  const coupon = {
    valid: true, duration: "once", livemode: false, currency: "usd",
    amount_off: 3000, applies_to: { products: ["prod_lifetime"] },
  };
  const price = {
    unit_amount: 8900, type: "one_time", currency: "usd", livemode: false, product: "prod_lifetime",
  } as Stripe.Price;
  const check = (p = {}, c = {}, target = price) => verifiedFoundingDiscount({
    promotionCodes: { retrieve: async () => ({ ...promo, ...p }) },
    coupons: { retrieve: async () => ({ ...coupon, ...c }) },
  } as unknown as Stripe, target, end, "promo_test");
  assert.deepEqual(await check(), { promotion_code: "promo_test" });
  for (const change of [{ active: false }, { expires_at: null }, { code: "OTHER" }, { customer: "other" }, { livemode: true }]) {
    assert.equal(await check(change), null);
  }
  for (const change of [{ amount_off: 2000 }, { valid: false }, { currency: "eur" }, { applies_to: null },
    { applies_to: { products: ["prod_lifetime", "prod_pro"] } }]) {
    assert.equal(await check({}, change), null);
  }
  assert.equal(await check({}, {}, { ...price, type: "recurring" }), null);
});

test("an upcoming Portal pause blocks Lifetime even while Pro is still active", () => {
  const current = { status: "active", schedule: null, pause_collection: null, pending_update: null } as const;
  assert.equal(needsRenewalReview(current), false);
  assert.equal(needsRenewalReview({ ...current, schedule: "sub_sched_test" }), true);
  assert.equal(needsRenewalReview({ ...current, status: "paused" }), true);
});

test("Lifetime stops only the linked Pro renewal, without prorations and with safe retries", async () => {
  const subscription = {
    id: "sub_test", customer: "cus_test", status: "active", livemode: false,
    items: { data: [{ quantity: 1, price: { id: "price_month" } }] },
  };
  const linked = { subscriptionId: "sub_test", customerId: "cus_test" };
  const keys: string[] = [];
  const stop = (overrides = {}) => stopLifetimeRenewal({
    retrieve: async () => ({ ...subscription, ...overrides }),
    update: async (id: string, params: unknown, options: { idempotencyKey: string }) => {
      assert.equal(id, "sub_test");
      assert.deepEqual(params, { cancel_at_period_end: true, proration_behavior: "none" });
      keys.push(options.idempotencyKey);
      return { id, cancel_at_period_end: true };
    },
  } as unknown as Stripe["subscriptions"], linked, "evt_test", { STRIPE_PRO_MONTHLY_PRICE_ID: "price_month" });
  await stop();
  await stop();
  await stop({ cancel_at_period_end: true });
  await stop({
    cancel_at_period_end: false, cancel_at: 1828630746,
    items: { data: [{ ...subscription.items.data[0], current_period_end: 1828630746 }] },
  });
  await stop({ status: "canceled" });
  for (const conflict of [
    { schedule: "sub_sched_test" }, { schedule: { id: "sub_sched_test" } },
    { pending_update: {} }, { pause_collection: { behavior: "void" } }, { status: "paused" },
  ]) {
    await assert.rejects(stop(conflict), /renewal needs review/);
  }
  for (const change of [{ customer: "other" }, { id: "other" }, { livemode: true }, { items: { data: [] } }]) {
    await assert.rejects(stop(change), /mismatch/);
  }
  assert.deepEqual(keys, ["lifetime:sub_test:evt_test", "lifetime:sub_test:evt_test"]);
});
