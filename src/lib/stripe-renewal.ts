import type Stripe from "stripe";
import { deploymentStage } from "./deployment";

type Renewal = { customerId: string; subscriptionId: string };

export function subscriptionPeriodEnd(subscription: Stripe.Subscription) {
  return subscription.items.data[0]?.current_period_end ??
    (subscription as Stripe.Subscription & { current_period_end?: number }).current_period_end;
}

export function cancelsAtPeriodEnd(subscription: Stripe.Subscription) {
  // The portal can set cancel_at to the item boundary without setting the flag.
  return subscription.cancel_at_period_end ||
    (subscription.cancel_at != null && subscription.cancel_at === subscriptionPeriodEnd(subscription));
}

// A Portal pause creates a schedule before the subscription stops being active.
// Direct cancellation must not compete with a scheduled change or resume.
export function needsRenewalReview(subscription: Pick<Stripe.Subscription,
  "schedule" | "pending_update" | "pause_collection" | "status"
>) {
  return Boolean(subscription.schedule || subscription.pending_update ||
    subscription.pause_collection || subscription.status === "paused");
}

// A paid Lifetime owner keeps the remainder of Pro. Never forgive invoices,
// create credits or cancel a subscription selected by email.
export async function stopLifetimeRenewal(
  subscriptions: Pick<Stripe["subscriptions"], "retrieve" | "update">,
  renewal: Renewal,
  eventId: string,
  env: Record<string, string | undefined> = process.env,
) {
  const current = await subscriptions.retrieve(renewal.subscriptionId);
  const customer = typeof current.customer === "string" ? current.customer : current.customer.id;
  const priceId = current.items.data[0]?.price.id;
  if (current.id !== renewal.subscriptionId || customer !== renewal.customerId ||
      current.livemode !== (deploymentStage(env) === "production") ||
      !priceId || current.items.has_more || current.items.data.length !== 1 ||
      current.items.data[0].quantity !== 1 ||
      ![env.STRIPE_PRO_MONTHLY_PRICE_ID, env.STRIPE_PRO_ANNUAL_PRICE_ID].includes(priceId)) {
    throw new Error("Subscription ownership or price mismatch");
  }
  if (cancelsAtPeriodEnd(current) || current.status === "canceled" ||
      current.status === "incomplete_expired") return;
  if (needsRenewalReview(current)) throw new Error("Subscription renewal needs review");
  const updated = await subscriptions.update(current.id, {
    cancel_at_period_end: true,
    proration_behavior: "none",
  }, { idempotencyKey: "lifetime:" + current.id + ":" + eventId });
  if (!cancelsAtPeriodEnd(updated) || updated.id !== current.id) {
    throw new Error("Subscription renewal needs review");
  }
}
