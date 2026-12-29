"use client";

import { useState } from "react";
import { ArrowRight, SlidersHorizontal } from "lucide-react";
import { compareGoal, comparisonPrice } from "@/lib/goal-comparison";
import { formatCurrency, normalizeCurrencyCode, type CurrencyCode } from "@/lib/currency";
import type { BTCPriceResult } from "@/lib/btc-price";
import type { SavedScenario } from "@/lib/types";

const amount = new Intl.NumberFormat("en-US", { minimumFractionDigits: 4, maximumFractionDigits: 8 });

function formatBTCAmount(value: number) {
  return value > 0 && value < 0.00000001 ? "<0.00000001" : amount.format(value);
}

export function GoalComparison({ goals, prices }: {
  goals: SavedScenario[];
  prices: Partial<Record<CurrencyCode, BTCPriceResult>>;
}) {
  const [draft, setDraft] = useState("100,000");
  const target = comparisonPrice(draft);
  if (!goals.length) return null;
  return (
    <section aria-labelledby="compare-goals" className="border-y border-[var(--line)] py-6">
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className="eyebrow flex items-center gap-2"><SlidersHorizontal size={16} /> What if</p>
          <h2 id="compare-goals" className="mt-2 text-3xl">Compare your goals</h2>
          <p className="mt-2 text-sm text-[var(--text-muted)]">
            Same item prices, different Bitcoin price. Your saved goals stay unchanged.
          </p>
        </div>
        <label className="w-full text-sm sm:max-w-60">
          Hypothetical BTC price in USD
          <input className="field mt-2 w-full text-base" inputMode="decimal" value={draft}
            aria-invalid={!target} onChange={event => setDraft(event.target.value)} />
        </label>
      </div>
      {!target ? (
        <p role="status" className="mt-3 text-sm text-[var(--accent-text)]">Enter a price from $1 to $1 trillion.</p>
      ) : (
        <ul className="mt-5 divide-y divide-[var(--line)]">
          {goals.map(goal => {
            const currency = normalizeCurrencyCode(goal.scenario.currencyCode);
            const row = compareGoal(goal, prices[currency], target);
            return (
              <li key={goal.id} className="grid items-center gap-3 py-4 md:grid-cols-[1fr_2fr]">
                <div className="min-w-0">
                  <p className="font-medium [overflow-wrap:anywhere]">{goal.scenario.itemName}</p>
                  <p className="mt-1 text-sm text-[var(--text-muted)]">
                    {formatCurrency(goal.scenario.currentItemPriceUSD, currency)}
                    {goal.scenario.purchaseType === "monthly" ? " / month" : " once"}
                  </p>
                </div>
                {row ? (
                  <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-sm sm:gap-5">
                    <div className="min-w-0 [overflow-wrap:anywhere]">
                      <p className="text-xs text-[var(--text-muted)]">{row.source} at {formatCurrency(row.reference, row.currency)}</p>
                      <p className="mt-1 font-medium sm:text-lg">{formatBTCAmount(row.before)} BTC</p>
                    </div>
                    <ArrowRight size={17} aria-hidden />
                    <div className="min-w-0 [overflow-wrap:anywhere]">
                      <p className="text-xs text-[var(--text-muted)]">At {formatCurrency(target)} USD</p>
                      <p className="mt-1 font-medium text-[var(--accent-text)] sm:text-lg">{formatBTCAmount(row.after)} BTC</p>
                    </div>
                  </div>
                ) : <p className="muted text-sm">Waiting for a usable {currency} quote.</p>}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
