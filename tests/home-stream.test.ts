import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToReadableStream } from "react-dom/server";
import nextConfig from "../next.config";
import { formatBTC } from "../src/lib/calculations";
import { getScenario } from "../src/lib/scenarios";

test("the home page asks compatible proxies to stream the response", async () => {
  const rules = await nextConfig.headers!();
  const home = rules.find((rule) => rule.source === "/");
  assert.ok(home?.headers.some(({ key, value }) =>
    key.toLowerCase() === "x-accel-buffering" && value === "no",
  ));
});

test("the home controls stream before one shared quote supplies every price", async (t) => {
  // The Node test runner renders the page without Next's stylesheet loader.
  require.extensions[".css"] = () => {};
  const { default: Home } = await import("../src/app/page");
  delete require.extensions[".css"];
  const clerkKey = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
  if (clerkKey) {
    delete process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
    t.after(() => { process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY = clerkKey; });
  }

  let sendQuote!: (response: Response) => void;
  const quote = new Promise<Response>((resolve) => { sendQuote = resolve; });
  const provider = t.mock.method(globalThis, "fetch", async () => (await quote).clone());
  const stream = await renderToReadableStream(
    createElement(Home, { searchParams: Promise.resolve({}) }),
  );
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let html = "";
  while (!html.includes("</footer>")) {
    const { done, value } = await reader.read();
    if (done) break;
    html += decoder.decode(value, { stream: true });
  }

  // The links cannot reflect native edits until React can handle changes.
  for (const label of ["Expense", "Time horizon"]) {
    const control = html.match(new RegExp(`<select[^>]*aria-label="${label}"[^>]*>`));
    assert.ok(control);
    assert.match(control[0], /disabled/);
  }
  assert.match(html, /href="\/calculator\?preset=vacation&amp;term=/);
  assert.match(html, /Loading Bitcoin price/);
  // An interrupted download needs the recovery link even with scripts enabled.
  const scripted = html.replace(/<noscript>[\s\S]*?<\/noscript>/g, "");
  assert.match(scripted, /href="\/\?stream=0#btc-reference"/);
  assert.match(
    html,
    /<noscript><a [^>]*href="\/\?stream=0"[^>]*>View the Bitcoin price and examples without JavaScript<\/a><\/noscript>/,
  );
  assert.doesNotMatch(html, /BTC today|Live BTC rate|Using fallback BTC rate/);

  const usd = 102500;
  sendQuote(Response.json({
    bitcoin: { usd, last_updated_at: Math.floor(Date.now() / 1000) },
  }));
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    html += decoder.decode(value, { stream: true });
  }
  assert.equal(provider.mock.callCount(), 1);
  assert.match(html, /Live BTC rate/);
  assert.match(html, /\$102,500/);
  for (const slug of ["vacation", "rent"]) {
    const scenario = getScenario(slug);
    assert.ok(scenario);
    assert.ok(html.includes(formatBTC(scenario.currentItemPriceUSD / usd)));
  }

  const noScript = await renderToReadableStream(
    createElement(Home, { searchParams: Promise.resolve({ stream: "0" }) }),
  );
  const resolved = await new Response(noScript).text();
  assert.doesNotMatch(resolved, /Loading Bitcoin price|Loading BTC rate|stream=0|<noscript>/);
  assert.match(resolved, /Live BTC rate/);
  assert.equal(resolved.match(/<article class="panel group/g)?.length, 6);
  assert.equal(provider.mock.callCount(), 2);
});
