import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { GoalComparison } from "../src/components/GoalComparison";
import { compareGoal, comparisonPrice } from "../src/lib/goal-comparison";
import { buildFallbackBTCPrice } from "../src/lib/btc-price";
import { defaultScenario } from "../src/lib/scenarios";

const car = { id: "a", scenario: { ...defaultScenario }, savedAt: "", baselineBTCPriceUSD: 80000, baselineItemCostBTC: 0.5125 };
const rent = { ...car, id: "b", scenario: { ...defaultScenario, itemName: "Rent", currentItemPriceUSD: 900,
  currencyCode: "EUR" as const, purchaseType: "monthly" as const } };

test("comparison needs a complete, bounded price", () => {
  for (const draft of ["", "-", "0", "-1", "1e8", "1,2", "1000000000001"]) assert.equal(comparisonPrice(draft), null);
  assert.equal(comparisonPrice("$100,000.50"), 100000.5);
});

test("a small, positive cost is not displayed as zero BTC", () => {
  const small = { ...car, scenario: { ...car.scenario, currentItemPriceUSD: 0.01, currentBTCPriceUSD: 10_000_000 } };
  const markup = renderToStaticMarkup(createElement(GoalComparison, { goals: [small], prices: {} }));
  assert.match(markup, /&lt;0\.00000001 BTC/);
});

test("holds fiat costs fixed, uses the matched FX quote and never changes stored data", () => {
  const quote = { ...buildFallbackBTCPrice("fixture"), currencyCode: "EUR" as const,
    status: "live" as const, priceUSD: 80000, price: 72000 };
  assert.equal(compareGoal(car, undefined, 100000)?.before, 0.5125);
  assert.equal(compareGoal(car, undefined, 100000)?.after, 0.41);
  assert.equal(compareGoal(rent, undefined, 100000), null);
  assert.equal(compareGoal(rent, { ...quote, manualPriceRequired: true }, 100000), null);
  assert.equal(compareGoal(rent, quote, 100000)?.after, 0.01);
  assert.equal(compareGoal(rent, quote, 100000)?.before, 0.0125);
  const markup = renderToStaticMarkup(createElement(GoalComparison, { goals: [car, rent], prices: { EUR: quote } }));
  assert.match(markup, /Last quote/);
  assert.match(markup, /Saved at/);
  assert.match(markup, /month/);
  assert.match(markup, /once/);
  assert.equal(rent.scenario.currentItemPriceUSD, 900);
  assert.equal(renderToStaticMarkup(createElement(GoalComparison, { goals: [], prices: {} })), "");
});
