import { ScenarioInput } from "./types";
import { normalizeCurrencyCode } from "./currency";

type ScenarioSearchParams =
  | string
  | URLSearchParams
  | Record<string, string | string[] | undefined>;

const purchaseTypes = new Set<ScenarioInput["purchaseType"]>([
  "one-time",
  "monthly",
]);

export function scenarioToSearchParams(scenario: ScenarioInput) {
  const params = new URLSearchParams();

  params.set("item", scenario.itemName);
  params.set("currency", normalizeCurrencyCode(scenario.currencyCode));
  params.set("price", String(scenario.currentItemPriceUSD));
  params.set("btc", String(scenario.currentBTCPriceUSD));
  params.set("years", String(scenario.years));
  params.set("inflation", String(scenario.itemInflationRate));
  params.set("growth", String(scenario.btcGrowthRate));
  params.set("type", scenario.purchaseType);

  return params;
}

export function scenarioToShareUrl(scenario: ScenarioInput, origin: string) {
  const params = scenarioToSearchParams(scenario);
  return `${origin}/calculator?${params.toString()}`;
}

export function scenarioToShareImagePath(scenario: ScenarioInput) {
  const params = scenarioToSearchParams(scenario);
  return `/api/share-image?${params.toString()}`;
}

export function scenarioShareImageFilename(scenario: ScenarioInput) {
  const itemSlug = scenario.itemName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);

  return `denominated-${itemSlug || "scenario"}.png`;
}

export function parseScenarioSearchParams(
  search: ScenarioSearchParams,
  fallback: ScenarioInput,
): ScenarioInput | null {
  const params = toURLSearchParams(search);
  const hasScenarioParam = [
    "item",
    "price",
    "btc",
    "years",
    "inflation",
    "growth",
    "type",
  ].some((key) => params.has(key));

  if (!hasScenarioParam) return null;

  const purchaseType = params.get("type");

  return {
    itemName: cleanText(params.get("item")) ?? fallback.itemName,
    currencyCode: normalizeCurrencyCode(params.get("currency")),
    currentItemPriceUSD:
      cleanNumber(params.get("price")) ?? fallback.currentItemPriceUSD,
    currentBTCPriceUSD:
      cleanNumber(params.get("btc")) ?? fallback.currentBTCPriceUSD,
    years: cleanNumber(params.get("years")) ?? fallback.years,
    itemInflationRate:
      cleanNumber(params.get("inflation"), -99.9) ?? fallback.itemInflationRate,
    btcGrowthRate:
      cleanNumber(params.get("growth"), -99.9) ?? fallback.btcGrowthRate,
    purchaseType:
      purchaseType &&
      purchaseTypes.has(purchaseType as ScenarioInput["purchaseType"])
        ? (purchaseType as ScenarioInput["purchaseType"])
        : fallback.purchaseType,
  };
}

function toURLSearchParams(search: ScenarioSearchParams) {
  if (typeof search === "string" || search instanceof URLSearchParams) {
    return new URLSearchParams(search);
  }

  const params = new URLSearchParams();
  Object.entries(search).forEach(([key, value]) => {
    if (Array.isArray(value)) {
      value.forEach((item) => params.append(key, item));
      return;
    }

    if (value !== undefined) {
      params.set(key, value);
    }
  });

  return params;
}

function cleanText(value: string | null) {
  const trimmed = value?.trim();
  return trimmed ? trimmed.slice(0, 90) : null;
}

function cleanNumber(value: string | null, minimum = 0) {
  if (!value) return null;

  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= minimum ? parsed : null;
}

export function isProjectionInRange(scenario: ScenarioInput) {
  return (
    scenario.years <= 100 &&
    scenario.currentItemPriceUSD <= 1_000_000_000_000_000 &&
    scenario.currentBTCPriceUSD <= 1_000_000_000_000_000 &&
    scenario.itemInflationRate <= 1_000 &&
    scenario.btcGrowthRate <= 1_000 &&
    // Leave room for the price and chart scaling when BTC growth is near -100%.
    Math.pow(
      (1 + scenario.itemInflationRate / 100) /
        (1 + scenario.btcGrowthRate / 100),
      scenario.years,
    ) < 1e280
  );
}
