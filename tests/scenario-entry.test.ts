import assert from "node:assert/strict";
import test from "node:test";
import {
  scenarioEntry,
  canRestoreDraft,
  changePercent,
  signedPercent,
} from "../src/lib/scenario-entry";
import { buildTweet, calculateScenario } from "../src/lib/calculations";
import { defaultScenario, getScenario } from "../src/lib/scenarios";
import { scenarioToSearchParams } from "../src/lib/share-url";

test("Horizon retains preset frequency and overrides only the selected horizon", () => {
  const { input, shared } = scenarioEntry({ preset: "rent", term: "8" });
  assert.equal(input.purchaseType, "monthly");
  assert.equal(
    input.currentItemPriceUSD,
    getScenario("rent")?.currentItemPriceUSD,
  );
  assert.equal(input.years, 8);
  assert.equal(shared, false);
  assert.equal(scenarioEntry({ preset: "rent", term: "9999" }).input.years, 5);
  assert.equal(scenarioEntry({ preset: "unknown" }).input, defaultScenario);
  assert.equal(scenarioEntry({ preset: "custom" }).input.itemName, "");
});
test("explicit shared values win over a preset and preserve declining prices", () => {
  const original = {
    ...defaultScenario,
    btcGrowthRate: -12,
    itemInflationRate: -2.1,
    currentBTCPriceUSD: 102450,
    currencyCode: "EUR" as const,
  };
  const query = Object.fromEntries(scenarioToSearchParams(original));
  const { input, shared } = scenarioEntry({
    ...query,
    preset: "rent",
    term: "1",
  });
  assert.equal(shared, true);
  assert.equal(input.btcGrowthRate, -12);
  assert.equal(input.itemInflationRate, -2.1);
  assert.equal(input.currencyCode, "EUR");
  assert.equal(input.currentBTCPriceUSD, 102450);
  assert.equal(input.years, 5);
  assert.equal(input.itemName, original.itemName);
});
test("Studio and Copper plot the exact scenario end point once", () => {
  for (const years of [0, 1, 3, 5, 20, 100]) {
    const r = calculateScenario({ ...defaultScenario, years });
    const points = r.yearlyData;
    assert.equal(points.length, Math.ceil(years) + 1);
    assert.equal(points.at(-1)?.year, years);
    assert.equal(points.at(-1)?.btcCost, r.futureItemCostBTC);
    assert.equal(points.at(-1)?.usdCost, r.futureItemPriceUSD);
    assert.equal(points.at(-1)?.btcPrice, r.futureBTCPriceUSD);
    assert.equal(
      signedPercent(changePercent(r.currentItemCostBTC, r.futureItemCostBTC)),
      signedPercent(r.btcCostChangePercent),
    );
  }
  assert.equal(signedPercent(changePercent(0, 0)), "0%");
  assert.equal(signedPercent(changePercent(50, 65)), "+30.0%");
  assert.equal(signedPercent(changePercent(50, 40)), "−20.0%");
});

test("unchanged one-year results do not claim a price increase when shared", () => {
  const scenario = {
    ...defaultScenario,
    years: 1,
    btcGrowthRate: 4,
    itemInflationRate: 4,
  };
  const tweet = buildTweet(scenario, calculateScenario(scenario));
  assert.match(tweet, /In 1 year,/);
  assert.match(tweet, /no change in Bitcoin terms/);
});
test("shared links keep the same limits as the running calculator", () => {
  const entry = scenarioEntry({
    years: "1000000",
    growth: "1e20",
    price: "1e21",
  });
  assert.equal(entry.shared, true);
  assert.equal(entry.input.years, 100);
  assert.equal(entry.input.btcGrowthRate, 100);
  assert.equal(entry.input.currentItemPriceUSD, 1e12);
});
test("only a direct calculator visit should restore the last draft", () => {
  assert.equal(canRestoreDraft(false, null), true);
  assert.equal(canRestoreDraft(false, "custom"), false);
  assert.equal(canRestoreDraft(false, "rent"), false);
  assert.equal(canRestoreDraft(true, null), false);
});
