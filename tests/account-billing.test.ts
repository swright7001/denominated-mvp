import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AccountBilling } from "../src/components/AccountBilling";

function render(account: Parameters<typeof AccountBilling>[0]["account"]) {
  return renderToStaticMarkup(createElement(AccountBilling, { account }));
}

test("account explains loss of Pro access and links an existing customer to billing", () => {
  for (const [subscriptionStatus, title] of [
    ["past_due", "Payment needs attention"],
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
  const pro = render({ planTier: "pro", subscriptionStatus: "active" });
  const lifetime = render({ planTier: "lifetime", subscriptionStatus: "past_due" });
  for (const markup of [pro, lifetime]) {
    assert.doesNotMatch(markup, /role="status"/);
    assert.match(markup, /Open billing portal/);
  }
  assert.doesNotMatch(lifetime, /subscription/);
});
