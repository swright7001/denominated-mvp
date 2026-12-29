import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import test from "node:test";

test("phone backgrounds keep the original fallback and fit the transfer budget", () => {
  const css = readFileSync("src/components/horizon.css", "utf8");
  const original = "/brand/horizon.webp";
  assert.ok(css.includes(`background: url("${original}")`));

  const desktopBytes = statSync(`public${original}`).size;
  for (const [density, budget] of [[2, 0.1], [3, 0.5]]) {
    const path = `/brand/horizon-phone-${density}x.avif`;
    assert.ok(css.includes(`url("${path}") type("image/avif") ${density}x`));
    assert.ok(statSync(`public${path}`).size <= desktopBytes * budget);
  }
});
