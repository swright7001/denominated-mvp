import type { BTCPriceResult } from "./btc-price";
import { normalizeCurrencyCode } from "./currency";
import { parseNumericInputDraft } from "./numeric-input";
import { scenarioLimits } from "./scenario-validation";
import type { SavedScenario } from "./types";

export function comparisonPrice(input: string) {
  const value = parseNumericInputDraft(input);
  const { min, max } = scenarioLimits.currentBTCPriceUSD;
  return value !== null && value >= min && value <= max ? value : null;
}

export function compareGoal(goal: SavedScenario, quote: BTCPriceResult | undefined, targetUSD: number) {
  const { currentItemPriceUSD: cost, currentBTCPriceUSD: saved } = goal.scenario;
  const currency = normalizeCurrencyCode(goal.scenario.currencyCode);
  const valid = quote?.currencyCode === currency && quote.status === "live" &&
    !quote.manualPriceRequired && quote.price > 0 && quote.priceUSD > 0;
  // Saved amounts are denominated in the selected currency, even on the legacy USD fields.
  if (!valid && currency !== "USD") return null;
  const reference = valid ? quote.price : saved;
  const rate = valid && currency !== "USD" ? quote.price / quote.priceUSD : 1;
  if (![reference, rate, targetUSD].every(n => Number.isFinite(n) && n > 0) ||
      !Number.isFinite(cost) || cost < 0) return null;
  return {
    before: cost / reference,
    after: cost / (targetUSD * rate),
    source: !valid ? "Saved" : quote.stale ? "Last quote" : "Latest",
    reference,
    currency,
  };
}
