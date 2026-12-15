import type Stripe from "stripe";
import { isValidEmail, normalizeEmail } from "./account";
import { foundingDiscount, matchCheckoutSession } from "./checkout";
import type { PlanTier } from "./entitlements";
import { cancelsAtPeriodEnd, subscriptionPeriodEnd } from "./stripe-renewal";

type BillingPlanTier = Exclude<PlanTier, "noAccount">;

export function billingPortalConfiguration(env: Record<string, string | undefined> = process.env) {
  const id = env.STRIPE_BILLING_PORTAL_CONFIGURATION_ID;
  return id && /^bpc_[A-Za-z0-9]+$/.test(id) ? id : undefined;
}

export type SubscriptionStatus =
  | "active"
  | "trialing"
  | "past_due"
  | "canceled"
  | "incomplete"
  | "incomplete_expired"
  | "unpaid"
  | "paused"
  | "unknown";

export type BillingSnapshot = {
  convexAccountId?: string;
  planTier?: BillingPlanTier;
  stripeCustomerId?: string;
  stripeSubscriptionId?: string;
  stripePriceId?: string;
  subscriptionStatus?: SubscriptionStatus;
  currentPeriodEnd?: string;
  cancelAtPeriodEnd?: boolean;
  lifetimePurchasedAt?: string;
  billingUpdatedAt?: string;
};

export type BillingStatusNotice = {
  title: string;
  body: string;
};

export type BillingWebhookAction =
  | "grant-lifetime"
  | "sync-subscription"
  | "sync-invoice"
  | "mark-payment-issue"
  | "ignore";

export type BillingWebhookResult = {
  action: BillingWebhookAction;
  planTier?: PlanTier;
  stripeCustomerId?: string;
  stripeSubscriptionId?: string;
  note: string;
};

export type StripeBillingSnapshot = Omit<
  BillingSnapshot,
  "billingUpdatedAt" | "planTier"
> & {
  planTier: BillingPlanTier;
  billingUpdatedAt: string;
  email?: string;
  stripeEventId: string;
  stripeEventType: string;
  lastWebhookAction: BillingWebhookAction;
};

export const billingPortalTestModeEnvVar =
  "DENOMINATED_ENABLE_LOCAL_BILLING_TESTS";
export const stripeWebhookSyncSecretEnvVar =
  "DENOMINATED_STRIPE_WEBHOOK_SYNC_SECRET";

export function resolveBillingPlanTier(
  snapshot: BillingSnapshot | null | undefined,
): PlanTier {
  if (!snapshot) return "freeAccount";

  if (snapshot.lifetimePurchasedAt || snapshot.planTier === "lifetime") {
    return "lifetime";
  }

  if (
    snapshot.subscriptionStatus === "active" ||
    snapshot.subscriptionStatus === "trialing" ||
    snapshot.planTier === "pro"
  ) {
    return "pro";
  }

  return "freeAccount";
}

export function getBillingStatusNotice({
  planTier,
  subscriptionStatus,
}: {
  planTier: PlanTier;
  subscriptionStatus?: SubscriptionStatus;
}): BillingStatusNotice | null {
  if (
    planTier === "lifetime" ||
    subscriptionStatus === undefined ||
    subscriptionStatus === "active" ||
    subscriptionStatus === "trialing"
  ) {
    return null;
  }

  if (subscriptionStatus === "past_due" || subscriptionStatus === "unpaid") {
    return {
      title: "Payment needs attention",
      body: "Your latest Pro payment did not go through, so this account is using Free Account access for now. The calculator, examples, Learn, and sharing remain available while you update billing.",
    };
  }

  if (
    subscriptionStatus === "incomplete" ||
    subscriptionStatus === "incomplete_expired"
  ) {
    return {
      title: "Pro setup is incomplete",
      body: "Stripe could not finish this Pro subscription. Free Account access remains available, and you can return to billing when you are ready to try again.",
    };
  }

  if (subscriptionStatus === "canceled") {
    return {
      title: "Pro subscription ended",
      body: "This account has returned to Free Account access. Your free calculator, examples, Learn, and sharing tools remain available.",
    };
  }

  if (subscriptionStatus === "paused") {
    return {
      title: "Pro access is paused",
      body: "This account is using Free Account access while the subscription is paused. You can keep using the free tools and review billing whenever you are ready.",
    };
  }

  return null;
}

