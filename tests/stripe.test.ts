import test from "node:test";
import assert from "node:assert/strict";
import { denominatedCheckout, stripeApiVersion } from "../src/lib/stripe";

test("Stripe client uses the pinned SDK API version", () => {
  assert.equal(stripeApiVersion, "2026-05-27.dahlia");
});

test("hosted Checkout uses only public Denominated branding and canonical links", () => {
  const { branding_settings: brand, custom_text: copy } = denominatedCheckout;
  assert.equal(brand.display_name, "Denominated");
  assert.deepEqual(brand.icon, {
    type: "url", url: "https://getdenominated.com/brand/logo-mark.png",
  });
  const links = Array.from(copy.after_submit.message.matchAll(/\]\(([^)]+)\)/g), m => m[1]);
  assert.deepEqual(links, [
    "https://getdenominated.com/support",
    "https://getdenominated.com/legal/refunds",
    "https://getdenominated.com/legal/terms",
    "https://getdenominated.com/legal/privacy",
  ]);
});
