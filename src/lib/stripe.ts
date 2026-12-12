import Stripe from "stripe";

export const stripeApiVersion = "2026-05-27.dahlia";

export function stripeKeyMatchesEnvironment(
  env: Record<string, string | undefined> = process.env,
) {
  const prefix = env.VERCEL_ENV === "production" ? "sk_live_" : "sk_test_";
  return Boolean(env.STRIPE_SECRET_KEY?.startsWith(prefix));
}

export function createStripeClient(secretKey: string) {
  return new Stripe(secretKey, {
    apiVersion: stripeApiVersion,
    typescript: true,
  });
}
