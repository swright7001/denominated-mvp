"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Plus, ArrowUpRight, Share2, SlidersHorizontal } from "lucide-react";
import { StudioChart } from "./StudioChart";
import { PresetScenarioGrid } from "./PresetScenarioGrid";
import { applyBTCPriceToScenarios } from "@/lib/live-scenarios";
import { trackProductEvent } from "@/lib/product-analytics";
import "./calculator.css";
import { track } from "@vercel/analytics";
import dynamic from "next/dynamic";
import { canRestoreDraft } from "@/lib/scenario-entry";
import {
  parseScenarioSearchParams,
  scenarioToSearchParams,
} from "@/lib/share-url";
import { normalizeScenario } from "@/lib/scenario-validation";
import { calculateScenario } from "@/lib/calculations";
import { normalizeCurrencyCode, roundCurrencyAmount } from "@/lib/currency";
import { defaultScenario, scenarios, getScenario } from "@/lib/scenarios";
import type { BTCPriceResult } from "@/lib/btc-price";
import type { ScenarioInput } from "@/lib/types";
import { AssumptionsPanel } from "./AssumptionsPanel";

import { CopyScenarioLinkButton } from "./CopyScenarioLinkButton";
import { CopyTweetButton } from "./CopyTweetButton";
import { DownloadResultImageButton } from "./DownloadResultImageButton";
import { OpportunityCostCard } from "./OpportunityCostCard";
import { ResultCards } from "./ResultCards";
import { SaveScenarioButton } from "./SaveScenarioButton";
import { ScenarioForm } from "./ScenarioForm";
import { ShareableResultCard } from "./ShareableResultCard";
const BTCComparisonChart = dynamic(
  () => import("./BTCComparisonChart").then((m) => m.BTCComparisonChart),
  {
    loading: () => (
      <p role="status" className="grid h-96 place-items-center muted">
        Loading chart. Your results are ready above.
      </p>
    ),
  },
);
const draftKey = "denominated.calculatorDraft.v1";

type CalculatorExperienceProps = {
  isCustom?: boolean;
  initialScenario?: ScenarioInput;
  hasSharedScenario?: boolean;
  realAccountsEnabled?: boolean;
  isSignedIn?: boolean;
  multiCurrencyEnabled?: boolean;
};

