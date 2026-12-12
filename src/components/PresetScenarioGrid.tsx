"use client";

import Link from "next/link";
import { PriceBenchmark } from "@/components/PriceBenchmark";
import { getLatestPriceRecord } from "@/lib/price-history";
import {
  ArrowUpRight,
  BriefcaseBusiness,
  Building2,
  Car,
  GraduationCap,
  Heart,
  Home,
  Laptop,
  LineChart,
  Plane,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import { formatBTC } from "@/lib/calculations";
import { formatCurrency, normalizeCurrencyCode } from "@/lib/currency";
import { calculateScenario } from "@/lib/calculations";
import { Scenario } from "@/lib/types";
import { trackProductEvent } from "@/lib/product-analytics";

const icons = {
  BriefcaseBusiness,
  Building2,
  Car,
  GraduationCap,
  Heart,
  Home,
  Laptop,
  LineChart,
  Plane,
  ShieldCheck,
  Sparkles,
  Users,
};

export function PresetScenarioGrid({
  scenarios,
  limit,
  analyticsSurface,
}: {
  scenarios: Scenario[];
  limit?: number;
  analyticsSurface: "home" | "examples";
}) {
  const visible = limit ? scenarios.slice(0, limit) : scenarios;

  return (
    <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {visible.map((scenario) => {
        const Icon = icons[scenario.icon as keyof typeof icons] ?? Sparkles;
        const result = calculateScenario(scenario);
        const currencyCode = normalizeCurrencyCode(scenario.currencyCode);

        return (
          <article
            key={scenario.slug}
            className="panel group min-w-0 overflow-hidden rounded-lg transition hover:-translate-y-1 hover:border-[var(--accent-line-strong)]"
          >
            <Link
              key={scenario.slug}
              href={`/examples/${scenario.slug}`}
              className="block"
              onClick={() =>
                trackProductEvent({
                  event: "preset_opened",
                  surface: analyticsSurface,
                })
              }
            >
              <div className="relative overflow-hidden p-5">
                <div className="flex items-center justify-between gap-4">
                  <div className="text-[var(--accent-text)]">
                    <Icon size={25} strokeWidth={1.6} />
                  </div>
                  <span className="text-sm text-[var(--text-muted)]">
                    {scenario.category}
                  </span>
                </div>
                <h3 className="mt-6 text-xl font-medium text-[var(--text-primary)]">
                  {scenario.itemName}
                </h3>
                <p className="mt-1 text-sm text-[var(--text-muted)]">
                  {scenario.shortDescription}
                </p>
                <p className="mt-2 text-xs text-[var(--text-subtle)]">
                  {scenario.sourceCountry ?? "United States"} source ·{" "}
                  {scenario.sourceCurrencyCode ?? "USD"}
                </p>
                <div className="mt-5 flex items-end justify-between gap-3">
                  <div>
                    <p className="text-sm text-[var(--text-secondary)]">
                      {formatCurrency(
                        scenario.currentItemPriceUSD,
                        currencyCode,
                      )}{" "}
                      {getLatestPriceRecord(scenario.slug)?.unit ?? "budget"}
                    </p>
                    <p className="mt-1 text-2xl text-[var(--accent-text)]">
                      {formatBTC(result.currentItemCostBTC)} BTC
                    </p>
                  </div>
                  <span className="grid h-9 w-9 place-items-center rounded-full border border-[var(--accent-line)] text-[var(--accent-text)] transition group-hover:bg-[var(--accent-surface)]">
                    <ArrowUpRight size={17} />
                  </span>
                </div>
              </div>
            </Link>
            {analyticsSurface === "examples" && (
              <div className="px-5 pb-5">
                <PriceBenchmark slug={scenario.slug} />
              </div>
            )}
          </article>
        );
      })}
    </div>
  );
}
