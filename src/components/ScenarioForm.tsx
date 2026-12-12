"use client";

import { useState } from "react";
import { RotateCcw, Settings2 } from "lucide-react";
import {
  currencyMetadata,
  formatCurrency,
  normalizeCurrencyCode,
  parseCurrencyInputDraft,
} from "@/lib/currency";
import { isProjectionInRange } from "@/lib/share-url";
import { parseNumericInputDraft } from "@/lib/numeric-input";
import type { ScenarioInput } from "@/lib/types";
import type { BTCPriceLoadState } from "./CalculatorExperience";

type ScenarioFormProps = {
  value: ScenarioInput;
  onReset: () => void;
  btcPriceStatus: BTCPriceLoadState;
  btcPriceWasManuallyEdited: boolean;
  multiCurrencyEnabled: boolean;
  onCurrencyChange: (currencyCode: ScenarioInput["currencyCode"]) => void;
  onItemPriceManualChange: () => void;
  onBTCPriceManualChange: () => void;
  onChange: (value: ScenarioInput) => void;
};

type NumericField = Extract<
  keyof ScenarioInput,
  | "currentItemPriceUSD"
  | "currentBTCPriceUSD"
  | "years"
  | "itemInflationRate"
  | "btcGrowthRate"
>;

const fieldMinimums: Partial<Record<NumericField, number>> = {
  currentItemPriceUSD: 0,
  currentBTCPriceUSD: 1,
  years: 0,
  itemInflationRate: -99.9,
  btcGrowthRate: -99.9,
};

export function ScenarioForm({
  value,
  onReset,
  btcPriceStatus,
  btcPriceWasManuallyEdited,
  multiCurrencyEnabled,
  onCurrencyChange,
  onItemPriceManualChange,
  onBTCPriceManualChange,
  onChange,
}: ScenarioFormProps) {
  const currency = normalizeCurrencyCode(value.currencyCode);
  const [draft, setDraft] = useState<{
    field: NumericField;
    text: string;
  } | null>(null);
  function numberField(field: NumericField, label: string) {
    const money =
      field === "currentItemPriceUSD" || field === "currentBTCPriceUSD";
    const locale = money ? currencyMetadata[currency].locale : "en-US";
    const current = value[field];
    const formatted = current.toLocaleString(locale, {
      useGrouping: money,
      maximumFractionDigits: money ? currencyMetadata[currency].minorUnits : 5,
    });
    return (
      <input
        id={field}
        aria-label={label}
        inputMode="decimal"
        type="text"
        value={draft?.field === field ? draft.text : formatted}
        onFocus={(e) => {
          e.target.select();
        }}
        onBlur={() => setDraft(null)}
        onChange={(e) => {
          const text = e.target.value;
          setDraft({ field, text });
          if (field === "currentItemPriceUSD") onItemPriceManualChange();
          if (field === "currentBTCPriceUSD") onBTCPriceManualChange();
          const parsed = money
            ? parseCurrencyInputDraft(text, currency)
            : parseNumericInputDraft(text);
          if (parsed === null) return;
          const max = money ? 1e15 : field === "years" ? 100 : 1000;
          const bounded = Math.min(
            max,
            Math.max(fieldMinimums[field] ?? 0, parsed),
          );
          const next = { ...value, [field]: bounded };
          if (isProjectionInRange(next)) onChange(next);
        }}
      />
    );
  }
  const sliders = [
    ["years", "Time horizon", 0, 20, 1],
    ["itemInflationRate", "Annual item inflation", -10, 20, 0.1],
    ["btcGrowthRate", "Annual BTC growth", -25, 60, 0.1],
  ] as const;
  return (
    <section className="studio-controls" aria-label="Scenario inputs">
      <div className="item-control">
        <div className="split">
          <label htmlFor="itemName">Item name</label>
          <button
            type="button"
            aria-label="Reset scenario"
            title="Reset scenario"
            onClick={onReset}
            className="icon-control"
          >
            <RotateCcw size={17} />
          </button>
        </div>
        <input
          id="itemName"
          className="field"
          required
          maxLength={90}
          pattern=".*\S.*"
          placeholder="Name your expense"
          value={value.itemName}
          onChange={(e) => onChange({ ...value, itemName: e.target.value })}
        />
      </div>
      <div className="amount-controls">
        <div className="price-input">
          <label htmlFor="currentItemPriceUSD">
            {value.purchaseType === "monthly" ? "Monthly price" : "Item price"}
          </label>
          <div className="split">
            <b aria-hidden="true">
              {
                new Intl.NumberFormat(currencyMetadata[currency].locale, {
                  style: "currency",
                  currency,
                  currencyDisplay: "narrowSymbol",
                })
                  .formatToParts(1)
                  .find((part) => part.type === "currency")?.value
              }
            </b>
            {numberField(
              "currentItemPriceUSD",
              "Current item price in " + currency,
            )}
            <span>{currency}</span>
          </div>
        </div>
        {sliders.map(([field, label, min, max, step]) => (
          <div key={field} className="slider-field">
            <div className="split">
              <label htmlFor={field}>{label}</label>
              <div>
                {numberField(field, label)}
                <span>
                  {field === "years"
                    ? value.years === 1
                      ? "year"
                      : "years"
                    : "%"}
                </span>
              </div>
            </div>
            <input
              type="range"
              aria-label={label + " slider"}
              step={step}
              min={Math.min(min, value[field])}
              max={Math.max(max, value[field])}
              value={value[field]}
              onChange={(e) => {
                const next = { ...value, [field]: Number(e.target.value) };
                if (isProjectionInRange(next)) onChange(next);
              }}
            />
          </div>
        ))}
        <div
          className="segments frequency"
          role="group"
          aria-label="Purchase type"
        >
          {(["one-time", "monthly"] as const).map((type) => (
            <button
              type="button"
              key={type}
              aria-pressed={type === value.purchaseType}
              onClick={() => onChange({ ...value, purchaseType: type })}
            >
              {type === "one-time" ? "One-time" : "Monthly"}
            </button>
          ))}
        </div>
        <details className="price-settings">
          <summary>
            <Settings2 size={16} /> Bitcoin price
            {multiCurrencyEnabled ? " & currency" : ""}
            <span>{formatCurrency(value.currentBTCPriceUSD, currency)}</span>
          </summary>
          {multiCurrencyEnabled && (
            <label>
              Local currency
              <select
                id="currencyCode"
                className="field"
                value={currency}
                disabled={btcPriceStatus.status === "loading"}
                onChange={(e) =>
                  onCurrencyChange(normalizeCurrencyCode(e.target.value))
                }
              >
                {Object.entries(currencyMetadata).map(([code, c]) => (
                  <option key={code} value={code}>
                    {code} · {c.label}
                  </option>
                ))}
              </select>
              <small>
                Fiat reference rates are educational, not executable exchange
                quotes.
              </small>
            </label>
          )}
          <label htmlFor="currentBTCPriceUSD">
            Current Bitcoin price in {currency}
          </label>
          <div className="field">
            {numberField(
              "currentBTCPriceUSD",
              "Current Bitcoin price in " + currency,
            )}
          </div>
        </details>
        <BTCPriceStatusNote
          btcPriceStatus={btcPriceStatus}
          btcPriceWasManuallyEdited={btcPriceWasManuallyEdited}
        />
      </div>
    </section>
  );
}

