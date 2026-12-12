import type Stripe from "stripe";
import { checkoutPlans, foundingCode, foundingDiscount } from "./checkout";

export async function verifiedFoundingDiscount(
  stripe: Pick<Stripe, "promotionCodes" | "coupons">,
  price: Stripe.Price,
  ends: number,
  promotionId = process.env.STRIPE_FOUNDING_PROMOTION_CODE_ID,
) {
  if (!promotionId || price.unit_amount !== checkoutPlans.lifetime.amountCents ||
      price.type !== "one_time" || price.currency !== "usd") return null;
  const promo = await stripe.promotionCodes.retrieve(promotionId);
  const coupon = promo.promotion.coupon;
  if (
    promo.id !== promotionId || !promo.active || promo.livemode !== price.livemode ||
    promo.code !== foundingCode || promo.expires_at !== ends / 1000 ||
    promo.customer || promo.restrictions.first_time_transaction ||
    promo.restrictions.minimum_amount || !coupon
  ) return null;
  const discount = await stripe.coupons.retrieve(
    typeof coupon === "string" ? coupon : coupon.id,
    { expand: ["applies_to"] },
  );
  const productId = typeof price.product === "string" ? price.product : price.product.id;
  if (
    !discount.valid || discount.livemode !== price.livemode ||
    discount.duration !== "once" || discount.currency !== "usd" ||
    discount.amount_off !== foundingDiscount ||
    discount.applies_to?.products.length !== 1 ||
    discount.applies_to.products[0] !== productId
  ) return null;
  return { promotion_code: promo.id };
}
