import assert from "node:assert/strict";
import test from "node:test";
import { getBTCPrice, getSharedBTCPrice } from "../src/lib/btc-price";
import {
  ECB_REFERENCE_RATE_URL,
  buildFallbackFiatRates,
  convertCurrency,
  getFiatReferenceRates,
  isObservationStale,
  parseEcbReferenceRates,
} from "../src/lib/fiat-rates";

const payload = {
  dataSets: [
    {
      series: {
        "0:0:0:0:0": { observations: { "0": [0.95] } },
        "0:1:0:0:0": { observations: { "0": [0.85] } },
        "0:2:0:0:0": { observations: { "0": [180] } },
        "0:3:0:0:0": { observations: { "0": [1.1] } },
      },
    },
  ],
  structure: {
    dimensions: {
      series: [
        { id: "FREQ", values: [{ id: "D" }] },
        {
          id: "CURRENCY",
          values: [{ id: "CHF" }, { id: "GBP" }, { id: "JPY" }, { id: "USD" }],
        },
        { id: "CURRENCY_DENOM", values: [{ id: "EUR" }] },
        { id: "EXR_TYPE", values: [{ id: "SP00" }] },
        { id: "EXR_SUFFIX", values: [{ id: "A" }] },
      ],
      observation: [
        { id: "TIME_PERIOD", values: [{ id: "2026-07-17" }] },
      ],
    },
  },
};

test("ECB payload maps EUR-base rates and supports cross-rate conversion", () => {
  const result = parseEcbReferenceRates(payload, new Date("2026-07-18T12:00:00Z"));
  assert.deepEqual(result.ratesPerEUR, {
    USD: 1.1,
    EUR: 1,
    GBP: 0.85,
    CHF: 0.95,
    JPY: 180,
  });
  assert.ok(
    Math.abs(convertCurrency(110, "USD", "EUR", result.ratesPerEUR) - 100) <
      1e-10,
  );
  assert.ok(
    Math.abs(
      convertCurrency(110, "USD", "JPY", result.ratesPerEUR) - 18000,
    ) < 1e-10,
  );
});

test("weekend observations stay usable until the 48-hour threshold", () => {
  assert.equal(isObservationStale("2026-07-17", new Date("2026-07-19T12:00:00Z")), false);
  assert.equal(isObservationStale("2026-07-17", new Date("2026-07-20T12:00:00Z")), true);
});

test("provider outages return an explicit fallback state", async () => {
  const result = await getFiatReferenceRates({
    fetchedAt: new Date("2026-07-18T12:00:00Z"),
    fetcher: async () => {
      throw new Error("offline");
    },
  });
  assert.equal(result.status, "fallback");
  assert.equal(result.stale, true);
  assert.match(result.error ?? "", /offline/);
});

test("fallback rates never claim to be executable quotes", () => {
  const result = buildFallbackFiatRates("offline");
  assert.equal(result.provider, "European Central Bank");
  assert.equal(result.status, "fallback");
});

test("dynamic lookups share ECB data and keep each currency and timestamp", async (t) => {
  let ecbCalls = 0;
  const fetchedAt = new Date("2026-07-19T23:59:59Z");
  const later = new Date("2026-07-20T00:00:00Z");
  t.mock.method(globalThis, "fetch", async (url: string | URL) => {
    if (String(url) === ECB_REFERENCE_RATE_URL) {
      ecbCalls++;
      return Response.json(payload);
    }
    return Response.json({
      bitcoin: { usd: 110000, last_updated_at: fetchedAt.getTime() / 1000 },
    });
  });

  const [eur, jpy, custom, usd] = await Promise.all([
    getSharedBTCPrice({ currencyCode: "EUR", fetchedAt }),
    getSharedBTCPrice({ currencyCode: "JPY", fetchedAt: later }),
    getSharedBTCPrice({
      currencyCode: "JPY",
      fiatRateFetcher: async () => buildFallbackFiatRates("offline"),
    }),
    getSharedBTCPrice({ fetchedAt }),
  ]);
  assert.equal(ecbCalls, 1);
  assert.equal(eur.fiatRateStatus, "live");
  assert.equal(eur.fetchedAt, fetchedAt.toISOString());
  assert.ok(Math.abs(eur.price - 100000) < 1e-9);
  assert.equal(jpy.fiatRateStatus, "stale");
  assert.equal(jpy.fetchedAt, later.toISOString());
  assert.equal(jpy.stale, true);
  assert.ok(Math.abs(jpy.price - 18000000) < 1e-8);
  assert.equal(custom.manualPriceRequired, true);
  assert.equal(usd.fiatRateStatus, undefined);

  await Promise.all([
    getSharedBTCPrice({ currencyCode: "GBP" }),
    getBTCPrice({ currencyCode: "GBP" }),
    getBTCPrice({ currencyCode: "GBP" }),
  ]);
  assert.equal(ecbCalls, 4);
});

test("a late ECB lookup can recover while the first batch fails", async (t) => {
  let now = 0;
  t.mock.method(performance, "now", () => now);
  const requests: ((response: Response) => void)[] = [];
  t.mock.method(globalThis, "fetch", async (url: string | URL) => {
    if (String(url) === ECB_REFERENCE_RATE_URL) {
      return new Promise<Response>((resolve) => requests.push(resolve));
    }
    return Response.json({ bitcoin: { usd: 110000 } });
  });

  const first = getSharedBTCPrice({ currencyCode: "EUR" });
  await new Promise((resolve) => setImmediate(resolve));
  now = 499;
  const early = getSharedBTCPrice({ currencyCode: "JPY" });
  await new Promise((resolve) => setImmediate(resolve));
  now = 500;
  const later = getSharedBTCPrice({ currencyCode: "GBP" });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(requests.length, 2);
  requests[0](new Response(null, { status: 429 }));
  assert.equal((await first).manualPriceRequired, true);
  assert.equal((await early).manualPriceRequired, true);
  const joined = getSharedBTCPrice({ currencyCode: "CHF" });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(requests.length, 2);
  requests[1](Response.json(payload));
  assert.ok(Math.abs((await later).price - 85000) < 1e-9);
  assert.ok(Math.abs((await joined).price - 95000) < 1e-9);
});
