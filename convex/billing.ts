import { v, type Infer } from "convex/values";
import { mutation } from "./_generated/server";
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

export const syncFromStripeWebhook = mutation({
  args: {
    syncSecret: v.string(),
    snapshot: billingSnapshotValidator,
  },
  handler: async (ctx, args) => {
    assertWebhookSyncSecret(args.syncSecret);

    const { snapshot } = args;
    const existing = await ctx.db
      .query("billingSnapshots")
      .withIndex("by_stripeEventId", (q) => q.eq("stripeEventId", snapshot.stripeEventId))
      .unique();
    if (existing) {
      return {
        billingSnapshotId: existing._id,
        accountId: existing.convexAccountId,
        duplicate: true,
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
    await ctx.db.patch(account._id, buildAccountBillingPatch(account, snapshot, now));
    return { billingSnapshotId, accountId: account._id, duplicate: false };
  },
});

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
