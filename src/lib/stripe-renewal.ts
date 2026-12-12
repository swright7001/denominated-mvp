import type Stripe from "stripe";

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
      current.livemode !== (env.VERCEL_ENV === "production") ||
      !priceId || current.items.has_more || current.items.data.length !== 1 ||
      current.items.data[0].quantity !== 1 ||
      ![env.STRIPE_PRO_MONTHLY_PRICE_ID, env.STRIPE_PRO_ANNUAL_PRICE_ID].includes(priceId)) {
    throw new Error("Subscription ownership or price mismatch");
  }
  if (cancelsAtPeriodEnd(current) || current.status === "canceled" ||
      current.status === "incomplete_expired") return;
  const updated = await subscriptions.update(current.id, {
    cancel_at_period_end: true,
    proration_behavior: "none",
  }, { idempotencyKey: "lifetime:" + current.id + ":" + eventId });
  if (!cancelsAtPeriodEnd(updated) || updated.id !== current.id) {
    throw new Error("Subscription renewal needs review");
  }
}
