import test from "node:test";
import assert from "node:assert/strict";
import { POST } from "../src/app/api/billing/portal/route";
import { billingPortalConfiguration } from "../src/lib/billing";

test("live portal never falls back to the shared Stripe default, even when sales are paused", async () => {
  const original = process.env;
  try {
    process.env = {
      ...original, VERCEL_ENV: "production", DENOMINATED_ENABLE_PAID_CHECKOUT: "false",
      STRIPE_SECRET_KEY: "sk_live_fixture", NEXT_PUBLIC_APP_URL: "https://getdenominated.com",
      CLERK_JWT_ISSUER_DOMAIN: "https://clerk.getdenominated.com",
      CONVEX_DEPLOYMENT: "prod:handsome-tortoise-483",
      NEXT_PUBLIC_CONVEX_URL: "https://handsome-tortoise-483.convex.cloud",
    };
    for (const value of ["", "default", "bpc_", "bpc_A-B", " bpc_ABC123"]) {
      process.env.STRIPE_BILLING_PORTAL_CONFIGURATION_ID = value;
      assert.equal(billingPortalConfiguration(), undefined);
      const response = await POST(new Request("https://getdenominated.com/api/billing/portal", { method: "POST" }));
      assert.equal(response.status, 503);
    }
    process.env.STRIPE_BILLING_PORTAL_CONFIGURATION_ID = "bpc_Denominated123";
    assert.equal(billingPortalConfiguration(), "bpc_Denominated123");
  } finally {
    process.env = original;
  }
});
