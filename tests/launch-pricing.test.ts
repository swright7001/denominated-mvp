import test from "node:test";
import assert from "node:assert/strict";
import type Stripe from "stripe";
import { checkoutPlans, formatPlanPrice, hasPaidLaunchStarted } from "../src/lib/checkout";
import { needsRenewalReview, stopLifetimeRenewal } from "../src/lib/stripe-renewal";
import { POST } from "../src/app/api/checkout/stripe/route";

const launch = "2026-12-12T16:00:00Z";
const start = Date.parse(launch);
test("one $5 price before and after the old launch window, strict opening time", () => {
  assert.equal(formatPlanPrice(checkoutPlans.lifetime.amountCents), "$5");
  for (const date of ["", "2026-02-30T00:00:00Z", "2026-12-12", "nonsense"]) {
    assert.equal(hasPaidLaunchStarted({ DENOMINATED_PAID_LAUNCH_AT: date }, start), false);
  }
  for (const offset of [-1, 0, 7 * 86_400_000]) {
    assert.equal(hasPaidLaunchStarted({ DENOMINATED_PAID_LAUNCH_AT: launch }, start + offset), offset >= 0);
  }
});

test("retired plans and stale quotes cannot open Stripe, even when enabled", async () => {
  const previous = process.env;
  try {
    process.env = { ...previous, DENOMINATED_ENABLE_PAID_CHECKOUT: "true", VERCEL_ENV: "preview",
      DENOMINATED_PAID_LAUNCH_AT: "2020-01-01T00:00:00Z", STRIPE_FOUNDING_PROMOTION_CODE_ID: "promo_old" };
    for (const [planId, expectedAmount, status] of [
      ["proMonthly", 299, 400], ["proAnnual", 2900, 400], ["lifetime", 5900, 409],
      ["lifetime", 8900, 409], ["lifetime", 0, 409],
    ]) {
      const response = await POST(new Request("https://qa.example.test/api/checkout/stripe", {
        method: "POST", body: JSON.stringify({ planId, expectedAmount }),
      }));
      assert.equal(response.status, status);
      if (status === 409) assert.equal((await response.json()).code, "REFRESH_PRICE");
    }
  } finally {
    process.env = previous;
  }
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