export function CalculatorExperience({
  isCustom = false,
  initialScenario = defaultScenario,
  hasSharedScenario = false,
  realAccountsEnabled = false,
  isSignedIn = false,
  multiCurrencyEnabled = false,
}: CalculatorExperienceProps) {
  const params = useSearchParams();
  const view = params.get("view");
  const restore = canRestoreDraft(hasSharedScenario, params.get("preset"));
  // Keep unsaved inputs out of the address bar. A fresh visit starts in the editor.
  const [hasCalculated, setHasCalculated] = useState(false);
  const showResults = hasCalculated && view === "results";
  const [scenario, setScenario] = useState<ScenarioInput>({
    ...initialScenario,
    currencyCode: normalizeCurrencyCode(initialScenario.currencyCode),
  });
  const [btcPriceStatus, setBtcPriceStatus] = useState<BTCPriceLoadState>({
    status: "loading",
  });
  const [btcPriceWasManuallyEdited, setBtcPriceWasManuallyEdited] =
    useState(hasSharedScenario);
  const [isReady, setIsReady] = useState(false);
  const [formKey, setFormKey] = useState(0);
  const [resetCount, setResetCount] = useState(0);
  const priceRequest = useRef<AbortController | null>(null);
  const btcPriceWasEdited = useRef(hasSharedScenario);
  const itemPriceWasEdited = useRef(hasSharedScenario);
  const result = useMemo(() => calculateScenario(scenario), [scenario]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (restore) {
        try {
          const saved = sessionStorage.getItem(draftKey);
          const draft = saved
            ? parseScenarioSearchParams(saved, initialScenario)
            : null;
          if (draft) {
            btcPriceWasEdited.current = true;
            itemPriceWasEdited.current = true;
            setBtcPriceWasManuallyEdited(true);
            setScenario(draft);
          }
        } catch {
          /* Private browsing can disable storage. */
        }
      }
      setIsReady(true);
    });
    return () => cancelAnimationFrame(frame);
  }, [restore, initialScenario]);

  useEffect(() => {
    if (!isReady) return;
    try {
      sessionStorage.setItem(
        draftKey,
        scenarioToSearchParams(scenario).toString(),
      );
    } catch {
      /* Keep the free calculator usable without session storage. */
    }
  }, [isReady, scenario]);

  useEffect(() => {
    const controller = new AbortController();
    priceRequest.current = controller;

    async function loadBTCPrice() {
      try {
        const currencyCode = normalizeCurrencyCode(
          initialScenario.currencyCode,
        );
        const response = await fetch(
          `/api/prices/bitcoin?currency=${currencyCode}`,
          {
            signal: controller.signal,
          },
        );

        if (!response.ok) {
          throw new Error("Live BTC price request failed");
        }

        const data = (await response.json()) as BTCPriceResult;
        setBtcPriceStatus({ status: "ready", data });

        if (!btcPriceWasEdited.current && data.status !== "fallback") {
          setScenario((current) => ({
            ...current,
            currentBTCPriceUSD: Math.round(data.price),
          }));
        }
      } catch (error) {
        if (controller.signal.aborted) return;

        setBtcPriceStatus({
          status: "error",
          message:
            error instanceof Error
              ? error.message
              : "Live BTC price request failed",
        });
      }
    }

    loadBTCPrice();

    return () => priceRequest.current?.abort();
  }, [initialScenario.currencyCode, resetCount]);

  async function changeCurrency(
    nextCurrencyValue: ScenarioInput["currencyCode"],
  ) {
    const nextCurrency = normalizeCurrencyCode(nextCurrencyValue);
    const currentCurrency = normalizeCurrencyCode(scenario.currencyCode);
    if (nextCurrency === currentCurrency) return;

    priceRequest.current?.abort();
    const controller = new AbortController();
    priceRequest.current = controller;
    setBtcPriceStatus({ status: "loading" });

    try {
      const response = await fetch(
        `/api/prices/bitcoin?currency=${nextCurrency}`,
        { cache: "no-store", signal: controller.signal },
      );
      if (!response.ok) throw new Error("Currency reference request failed");

      const data = (await response.json()) as BTCPriceResult;
      setBtcPriceStatus({ status: "ready", data });

      const hasManualValues =
        itemPriceWasEdited.current || btcPriceWasEdited.current;
      const shouldConvert =
        !hasManualValues ||
        window.confirm(
          `Convert your current values from ${currentCurrency} to ${nextCurrency} using the current reference rate? Cancel keeps the numbers unchanged.`,
        );

      setScenario((current) => {
        if (!shouldConvert || data.manualPriceRequired) {
          return { ...current, currencyCode: nextCurrency };
        }

        const conversionRate =
          data.price / Math.max(current.currentBTCPriceUSD, 1);
        return {
          ...current,
          currencyCode: nextCurrency,
          currentItemPriceUSD: roundCurrencyAmount(
            current.currentItemPriceUSD * conversionRate,
            nextCurrency,
          ),
          currentBTCPriceUSD: roundCurrencyAmount(data.price, nextCurrency),
        };
      });

      btcPriceWasEdited.current =
        !shouldConvert || Boolean(data.manualPriceRequired);
      itemPriceWasEdited.current = !shouldConvert && itemPriceWasEdited.current;
      setBtcPriceWasManuallyEdited(btcPriceWasEdited.current);
      track("calculator_currency_changed", {
        currencyCode: nextCurrency,
        providerStatus: data.fiatRateStatus ?? data.status,
        surface: "calculator",
      });
    } catch (error) {
      if (controller.signal.aborted) return;
      setScenario((current) => ({ ...current, currencyCode: nextCurrency }));
      setBtcPriceWasManuallyEdited(true);
      btcPriceWasEdited.current = true;
      setBtcPriceStatus({
        status: "error",
        message:
          error instanceof Error
            ? error.message
            : "Currency reference request failed",
      });
      track("calculator_currency_changed", {
        currencyCode: nextCurrency,
        providerStatus: "error",
        surface: "calculator",
      });
    }
  }

  useEffect(() => {
    if (isCustom && isReady && !hasCalculated)
      document.getElementById("itemName")?.focus({ preventScroll: true });
  }, [isCustom, isReady, hasCalculated]);

  function changeView(results: boolean) {
    if (results) {
      const invalid = document.querySelector<HTMLInputElement>(
        '.studio-controls [aria-invalid="true"]',
      );
      if (invalid) {
        const details = invalid.closest("details");
        if (details) details.open = true;
        invalid.focus();
        return;
      }
      if (!scenario.itemName.trim()) {
        const field = document.getElementById(
          "itemName",
        ) as HTMLInputElement | null;
        field?.focus();
        field?.reportValidity();
        return;
      }
      setScenario(normalizeScenario(scenario));
      // The default car and renamed/custom goals are not explicit preset selections.
      const preset = getScenario(params.get("preset") ?? "");
      trackProductEvent({
        preset: !hasSharedScenario && preset?.itemName === scenario.itemName ? preset.slug : undefined,
        event: "calculator_used",
        source: hasSharedScenario ? "shared" : "direct",
      });
    }
    setHasCalculated(true);
    const url = new URL(window.location.href);
    if (results) url.searchParams.set("view", "results");
    else url.searchParams.delete("view");
    window.history.pushState(null, "", url);
  }

  useEffect(() => {
    if (hasCalculated) window.scrollTo(0, 0);
    if (!showResults) {
      if (hasCalculated)
        document
          .querySelector<HTMLElement>(".studio-title h1")
          ?.focus({ preventScroll: true });
      return;
    }
    document
      .querySelector<HTMLElement>(".finding h1")
      ?.focus({ preventScroll: true });
  }, [hasCalculated, showResults]);

  const reference =
    btcPriceStatus.status === "ready"
      ? btcPriceStatus.data.priceUSD
      : defaultScenario.currentBTCPriceUSD;
  const examples = applyBTCPriceToScenarios(
    scenarios.filter((a) => a.itemName !== scenario.itemName),
    reference,
  );

  function reset() {
    setFormKey((k) => k + 1);
    const manual = hasSharedScenario;
    btcPriceWasEdited.current = manual;
    itemPriceWasEdited.current = manual;
    setBtcPriceWasManuallyEdited(manual);
    priceRequest.current?.abort();
    setScenario({
      ...initialScenario,
      currencyCode: normalizeCurrencyCode(initialScenario.currencyCode),
    });
    setBtcPriceStatus({ status: "loading" });
    setResetCount((n) => n + 1);
  }
  return (
    <div className="container calculator" data-calculator-ready={isReady}>
      <noscript>Enable JavaScript to edit this calculator.</noscript>
      {!isReady && (
        <p role="status" className="sr-only">
          Loading calculator
        </p>
      )}
      <fieldset disabled={!isReady} className="min-w-0 p-0 border-0">
        {!showResults ? (
          <div className="studio">
            <div className="studio-title split">
              <h1 tabIndex={-1}>
                Scenario <em>calculator</em>
              </h1>
              <button
                className="outline-button"
                aria-label="New scenario"
                title="New scenario"
                onClick={() => {
                  setFormKey((k) => k + 1);
                  itemPriceWasEdited.current = true;
                  setScenario({
                    ...defaultScenario,
                    itemName: "",
                    currentItemPriceUSD: 0,
                    currencyCode: scenario.currencyCode,
                    currentBTCPriceUSD: scenario.currentBTCPriceUSD,
                  });
                  requestAnimationFrame(() =>
                    document.getElementById("itemName")?.focus(),
                  );
                }}
              >
                <Plus size={18} />
                <span>New scenario</span>
              </button>
            </div>
            <div className="workbench">
              <ScenarioForm
                key={formKey}
                value={scenario}
                onReset={reset}
                btcPriceStatus={btcPriceStatus}
                btcPriceWasManuallyEdited={btcPriceWasManuallyEdited}
                multiCurrencyEnabled={multiCurrencyEnabled}
                onCurrencyChange={changeCurrency}
                onItemPriceManualChange={() => {
                  itemPriceWasEdited.current = true;
                }}
                onBTCPriceManualChange={() => {
                  btcPriceWasEdited.current = true;
                  setBtcPriceWasManuallyEdited(true);
                }}
                onChange={setScenario}
              />
              <StudioChart
                scenario={scenario}
                result={result}
                showResults={() => changeView(true)}
              />
            </div>
            <div className="other-scenarios split">
              <span>Try another</span>
              {examples.slice(0, 4).map((a) => (
                <Link key={a.slug} href={"/calculator?preset=" + a.slug}>
                  {a.itemName}
                </Link>
              ))}
              <Link
                className="copper-text inline-flex items-center gap-1"
                href="/examples"
              >
                All examples <ArrowUpRight size={16} />
              </Link>
            </div>
          </div>
        ) : (
          <>
            <div id="scenario-results" className="split result-context">
              <button onClick={() => changeView(false)} title="Edit scenario">
                <SlidersHorizontal size={19} className="shrink-0 copper-text" />
                {scenario.itemName}
              </button>
              <div className="result-actions">
                <SaveScenarioButton
                  scenario={scenario}
                  realAccountsEnabled={realAccountsEnabled}
                  isSignedIn={isSignedIn}
                />
                <button
                  className="icon-control outline-button"
                  aria-label="Share results"
                  title="Share results"
                  onClick={() => {
                    const section = document.getElementById("share-options");
                    section?.focus({ preventScroll: true });
                    section?.scrollIntoView({ block: "start" });
                  }}
                >
                  <Share2 size={18} />
                </button>
              </div>
            </div>
            <ResultCards
              scenario={scenario}
              result={result}
              onYears={(years) =>
                setScenario((current) => ({ ...current, years }))
              }
              edit={() => changeView(false)}
            />
            <section id="share-options" tabIndex={-1} className="share-options">
              <div>
                <h2>Share your results</h2>
                <div className="flex flex-wrap gap-3">
                  <DownloadResultImageButton scenario={scenario} />
                  <CopyTweetButton scenario={scenario} result={result} />
                  <CopyScenarioLinkButton scenario={scenario} />
                </div>
              </div>
              <ShareableResultCard scenario={scenario} result={result} />
            </section>
            <div className="grid min-w-0 gap-5 lg:grid-cols-2">
              <OpportunityCostCard scenario={scenario} result={result} />
              <AssumptionsPanel scenario={scenario} />
            </div>
            <details className="my-7">
              <summary className="mb-4 copper-text">
                Detailed cost chart
              </summary>
              <BTCComparisonChart scenario={scenario} result={result} />
            </details>
            <section className="mb-10">
              <div className="split mb-5">
                <h2 className="text-3xl">More scenarios</h2>
                <Link className="copper-text" href="/examples">
                  All examples
                </Link>
              </div>
              <PresetScenarioGrid
                scenarios={examples}
                limit={3}
                analyticsSurface="examples"
              />
            </section>
          </>
        )}
      </fieldset>
    </div>
  );
}

export type BTCPriceLoadState =
  | { status: "loading" }
  | { status: "ready"; data: BTCPriceResult }
  | { status: "error"; message: string };
