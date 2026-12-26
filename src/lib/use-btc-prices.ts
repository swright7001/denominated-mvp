"use client";

import { useEffect, useMemo, useState } from "react";
import type { BTCPriceResult } from "./btc-price";
import {
  normalizeCurrencyCode,
  type CurrencyCode,
} from "./currency";
import type { SavedScenario } from "./types";

type Prices = Partial<Record<CurrencyCode, BTCPriceResult>>;
type PriceMode = "snapshot" | "watchlist";

export function getPriceCurrencyKey(
  savedScenarios: SavedScenario[],
  mode: PriceMode,
) {
  const currencies = new Set<CurrencyCode>();
  // The dashboard also uses USD for comparisons regardless of saved goals.
  if (mode === "snapshot") currencies.add("USD");
  for (const { scenario } of savedScenarios) {
    currencies.add(normalizeCurrencyCode(scenario.currencyCode));
  }
  return Array.from(currencies).sort().join(",");
}

export function useBTCPrices(
  savedScenarios: SavedScenario[],
  mode: PriceMode = "snapshot",
) {
  const currencyKey = useMemo(
    () => getPriceCurrencyKey(savedScenarios, mode),
    [savedScenarios, mode],
  );
  const currencies = useMemo(
    () => (currencyKey ? (currencyKey.split(",") as CurrencyCode[]) : []),
    [currencyKey],
  );
  const [snapshot, setSnapshot] = useState<{
    currencies: CurrencyCode[];
    prices: Prices;
  }>({ currencies, prices: {} });

  // Keep quotes for remaining cards across an offline edit, but never revive
  // a quote for a removed currency if that currency is added back later.
  if (mode === "watchlist" && snapshot.currencies !== currencies) {
    const prices: Prices = {};
    for (const code of currencies) {
      if (snapshot.prices[code]) prices[code] = snapshot.prices[code];
    }
    setSnapshot({ currencies, prices });
  }

  useEffect(() => {
    if (currencies.length === 0) return;
    const controller = new AbortController();
    void loadBTCPrices(currencies, mode, controller.signal, (prices) => {
      setSnapshot((previous) => {
        if (mode === "snapshot") return { currencies, prices };
        if (previous.currencies !== currencies) return previous;
        return { currencies, prices: { ...previous.prices, ...prices } };
      });
    });
    return () => controller.abort();
  }, [currencies, mode]);

  return snapshot.prices;
}

export async function loadBTCPrices(
  currencies: CurrencyCode[],
  mode: PriceMode,
  signal: AbortSignal,
  publish: (prices: Prices) => void,
) {
  const prices: Prices = {};
  let frame: number | undefined;

  function cancelFrame() {
    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = undefined;
  }
  signal.addEventListener("abort", cancelFrame, { once: true });

  function flush() {
    frame = undefined;
    if (!signal.aborted) publish({ ...prices });
  }

  async function load(currency: CurrencyCode) {
    try {
      const response = await fetch(`/api/prices/bitcoin?currency=${currency}`, {
        signal,
      });
      if (!response.ok) return;
      const price: BTCPriceResult = await response.json();
      if (signal.aborted) return;
      // An unavailable FX conversion carries the USD amount, not a local quote.
      if (
        mode === "watchlist" &&
        (price.manualPriceRequired ||
          price.currencyCode !== currency ||
          !Number.isFinite(price.price) ||
          price.price <= 0)
      ) return;
      prices[currency] = price;
    } catch {
      // Failed requests leave the saved reference price in place.
      return;
    }

    // Dashboard comparisons need a complete snapshot. Watchlist cards can
    // update independently, batching nearby responses into a single render.
    if (Object.keys(prices).length === currencies.length) {
      cancelFrame();
      flush();
    } else if (mode === "watchlist") {
      frame ??= requestAnimationFrame(flush);
    }
  }

  await Promise.all(currencies.map(load));
}
