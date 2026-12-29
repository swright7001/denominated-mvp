import { v, type Infer } from "convex/values";
import { internalMutation, mutation, type MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { getCheckoutAccountConflict, getCheckoutPlan } from "../src/lib/checkout";
import { planTierValidator, subscriptionStatusValidator } from "./schema";

const billingSnapshotFields = {
  convexAccountId: v.optional(v.id("accounts")),
  stripeCustomerId: v.optional(v.string()),
  email: v.optional(v.string()),
  planTier: planTierValidator,
  stripeSubscriptionId: v.optional(v.string()),
  stripePriceId: v.optional(v.string()),
  subscriptionStatus: v.optional(subscriptionStatusValidator),
  currentPeriodEnd: v.optional(v.string()),
  cancelAtPeriodEnd: v.optional(v.boolean()),
  lifetimePurchasedAt: v.optional(v.string()),
  billingUpdatedAt: v.string(),
  stripeEventId: v.string(),
  stripeEventType: v.string(),
  lastWebhookAction: v.string(),
};

const billingSnapshotValidator = v.object(billingSnapshotFields);
type BillingWebhookSnapshot = Infer<typeof billingSnapshotValidator>;
type BillingAccountState = {
  planTier: "freeAccount" | "pro" | "lifetime";
  stripeCustomerId?: string;
  lifetimePurchasedAt?: string;
};

function reservationFor(ctx: MutationCtx, accountId: Id<"accounts">) {
  return ctx.db.query("checkoutReservations")
    .withIndex("by_accountId", (q) => q.eq("accountId", accountId))
    .unique();
}

// One in-flight checkout per verified account, across all plans and tabs.
// Do not unlock on a timer: an expired URL may already have a pending payment.
export const reserveCheckout = mutation({
  args: {
    syncSecret: v.string(),
    accountId: v.id("accounts"),
    customerId: v.optional(v.string()),
    subscriptionId: v.optional(v.string()),
    planId: v.union(v.literal("proMonthly"), v.literal("proAnnual"), v.literal("lifetime")),
    priceId: v.string(),
    amount: v.number(),
  },
  handler: async (ctx, args) => {
    assertWebhookSyncSecret(args.syncSecret);
    if (args.planId !== "lifetime" || args.amount !== getCheckoutPlan("lifetime").amountCents) return null;
    const account = await ctx.db.get(args.accountId);
    if (!account || account.stripeCustomerId !== args.customerId ||
        account.stripeSubscriptionId !== args.subscriptionId ||
        getCheckoutAccountConflict(getCheckoutPlan(args.planId), account)) return null;
    const existing = await reservationFor(ctx, args.accountId);
    if (existing) {
      if (existing.priceId !== args.priceId || existing.amount !== args.amount) return null;
      return { id: existing._id, expiresAt: existing.expiresAt, sessionId: existing.sessionId };
    }
    const expiresAt = Math.floor(Date.now() / 1000) + 35 * 60;
    const id = await ctx.db.insert("checkoutReservations", {
      accountId: args.accountId, priceId: args.priceId, amount: args.amount, expiresAt,
    });
    return { id, expiresAt, sessionId: undefined };
  },
});

export const recordCheckoutSession = mutation({
  args: {
    syncSecret: v.string(), id: v.id("checkoutReservations"), sessionId: v.string(),
  },
  handler: async (ctx, args) => {
    assertWebhookSyncSecret(args.syncSecret);
    const reservation = await ctx.db.get(args.id);
    if (!reservation || (reservation.sessionId && reservation.sessionId !== args.sessionId)) {
      throw new Error("Checkout reservation mismatch");
    }
    await ctx.db.patch(args.id, { sessionId: args.sessionId });
  },
});

export const releaseUnpaidCheckout = mutation({
  args: {
    syncSecret: v.string(), id: v.id("checkoutReservations"), sessionId: v.string(),
  },
  handler: async (ctx, args) => {
    assertWebhookSyncSecret(args.syncSecret);
    const reservation = await ctx.db.get(args.id);
    if (reservation && (!reservation.sessionId || reservation.sessionId === args.sessionId)) {
      await ctx.db.delete(args.id);
    }
  },
});

export const syncFromStripeWebhook = mutation({
  args: {
    syncSecret: v.string(),
    snapshot: billingSnapshotValidator,
    reservationId: v.optional(v.id("checkoutReservations")),
    sessionId: v.optional(v.string()),
    amount: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    assertWebhookSyncSecret(args.syncSecret);

    const { snapshot } = args;
    const existing = await ctx.db
      .query("billingSnapshots")
      .withIndex("by_stripeEventId", (q) => q.eq("stripeEventId", snapshot.stripeEventId))
      .unique();
    if (existing) {
      const owner = existing.convexAccountId ? await ctx.db.get(existing.convexAccountId) : null;
      return {
        billingSnapshotId: existing._id,
        accountId: existing.convexAccountId,
        duplicate: true,
        renewal: owner && existing.stripeCustomerId === owner.stripeCustomerId
          ? renewalToStop(owner) : null,
      };
    }

    const { stripeCustomerId, convexAccountId } = snapshot;
    if (!stripeCustomerId) return null;
    const linked = await ctx.db
      .query("accounts")
      .withIndex("by_stripeCustomerId", (q) => q.eq("stripeCustomerId", stripeCustomerId))
      .unique();
    const checkout = snapshot.stripeEventType === "checkout.session.completed" ||
      snapshot.stripeEventType === "checkout.session.async_payment_succeeded";

    // Only a paid checkout can establish a link. Emails are not account identifiers.
    let account = linked;
    if (checkout) {
      if (!convexAccountId) return null;
      account = await ctx.db.get(convexAccountId);
      if (
        !account || (linked && linked._id !== account._id) ||
        (account.stripeCustomerId && account.stripeCustomerId !== stripeCustomerId)
      ) throw new Error("Stripe checkout account mismatch.");
      if (args.reservationId) {
        const reservation = await ctx.db.get(args.reservationId);
        if (reservation) {
          if (reservation.accountId !== account._id || reservation.amount !== args.amount ||
              reservation.priceId !== snapshot.stripePriceId ||
              reservation.sessionId !== args.sessionId) throw new Error("Invalid checkout session");
          await ctx.db.delete(args.reservationId);
        } else if (account.stripeCustomerId !== stripeCustomerId ||
            (snapshot.planTier === "lifetime"
              ? account.planTier !== "lifetime"
              : account.stripeSubscriptionId !== snapshot.stripeSubscriptionId)) {
          throw new Error("Checkout reservation not found");
        }
      }
      if (
        account.stripeSubscriptionId && snapshot.stripeSubscriptionId &&
        account.stripeSubscriptionId !== snapshot.stripeSubscriptionId &&
        snapshot.planTier !== "pro"
      ) return null;
    } else if (
      !account || !snapshot.stripeSubscriptionId ||
      account.stripeSubscriptionId !== snapshot.stripeSubscriptionId
    ) {
      return null;
    }

    // Keep an immutable receipt per event, even after a newer update is received.
    const now = Date.now();
    const billingSnapshotId = await ctx.db.insert("billingSnapshots", {
      ...snapshot,
      email: undefined,
      convexAccountId: account._id,
      createdAt: now,
      updatedAt: now,
    });
    const patch = buildAccountBillingPatch(account, snapshot, now);
    await ctx.db.patch(account._id, patch);
    return {
      billingSnapshotId, accountId: account._id, duplicate: false,
      renewal: renewalToStop({ ...account, ...patch }),
    };
  },
});

// Operator-only, after matching a successful full refund to the Stripe payment.
// This records a decision; it cannot create a refund or change a subscription.
export const reconcileLifetimeRefund = internalMutation({
  args: {
    grantEventId: v.string(),
    customerId: v.string(),
    lifetimePriceId: v.string(),
    refundId: v.string(),
    apply: v.boolean(),
  },
  returns: v.object({
    status: v.union(v.literal("preview"), v.literal("applied"), v.literal("duplicate")),
    planTier: planTierValidator,
  }),
  handler: async (ctx, args) => {
    if (!/^re_[a-zA-Z0-9]+$/.test(args.refundId)) throw new Error("Invalid refund ID");
    const receipt = (id: string) => ctx.db.query("billingSnapshots")
      .withIndex("by_stripeEventId", (q) => q.eq("stripeEventId", id)).unique();
    const grant = await receipt(args.grantEventId);
    if (!grant?.convexAccountId || !grant.lifetimePurchasedAt ||
        grant.lastWebhookAction !== "grant-lifetime" || grant.planTier !== "lifetime" ||
        !["checkout.session.completed", "checkout.session.async_payment_succeeded"].includes(grant.stripeEventType) ||
        grant.stripePriceId !== args.lifetimePriceId || grant.stripeCustomerId !== args.customerId) {
      throw new Error("Lifetime receipt mismatch");
    }
    const prior = await receipt(args.refundId);
    if (prior) {
      if (prior.refundedGrantId !== args.grantEventId) throw new Error("Refund already linked");
      return { status: "duplicate" as const, planTier: prior.planTier };
    }
    const account = await ctx.db.get(grant.convexAccountId);
    if (account?.planTier !== "lifetime" || account.stripeCustomerId !== args.customerId ||
        account.lifetimePurchasedAt !== grant.lifetimePurchasedAt) {
      throw new Error("Current Lifetime grant does not match receipt");
    }
    const status = account.subscriptionStatus;
    if (account.stripeSubscriptionId && (!status || status === "unknown")) {
      throw new Error("Verify subscription state first");
    }
    const pro = account.stripeSubscriptionId && (status === "active" || status === "trialing");
    const planTier = pro ? "pro" as const : "freeAccount" as const;
    if (!args.apply) return { status: "preview" as const, planTier };

    const now = Date.now();
    const billingUpdatedAt = new Date(now).toISOString();
    await ctx.db.insert("billingSnapshots", {
      stripeEventId: args.refundId, stripeEventType: "operator.lifetime_refund",
      refundedGrantId: args.grantEventId, lastWebhookAction: "reconcile-lifetime-refund",
      convexAccountId: account._id, stripeCustomerId: args.customerId,
      stripePriceId: args.lifetimePriceId, planTier, billingUpdatedAt,
      createdAt: now, updatedAt: now,
    });
    await ctx.db.patch(account._id, {
      planTier, lifetimePurchasedAt: undefined, billingUpdatedAt, updatedAt: now,
      ...(account.stripePriceId === args.lifetimePriceId ? { stripePriceId: undefined } : {}),
    });
    return { status: "applied" as const, planTier };
  },
});

function renewalToStop(account: BillingAccountState & {
  stripeSubscriptionId?: string;
  cancelAtPeriodEnd?: boolean;
  subscriptionStatus?: string;
}) {
  if (account.planTier !== "lifetime" || !account.stripeCustomerId ||
      !account.stripeSubscriptionId || account.cancelAtPeriodEnd ||
      account.subscriptionStatus === "canceled" ||
      account.subscriptionStatus === "incomplete_expired") return null;
  return { customerId: account.stripeCustomerId, subscriptionId: account.stripeSubscriptionId };
}

function assertWebhookSyncSecret(syncSecret: string) {
  const expectedSecret =
    process.env.DENOMINATED_STRIPE_WEBHOOK_SYNC_SECRET ??
    process.env.STRIPE_WEBHOOK_SECRET;

  if (!expectedSecret) {
    throw new Error("Convex Stripe webhook sync secret is not configured.");
  }

  if (syncSecret !== expectedSecret) {
    throw new Error("Invalid Stripe webhook sync secret.");
  }
}

export function buildAccountBillingPatch(
  account: BillingAccountState,
  snapshot: BillingWebhookSnapshot,
  now: number,
) {
  const lifetimePurchasedAt =
    snapshot.lifetimePurchasedAt ?? account.lifetimePurchasedAt;
  const ownsLifetime = Boolean(lifetimePurchasedAt) || account.planTier === "lifetime";

  return {
    planTier: ownsLifetime ? "lifetime" : snapshot.planTier,
    stripeCustomerId: snapshot.stripeCustomerId ?? account.stripeCustomerId,
    stripePriceId: snapshot.stripePriceId,
    // Lifetime does not itself cancel or replace an existing Stripe subscription.
    ...(snapshot.stripeSubscriptionId ? {
      stripeSubscriptionId: snapshot.stripeSubscriptionId,
      subscriptionStatus: snapshot.subscriptionStatus,
      currentPeriodEnd: snapshot.currentPeriodEnd,
      cancelAtPeriodEnd: snapshot.cancelAtPeriodEnd,
    } : {}),
    lifetimePurchasedAt,
    billingUpdatedAt: snapshot.billingUpdatedAt,
    updatedAt: now,
  };
}
