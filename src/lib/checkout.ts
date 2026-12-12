import type Stripe from "stripe";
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

// A single UTC launch instant, never a build date or a per-visitor timer.
export function lifetimeOffer(
  env: Record<string, string | undefined> = process.env,
  now = Date.now(),
) {
  const start = env.DENOMINATED_PAID_LAUNCH_AT ?? "";
  const begins = Date.parse(start);
  const ends = begins + 7 * 24 * 60 * 60 * 1000;
  const normal = checkoutPlans.lifetime.amountCents;
  const valid = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(start) &&
    Number.isFinite(begins) && new Date(begins).toISOString() === start.replace("Z", ".000Z");
  if (!isPaidCheckoutEnabled(env) || !valid || now < begins) {
    return { amount: normal, available: false, ends: null };
  }
  if (now >= ends) return { amount: normal, available: true, ends: null };
  return { amount: normal - foundingDiscount, available: true, ends };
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
    price.livemode !== (env.VERCEL_ENV === "production") ||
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
