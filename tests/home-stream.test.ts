import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToReadableStream } from "react-dom/server";
import { formatBTC } from "../src/lib/calculations";
import { getScenario } from "../src/lib/scenarios";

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
  const provider = t.mock.method(globalThis, "fetch", () => quote);
  const stream = await renderToReadableStream(createElement(Home));
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let html = "";
  while (!html.includes("</footer>")) {
    const { done, value } = await reader.read();
    if (done) break;
    html += decoder.decode(value, { stream: true });
  }

  assert.match(html, /aria-label="Expense"/);
  assert.match(html, /aria-label="Time horizon"/);
  assert.match(html, /href="\/calculator\?preset=vacation&amp;term=/);
  assert.match(html, /Loading Bitcoin price/);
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
});