export function getMissingBillingEnvVars(
  env: Record<string, string | undefined> = process.env,
) {
  return ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET"].filter(
    (key) => !env[key],
  );
}

export function getMissingBillingPersistenceEnvVars(
  env: Record<string, string | undefined> = process.env,
) {
  return [
    ...getMissingBillingEnvVars(env),
    "NEXT_PUBLIC_CONVEX_URL",
    stripeWebhookSyncSecretEnvVar,
    "STRIPE_PRO_MONTHLY_PRICE_ID",
    "STRIPE_PRO_ANNUAL_PRICE_ID",
    "STRIPE_LIFETIME_PRICE_ID",
  ].filter((key) => !env[key]);
}

export function getMissingBillingPortalAuthEnvVars(
  env: Record<string, string | undefined> = process.env,
) {
  return [
    "CLERK_SECRET_KEY",
    "CLERK_JWT_ISSUER_DOMAIN",
    "NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY",
    "NEXT_PUBLIC_CONVEX_URL",
    "STRIPE_SECRET_KEY",
  ].filter((key) => !env[key]);
}

export function isBillingPortalLocalTestEnabled(
  env: Record<string, string | undefined> = process.env,
) {
  return env[billingPortalTestModeEnvVar] === "true";
}

export function isBillingPortalLocalTestRequest({
  requestUrl,
  env = process.env,
}: {
  requestUrl: string;
  env?: Record<string, string | undefined>;
}) {
  if (!isBillingPortalLocalTestEnabled(env)) return false;

  try {
    const { hostname } = new URL(requestUrl);

    return (
      hostname === "localhost" ||
      hostname === "127.0.0.1" ||
      hostname === "::1" ||
      hostname === "[::1]"
    );
  } catch {
    return false;
  }
}

export function mapStripeEventToBillingResult(
  event: Pick<Stripe.Event, "type" | "data">,
): BillingWebhookResult {
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded": {
      const session = event.data.object as Stripe.Checkout.Session;
      const tier = parseWebhookTier(session.metadata?.entitlement_tier);
      if (
        session.payment_status !== "paid" ||
        !tier ||
        session.mode !== (tier === "lifetime" ? "payment" : "subscription")
      ) {
        return { action: "ignore", note: "Not a paid Denominated checkout." };
      }

      if (tier === "lifetime") {
        return {
          action: "grant-lifetime",
          planTier: "lifetime",
          stripeCustomerId: getStripeId(session.customer),
          note: "Lifetime checkout completed; persist lifetime ownership for this user.",
        };
      }

      return {
        action: "sync-subscription",
        planTier: "pro",
        stripeCustomerId: getStripeId(session.customer),
        stripeSubscriptionId: getStripeId(session.subscription),
        note: "Pro checkout completed; persist subscription/customer linkage.",
      };
    }
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.paused":
    case "customer.subscription.resumed":
    case "customer.subscription.deleted": {
      const subscription = event.data.object as Stripe.Subscription;

      return {
        action: "sync-subscription",
        planTier:
          subscription.status === "active" || subscription.status === "trialing"
            ? "pro"
            : "freeAccount",
        stripeCustomerId: getStripeId(subscription.customer),
        stripeSubscriptionId: subscription.id,
        note: "Subscription changed; refresh billing snapshot and entitlement tier.",
      };
    }
    case "invoice.payment_succeeded": {
      const invoice = event.data.object as Stripe.Invoice;

      return {
        action: "sync-invoice",
        planTier: "pro",
        stripeCustomerId: getStripeId(invoice.customer),
        stripeSubscriptionId: getStripeId(invoice.parent?.subscription_details?.subscription),
        note: "Invoice paid; keep Pro active and update billing timestamp.",
      };
    }
    case "invoice.payment_failed": {
      const invoice = event.data.object as Stripe.Invoice;

      return {
        action: "mark-payment-issue",
        stripeCustomerId: getStripeId(invoice.customer),
        stripeSubscriptionId: getStripeId(invoice.parent?.subscription_details?.subscription),
        note: "Invoice failed; mark billing issue without blocking the free calculator.",
      };
    }
    default:
      return {
        action: "ignore",
        note: "Event acknowledged; no billing mutation is needed.",
      };
  }
}

