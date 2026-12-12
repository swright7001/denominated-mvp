import { auth, currentUser } from "@clerk/nextjs/server";
import { fetchMutation, fetchQuery } from "convex/nextjs";
import { NextResponse } from "next/server";
import { api } from "../../../../../convex/_generated/api";
import { normalizeEmail } from "@/lib/account";
import { isClerkConfigured } from "@/lib/auth";
import {
  checkoutMetadata,
  getCheckoutAccountConflict,
  getCheckoutCustomer,
  getCheckoutPlan,
  getCheckoutPriceId,
  getMissingAuthenticatedCheckoutEnvVars,
  getStripeTaxCheckoutConfig,
  isPaidCheckoutEnabled,
  lifetimeOffer,
  matchCheckoutSession,
  matchesCheckoutPrice,
  paidCheckoutEnabledEnvVar,
  parseCheckoutPlanId,
  verifiedCheckoutEmail,
} from "@/lib/checkout";
import { verifiedFoundingDiscount } from "@/lib/stripe-offer";
import { needsRenewalReview } from "@/lib/stripe-renewal";
import {
  getMissingPaidLaunchEnvVars,
  shouldBlockProductionPaidCheckout,
} from "@/lib/production-readiness";
import { resolveRequestAppOrigin } from "@/lib/site";
import { createStripeClient, denominatedCheckout, stripeKeyMatchesEnvironment } from "@/lib/stripe";

