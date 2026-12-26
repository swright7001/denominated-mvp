import assert from "node:assert/strict";
import test from "node:test";
import {
  currencyMetadata,
  formatCurrency,
  normalizeCurrencyCode,
  parseCurrencyInputDraft,
  roundCurrencyAmount,
  supportedCurrencyCodes,
} from "../src/lib/currency";
import { calculateScenario } from "../src/lib/calculations";
import { defaultScenario } from "../src/lib/scenarios";

test("unsupported and missing currency codes migrate to USD", () => {
  assert.equal(normalizeCurrencyCode(undefined), "USD");
  assert.equal(normalizeCurrencyCode("CAD"), "USD");
  assert.equal(normalizeCurrencyCode("EUR"), "EUR");
});

test("locale currency input accepts supported decimal and group separators", () => {
  assert.equal(parseCurrencyInputDraft("41,000.50", "USD"), 41000.5);
  assert.equal(parseCurrencyInputDraft("41.000,50 EUR", "EUR"), 41000.5);
  assert.equal(parseCurrencyInputDraft("CHF 41’000.50", "CHF"), 41000.5);
  assert.equal(parseCurrencyInputDraft("￥41,000", "JPY"), 41000);
  assert.equal(parseCurrencyInputDraft("not a price", "GBP"), null);
});

test("currency formatting preserves precision rules at display boundaries", () => {
  assert.match(formatCurrency(41000.5, "USD"), /41,000\.5/);
  assert.match(formatCurrency(41000.5, "EUR"), /41\.000,5/);
  assert.equal(formatCurrency(41000.5, "JPY").includes(".5"), false);
});

test("currency labels keep their locale and notation across repeated calls", () => {
  for (const value of [0, 41_000.55, 999_999.99, 1_000_000, -1_000_000, 12.34]) {
    for (const code of supportedCurrencyCodes) {
      const { locale, minorUnits } = currencyMetadata[code];
      const standard = {
        style: "currency",
        currency: code,
        minimumFractionDigits: 0,
        maximumFractionDigits: minorUnits,
      } as const;
      const regular = new Intl.NumberFormat(locale, standard).format(value);
      const compact = new Intl.NumberFormat(locale, {
        ...standard,
        notation: "compact",
      }).format(value);
      assert.equal(formatCurrency(value, code), regular);
      assert.equal(
        formatCurrency(value, code, true),
        Math.abs(value) >= 1_000_000 ? compact : regular,
      );
    }
  }
});

test("changing amounts reuses the formatter for each currency and notation", (t) => {
  const constructor = t.mock.method(Intl, "NumberFormat");
  for (const code of supportedCurrencyCodes) {
    formatCurrency(10, code);
    formatCurrency(1_000_000, code, true);
    const count = constructor.mock.callCount();
    formatCurrency(20, code, true);
    formatCurrency(2_000_000, code, true);
    formatCurrency(2_000_000, code);
    assert.equal(constructor.mock.callCount(), count);
  }
});

test("converted input amounts round to the selected currency minor units", () => {
  assert.equal(roundCurrencyAmount(35860.935268, "EUR"), 35860.94);
  assert.equal(roundCurrencyAmount(56518.583296, "GBP"), 56518.58);
  assert.equal(roundCurrencyAmount(10234.9, "JPY"), 10235);
});

test("formula parity holds when both fiat values use the same cross rate", () => {
  const usd = calculateScenario({ ...defaultScenario, currencyCode: "USD" });
  const eur = calculateScenario({
    ...defaultScenario,
    currencyCode: "EUR",
    currentItemPriceUSD: defaultScenario.currentItemPriceUSD * 0.92,
    currentBTCPriceUSD: defaultScenario.currentBTCPriceUSD * 0.92,
  });

  assert.ok(Math.abs(usd.currentItemCostBTC - eur.currentItemCostBTC) < 1e-12);
  assert.ok(Math.abs(usd.futureItemCostBTC - eur.futureItemCostBTC) < 1e-12);
});


test("currency drafts reject junk and scientific notation without stripping meaningful characters", () => {
  for (const currency of ["USD", "EUR", "GBP", "CHF", "JPY"] as const) {
    for (const draft of ["abc123", "1e9", "Infinity", "pizza<script>12", "12,34,56"]) {
      assert.equal(parseCurrencyInputDraft(draft, currency), null, `${currency}: ${draft}`);
    }
  }
  assert.equal(parseCurrencyInputDraft("$1,200.50", "USD"), 1200.5);
  assert.equal(parseCurrencyInputDraft("1.234,56 €", "EUR"), 1234.56);
  assert.equal(parseCurrencyInputDraft("100,5", "EUR"), 100.5);
});
