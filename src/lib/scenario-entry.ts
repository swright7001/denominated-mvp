import { getScenario, defaultScenario } from "./scenarios";
import type { ScenarioInput } from "./types";
import { parseScenarioSearchParams } from "./share-url";

type Query = Record<string, string | string[] | undefined>;

// A preset follows the current rate. A shared scenario keeps its author's rate.
export function scenarioEntry(query: Query): {
  input: ScenarioInput;
  shared: boolean;
  custom: boolean;
} {
  const shared = parseScenarioSearchParams(query, defaultScenario);
  if (shared) return { input: shared, shared: true, custom: false };
  const selected =
    typeof query.preset === "string" ? getScenario(query.preset) : undefined;
  const custom = query.preset === "custom";
  if (!selected && !custom)
    return { input: defaultScenario, shared: false, custom: false };
  const base = selected ?? defaultScenario;
  const years = typeof query.term === "string" ? Number(query.term) : NaN;
  return {
    input: {
      itemName: custom ? "" : base.itemName,
      currentItemPriceUSD: custom ? 0 : base.currentItemPriceUSD,
      currentBTCPriceUSD: base.currentBTCPriceUSD,
      currencyCode: base.currencyCode,
      years:
        Number.isInteger(years) && years >= 1 && years <= 20
          ? years
          : base.years,
      itemInflationRate: base.itemInflationRate,
      btcGrowthRate: base.btcGrowthRate,
      purchaseType: base.purchaseType,
    },
    shared: false,
    custom,
  };
}
export function changePercent(from: number, to: number) {
  return from === 0 ? 0 : (100 * (to - from)) / from;
}
export function signedPercent(change: number) {
  if (Math.abs(change) < 0.05) return "0%";
  return (change > 0 ? "+" : "−") + Math.abs(change).toFixed(1) + "%";
}

// Explicit preset and share URLs always win over the browser's last draft.
export function canRestoreDraft(shared: boolean, preset: string | null) {
  return !shared && !preset;
}
