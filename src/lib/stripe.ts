import Stripe from "stripe";
import { deploymentStage } from "./deployment";
import { absoluteUrl, siteConfig } from "./site";

export const stripeApiVersion = "2026-05-27.dahlia";

// This account also serves Web Studio. Scope appearance to our sessions.
export const denominatedCheckout = {
  branding_settings: {
    display_name: siteConfig.name,
    icon: { type: "url", url: absoluteUrl("/brand/logo-mark.png") },
    background_color: "#0f0e0b",
    button_color: "#964621",
  },
  custom_text: {
    after_submit: {
      message: [
        `[Denominated support](${absoluteUrl("/support")})`,
        `[Refunds](${absoluteUrl("/legal/refunds")})`,
        `[Terms](${absoluteUrl("/legal/terms")})`,
        `[Privacy](${absoluteUrl("/legal/privacy")})`,
      ].join(" | "),
    },
  },
} satisfies Pick<Stripe.Checkout.SessionCreateParams, "branding_settings" | "custom_text">;

export function isLiveStripeKey(value: string | undefined) {
  return Boolean(value && /^(?:rk|sk)_live_[a-zA-Z0-9_]+$/.test(value));
}

export function stripeKeyMatchesEnvironment(
  env: Record<string, string | undefined> = process.env,
) {
  return deploymentStage(env) === "production"
    ? isLiveStripeKey(env.STRIPE_SECRET_KEY)
    : Boolean(env.STRIPE_SECRET_KEY?.startsWith("sk_test_"));
}

export function createStripeClient(secretKey: string) {
  return new Stripe(secretKey, {
    apiVersion: stripeApiVersion,
    typescript: true,
  });
}
