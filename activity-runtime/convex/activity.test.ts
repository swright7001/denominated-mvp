/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, expect, test, vi } from "vitest";
import { dayMs } from "../../src/lib/activity";
import { api, internal } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob(["./**/*.ts", "!./**/*.test.ts"]);
const secret = "fake-test-value-only".repeat(2);
const issuer = "https://owner.example.test";
const browser = "f74282c1-3f2d-448f-8215-45789ed01234";

function setup() {
  vi.stubEnv("DENOMINATED_ADMIN_USER_ID", "owner");
  vi.stubEnv("CLERK_JWT_ISSUER_DOMAIN", issuer);
  vi.stubEnv("DENOMINATED_ACTIVITY_WRITE_SECRET", secret);
  const t = convexTest(schema, modules);
  const owner = t.withIdentity({ subject: "owner", issuer });
  return { t, summary: () => owner.query(api.activity.summary, {}) };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

test("private totals require both owner ID and trusted issuer; no raw keys escape", async () => {
  const { t, summary } = setup();
  const event = "calculator_used";
  await expect(t.mutation(api.activity.record, { secret: "wrong", event })).rejects.toThrow();
  await expect(t.mutation(api.activity.record, { secret, event, preset: "custom" })).rejects.toThrow();
  await expect(t.mutation(api.activity.record, { secret, event, browser })).rejects.toThrow();
  await t.mutation(api.activity.record, { secret, event, preset: "rent" });
  await t.mutation(api.activity.record, { secret, event });
  await t.mutation(api.activity.record, { secret, event: "result_copied" });
  await t.mutation(api.activity.record, { secret, event: "preset_opened" });
  expect(await t.query(api.activity.summary, {})).toBeNull();
  for (const identity of [{ subject: "owner", issuer: "https://wrong.test" }, { subject: "customer", issuer }]) {
    expect(await t.withIdentity(identity).query(api.activity.summary, {})).toBeNull();
  }
  const result = await summary();
  expect(result?.days).toEqual([{ day: expect.any(Number), calculations: 2, opens: 1, copies: 1, presets: { rent: 1 } }]);
  vi.stubEnv("DENOMINATED_ADMIN_USER_ID", "");
  expect(await summary()).toBeNull();
});

test("presence deduplicates, expires at five minutes, and cleanup bounds stored data", async () => {
  vi.useFakeTimers();
  const { t, summary } = setup();
  const start = Date.now();
  await t.mutation(api.activity.record, { secret, event: "calculator_used" });
  const pulse = () => t.mutation(api.activity.record, { secret, event: "presence", browser });
  await pulse();
  await pulse();
  expect((await summary())?.active).toBe(1);
  expect(JSON.stringify(await summary())).not.toContain(browser);
  vi.setSystemTime(start + 300_000);
  expect((await summary())?.active).toBe(0);
  vi.setSystemTime(start + 30 * dayMs);
  expect((await summary())?.days).toEqual([]);
  await t.mutation(internal.activity.expire, {});
  await t.run(async ctx => {
    expect(await ctx.db.query("activityPresence").first()).toBeNull();
    expect(await ctx.db.query("activityDays").first()).toBeNull();
  });
});
