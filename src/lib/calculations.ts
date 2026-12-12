import { formatCurrency, normalizeCurrencyCode } from "./currency";
import { ScenarioInput, ScenarioResult } from "./types";
import { normalizeScenario } from "./scenario-validation";

export function calculateScenario(input: ScenarioInput): ScenarioResult {
  input = normalizeScenario(input);
  const years = Math.max(0, Number(input.years) || 0);
  const itemInflation = (Number(input.itemInflationRate) || 0) / 100;
  const btcGrowth = (Number(input.btcGrowthRate) || 0) / 100;
  const itemPrice = Math.max(0, Number(input.currentItemPriceUSD) || 0);
  const btcPrice = Math.max(1, Number(input.currentBTCPriceUSD) || 1);

  const currentItemCostBTC = itemPrice / btcPrice;
  const futureItemPriceUSD = itemPrice * Math.pow(1 + itemInflation, years);
  const futureBTCPriceUSD = btcPrice * Math.pow(1 + btcGrowth, years);
  const futureItemCostBTC = futureItemPriceUSD / futureBTCPriceUSD;
  const btcCostChangePercent =
    currentItemCostBTC === 0
      ? 0
      : ((futureItemCostBTC - currentItemCostBTC) / currentItemCostBTC) * 100;

  const yearlyData = Array.from({ length: years + 1 }, (_, year) => {
    const usdCost = itemPrice * Math.pow(1 + itemInflation, year);
    const btcPriceAtYear = btcPrice * Math.pow(1 + btcGrowth, year);

    return {
      year,
      usdCost,
      btcPrice: btcPriceAtYear,
      btcCost: usdCost / btcPriceAtYear,
    };
  });

  return {
    currentItemCostBTC,
    futureItemPriceUSD,
    futureBTCPriceUSD,
    futureItemCostBTC,
    btcCostChangePercent,
    yearlyData,
  };
}

export function formatUSD(value: number, compact = false) {
  return formatCurrency(value, "USD", compact);
}

export function formatBTC(value: number) {
  if (value >= 10) return value.toFixed(2);
  if (value >= 1) return value.toFixed(4);
  return value.toFixed(4);
}

export function duration(years: number) {
  return years + (years === 1 ? " year" : " years");
}

export function bitcoinChange(percent: number) {
  if (Math.abs(percent) < 0.05) return "no change";
  return `${Math.abs(percent).toFixed(1)}% ${percent < 0 ? "cheaper" : "more expensive"}`;
}

export function getChangeCopy(percent: number) {
  if (Math.abs(percent) < 0.05) return "No change in Bitcoin terms.";
  const direction = percent < 0 ? "cheaper" : "more expensive";
  return `This became ${Math.abs(percent).toFixed(1)}% ${direction} in Bitcoin terms.`;
}

export function buildTweet(input: ScenarioInput, result: ScenarioResult) {
  const change = bitcoinChange(result.btcCostChangePercent);

  const currencyCode = normalizeCurrencyCode(input.currencyCode);

  return `Today, ${input.itemName} costs ${formatBTC(result.currentItemCostBTC)} BTC (${formatCurrency(input.currentItemPriceUSD, currencyCode)}).

In ${duration(input.years)}, it could cost ${formatBTC(result.futureItemCostBTC)} BTC.

${change === "no change" ? "That means no change" : `That means it became ${change}`} in Bitcoin terms.

That's purchasing power.

Educational only. Assumptions, not guarantees.`;
}