function BTCPriceStatusNote({
  btcPriceStatus,
  btcPriceWasManuallyEdited,
}: {
  btcPriceStatus: BTCPriceLoadState;
  btcPriceWasManuallyEdited: boolean;
}) {
  if (btcPriceWasManuallyEdited) {
    return (
      <span className="mt-2 block text-xs leading-5 text-[var(--accent-text)]">
        Manual BTC price active. Live updates will not replace this value.
      </span>
    );
  }

  if (btcPriceStatus.status === "loading") {
    return (
      <span className="mt-2 block text-xs leading-5 text-[var(--text-muted)]">
        Loading live BTC price...
      </span>
    );
  }

  if (btcPriceStatus.status === "error") {
    return (
      <span className="mt-2 block text-xs leading-5 text-[var(--accent-text)]">
        Live price unavailable. Your current BTC value is still editable.
      </span>
    );
  }

  const { data } = btcPriceStatus;
  const updatedAt = data.lastUpdatedAt
    ? new Intl.DateTimeFormat("en-US", {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(data.lastUpdatedAt))
    : "update time unavailable";

  if (data.manualPriceRequired) {
    return (
      <span className="mt-2 block text-xs leading-5 text-[var(--accent-text)]">
        The local-currency reference rate is unavailable. Enter a Bitcoin price
        in {data.currencyCode} manually; the app will not label it as live.
      </span>
    );
  }

  if (data.status === "fallback") {
    return (
      <span className="mt-2 block text-xs leading-5 text-[var(--accent-text)]">
        Reference pricing is unavailable. Keeping your current editable BTC
        value; {formatCurrency(data.fallbackPrice, data.currencyCode)} remains
        the fallback reference.
      </span>
    );
  }

  return (
    <span className="mt-2 block text-xs leading-5 text-[var(--text-muted)]">
      CoinGecko BTC price loaded
      {data.stale ? " but may be stale" : ""}: updated {updatedAt}.
      {data.currencyCode !== "USD" && data.fiatRateProvider
        ? ` ${data.currencyCode} conversion uses ${data.fiatRateProvider} reference rates.`
        : ""}
    </span>
  );
}
