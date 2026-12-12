/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob(["./**/*.ts", "!./**/*.test.ts"]);
const syncSecret = "fixture-only";
const email = "buyer@example.test";
afterEach(() => vi.unstubAllEnvs());

async function setup() {
  vi.stubEnv("DENOMINATED_STRIPE_WEBHOOK_SYNC_SECRET", syncSecret);
  const t = convexTest(schema, modules);
  const viewer = t.withIdentity({ tokenIdentifier: "https://clerk.example.test|owner" });
  const convexAccountId = await viewer.mutation(api.accounts.ensureViewerAccount, { email });
  const checkout = {
    convexAccountId, email, stripeCustomerId: "cus_owner",
    planTier: "pro", stripeSubscriptionId: "sub_owner", stripePriceId: "price_month",
    subscriptionStatus: "active", billingUpdatedAt: "2026-12-11T12:00:00Z",
    stripeEventId: "evt_checkout", stripeEventType: "checkout.session.completed",
    lastWebhookAction: "sync-subscription",
  } as const;
  const failed = {
    ...checkout, convexAccountId: undefined, planTier: "freeAccount",
    subscriptionStatus: "past_due", stripeEventId: "evt_failure",
    stripeEventType: "invoice.payment_failed", lastWebhookAction: "mark-payment-issue",
  } as const;
  return { t, checkout, failed, account: () => viewer.query(api.accounts.getViewerAccount, {}) };
}

test("no email-only grants, unauthenticated sync or subscription-first linking", async () => {
  const { t, checkout, failed, account } = await setup();
  const sync = api.billing.syncFromStripeWebhook;
  await expect(t.mutation(sync, { syncSecret: "wrong", snapshot: checkout })).rejects.toThrow(/Invalid/);
  expect(await t.mutation(sync, { syncSecret, snapshot: { ...checkout, convexAccountId: undefined } })).toBeNull();
  expect(await t.mutation(sync, { syncSecret, snapshot: { ...failed, planTier: "pro" } })).toBeNull();
  expect((await account())?.planTier).toBe("freeAccount");
});

test("a paid link cannot be reassigned and old events cannot undo a newer downgrade", async () => {
  const { t, checkout, failed, account } = await setup();
  const sync = api.billing.syncFromStripeWebhook;
  const first = await t.mutation(sync, { syncSecret, snapshot: checkout });
  expect((await account())?.planTier).toBe("pro");
  const other = t.withIdentity({ tokenIdentifier: "https://clerk.example.test|other" });
  const otherId = await other.mutation(api.accounts.ensureViewerAccount, { email });
  for (const change of [{ convexAccountId: otherId }, { stripeCustomerId: "cus_other" }]) {
    await expect(t.mutation(sync, { syncSecret, snapshot: {
      ...checkout, ...change, stripeEventId: "evt_wrong",
    } })).rejects.toThrow(/mismatch/);
  }
  expect(await t.mutation(sync, { syncSecret, snapshot: {
    ...failed, stripeSubscriptionId: "sub_other",
  } })).toBeNull();
  expect((await account())?.planTier).toBe("pro");
  await t.mutation(sync, { syncSecret, snapshot: failed });
  const replay = await t.mutation(sync, { syncSecret, snapshot: checkout });
  expect(replay).toEqual({ ...first, duplicate: true });
  expect((await account())?.planTier).toBe("freeAccount");
  expect((await other.query(api.accounts.getViewerAccount, {}))?.planTier).toBe("freeAccount");
});

test("a delayed Lifetime purchase survives subsequent subscription changes", async () => {
  const { t, checkout, failed, account } = await setup();
  const sync = api.billing.syncFromStripeWebhook;
  await t.mutation(sync, { syncSecret, snapshot: checkout });
  await t.mutation(sync, { syncSecret, snapshot: {
    ...checkout, stripeEventId: "evt_lifetime", stripeEventType: "checkout.session.async_payment_succeeded",
    stripeSubscriptionId: undefined, subscriptionStatus: undefined, planTier: "lifetime",
    lifetimePurchasedAt: checkout.billingUpdatedAt, lastWebhookAction: "grant-lifetime",
  } });
  expect((await account())?.stripeSubscriptionId).toBe("sub_owner");
  await t.mutation(sync, { syncSecret, snapshot: failed });
  expect(await account()).toMatchObject({ planTier: "lifetime", subscriptionStatus: "past_due" });
});
