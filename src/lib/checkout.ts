import type Stripe from "stripe";
import { deploymentStage } from "./deployment";
import { isValidEmail, normalizeEmail } from "./account";
import type { PlanTier } from "./entitlements";
import type { SubscriptionStatus } from "./billing";

export type CheckoutPlanId = "proMonthly" | "proAnnual" | "lifetime";

export type CheckoutPlan = {
  id: CheckoutPlanId;
  label: string;
  shortLabel: string;
  mode: "subscription" | "payment";
  tier: Extract<PlanTier, "pro" | "lifetime">;
  priceEnvVar: string;
  amountCents: number;
  metadata: Record<string, string>;
};

export type CheckoutAccountState = {
  planTier?: Exclude<PlanTier, "noAccount">;
  subscriptionStatus?: SubscriptionStatus;
};
export const paidCheckoutEnabledEnvVar = "DENOMINATED_ENABLE_PAID_CHECKOUT";
export const stripeAutomaticTaxEnabledEnvVar =
  "DENOMINATED_STRIPE_AUTOMATIC_TAX_ENABLED";

export const checkoutPlans: Record<CheckoutPlanId, CheckoutPlan> = {
  proMonthly: {
    id: "proMonthly",
    label: "Start Pro monthly",
    shortLabel: "Pro monthly",
    mode: "subscription",
    tier: "pro",
    priceEnvVar: "STRIPE_PRO_MONTHLY_PRICE_ID",
    amountCents: 299,
    metadata: {
      denominated_plan: "pro",
      billing_interval: "month",
      entitlement_tier: "pro",
    },
  },
  proAnnual: {
    id: "proAnnual",
    label: "Start Pro annual",
    shortLabel: "Pro annual",
    mode: "subscription",
    tier: "pro",
    priceEnvVar: "STRIPE_PRO_ANNUAL_PRICE_ID",
    amountCents: 2900,
    metadata: {
      denominated_plan: "pro",
      billing_interval: "year",
      entitlement_tier: "pro",
    },
  },
  lifetime: {
    id: "lifetime",
    label: "Get Lifetime",
    shortLabel: "Lifetime",
    mode: "payment",
    tier: "lifetime",
    priceEnvVar: "STRIPE_LIFETIME_PRICE_ID",
    amountCents: 8900,
    metadata: {
      denominated_plan: "lifetime",
      billing_interval: "one_time",
      entitlement_tier: "lifetime",
    },
  },
};

export const foundingCode = "FOUNDING30";
export const foundingDiscount = 3000;

export function formatPlanPrice(cents: number) {
  return "$" + (cents / 100).toFixed(cents % 100 ? 2 : 0);
}

// The same UTC instant gates Pro and starts the Lifetime discount.
export function paidLaunchWindow(
  env: Record<string, string | undefined> = process.env,
  now = Date.now(),
) {
  const start = env.DENOMINATED_PAID_LAUNCH_AT ?? "";
  const begins = Date.parse(start);
  const ends = begins + 7 * 24 * 60 * 60 * 1000;
  const valid = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(start) &&
    Number.isFinite(begins) && new Date(begins).toISOString() === start.replace("Z", ".000Z");
  if (!valid || now < begins) return null;
  return { ends: now < ends ? ends : null };
}

export function lifetimeOffer(
  env: Record<string, string | undefined> = process.env,
  now = Date.now(),
) {
  const normal = checkoutPlans.lifetime.amountCents;
  const window = paidLaunchWindow(env, now);
  if (!isPaidCheckoutEnabled(env) || !window) {
    return { amount: normal, available: false, ends: null };
  }
  if (!window.ends) return { amount: normal, available: true, ends: null };
  return { amount: normal - foundingDiscount, available: true, ends: window.ends };
}

export function parseCheckoutPlanId(value: unknown): CheckoutPlanId | null {
  if (
    value === "proMonthly" ||
    value === "proAnnual" ||
    value === "lifetime"
  ) {
    return value;
  }

  return null;
}

export function getCheckoutPlan(id: CheckoutPlanId) {
  return checkoutPlans[id];
}

// Carry only a plan and the displayed quote through Clerk. The server still
// calculates the amount independently on every explicit checkout request.
export function checkoutAuthPath(action: "sign-in" | "sign-up", id: CheckoutPlanId, amount: number) {
  const target = `/plans?plan=${id}&quote=${amount}#checkout-${id}`;
  return `/${action}?redirect_url=${encodeURIComponent(target)}`;
}

export function checkoutSelection(plan: unknown, quote: unknown) {
  const id = parseCheckoutPlanId(plan);
  if (!id || typeof quote !== "string") return null;
  const price = checkoutPlans[id].amountCents;
  if (quote === String(price)) return { id, amount: price };
  if (id === "lifetime" && quote === String(price - foundingDiscount)) {
    return { id, amount: price - foundingDiscount };
  }
  return null;
}

// Other endpoints on this Stripe account interpret client_reference_id as a
// lead. Keep the binding in Denominated metadata and the server reservation.
export function checkoutMetadata(
  plan: CheckoutPlan,
  accountId: string,
  reservationId: string,
  priceId: string,
  amount: number,
) {
  return {
    ...plan.metadata,
    denominated_checkout: "v2",
    convex_account_id: accountId,
    checkout_plan_id: plan.id,
    stripe_price_id: priceId,
    reservation_id: reservationId,
    expected_amount: String(amount),
  };
}

