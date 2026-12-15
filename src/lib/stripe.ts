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

export function stripeKeyMatchesEnvironment(
  env: Record<string, string | undefined> = process.env,
) {
  const prefix = deploymentStage(env) === "production" ? "sk_live_" : "sk_test_";
  return Boolean(env.STRIPE_SECRET_KEY?.startsWith(prefix));
}

export function createStripeClient(secretKey: string) {
  return new Stripe(secretKey, {
    apiVersion: stripeApiVersion,
    typescript: true,
  });
}
