/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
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
  const lifetime = {
    ...checkout, stripeEventId: "evt_lifetime", stripeEventType: "checkout.session.async_payment_succeeded",
    stripeSubscriptionId: undefined, subscriptionStatus: undefined, planTier: "lifetime",
    lifetimePurchasedAt: checkout.billingUpdatedAt, lastWebhookAction: "grant-lifetime",
  } as const;
  const result = await t.mutation(sync, { syncSecret, snapshot: lifetime });
  expect(result?.renewal).toEqual({ customerId: "cus_owner", subscriptionId: "sub_owner" });
  const retry = await t.mutation(sync, { syncSecret, snapshot: lifetime });
  expect(retry).toEqual({ ...result, duplicate: true });
  expect((await account())?.stripeSubscriptionId).toBe("sub_owner");
  await t.mutation(sync, { syncSecret, snapshot: failed });
  expect(await account()).toMatchObject({ planTier: "lifetime", subscriptionStatus: "past_due" });
  await t.mutation(sync, { syncSecret, snapshot: {
    ...failed, stripeEventId: "evt_end", cancelAtPeriodEnd: true,
  } });
  expect((await t.mutation(sync, { syncSecret, snapshot: lifetime }))?.renewal).toBeNull();
});

test.each(["active", "canceled"] as const)("full refund preserves a %s Pro subscription and cannot be replayed", async (status) => {
  const { t, checkout, account } = await setup();
  const sync = api.billing.syncFromStripeWebhook;
  const reconcile = internal.billing.reconcileLifetimeRefund;
  await t.mutation(sync, { syncSecret, snapshot: {
    ...checkout, subscriptionStatus: status, cancelAtPeriodEnd: true,
  } });
  const lifetime = {
    ...checkout, stripeEventId: "evt_upgrade", planTier: "lifetime",
    stripeSubscriptionId: undefined, subscriptionStatus: undefined, stripePriceId: "price_once",
    lifetimePurchasedAt: checkout.billingUpdatedAt, lastWebhookAction: "grant-lifetime",
  } as const;
  await t.mutation(sync, { syncSecret, snapshot: lifetime });
  const args = {
    grantEventId: lifetime.stripeEventId, customerId: checkout.stripeCustomerId,
    lifetimePriceId: lifetime.stripePriceId, refundId: "re_123", apply: false,
  };
  const planTier = status === "active" ? "pro" : "freeAccount";
  const original = await account();
  for (const change of [
    { grantEventId: "evt_missing" }, { grantEventId: checkout.stripeEventId },
    { customerId: "cus_other" }, { lifetimePriceId: "price_other" }, { refundId: "pi_123" },
  ]) {
    await expect(t.mutation(reconcile, { ...args, ...change, apply: true })).rejects.toThrow();
  }
  expect(await t.mutation(reconcile, args)).toEqual({ status: "preview", planTier });
  expect(await account()).toEqual(original);
  const apply = () => t.mutation(reconcile, { ...args, apply: true });
  expect(await apply()).toEqual({ status: "applied", planTier });
  expect(await apply()).toEqual({ status: "duplicate", planTier });
  expect((await t.mutation(sync, { syncSecret, snapshot: lifetime }))?.duplicate).toBe(true);
  expect(await account()).toMatchObject({
    planTier, stripeCustomerId: checkout.stripeCustomerId, stripeSubscriptionId: checkout.stripeSubscriptionId,
    subscriptionStatus: status, cancelAtPeriodEnd: true, emailPreferences: original?.emailPreferences,
  });
  expect((await account())?.lifetimePurchasedAt).toBeUndefined();
  const receipts = await t.run((ctx) => ctx.db.query("billingSnapshots").collect());
  expect(receipts).toHaveLength(3);
  expect(receipts.find((r) => r.stripeEventId === args.refundId)?.refundedGrantId).toBe("evt_upgrade");
  await t.mutation(sync, { syncSecret, snapshot: {
    ...lifetime, stripeEventId: "evt_later", lifetimePurchasedAt: "2026-12-12T15:30:00Z",
  } });
  await expect(t.mutation(reconcile, { ...args, apply: true, refundId: "re_other" })).rejects.toThrow(/Current Lifetime/);
  await expect(t.mutation(reconcile, { ...args, apply: true, grantEventId: "evt_later" })).rejects.toThrow(/already linked/);
  expect((await account())?.planTier).toBe("lifetime");
});

test("only Lifetime can be reserved; retries across tabs share one session", async () => {
  const { t, checkout, account } = await setup();
  const args = {
    syncSecret, accountId: checkout.convexAccountId, planId: "lifetime",
    priceId: "price_once", amount: 500,
  } as const;
  for (const planId of ["proMonthly", "proAnnual"] as const) {
    expect(await t.mutation(api.billing.reserveCheckout, { ...args, planId })).toBeNull();
  }
  expect(await t.mutation(api.billing.reserveCheckout, { ...args, amount: 5900 })).toBeNull();
  const reserve = () => t.mutation(api.billing.reserveCheckout, args);
  const [one, two] = await Promise.all([reserve(), reserve()]);
  expect(one).toEqual(two);
  expect(one).not.toBeNull();
  const id = one!.id;
  expect(await t.mutation(api.billing.reserveCheckout, {
    ...args, priceId: "price_other",
  })).toBeNull();
  await t.mutation(api.billing.recordCheckoutSession, { syncSecret, id, sessionId: "cs_one" });
  expect((await reserve())?.sessionId).toBe("cs_one");
  await t.mutation(api.billing.releaseUnpaidCheckout, { syncSecret, id, sessionId: "cs_other" });
  expect((await reserve())?.id).toBe(id);
  await t.mutation(api.billing.releaseUnpaidCheckout, { syncSecret, id, sessionId: "cs_one" });
  const next = await reserve();
  expect(next?.id).not.toBe(id);
  expect((await account())?.planTier).toBe("freeAccount");
  await t.mutation(api.billing.recordCheckoutSession, { syncSecret, id: next!.id, sessionId: "cs_next" });
  const settle = (amount: number) => t.mutation(api.billing.syncFromStripeWebhook, {
    syncSecret, reservationId: next!.id, sessionId: "cs_next", amount, snapshot: {
      ...checkout, stripePriceId: args.priceId, planTier: "lifetime", stripeSubscriptionId: undefined,
      subscriptionStatus: undefined, lifetimePurchasedAt: checkout.billingUpdatedAt, lastWebhookAction: "grant-lifetime",
    },
  });
  await expect(settle(1)).rejects.toThrow(/Invalid checkout/);
  await settle(500);
  expect((await account())?.planTier).toBe("lifetime");
  expect(await reserve()).toBeNull();
});
