import test from "node:test";
import assert from "node:assert/strict";
import { POST } from "../src/app/api/webhooks/stripe/route";
import { createStripeClient } from "../src/lib/stripe";

test("signed webhook handler rejects mismatched environments and ignores unpaid sessions", async () => {
  const env = {
    VERCEL_ENV: "preview",
    STRIPE_SECRET_KEY: "sk_test_fixture",
    STRIPE_WEBHOOK_SECRET: "whsec_fixture",
    DENOMINATED_STRIPE_WEBHOOK_SYNC_SECRET: "fixture",
    NEXT_PUBLIC_CONVEX_URL: "https://fixture.example.test",
    STRIPE_PRO_MONTHLY_PRICE_ID: "price_month",
    STRIPE_PRO_ANNUAL_PRICE_ID: "price_year",
    STRIPE_LIFETIME_PRICE_ID: "price_once",
  };
  const original = process.env;
  process.env = { ...original, ...env };
  const stripe = createStripeClient(env.STRIPE_SECRET_KEY);
  function post(livemode: boolean, secret = env.STRIPE_WEBHOOK_SECRET,
    type = "checkout.session.completed", session = {}) {
    const payload = JSON.stringify({
      id: "evt_fixture", type, livemode,
      data: { object: {
        payment_status: "unpaid", mode: "payment",
        metadata: { entitlement_tier: "lifetime" },
        ...session,
      } },
    });
    return POST(new Request("https://fixture.example.test/api/webhooks/stripe", {
      method: "POST", body: payload,
      headers: { "stripe-signature": stripe.webhooks.generateTestHeaderString({ payload, secret }) },
    }));
  }
  try {
    assert.equal((await post(false, "wrong")).status, 400);
    assert.equal((await post(true)).status, 400);
    const pending = await post(false);
    assert.equal(pending.status, 200);
    assert.deepEqual(await pending.json(), { received: true, persisted: false });
    for (const type of ["completed", "async_payment_succeeded", "async_payment_failed", "expired"]) {
      const foreign = await post(false, undefined, "checkout.session." + type, {
        id: "cs_foreign", client_reference_id: "lead",
        payment_status: ["completed", "async_payment_succeeded"].includes(type) ? "paid" : "unpaid",
        metadata: { leadId: "lead", reservation_id: "foreign", kind: "care_subscription" },
      });
      assert.equal(foreign.status, 200);
      assert.deepEqual(await foreign.json(), { received: true, persisted: false });
    }
    delete process.env.STRIPE_LIFETIME_PRICE_ID;
    assert.equal((await post(false)).status, 503);
  } finally {
    process.env = original;
  }
});
