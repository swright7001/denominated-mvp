"use client";

import { use, useCallback, useState } from "react";
import {
  ArrowRight,
  Car,
  ChevronDown,
  GraduationCap,
  Home,
  Laptop,
  Building2,
  Plus,
  Sparkles,
  Sunrise,
} from "lucide-react";
import { QuoteBoundary } from "./QuoteBoundary";
import type { HomePrice } from "./Layout";
import { duration, formatBTC } from "@/lib/calculations";
import { formatCurrency } from "@/lib/currency";
import { scenarios } from "@/lib/scenarios";
import { TrackedLink } from "./TrackedLink";
import "./horizon.css";

const subjects: Record<string, string> = {
  vacation: "a vacation",
  "tesla-model-3": "a Tesla",
  "median-us-house": "a home",
  rent: "rent",
  wedding: "a wedding",
  childcare: "childcare",
  "elder-care": "elder care",
  laptop: "a laptop",
  "college-tuition": "college",
  "dividend-stock-portfolio": "a portfolio",
  "starting-a-business": "a business",
  "emergency-fund": "an emergency fund",
};
const shortcuts = [
  ["median-us-house", "A home", Home],
  ["tesla-model-3", "A car", Car],
  ["college-tuition", "College", GraduationCap],
  ["wedding", "A wedding", Sparkles],
  ["rent", "Monthly rent", Building2],
  ["laptop", "A laptop", Laptop],
] as const;

function BitcoinCost({
  amount,
  price,
}: {
  amount: number;
  price: HomePrice;
}) {
  const { priceUSD } = "then" in price ? use(price) : price;
  return <>or {formatBTC(amount / priceUSD)} BTC today</>;
}

export function Horizon({ price }: { price: HomePrice }) {
  const [item, setItem] = useState(
    () => scenarios.find((s) => s.slug === "vacation") ?? scenarios[0],
  );
  const [years, setYears] = useState(item.years);
  // Capture native selections made while the browser was downloading React.
  const readExpense = useCallback((select: HTMLSelectElement | null) => {
    if (!select) return;
    const selected = scenarios.find((s) => s.slug === select.value);
    if (selected) setItem(selected);
  }, []);
  const readYears = useCallback((select: HTMLSelectElement | null) => {
    if (select) setYears(Number(select.value));
  }, []);
  const subject = subjects[item.slug] ?? item.itemName;
  const amount = item.currentItemPriceUSD;
  return (
    <>
      <section className="vista">
        <div className="horizonlabel" aria-hidden="true">
          <span />
          <Sunrise size={28} />
          <span />
        </div>
        <h1 className={subject.length > 15 ? "long" : ""}>
          What could{" "}
          <label>
            {subject}
            <ChevronDown />
            <select
              aria-label="Expense"
              value={item.slug}
              ref={readExpense}
              onChange={(event) => readExpense(event.currentTarget)}
            >
              {scenarios.map((a) => (
                <option key={a.slug} value={a.slug}>
                  {a.itemName}
                </option>
              ))}
            </select>
          </label>
          <br />
          <span className={years > 9 ? "long-term" : undefined}>
            cost in{" "}
            <label>
              {duration(years)}
              <ChevronDown />
              <select
                aria-label="Time horizon"
                value={years}
                ref={readYears}
                onChange={(event) => readYears(event.currentTarget)}
              >
                {Array.from({ length: 20 }, (_, i) => (
                  <option key={i + 1} value={i + 1}>
                    {duration(i + 1)}
                  </option>
                ))}
              </select>
            </label>
            ?
          </span>
        </h1>
        <p>
          {item.slug === "vacation" ? "A week for two" : item.itemName} <i />{" "}
          {formatCurrency(amount)}
          {item.purchaseType === "monthly" ? " / mo" : ""}{" "}
          <QuoteBoundary
            key={"then" in price ? "stream" : "resolved"}
            fallback="· Loading BTC rate…"
            unavailable="· BTC rate unavailable"
          >
            <BitcoinCost amount={amount} price={price} />
          </QuoteBoundary>
        </p>
        <TrackedLink
          className="copper-button"
          analyticsEvent={{ event: "cta_clicked", cta: "hero_run_scenario" }}
          href={"/calculator?preset=" + item.slug + "&term=" + years}
        >
          Run a scenario <ArrowRight size={19} />
        </TrackedLink>
        <TrackedLink
          className="custom"
          analyticsEvent={{ event: "cta_clicked", cta: "hero_run_scenario" }}
          href={"/calculator?preset=custom&term=" + years}
        >
          <Plus size={16} /> My own expense
        </TrackedLink>
      </section>
      <section className="container horizon-plans">
        <div className="flex items-center justify-between gap-2">
          <h2>What’s on your horizon?</h2>
          <TrackedLink
            className="flex shrink-0 items-center gap-2 text-sm font-medium copper-text"
            href="/examples"
            analyticsEvent={{ event: "cta_clicked", cta: "hero_view_examples" }}
          >
            All examples <ArrowRight size={16} />
          </TrackedLink>
        </div>
        <div>
          {shortcuts.map(([slug, title, Icon]) => (
            <TrackedLink
              key={slug}
              href={"/calculator?preset=" + slug}
              analyticsEvent={{ event: "preset_opened", surface: "home" }}
            >
              <Icon size={26} strokeWidth={1.6} />
              {title}
            </TrackedLink>
          ))}
        </div>
      </section>
    </>
  );
}
