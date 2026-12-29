"use client";

import { useId, useState } from "react";
import { ArrowRight } from "lucide-react";
import type { ScenarioInput, ScenarioResult } from "@/lib/types";
import { duration, formatBTC } from "@/lib/calculations";
import { formatCurrency, normalizeCurrencyCode } from "@/lib/currency";
import { changePercent, signedPercent } from "@/lib/scenario-entry";

export function StudioChart({
  scenario,
  result,
  showResults,
}: {
  scenario: ScenarioInput;
  result: ScenarioResult;
  showResults: () => void;
}) {
  const [bitcoin, setBitcoin] = useState(true);
  const [highlight, setHighlight] = useState<number | null>(null);
  const [focusedYear, setFocusedYear] = useState(0);
  const keyHint = useId();
  const code = normalizeCurrencyCode(scenario.currencyCode);
  const money = (n: number) => formatCurrency(n, code);
  const coins = (n: number) => formatBTC(n) + " BTC";
  const format = bitcoin ? coins : money;
  const key = bitcoin ? "btcCost" : "usdCost";
  const points = result.yearlyData;
  // Keep a tab stop when a shorter projection removes the last focused bar.
  const tabYear = Math.min(focusedYear, points.length - 1);
  const final = points[points.length - 1];
  const max = Math.max(...points.map((p) => p[key])) || 1;
  const current = points[0][key];
  const selected = highlight === null ? final : (points[highlight] ?? final);
  const change = changePercent(current, selected[key]);
  const interval = Math.max(1, Math.ceil(scenario.years / 5));
  return (
    <section aria-label="Cost projection" className="studio-output">
      <div className="split">
        <span>
          {selected.year ? "Cost in " + duration(selected.year) : "Cost today"}
        </span>
        <div role="group" aria-label="Chart units" className="segments">
          <button aria-pressed={bitcoin} onClick={() => setBitcoin(true)}>
            BTC
          </button>
          <button aria-pressed={!bitcoin} onClick={() => setBitcoin(false)}>
            {code}
          </button>
        </div>
      </div>
      <div className="studio-number">
        <strong>{format(selected[key])}</strong>
        <span>{signedPercent(change)}</span>
      </div>
      <p>
        Today &nbsp; {format(current)}
        {scenario.purchaseType === "monthly" ? " / month" : ""}
      </p>
      <div
        className="studio-bars"
        role="toolbar"
        aria-label="Projected costs by year"
        aria-describedby={keyHint}
        onPointerLeave={(event) =>
          setHighlight(event.currentTarget.querySelector(":focus-visible") ? tabYear : null)
        }
      >
        <span id={keyHint} className="year-key-hint">
          Use left and right arrows to explore years.
        </span>
        {points.map((p, i) => {
          const last = i === points.length - 1;
          const showLabel =
            !i ||
            last ||
            (i % interval === 0 && scenario.years - i >= scenario.years / 7);
          const label = i ? duration(p.year) : "Today";
          const description =
            label + ": " + money(p.usdCost) + " / " + coins(p.btcCost);
          return (
            <button
              key={i}
              title={description}
              aria-label={description}
              onPointerEnter={(e) => {
                if (e.pointerType === "mouse") setHighlight(i);
              }}
              tabIndex={i === tabYear ? 0 : -1}
              onFocus={() => {
                setFocusedYear(i);
                setHighlight(i);
              }}
              onKeyDown={(event) => {
                if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
                let next;
                switch (event.key) {
                  case "ArrowLeft": next = i - 1; break;
                  case "ArrowRight": next = i + 1; break;
                  case "Home": next = 0; break;
                  case "End": next = points.length - 1; break;
                  default: return;
                }
                event.preventDefault();
                event.currentTarget.parentElement?.querySelectorAll("button")[next]?.focus();
              }}
              onBlur={() => setHighlight(null)}
              onClick={() => setHighlight(i)}
              className={selected.year === p.year ? "selected" : undefined}
            >
              <span style={{ height: (100 * p[key]) / max + "%" }} />
              {showLabel && <small>{i ? p.year + "Y" : "Now"}</small>}
            </button>
          );
        })}
      </div>
      <div className="split projection-footer">
        <div>
          In {duration(scenario.years)}{" "}
          <b>{bitcoin ? money(final.usdCost) : coins(final.btcCost)}</b>
        </div>
        <button type="button" className="copper-button" onClick={showResults}>
          View results <ArrowRight size={18} />
        </button>
      </div>
    </section>
  );
}