// Stripe can deliver invoice, checkout and subscription events in any order.
// Re-read the subscription instead of restoring stale access from an old event.
export async function resolveStripeBillingSnapshot(
  event: Pick<Stripe.Event, "id" | "type" | "data" | "created">,
  stripe: {
    subscription: (id: string) => Promise<Stripe.Subscription>;
    lifetimePrice: (id: string) => Promise<string | undefined>;
  },
  env: Record<string, string | undefined> = process.env,
) {
  const snapshot = mapStripeEventToBillingSnapshot(event);
  if (!snapshot) return null;

  const checkout = event.type === "checkout.session.completed" ||
    event.type === "checkout.session.async_payment_succeeded";
  if (checkout) {
    const session = event.data.object as Stripe.Checkout.Session;
    const plan = matchCheckoutSession(session, env);
    if (!plan || plan.tier !== snapshot.planTier || !snapshot.convexAccountId) return null;

    if (!snapshot.stripeCustomerId) throw new Error("Missing Stripe customer");
    const expected = Number(session.metadata?.expected_amount);
    if (
      !session.metadata?.reservation_id || session.currency !== "usd" ||
      session.amount_subtotal !== plan.amountCents ||
      (expected !== plan.amountCents &&
        !(plan.mode === "payment" && expected === plan.amountCents - foundingDiscount)) ||
      session.total_details?.amount_discount !== plan.amountCents - expected
    ) throw new Error("Stripe checkout amount mismatch");
    if (plan.mode === "payment") {
      if (await stripe.lifetimePrice(session.id) !== snapshot.stripePriceId) {
        throw new Error("Stripe Lifetime line item mismatch");
      }
      return snapshot;
    }
  }

  if (
    !snapshot.stripeSubscriptionId || !snapshot.stripeCustomerId
  ) {
    if (checkout) throw new Error("Missing Stripe checkout subscription linkage");
    return null;
  }
  const current = await stripe.subscription(snapshot.stripeSubscriptionId);
  if (
    current.id !== snapshot.stripeSubscriptionId ||
    getStripeId(current.customer) !== snapshot.stripeCustomerId
  ) {
    throw new Error("Stripe subscription does not match checkout");
  }
  const fields = subscriptionFields(current);
  if (!fields.stripePriceId || current.items.data.length !== 1 || current.items.has_more ||
    current.items.data[0].quantity !== 1 ||
    (checkout && fields.stripePriceId !== snapshot.stripePriceId) ||
    ![env.STRIPE_PRO_MONTHLY_PRICE_ID, env.STRIPE_PRO_ANNUAL_PRICE_ID].includes(fields.stripePriceId)
  ) return null;
  return { ...snapshot, ...fields };
}

function subscriptionFields(subscription: Stripe.Subscription) {
  const status = normalizeSubscriptionStatus(subscription.status);
  const item = subscription.items.data[0];
  return {
    planTier: status === "active" || status === "trialing" ? "pro" : "freeAccount",
    stripePriceId: item?.price.id,
    subscriptionStatus: status,
    currentPeriodEnd: toIsoFromUnix(subscriptionPeriodEnd(subscription)),
    cancelAtPeriodEnd: cancelsAtPeriodEnd(subscription),
  } as const;
}