export async function POST(request: Request) {
  if (!isPaidCheckoutEnabled()) {
    return NextResponse.json(
      {
        code: "PAID_CHECKOUT_DISABLED",
        error:
          "Paid checkout is not enabled for the free public launch. The calculator remains available.",
        requiredEnvVar: paidCheckoutEnabledEnvVar,
        setupRequired: true,
      },
      { status: 503 },
    );
  }

  if (shouldBlockProductionPaidCheckout()) {
    return NextResponse.json(
      {
        code: "PAID_PRODUCTION_NOT_READY",
        error:
          "Paid checkout is not ready for Production. The free calculator remains available.",
        missingEnvVars: getMissingPaidLaunchEnvVars(),
        setupRequired: true,
      },
      { status: 503 },
    );
  }

  const payload = (await request.json().catch(() => null)) as {
    planId?: unknown;
    expectedAmount?: unknown;
  } | null;
  const planId = parseCheckoutPlanId(payload?.planId);

  if (!planId) {
    return NextResponse.json(
      { error: "Choose a valid Denominated plan." },
      { status: 400 },
    );
  }

  const plan = getCheckoutPlan(planId);
  const offer = lifetimeOffer();
  const lifetime = plan.mode === "payment";
  const amount = lifetime ? offer.amount : plan.amountCents;
  if (lifetime && !offer.available) {
    return NextResponse.json({ error: "Lifetime is not available yet." }, { status: 503 });
  }
  if (payload?.expectedAmount !== amount) {
    return NextResponse.json({
      code: "REFRESH_PRICE", error: "Pricing has changed. Refresh Plans to review the current price.",
    }, { status: 409 });
  }
  const missingEnvVars = getMissingAuthenticatedCheckoutEnvVars(plan);

  const syncSecret = process.env.DENOMINATED_STRIPE_WEBHOOK_SYNC_SECRET;
  if (!isClerkConfigured() || missingEnvVars.length > 0 || !stripeKeyMatchesEnvironment() || !syncSecret) {
    return NextResponse.json(
      {
        code: "CHECKOUT_AUTH_NOT_CONFIGURED",
        error:
          "Paid checkout requires Clerk auth, Convex account storage, and Stripe prices before it can accept payments.",
        missingEnvVars,
        setupRequired: true,
      },
      { status: 503 },
    );
  }

  const { userId, getToken } = await auth();

  if (!userId) {
    return NextResponse.json(
      {
        code: "ACCOUNT_REQUIRED",
        error: "Create a free account before starting checkout.",
      },
      { status: 401 },
    );
  }

  const token = await getToken({ template: "convex" });

  if (!token) {
    return NextResponse.json(
      {
        code: "CONVEX_AUTH_TOKEN_REQUIRED",
        error:
          "Convex account lookup needs the Clerk Convex JWT template before checkout can start.",
        setupRequired: true,
      },
      { status: 503 },
    );
  }

  const clerkUser = await currentUser();
  const accountEmail = verifiedCheckoutEmail(clerkUser?.primaryEmailAddress);
  if (!accountEmail || clerkUser?.id !== userId) {
    return NextResponse.json(
      {
        code: "ACCOUNT_EMAIL_REQUIRED",
        error: "Verify your primary account email before starting checkout.",
      },
      { status: 409 },
    );
  }

  try {
    await fetchMutation(
      api.accounts.ensureViewerAccount,
      { email: accountEmail },
      { token },
    );
  } catch {
    return accountLookupFailure();
  }

  let account: Awaited<ReturnType<typeof fetchViewerAccount>>;

  try {
    account = await fetchViewerAccount(token);
  } catch {
    return accountLookupFailure();
  }

  if (!account || normalizeEmail(account.email ?? "") !== accountEmail) {
    return accountLookupFailure();
  }
  const checkoutConflict = getCheckoutAccountConflict(plan, account);

  if (checkoutConflict) {
    return NextResponse.json(checkoutConflict, { status: 409 });
  }

  const stripe = createStripeClient(process.env.STRIPE_SECRET_KEY!);
  const origin = resolveRequestAppOrigin({ requestUrl: request.url });
  const priceId = getCheckoutPriceId(plan);
  const price = await stripe.prices.retrieve(priceId).catch(() => null);
  if (!price || !matchesCheckoutPrice(plan, price)) {
    return NextResponse.json(
      { code: "PRICE_UNAVAILABLE", error: "This plan is temporarily unavailable." },
      { status: 503 },
    );
  }
  // A portal update may have arrived before the corresponding webhook.
  if (account.stripeCustomerId) {
    const subscriptions = await stripe.subscriptions.list({
      customer: account.stripeCustomerId, status: "all", limit: 100,
    }).catch(() => null);
    if (!subscriptions || subscriptions.has_more) return accountLookupFailure();
    const current = subscriptions.data.filter((sub) =>
      sub.status !== "canceled" && sub.status !== "incomplete_expired" &&
      sub.items.data.some(({ price }) =>
        [process.env.STRIPE_PRO_MONTHLY_PRICE_ID, process.env.STRIPE_PRO_ANNUAL_PRICE_ID].includes(price.id)));
    if (lifetime && current.some(needsRenewalReview)) {
      return NextResponse.json({
        code: "SUBSCRIPTION_CHANGE_PENDING",
        error: "Your Pro subscription has a pause or pending change. Review it in billing before switching to Lifetime.",
      }, { status: 409 });
    }
    if (current.length && (!lifetime || current.length > 1 ||
        current[0].id !== account.stripeSubscriptionId ||
        !["active", "trialing"].includes(current[0].status) ||
        current[0].items.data.length !== 1 || current[0].items.data[0].quantity !== 1)) {
      return NextResponse.json({
        error: "Review your existing subscription in billing before starting another checkout.",
      }, { status: 409 });
    }
  }
  const discount = lifetime && offer.ends
    ? await verifiedFoundingDiscount(stripe, price, offer.ends).catch(() => null)
    : null;
  if (lifetime && offer.ends && !discount) {
    return NextResponse.json({ error: "The launch offer is temporarily unavailable. No payment was started." }, { status: 503 });
  }

  const reservation = await fetchMutation(api.billing.reserveCheckout, {
    syncSecret, accountId: account._id, customerId: account.stripeCustomerId,
    subscriptionId: account.stripeSubscriptionId, planId, priceId, amount,
  }).catch(() => null);
  if (!reservation) {
    return NextResponse.json({
      error: "Check your account for an existing checkout or payment before trying again.",
    }, { status: 409 });
  }
  const session = reservation.sessionId
    ? await stripe.checkout.sessions.retrieve(reservation.sessionId).catch(() => null)
    : await stripe.checkout.sessions.create({
    ...denominatedCheckout,
    expires_at: reservation.expiresAt,
    adaptive_pricing: { enabled: false },
    ...(discount ? { discounts: [discount] } : {}),
    mode: plan.mode,
    integration_identifier: "denominated_checkout_pvnbhqkr",
    ...getCheckoutCustomer(plan, accountEmail, account.stripeCustomerId),
    line_items: [{ price: priceId, quantity: 1 }],
    ...getStripeTaxCheckoutConfig(account.stripeCustomerId),
    metadata: checkoutMetadata(plan, account._id, reservation.id, priceId, amount),
    success_url: `${origin}/dashboard?checkout=success&plan=${plan.id}`,
    cancel_url: `${origin}/plans?checkout=cancelled&plan=${plan.id}`,
  }, { idempotencyKey: "checkout:" + reservation.id }).catch(() => null);

  if (session && session.status !== "open") {
    return NextResponse.json({
      error: "This checkout has ended. Check your account before starting a new one.",
    }, { status: 409 });
  }
  if (!session?.url || matchCheckoutSession(session)?.id !== plan.id ||
      session.metadata?.convex_account_id !== account._id ||
      session.metadata.reservation_id !== reservation.id ||
      session.metadata.expected_amount !== String(amount) ||
      session.currency !== "usd" || session.amount_subtotal !== plan.amountCents ||
      session.total_details?.amount_discount !== plan.amountCents - amount) {
    return NextResponse.json(
      { error: "Stripe did not return a checkout URL." },
      { status: 502 },
    );
  }
  try {
    await fetchMutation(api.billing.recordCheckoutSession, {
      syncSecret, id: reservation.id, sessionId: session.id,
    });
  } catch {
    return accountLookupFailure();
  }

  return NextResponse.json({ url: session.url });
}

async function fetchViewerAccount(token: string) {
  return await fetchQuery(api.accounts.getViewerAccount, {}, { token });
}

function accountLookupFailure() {
  return NextResponse.json(
    {
      code: "ACCOUNT_LOOKUP_FAILED",
      error:
        "Checkout account setup is not ready yet. Confirm Clerk and Convex auth are connected.",
      setupRequired: true,
    },
    { status: 503 },
  );
}
