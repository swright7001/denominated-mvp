import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AccountBilling } from "../src/components/AccountBilling";
import BillingPage, { metadata } from "../src/app/billing/page";

test("the Portal return page offers customer help without provider diagnostics", () => {
  const markup = renderToStaticMarkup(createElement(BillingPage));
  assert.match(markup, /Manage your plan/);
  for (const href of ["/plans", "/support", "/account", "/legal/refunds"]) {
    assert.ok(markup.includes(`href="${href}"`));
  }
  assert.doesNotMatch(markup + JSON.stringify(metadata),
    /launch readiness|provider setup|CLERK_SECRET_KEY|STRIPE_SECRET_KEY|manual signoff/i);
});

test("only the Netlify sandbox displays the test payment warning", () => {
  const original = process.env;
  try {
    process.env = { ...original, SITE_ID: "sandbox", DENOMINATED_ENV: "preview" };
    assert.match(renderToStaticMarkup(createElement(BillingPage)), /No real payments/);
    process.env = { ...original, SITE_ID: "live", DENOMINATED_ENV: "production",
      DENOMINATED_NETLIFY_CONTEXT: "production", URL: "https://getdenominated.com", VERCEL_ENV: undefined };
    assert.doesNotMatch(renderToStaticMarkup(createElement(BillingPage)), /No real payments/);
  } finally {
    process.env = original;
  }
});

test("billing shows free account status and preserves access to past invoices", () => {
  for (const stripeCustomerId of [undefined, "linked"]) {
    const markup = renderToStaticMarkup(createElement(AccountBilling, {
      account: { planTier: "freeAccount", stripeCustomerId }, showFree: true,
    }));
    assert.match(markup, /No active subscription/);
    assert.equal(markup.includes("Open billing portal"), Boolean(stripeCustomerId));
  }
});

function render(account: Parameters<typeof AccountBilling>[0]["account"]) {
  return renderToStaticMarkup(createElement(AccountBilling, { account }));
}

test("account explains loss of Pro access and links an existing customer to billing", () => {
  for (const [subscriptionStatus, title] of [
    ["past_due", "Payment needs attention"],
    ["paused", "Pro access is paused"],
    ["canceled", "Pro subscription ended"],
  ] as const) {
    const markup = render({ planTier: "freeAccount", subscriptionStatus, stripeCustomerId: "test" });
    assert.match(markup, /role="status"/);
    assert.ok(markup.includes(title));
    assert.match(markup, /Free Account/);
    assert.match(markup, /Open billing portal/);
  }
});

test("ordinary free accounts have no billing panel, and an unlinked notice has no portal button", () => {
  assert.equal(render({ planTier: "freeAccount" }), "");
  const incomplete = render({ planTier: "freeAccount", subscriptionStatus: "incomplete" });
  assert.match(incomplete, /Pro setup is incomplete/);
  assert.doesNotMatch(incomplete, /Open billing portal/);
});

test("recovery and Lifetime suppress payment notices while retaining billing access", () => {
  const pro = render({ planTier: "pro", subscriptionStatus: "active", stripeCustomerId: "cus_pro" });
  const lifetime = render({ planTier: "lifetime", subscriptionStatus: "past_due", stripeCustomerId: "cus_life" });
  for (const markup of [pro, lifetime]) {
    assert.doesNotMatch(markup, /role="status"/);
    assert.match(markup, /Open billing portal/);
  }
  assert.doesNotMatch(lifetime, /subscription/);
  assert.match(lifetime, /for as long as Denominated offers the product/);
});

test("paid owners without a Stripe customer get receipt help, not a broken portal", () => {
  for (const planTier of ["pro", "lifetime"] as const) {
    const markup = render({ planTier });
    assert.match(markup, /href="\/support"/);
    assert.doesNotMatch(markup, /Open billing portal/);
    if (planTier === "lifetime") {
      assert.match(markup, /for as long as Denominated offers the product/);
      assert.doesNotMatch(markup, /permanent|purchase is complete/);
    }
  }
});
