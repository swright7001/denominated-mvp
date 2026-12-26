import assert from "node:assert/strict";
import test from "node:test";
import { defaultScenario } from "../src/lib/scenarios";
import type { SavedScenario, ScenarioInput } from "../src/lib/types";
import {
  addSavedScenario,
  buildSavedScenario,
  haveSameWatchlistValues,
  parseSavedScenarios,
  renameSavedScenario,
  removeSavedScenario,
  serializeSavedScenarios,
} from "../src/lib/watchlist";

test("buildSavedScenario stores the scenario and BTC baseline", () => {
  const savedScenario = buildSavedScenario(defaultScenario, {
    id: "saved-1",
    savedAt: "2026-06-13T00:00:00.000Z",
  });

  assert.equal(savedScenario.id, "saved-1");
  assert.equal(savedScenario.savedAt, "2026-06-13T00:00:00.000Z");
  assert.deepEqual(savedScenario.scenario, defaultScenario);
  assert.equal(savedScenario.baselineBTCPriceUSD, 80000);
  assert.equal(savedScenario.baselineItemCostBTC, 0.5125);
});

test("addSavedScenario prepends new saved scenarios", () => {
  const existing = buildSavedScenario(defaultScenario, { id: "old" });
  const next = addSavedScenario([existing], defaultScenario, { id: "new" });

  assert.deepEqual(
    next.map((savedScenario) => savedScenario.id),
    ["new", "old"],
  );
});

test("removeSavedScenario removes matching saved scenario", () => {
  const first = buildSavedScenario(defaultScenario, { id: "first" });
  const second = buildSavedScenario(defaultScenario, { id: "second" });

  assert.deepEqual(removeSavedScenario([first, second], "first"), [second]);
});

test("renameSavedScenario updates the saved item name only", () => {
  const first = buildSavedScenario(defaultScenario, { id: "first" });
  const second = buildSavedScenario(
    { ...defaultScenario, itemName: "Original second" },
    { id: "second" },
  );
  const renamed = renameSavedScenario([first, second], "second", "  New name ");

  assert.equal(renamed[0].scenario.itemName, defaultScenario.itemName);
  assert.equal(renamed[1].scenario.itemName, "New name");
  assert.equal(renamed[1].baselineItemCostBTC, second.baselineItemCostBTC);
});

test("renameSavedScenario ignores blank names", () => {
  const savedScenario = buildSavedScenario(defaultScenario, { id: "saved" });

  assert.deepEqual(renameSavedScenario([savedScenario], "saved", "   "), [
    savedScenario,
  ]);
});

test("parseSavedScenarios only returns valid saved scenario records", () => {
  const valid = buildSavedScenario(defaultScenario, { id: "valid" });
  const parsed = parseSavedScenarios(
    JSON.stringify([valid, { id: "bad" }, null, "nope"]),
  );

  assert.deepEqual(parsed, [valid]);
});

test("serializeSavedScenarios round trips with parseSavedScenarios", () => {
  const savedScenario = buildSavedScenario(defaultScenario, { id: "saved" });

  assert.deepEqual(
    parseSavedScenarios(serializeSavedScenarios([savedScenario])),
    [savedScenario],
  );
});

test("a rename invalidates just one card after the whole watchlist is reloaded", () => {
  const rows = Array.from({ length: 100 }, (_, index) =>
    buildSavedScenario(defaultScenario, { id: String(index) }),
  );
  const next = parseSavedScenarios(
    serializeSavedScenarios(renameSavedScenario(rows, "42", "New name")),
  );

  assert.notEqual(rows[0], next[0]);
  assert.deepEqual(
    rows.filter((row, index) => !haveSameWatchlistValues(row, next[index]))
      .map((row) => row.id),
    ["42"],
  );
});

test("watchlist equality tracks all saved values, including calculator inputs", () => {
  const original = buildSavedScenario(defaultScenario, {
    id: "first",
    savedAt: "2026-06-13T00:00:00.000Z",
  });
  const metadata: Required<Omit<SavedScenario, "scenario">> = {
    id: "other",
    savedAt: "2026-06-14T00:00:00.000Z",
    baselineBTCPriceUSD: 90000,
    baselineItemCostBTC: 0.25,
    baselineCurrencyCode: "CHF",
  };
  const inputs: Required<ScenarioInput> = {
    itemName: "Other expense",
    currencyCode: "EUR",
    currentItemPriceUSD: 900,
    currentBTCPriceUSD: 91000,
    years: 7,
    itemInflationRate: 8,
    btcGrowthRate: 11,
    purchaseType: "monthly",
  };

  for (const [key, value] of Object.entries(metadata)) {
    const next = { ...original, [key]: value };
    assert.equal(haveSameWatchlistValues(original, next), false, key);
  }
  for (const [key, value] of Object.entries(inputs)) {
    const next = { ...original, scenario: { ...original.scenario, [key]: value } };
    assert.equal(haveSameWatchlistValues(original, next), false, key);
  }
});
