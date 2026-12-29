import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { StudioChart } from "../src/components/StudioChart";
import { calculateScenario } from "../src/lib/calculations";
import { defaultScenario } from "../src/lib/scenarios";

test("the projection offers one tab stop and a labeled button for every year", () => {
  for (const years of [0, 1, 5, 20, 100]) {
    const scenario = { ...defaultScenario, years };
    const html = renderToStaticMarkup(
      createElement(StudioChart, {
        scenario,
        result: calculateScenario(scenario),
        showResults() {},
      }),
    );
    const toolbar = html.match(/<div[^>]*role="toolbar"[^>]*>(.*?)<\/div>/)?.[1];
    assert.ok(toolbar, "Expected a keyboard-navigable projection");
    const bars = toolbar.match(/<button[^>]*>/g) ?? [];
    assert.equal(bars.length, years + 1);
    for (const [i, bar] of bars.entries()) {
      assert.match(bar, /aria-label=".*\$.*BTC"/);
      assert.ok(bar.includes(`tabindex="${i === 0 ? 0 : -1}"`));
    }
  }
});
