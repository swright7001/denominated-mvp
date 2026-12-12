"use client";

import { useState } from "react";
import { flushSync } from "react-dom";
import { RotateCcw, Settings2 } from "lucide-react";
import {
  currencyMetadata,
  formatCurrency,
  normalizeCurrencyCode,
  parseCurrencyInputDraft,
} from "@/lib/currency";
import {
  scenarioLimits,
  type NumericScenarioField as NumericField,
} from "@/lib/scenario-validation";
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
  const [drafts, setDrafts] = useState<Partial<Record<NumericField, string>>>(
    {},
  );
  const [errors, setErrors] = useState<Partial<Record<NumericField, string>>>(
    {},
  );
  function clear(field: NumericField) {
    setDrafts((d) => ({ ...d, [field]: undefined }));
    setErrors((e) => ({ ...e, [field]: undefined }));
  }
  function message(field: NumericField) {
    return (
      errors[field] && (
        <span id={field + "-error"} role="alert">
          {errors[field]}
        </span>
      )
    );
  }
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
        inputMode={field === "years" ? "numeric" : "decimal"}
        type="text"
        value={drafts[field] ?? formatted}
        aria-invalid={Boolean(errors[field])}
        aria-describedby={errors[field] ? field + "-error" : undefined}
        onFocus={(e) => {
          if (!errors[field]) {
            const raw = current.toLocaleString(locale, {
              useGrouping: false,
              maximumFractionDigits: 20,
            });
            // Select after the browser has the ungrouped value, so typing replaces it.
            flushSync(() => setDrafts((d) => ({ ...d, [field]: raw })));
          }
          e.target.select();
        }}
        onBlur={() => {
          if (!errors[field]) clear(field);
        }}
        onChange={(e) => {
          const text = e.target.value;
          setDrafts((d) => ({ ...d, [field]: text }));
          if (field === "currentItemPriceUSD") onItemPriceManualChange();
          if (field === "currentBTCPriceUSD") onBTCPriceManualChange();
          const parsed = money
            ? parseCurrencyInputDraft(text, currency)
            : parseNumericInputDraft(text);
          const { min, max } = scenarioLimits[field];
          if (
            parsed === null ||
            parsed < min ||
            parsed > max ||
            (field === "years" && !Number.isInteger(parsed))
          ) {
            setErrors((e) => ({
              ...e,
              [field]: `Enter ${field === "years" ? "a whole number" : "a number"} from ${min} to ${max}. Results keep the last valid value.`,
            }));
            return;
          }
          setErrors((e) => ({ ...e, [field]: undefined }));
          onChange({ ...value, [field]: parsed });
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
          {message("currentItemPriceUSD")}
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
                clear(field);
                onChange(next);
              }}
            />
            {message(field)}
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
          {message("currentBTCPriceUSD")}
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