export function mapStripeEventToBillingSnapshot(
  event: Pick<Stripe.Event, "id" | "type" | "data" | "created">,
  receivedAt = new Date(),
): StripeBillingSnapshot | null {
  const result = mapStripeEventToBillingResult(event);

  if (result.action === "ignore") {
    return null;
  }

  const billingUpdatedAt = receivedAt.toISOString();
  const base = {
    stripeEventId: event.id,
    stripeEventType: event.type,
    lastWebhookAction: result.action,
    billingUpdatedAt,
  };

  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded": {
      const session = event.data.object as Stripe.Checkout.Session;
      const email = normalizeOptionalEmail(
        session.metadata?.account_email ??
          session.customer_details?.email ??
          session.customer_email,
      );

      if (result.action === "grant-lifetime") {
        return {
          ...base,
          planTier: "lifetime",
          convexAccountId: normalizeOptionalString(
            session.metadata?.convex_account_id,
          ),
          email,
          stripeCustomerId: result.stripeCustomerId,
          stripePriceId: session.metadata?.stripe_price_id,
          lifetimePurchasedAt: toIsoFromUnix(event.created) ?? billingUpdatedAt,
        };
      }

      return {
        ...base,
        planTier: "pro",
        convexAccountId: normalizeOptionalString(
          session.metadata?.convex_account_id,
        ),
        email,
        stripeCustomerId: result.stripeCustomerId,
        stripeSubscriptionId: result.stripeSubscriptionId,
        stripePriceId: session.metadata?.stripe_price_id,
        subscriptionStatus: "unknown",
      };
    }
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.paused":
    case "customer.subscription.resumed":
    case "customer.subscription.deleted": {
      const subscription = event.data.object as Stripe.Subscription;

      return {
        ...base,
        ...subscriptionFields(subscription),
        stripeCustomerId: result.stripeCustomerId,
        stripeSubscriptionId: result.stripeSubscriptionId,
      };
    }
    case "invoice.payment_succeeded": {
      const invoice = event.data.object as Stripe.Invoice;

      return {
        ...base,
        planTier: "pro",
        email: normalizeOptionalEmail(invoice.customer_email),
        stripeCustomerId: result.stripeCustomerId,
        stripeSubscriptionId: result.stripeSubscriptionId,
        subscriptionStatus: "active",
      };
    }
    case "invoice.payment_failed": {
      const invoice = event.data.object as Stripe.Invoice;

      return {
        ...base,
        planTier: "freeAccount",
        email: normalizeOptionalEmail(invoice.customer_email),
        stripeCustomerId: result.stripeCustomerId,
        stripeSubscriptionId: result.stripeSubscriptionId,
        subscriptionStatus: "past_due",
      };
    }
    default:
      return null;
  }
}

function parseWebhookTier(value: string | null | undefined): PlanTier | null {
  if (value === "pro" || value === "lifetime") return value;
  return null;
}

function getStripeId(value: string | { id: string } | null | undefined) {
  if (!value) return undefined;
  return typeof value === "string" ? value : value.id;
}

function normalizeSubscriptionStatus(
  value: Stripe.Subscription.Status | undefined,
): SubscriptionStatus {
  if (
    value === "active" ||
    value === "trialing" ||
    value === "past_due" ||
    value === "canceled" ||
    value === "incomplete" ||
    value === "incomplete_expired" ||
    value === "unpaid" ||
    value === "paused"
  ) {
    return value;
  }

  return "unknown";
}

function normalizeOptionalEmail(value: string | null | undefined) {
  if (!value) return undefined;

  const email = normalizeEmail(value);

  return isValidEmail(email) ? email : undefined;
}

function normalizeOptionalString(value: string | null | undefined) {
  const normalized = value?.trim();

  return normalized ? normalized : undefined;
}

function toIsoFromUnix(value: number | null | undefined) {
  if (typeof value !== "number") return undefined;
  return new Date(value * 1000).toISOString();
}
