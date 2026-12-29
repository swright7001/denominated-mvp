import assert from "node:assert/strict";
import test from "node:test";
import { activityReport, dayMs } from "../src/lib/activity";
import { buildProductAnalyticsEvent } from "../src/lib/product-analytics";
import { POST } from "../src/app/api/analytics/event/route";
import { activityTarget } from "../src/lib/activity-target";
import { previewTarget } from "./fixtures/preview";

test("production counters never use the goal database, a preview or an untrusted issuer", () => {
  const prod = {
    VERCEL_ENV: "production",
    NEXT_PUBLIC_APP_URL: "https://getdenominated.com",
    CLERK_JWT_ISSUER_DOMAIN: "https://clerk.getdenominated.com",
    NEXT_PUBLIC_CONVEX_URL: "https://other.convex.cloud",
  };
  const url = prod.NEXT_PUBLIC_APP_URL + "/api/analytics/event";
  assert.equal(activityTarget(url, prod), "https://quirky-pony-428.convex.cloud");
  assert.equal(activityTarget("https://candidate.vercel.app/api/analytics/event", prod), null);
  const netlify = {
    ...prod, VERCEL_ENV: undefined, SITE_ID: "host", NETLIFY: "true", URL: prod.NEXT_PUBLIC_APP_URL,
    DENOMINATED_ENV: "production", DENOMINATED_NETLIFY_CONTEXT: "production",
  };
  assert.equal(activityTarget(url, netlify), activityTarget(url, prod));
  assert.equal(activityTarget(url, { ...netlify, DENOMINATED_NETLIFY_CONTEXT: "deploy-preview" }), null);
  assert.equal(activityTarget(previewTarget.NEXT_PUBLIC_APP_URL, previewTarget), previewTarget.NEXT_PUBLIC_CONVEX_URL);
  assert.equal(activityTarget(previewTarget.NEXT_PUBLIC_APP_URL, {
    ...previewTarget, CONVEX_DEPLOYMENT: "dev:quirky-pony-428", NEXT_PUBLIC_CONVEX_URL: activityTarget(url, prod)!,
  }), null);
  for (const change of [{ VERCEL_ENV: "preview" }, { NEXT_PUBLIC_APP_URL: "" },
    { CLERK_JWT_ISSUER_DOMAIN: "https://other.test" }, { NETLIFY: "true" }, { SITE_ID: "qa" }]) {
    assert.equal(activityTarget(url, { ...prod, ...change }), null);
  }
});

const generatedAt = Date.parse("2026-01-28T00:00:00Z");
const day = generatedAt / dayMs;
const row = { day, calculations: 6, copies: 1, opens: 3, presets: { rent: 3, "private-input": 2 } };
const empty = { generatedAt, active: 0, capped: false, days: [] };

test("UTC periods, thresholds and newsletter include only known selected examples", () => {
  const data = { ...empty, days: [row, { ...row, day: day - 6 }, { ...row, day: day - 7 },
    { ...row, day: day - 30 }] };
  const week = activityReport(data, 7);
  assert.deepEqual(week.totals, { calculations: 12, opens: 6, copies: 2 });
  assert.equal(week.daily.length, 7);
  assert.equal(week.daily[1].calculations, 0);
  assert.equal(week.other, 6);
  assert.deepEqual(week.ranking, [{ name: "Rent", count: 6 }]);
  assert.match(week.newsletter, /Rent: 6 runs/);
  assert.doesNotMatch(week.newsletter, /private-input/);
  assert.equal(activityReport(data, 30).totals.calculations, 18);
  assert.doesNotMatch(activityReport({ ...empty, days: [row] }, 7).newsletter, /Rent/);
  assert.equal(activityReport(empty, 7).newsletter, "");
});

test("only allowlisted direct calculator slugs survive analytics validation", () => {
  const input = { event: "calculator_used", source: "direct", preset: "rent",
    email: "personal", id: "account", price: 900, itemName: "name" };
  assert.deepEqual(buildProductAnalyticsEvent(input), {
    event: input.event, source: input.source, version: 1, preset: "rent",
  });
  for (const fields of [{ source: "shared" }, { preset: "private" }, { preset: "constructor" }]) {
    const event = buildProductAnalyticsEvent({ ...input, ...fields });
    assert.ok(event && !("preset" in event));
  }
});

test("presence rejects bad origins, oversized input and free-form IDs", async () => {
  const url = "https://example.test";
  async function post(id: string, origin = url) {
    return (await POST(new Request(url, { method: "POST", headers: { origin },
      body: JSON.stringify({ event: "presence", id }) }))).status;
  }
  assert.equal(await post("person@example.test"), 400);
  assert.equal(await post("x".repeat(300)), 413);
  assert.equal(await post("test", "https://other.test"), 403);
});
