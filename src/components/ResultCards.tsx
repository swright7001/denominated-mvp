"use client";

import { useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { duration, formatBTC } from "@/lib/calculations";
import { formatCurrency, normalizeCurrencyCode } from "@/lib/currency";
import {
  projectionPoints,
  changePercent,
  signedPercent,
} from "@/lib/scenario-entry";
import type { ScenarioInput, ScenarioResult } from "@/lib/types";

type Props = { scenario: ScenarioInput; result: ScenarioResult };

export function ResultCards({
  scenario,
  result,
  onYears,
  edit,
}: Props & {
  onYears: (years: number) => void;
  edit: () => void;
}) {
  const code = normalizeCurrencyCode(scenario.currencyCode);
  const money = (n: number) => formatCurrency(n, code);
  const period = scenario.purchaseType === "monthly" ? " / month" : "";
  const time = duration(scenario.years);
  const btc = result.btcCostChangePercent;
  const fiat = changePercent(
    scenario.currentItemPriceUSD,
    result.futureItemPriceUSD,
  );
  const years = [...new Set([1, 3, 5, 10, scenario.years])].sort(
    (a, b) => a - b,
  );
  return (
    <>
      <section className="insight">
        <div className="finding">
          <div className="kicker">{time} from today</div>
          <h1 tabIndex={-1}>
            {Math.abs(btc) < 0.05 ? (
              <em>No change</em>
            ) : (
              <>
                {Math.abs(btc).toFixed(1)}% <em>{btc < 0 ? "less" : "more"}</em>
              </>
            )}
            <br />
            in Bitcoin.
          </h1>
          <p>
            With {scenario.itemInflationRate}% annual inflation and{" "}
            {scenario.btcGrowthRate}% annual Bitcoin growth, the{" "}
            {scenario.purchaseType === "monthly" ? "monthly " : ""}
            {code === "USD" ? "dollar" : code} cost would{" "}
            {Math.abs(fiat) < 0.05 ? (
              "stay flat"
            ) : (
              <>
                {fiat < 0 ? "fall" : "rise"} by{" "}
                <strong>{Math.abs(fiat).toFixed(1)}%</strong>
              </>
            )}
            .
          </p>
          <button className="copper-button" onClick={edit}>
            <SlidersHorizontal size={18} /> Adjust scenario
          </button>
        </div>
        <div className="plot">
          <div className="split">
            <span>Change in cost</span>
            <div className="segments" role="group" aria-label="Time horizon">
              {years.map((y) => (
                <button
                  key={y}
                  aria-pressed={y === scenario.years}
                  onClick={() => onYears(y)}
                >
                  {y}Y
                </button>
              ))}
            </div>
          </div>
          <ChangeGraph scenario={scenario} result={result} />
        </div>
      </section>
      <dl className="readouts">
        <div>
          <dt>Today</dt>
          <dd>{formatBTC(result.currentItemCostBTC)} BTC</dd>
          <dd>
            {money(scenario.currentItemPriceUSD)}
            {period}
          </dd>
        </div>
        <div>
          <dt>In {time}</dt>
          <dd>{formatBTC(result.futureItemCostBTC)} BTC</dd>
          <dd>
            {money(result.futureItemPriceUSD)}
            {period}
          </dd>
        </div>
        <div>
          <dt>Bitcoin price in {time}</dt>
          <dd>{money(result.futureBTCPriceUSD)}</dd>
          <dd>From {money(scenario.currentBTCPriceUSD)} today</dd>
        </div>
      </dl>
    </>
  );
}

function ChangeGraph({ scenario, result }: Props) {
  const [hover, setHover] = useState<number | null>(null);
  const code = normalizeCurrencyCode(scenario.currencyCode);
  const data = projectionPoints(scenario.years, result);
  const point = hover === null ? undefined : data[hover];
  const series = [
    {
      name: code === "USD" ? "Dollars" : code,
      color: "var(--price-down)",
      values: data.map((p) =>
        changePercent(scenario.currentItemPriceUSD, p.usdCost),
      ),
    },
    {
      name: "Bitcoin",
      color: "var(--accent-text)",
      values: data.map((p) =>
        changePercent(result.currentItemCostBTC, p.btcCost),
      ),
    },
  ];
  const values = series.flatMap((s) => s.values);
  const top = Math.max(...values, 4),
    bottom = Math.min(...values, -4);
  const x = (year: number) => 9 + (390 * year) / (scenario.years || 1);
  const y = (val: number) => 24 + (180 * (top - val)) / (top - bottom);
  const ends = series.map((s) => y(s.values.at(-1) ?? 0));
  const ticks = data.filter(
    (p, i) =>
      !i ||
      i === data.length - 1 ||
      (i % Math.ceil(scenario.years / 5) === 0 &&
        scenario.years - i >= scenario.years / 6),
  );
  return (
    <div
      className="linegraph"
      onPointerLeave={() => setHover(null)}
      onPointerMove={(e) => {
        const box = e.currentTarget.getBoundingClientRect();
        const year =
          ((((e.clientX - box.x) / box.width) * 520 - 9) / 390) *
          scenario.years;
        const closest = data.reduce(
          (best, p, i) =>
            Math.abs(p.year - year) < Math.abs(data[best].year - year)
              ? i
              : best,
          0,
        );
        setHover(closest);
      }}
    >
      <svg
        role="img"
        aria-label={series
          .map((s) => s.name + " " + signedPercent(s.values.at(-1) ?? 0))
          .join(", ")}
        viewBox="0 0 520 266"
      >
        {Array.from({ length: 11 }, (_, i) => (
          <path
            key={i}
            d={"M" + (9 + i * 39) + " 4v224"}
            stroke="var(--chart-grid)"
            strokeDasharray="2 4"
          />
        ))}
        <path
          d={"M9 " + y(0) + " H399"}
          stroke="var(--text-subtle)"
          strokeDasharray="4 4"
        />
        {series.map(({ name, color, values }, i) => {
          const path = data
            .map((p, j) => (j ? "L" : "M") + x(p.year) + " " + y(values[j]))
            .join(" ");
          const last = values.at(-1) ?? 0;
          const label =
            Math.abs(ends[0] - ends[1]) < 47
              ? Math.min(184, Math.max(45, (ends[0] + ends[1]) / 2)) +
                (i ? 24 : -24)
              : ends[i];
          const percent = signedPercent(last);
          return (
            <g key={name} fill={color}>
              <defs>
                <linearGradient
                  id={"cost-" + i}
                  x1="0"
                  x2="0"
                  y1={last > 0 ? 0 : 1}
                  y2={last > 0 ? 1 : 0}
                >
                  <stop stopColor={color} stopOpacity=".23" />
                  <stop offset="1" stopColor={color} stopOpacity=".01" />
                </linearGradient>
              </defs>
              <path
                fill={"url(#cost-" + i + ")"}
                d={
                  path +
                  "L" +
                  x(scenario.years) +
                  " " +
                  y(0) +
                  "L9 " +
                  y(0) +
                  " Z"
                }
              />
              <path
                d={path}
                stroke={color}
                strokeWidth="2.6"
                fill="none"
                strokeDasharray={
                  i && series[0].values.at(-1) === last ? "6 6" : undefined
                }
              />
              <circle cx={x(scenario.years)} cy={ends[i]} r="9" opacity=".14" />
              <circle cx={x(scenario.years)} cy={ends[i]} r="4" />
              <text x="415" y={label - 4}>
                {name}
              </text>
              <text
                x="415"
                y={label + 17}
                fontWeight="550"
                textLength={percent.length > 8 ? 100 : undefined}
                lengthAdjust="spacingAndGlyphs"
              >
                {percent}
              </text>
            </g>
          );
        })}
        <circle cx="9" cy={y(0)} r="5" fill="var(--text-primary)" />
        {ticks.map((p) => (
          <text
            key={p.year}
            x={x(p.year)}
            y="257"
            textAnchor={p.year ? "middle" : "start"}
            fill="var(--text-muted)"
          >
            {p.year ? "Yr " + p.year : "Today"}
          </text>
        ))}
        {point && (
          <path d={"M" + x(point.year) + " 0v230"} stroke="var(--text-muted)" />
        )}
      </svg>
      {point && (
        <div className="graph-note">
          {point.year ? "Year " + point.year : "Today"} ·{" "}
          {formatCurrency(point.usdCost, code)} · {formatBTC(point.btcCost)} BTC
        </div>
      )}
    </div>
  );
}
