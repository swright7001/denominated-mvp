import { calculateScenario } from "./calculations";
import { normalizeCurrencyCode, type CurrencyCode } from "./currency";
import type { SavedScenario, ScenarioInput } from "./types";

export const WATCHLIST_STORAGE_KEY = "denominated.savedScenarios.v1";
export const watchlistChangedEvent = "denominated-watchlist-changed";

type SaveScenarioOptions = {
  id?: string;
  savedAt?: string;
};

export function buildSavedScenario(
  scenario: ScenarioInput,
  options: SaveScenarioOptions = {},
): SavedScenario {
  const normalizedScenario = normalizeScenarioCurrency(scenario);
  const result = calculateScenario(normalizedScenario);

  return {
    id: options.id ?? createSavedScenarioId(),
    scenario: normalizedScenario,
    savedAt: options.savedAt ?? new Date().toISOString(),
    baselineBTCPriceUSD: normalizedScenario.currentBTCPriceUSD,
    baselineItemCostBTC: result.currentItemCostBTC,
    baselineCurrencyCode: normalizedScenario.currencyCode,
  };
}

export function addSavedScenario(
  savedScenarios: SavedScenario[],
  scenario: ScenarioInput,
  options: SaveScenarioOptions = {},
) {
  return [buildSavedScenario(scenario, options), ...savedScenarios];
}

export function removeSavedScenario(
  savedScenarios: SavedScenario[],
  id: string,
) {
  return savedScenarios.filter((savedScenario) => savedScenario.id !== id);
}

export function renameSavedScenario(
  savedScenarios: SavedScenario[],
  id: string,
  itemName: string,
) {
  const trimmedItemName = itemName.trim();

  if (!trimmedItemName) return savedScenarios;

  return savedScenarios.map((savedScenario) =>
    savedScenario.id === id
      ? {
          ...savedScenario,
          scenario: {
            ...savedScenario.scenario,
            itemName: trimmedItemName,
          },
        }
      : savedScenario,
  );
}

// Storage reads and account updates can replace every object even when just
// one card changed. Compare the values used by the card and its calculator link.
export function haveSameWatchlistValues(a: SavedScenario, b: SavedScenario) {
  return a === b || (
    a.id === b.id &&
    a.savedAt === b.savedAt &&
    a.baselineCurrencyCode === b.baselineCurrencyCode &&
    a.baselineBTCPriceUSD === b.baselineBTCPriceUSD &&
    a.baselineItemCostBTC === b.baselineItemCostBTC &&
    a.scenario.itemName === b.scenario.itemName &&
    a.scenario.currencyCode === b.scenario.currencyCode &&
    a.scenario.currentItemPriceUSD === b.scenario.currentItemPriceUSD &&
    a.scenario.currentBTCPriceUSD === b.scenario.currentBTCPriceUSD &&
    a.scenario.years === b.scenario.years &&
    a.scenario.itemInflationRate === b.scenario.itemInflationRate &&
    a.scenario.btcGrowthRate === b.scenario.btcGrowthRate &&
    a.scenario.purchaseType === b.scenario.purchaseType
  );
}

export function parseSavedScenarios(value: string | null): SavedScenario[] {
  if (!value) return [];

  try {
    const parsed = JSON.parse(value);

    if (!Array.isArray(parsed)) return [];

    return parsed
      .filter(isSavedScenario)
      .map((savedScenario) => ({
        ...savedScenario,
        scenario: normalizeScenarioCurrency(savedScenario.scenario),
        baselineCurrencyCode: normalizeCurrencyCode(
          savedScenario.baselineCurrencyCode ?? savedScenario.scenario.currencyCode,
        ),
      }));
  } catch {
    return [];
  }
}

export function normalizeScenarioCurrency<T extends ScenarioInput>(
  scenario: T,
): T & { currencyCode: CurrencyCode } {
  return {
    ...scenario,
    currencyCode: normalizeCurrencyCode(scenario.currencyCode),
  };
}

export function serializeSavedScenarios(savedScenarios: SavedScenario[]) {
  return JSON.stringify(savedScenarios);
}

function createSavedScenarioId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }

  return `saved-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function isSavedScenario(value: unknown): value is SavedScenario {
  if (!value || typeof value !== "object") return false;

  const candidate = value as Partial<SavedScenario>;

  return (
    typeof candidate.id === "string" &&
    typeof candidate.savedAt === "string" &&
    typeof candidate.baselineBTCPriceUSD === "number" &&
    typeof candidate.baselineItemCostBTC === "number" &&
    isScenarioInput(candidate.scenario)
  );
}

function isScenarioInput(value: unknown): value is ScenarioInput {
  if (!value || typeof value !== "object") return false;

  const candidate = value as Partial<ScenarioInput>;

  return (
    typeof candidate.itemName === "string" &&
    typeof candidate.currentItemPriceUSD === "number" &&
    typeof candidate.currentBTCPriceUSD === "number" &&
    typeof candidate.years === "number" &&
    typeof candidate.itemInflationRate === "number" &&
    typeof candidate.btcGrowthRate === "number" &&
    (candidate.purchaseType === "one-time" ||
      candidate.purchaseType === "monthly")
  );
}
