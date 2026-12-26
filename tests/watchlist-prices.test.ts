import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { defaultScenario } from "../src/lib/scenarios";
import { getPriceCurrencyKey, loadBTCPrices } from "../src/lib/use-btc-prices";
import { buildSavedScenario } from "../src/lib/watchlist";

test("only the dashboard keeps USD when the last USD goal is removed", () => {
  const usd = buildSavedScenario(defaultScenario);
  const yen = buildSavedScenario({ ...defaultScenario, currencyCode: "JPY" });
  assert.equal(getPriceCurrencyKey([usd, yen], "watchlist"), "JPY,USD");
  assert.equal(getPriceCurrencyKey([yen], "watchlist"), "JPY");
  assert.equal(getPriceCurrencyKey([], "watchlist"), "");
  assert.equal(getPriceCurrencyKey([yen], "snapshot"), "JPY,USD");
  assert.equal(getPriceCurrencyKey([], "snapshot"), "USD");
});

function mockFrames(t: TestContext) {
  let pending: FrameRequestCallback | undefined;
  globalThis.requestAnimationFrame = (callback) => {
    assert.equal(pending, undefined);
    pending = callback;
    return 1;
  };
  const cancel = t.mock.fn(() => {
    pending = undefined;
  });
  globalThis.cancelAnimationFrame = cancel;
  t.after(() => {
    Reflect.deleteProperty(globalThis, "requestAnimationFrame");
    Reflect.deleteProperty(globalThis, "cancelAnimationFrame");
  });
  function frame() {
    const callback = pending;
    pending = undefined;
    callback?.(0);
  }
  return { frame, cancel };
}

function delayYen(t: TestContext) {
  let finish!: (response: Response) => void;
  const delayed = new Promise<Response>((resolve) => {
    finish = resolve;
  });
  t.mock.method(globalThis, "fetch", async (url: string) =>
    url.endsWith("JPY")
      ? (await delayed).clone()
      : Response.json({ currencyCode: "USD", price: 100000 }),
  );
  return () => finish(Response.json({ currencyCode: "JPY", price: 15000000 }));
}

test("watchlist prices can arrive independently while dashboard prices stay atomic", async (t) => {
  const { frame } = mockFrames(t);
  const finish = delayYen(t);
  const signal = new AbortController().signal;
  const cards: string[][] = [];
  const dashboard: string[][] = [];
  const watch = loadBTCPrices(["USD", "JPY"], "watchlist", signal, (prices) =>
    cards.push(Object.keys(prices)),
  );
  const report = loadBTCPrices(["USD", "JPY"], "snapshot", signal, (prices) =>
    dashboard.push(Object.keys(prices)),
  );

  await new Promise((resolve) => setImmediate(resolve));
  frame();
  assert.deepEqual(cards, [["USD"]]);
  assert.deepEqual(dashboard, []);
  finish();
  await Promise.all([watch, report]);
  assert.deepEqual(cards, [["USD"], ["USD", "JPY"]]);
  assert.deepEqual(dashboard, [["USD", "JPY"]]);
});

test("a dropped or unconverted quote leaves saved values until the next load", async (t) => {
  const { frame } = mockFrames(t);
  let offline = true;
  t.mock.method(globalThis, "fetch", async (url: string) => {
    if (offline && url.endsWith("JPY")) throw new Error("reset");
    return Response.json({
      currencyCode: url.slice(-3),
      price: 100000,
      manualPriceRequired: offline && url.endsWith("EUR"),
    });
  });
  const updates: string[][] = [];
  const load = () =>
    loadBTCPrices(
      ["USD", "JPY", "EUR"],
      "watchlist",
      new AbortController().signal,
      (prices) => updates.push(Object.keys(prices).sort()),
    );
  await load();
  frame();
  assert.deepEqual(updates, [["USD"]]);
  offline = false;
  await load();
  frame();
  assert.deepEqual(updates, [["USD"], ["EUR", "JPY", "USD"]]);
});

test("watchlists batch usable quotes and ignore wrong currency or invalid amounts", async (t) => {
  const { frame } = mockFrames(t);
  const results = {
    USD: { currencyCode: "USD", price: 92000, status: "live" },
    GBP: { currencyCode: "GBP", price: 61000, status: "fallback" },
    JPY: { currencyCode: "USD", price: 92000 },
    EUR: { currencyCode: "EUR", price: -1 },
    CHF: { currencyCode: "CHF", price: "90000" },
  };
  t.mock.method(globalThis, "fetch", async (url: string) =>
    Response.json(results[url.slice(-3) as keyof typeof results]),
  );
  const updates: unknown[] = [];
  await loadBTCPrices(
    ["USD", "GBP", "JPY", "EUR", "CHF"],
    "watchlist",
    new AbortController().signal,
    (prices) => updates.push(prices),
  );
  frame();
  assert.deepEqual(updates, [{ USD: results.USD, GBP: results.GBP }]);
});

test("aborting prevents queued frames and late responses from updating the list", async (t) => {
  const { frame, cancel } = mockFrames(t);
  const controller = new AbortController();
  const finish = delayYen(t);
  const publish = t.mock.fn();
  const load = loadBTCPrices(
    ["USD", "JPY"],
    "watchlist",
    controller.signal,
    publish,
  );
  await new Promise((resolve) => setImmediate(resolve));
  controller.abort();
  assert.equal(cancel.mock.callCount(), 1);
  frame();
  finish();
  await load;
  frame();
  assert.equal(publish.mock.callCount(), 0);
});

test("late quotes cannot mutate a partial update after the list changes", async (t) => {
  const { frame } = mockFrames(t);
  const finish = delayYen(t);
  const controller = new AbortController();
  const updates: unknown[] = [];
  const load = loadBTCPrices(
    ["USD", "JPY"],
    "watchlist",
    controller.signal,
    (prices) => updates.push(prices),
  );
  await new Promise((resolve) => setImmediate(resolve));
  frame();
  controller.abort();
  finish();
  await load;
  frame();
  assert.deepEqual(updates, [{ USD: { currencyCode: "USD", price: 100000 } }]);
});