export function matchCheckoutSession(
  session: Pick<Stripe.Checkout.Session, "metadata" | "client_reference_id" | "mode">,
  env: Record<string, string | undefined> = process.env,
) {
  const meta = session.metadata;
  const id = parseCheckoutPlanId(meta?.checkout_plan_id);
  if (!id || !meta?.convex_account_id || !meta.reservation_id) return null;
  const plan = getCheckoutPlan(id);
  if (
    session.mode !== plan.mode || meta.entitlement_tier !== plan.tier ||
    meta.denominated_plan !== plan.metadata.denominated_plan ||
    !meta.stripe_price_id || meta.stripe_price_id !== getCheckoutPriceId(plan, env)
  ) return null;
  // Legacy sessions must still carry their exact original reference.
  if (meta.denominated_checkout === undefined) {
    return session.client_reference_id === meta.convex_account_id ? plan : null;
  }
  return meta.denominated_checkout === "v2" && session.client_reference_id == null
    ? plan : null;
}

export function verifiedCheckoutEmail(
  primary: { emailAddress: string; verification: { status: string | null } | null } | null | undefined,
) {
  if (primary?.verification?.status !== "verified") return null;
  const email = normalizeEmail(primary.emailAddress);
  return isValidEmail(email) ? email : null;
}

export function matchesCheckoutPrice(
  plan: CheckoutPlan,
  price: Stripe.Price,
  env: Record<string, string | undefined> = process.env,
) {
  if (
    !price.active || price.id !== getCheckoutPriceId(plan, env) ||
    price.livemode !== (deploymentStage(env) === "production") ||
    price.currency !== "usd" || price.unit_amount !== plan.amountCents ||
    price.billing_scheme !== "per_unit" || price.transform_quantity ||
    price.custom_unit_amount
  ) return false;

  return plan.mode === "payment"
    ? price.type === "one_time" && !price.recurring
    : price.type === "recurring" &&
        price.recurring?.interval === plan.metadata.billing_interval &&
        price.recurring.interval_count === 1 &&
        price.recurring.usage_type === "licensed";
}

export function getCheckoutCustomer(
  plan: CheckoutPlan,
  email: string,
  customerId?: string,
) {
  if (customerId) return { customer: customerId };
  // Unlike subscriptions, one-time payments default to guest checkout.
  return plan.mode === "payment"
    ? { customer_email: email, customer_creation: "always" as const }
    : { customer_email: email };
}

export function getCheckoutPriceId(
  plan: CheckoutPlan,
  env: Record<string, string | undefined> = process.env,
) {
  return env[plan.priceEnvVar] ?? "";
}

export function getMissingCheckoutEnvVars(
  plan: CheckoutPlan,
  env: Record<string, string | undefined> = process.env,
) {
  return ["STRIPE_SECRET_KEY", plan.priceEnvVar].filter((key) => !env[key]);
}

export function getMissingAuthenticatedCheckoutEnvVars(
  plan: CheckoutPlan,
  env: Record<string, string | undefined> = process.env,
) {
  return [
    "CLERK_SECRET_KEY",
    "CLERK_JWT_ISSUER_DOMAIN",
    "NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY",
    "NEXT_PUBLIC_CONVEX_URL",
    ...getMissingCheckoutEnvVars(plan, env),
  ].filter((key, index, keys) => !env[key] && keys.indexOf(key) === index);
}
export function isPaidCheckoutEnabled(
  env: Record<string, string | undefined> = process.env,
) {
  return env[paidCheckoutEnabledEnvVar] === "true";
}

export function getStripeAutomaticTaxConfig(
  env: Record<string, string | undefined> = process.env,
) {
  const value = env[stripeAutomaticTaxEnabledEnvVar]?.trim().toLowerCase();

  if (value === "true") {
    return { enabled: true } as const;
  }

  if (value === "false") {
    return { enabled: false } as const;
  }

  return null;
}

export function getStripeTaxCheckoutConfig(
  customerId: string | undefined,
  env: Record<string, string | undefined> = process.env,
) {
  const automaticTax = getStripeAutomaticTaxConfig(env);

  if (!automaticTax) {
    return {};
  }

  if (!automaticTax.enabled) {
    return { automatic_tax: automaticTax };
  }

  return {
    automatic_tax: automaticTax,
    billing_address_collection: "required" as const,
    ...(customerId
      ? { customer_update: { address: "auto" as const } }
      : {}),
  };
}

export function getCheckoutAccountConflict(
  plan: CheckoutPlan,
  account: CheckoutAccountState | null | undefined,
) {
  if (!account) return null;

  if (account.planTier === "lifetime") {
    return {
      code: "LIFETIME_ACCESS_EXISTS",
      error:
        "This account already has Lifetime access. No additional checkout is needed.",
    };
  }

  if (account.subscriptionStatus &&
    ["past_due", "incomplete", "unpaid", "paused", "unknown"].includes(account.subscriptionStatus)) {
    return {
      code: "SUBSCRIPTION_NEEDS_ATTENTION",
      error: "Please resolve your existing subscription in billing before starting another checkout.",
    };
  }

  const hasActiveProSubscription =
    account.planTier === "pro" ||
    account.subscriptionStatus === "active" ||
    account.subscriptionStatus === "trialing";

  if (plan.mode === "subscription" && hasActiveProSubscription) {
    return {
      code: "ACTIVE_SUBSCRIPTION_EXISTS",
      error:
        "This account already has an active Pro subscription. Manage it from billing instead of starting another subscription.",
    };
  }

  return null;
}
