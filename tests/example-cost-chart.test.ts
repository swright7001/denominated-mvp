import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ExampleCostChart } from "../src/components/ExampleCostChart";
import { calculateScenario } from "../src/lib/calculations";
import { defaultScenario } from "../src/lib/scenarios";

test("example previews reserve chart space without rendering Recharts", () => {
  const html = renderToStaticMarkup(
    createElement(ExampleCostChart, {
      scenario: defaultScenario,
      result: calculateScenario(defaultScenario),
    }),
  );
  assert.match(html, /Cost over time/);
  assert.match(html, /min-h-80/);
  assert.doesNotMatch(html, /recharts-/);
});
