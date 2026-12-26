import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DetailedCostChart } from "../src/components/DetailedCostChart";
import { calculateScenario } from "../src/lib/calculations";
import { defaultScenario } from "../src/lib/scenarios";

test("the closed detailed chart mounts only its native summary", () => {
  const html = renderToStaticMarkup(
    createElement(DetailedCostChart, {
      scenario: defaultScenario,
      result: calculateScenario(defaultScenario),
    }),
  );
  assert.match(
    html,
    /^<details\b(?![^>]*\bopen\b)[^>]*><summary[^>]*>Detailed cost chart<\/summary><\/details>$/,
  );
});
