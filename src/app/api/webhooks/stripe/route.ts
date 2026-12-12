import { NextResponse } from "next/server";
import { fetchMutation } from "convex/nextjs";
import Stripe from "stripe";
import { api } from "../../../../../convex/_generated/api";
import type { Id } from "../../../../../convex/_generated/dataModel";
import {
  getMissingBillingPersistenceEnvVars,
  resolveStripeBillingSnapshot,
  type StripeBillingSnapshot,
} from "@/lib/billing";
import { createStripeClient, stripeKeyMatchesEnvironment } from "@/lib/stripe";

type ConvexStripeBillingSnapshot = Omit<
  StripeBillingSnapshot,
  "convexAccountId"
> & {
  convexAccountId?: Id<"accounts">;
};

export async function POST(request: Request) {
  const missingEnvVars = getMissingBillingPersistenceEnvVars();

  if (missingEnvVars.length > 0 || !stripeKeyMatchesEnvironment()) {
    return NextResponse.json(
      {
        code: "STRIPE_WEBHOOK_NOT_CONFIGURED",
        error:
          "Stripe webhook handling is not configured yet. Add required billing environment variables before accepting payments.",
        missingEnvVars,
      },
      { status: 503 },
    );
  }

  const signature = request.headers.get("stripe-signature");

  if (!signature) {
    return NextResponse.json(
      { error: "Missing Stripe signature." },
      { status: 400 },
    );
  }

  const stripe = createStripeClient(process.env.STRIPE_SECRET_KEY!);
  const body = await request.text();
  let event: Stripe.Event;

  try {
    event = stripe.webhooks.constructEvent(
      body,
      signature,
      process.env.STRIPE_WEBHOOK_SECRET!,
    );
  } catch {
    return NextResponse.json(
      { error: "Invalid Stripe webhook signature." },
      { status: 400 },
    );
  }

  if (event.livemode !== (process.env.VERCEL_ENV === "production")) {
    return NextResponse.json({ error: "Wrong Stripe environment." }, { status: 400 });
  }

  try {
    const snapshot = await resolveStripeBillingSnapshot(event, {
      subscription: (id) => stripe.subscriptions.retrieve(id),
      lifetimePrice: async (id) => {
        const items = await stripe.checkout.sessions.listLineItems(id, { limit: 2 });
        return items.data.length === 1 && !items.has_more && items.data[0].quantity === 1
          ? items.data[0].price?.id
          : undefined;
      },
    });
    const result = snapshot
      ? await fetchMutation(api.billing.syncFromStripeWebhook, {
        syncSecret: process.env.DENOMINATED_STRIPE_WEBHOOK_SYNC_SECRET!,
        snapshot: toConvexStripeBillingSnapshot(snapshot),
      })
      : null;
    console.info("stripe_webhook_received", {
      eventId: event.id,
      eventType: event.type,
      action: snapshot?.lastWebhookAction ?? "ignore",
      persisted: Boolean(result?.accountId),
    });
    return NextResponse.json({ received: true, persisted: Boolean(result?.accountId) });
  } catch {
    console.error("stripe_webhook_sync_failed", { eventId: event.id, eventType: event.type });
    return NextResponse.json({ error: "Billing sync failed." }, { status: 503 });
  }
}

function toConvexStripeBillingSnapshot(
  snapshot: StripeBillingSnapshot,
): ConvexStripeBillingSnapshot {
  return {
    ...snapshot,
    convexAccountId: snapshot.convexAccountId as Id<"accounts"> | undefined,
  };
}
