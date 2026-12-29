import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("browsing goals and presets does not prefetch calculator inputs", () => {
  // Prefetching runs only in a production browser and leaves no HTML attribute.
  for (const component of [
    "WatchlistExperience",
    "Horizon",
    "CalculatorExperience",
    "ScenarioDetailPage",
  ]) {
    const source = readFileSync(`src/components/${component}.tsx`, "utf8");
    const links = source.match(/<(?:Tracked)?Link\b[^>]*>/g) ?? [];
    const scenarios = links.filter((tag) =>
      /\/calculator\?|calculatorHref|buildScenarioCalculatorPath/.test(tag),
    );
    assert.ok(scenarios.length > 0, `No scenario links found in ${component}`);
    for (const tag of scenarios) {
      assert.match(tag, /prefetch=\{false\}/, `${component} prefetches ${tag}`);
    }
  }
});
