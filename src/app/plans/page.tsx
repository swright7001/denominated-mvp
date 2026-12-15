import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import {
  Check,
  ChevronDown,
  Clock,
  Infinity,
  Lock,
  Sparkles,
} from "lucide-react";
import { CheckoutButton } from "@/components/CheckoutButton";
import { Layout } from "@/components/Layout";
import { DISCLAIMER } from "@/components/Footer";
import {
  checkoutPlans, checkoutSelection, formatPlanPrice, foundingCode, foundingDiscount,
  isPaidCheckoutEnabled, lifetimeOffer, type CheckoutPlanId,
} from "@/lib/checkout";
import { billingTargetMatches, shouldBlockProductionPaidCheckout } from "@/lib/production-readiness";
import { planEntitlements } from "@/lib/entitlements";
import { absoluteUrl } from "@/lib/site";

export const metadata: Metadata = {
  title: "Plans",
  description:
    "Compare Denominated's free calculator, free account, Pro, and Lifetime purchasing-power tracking plans.",
  alternates: {
    canonical: "/plans",
  },
  openGraph: {
    title: "Plans | Denominated",
    description:
      "See what stays free and what becomes part of Denominated Pro and Lifetime.",
    url: absoluteUrl("/plans"),
  },
};

const tiers = [
  {
    name: "Free",
    eyebrow: "No account",
    price: "$0",
    cadence: "always",
    icon: Check,
    summary: "Run scenarios and understand purchasing power.",
    body: "Use the calculator, change assumptions, view examples, learn the basics, and share results without creating an account.",
    cta: "Run a Scenario",
    href: "/calculator",
    featured: false,
    checkoutPlanIds: [],
  },
  {
    name: "Free Account",
    eyebrow: "Personal starter",
    price: "$0",
    cadence: "with email signup",
    icon: Sparkles,
    summary: "Save your first scenario and see how it changes.",
    body: "Save one goal, keep your assumptions handy, and compare its BTC cost with the day you saved it.",
    cta: "Save a Scenario",
    href: "/calculator",
    featured: false,
    checkoutPlanIds: [],
  },
  {
    name: "Pro",
    eyebrow: "Recurring tracking",
    price: formatPlanPrice(checkoutPlans.proMonthly.amountCents) + "/mo",
    cadence: "or " + formatPlanPrice(checkoutPlans.proAnnual.amountCents) + "/year",
    icon: Clock,
    summary:
      "Track real-life costs over time with a personal purchasing-power dashboard.",
    body: "Save unlimited scenarios, compare today with your saved costs, and get daily snapshots and optional weekly email reports.",
    cta: "Preview Pro Tools",
    href: "/dashboard",
    featured: true,
    checkoutPlanIds: ["proMonthly", "proAnnual"] satisfies CheckoutPlanId[],
  },
  {
    name: "Lifetime",
    eyebrow: "Founder option",
    price: formatPlanPrice(checkoutPlans.lifetime.amountCents),
    cadence: "one-time payment",
    icon: Infinity,
    summary: planEntitlements.lifetime.positioning,
    body: "All Pro features for as long as Denominated offers the product, with no monthly or annual renewal.",
    cta: "View Lifetime Fit",
    href: "#matrix",
    featured: false,
    checkoutPlanIds: ["lifetime"] satisfies CheckoutPlanId[],
  },
];

const features = [
  {
    feature: "Run calculator scenarios",
    free: "Included",
    account: "Included",
    pro: "Included",
    lifetime: "Included",
  },
  {
    feature: "Use live BTC price",
    free: "Included",
    account: "Included",
    pro: "Included",
    lifetime: "Included",
  },
  {
    feature: "Change manual assumptions",
    free: "Included",
    account: "Included",
    pro: "Included",
    lifetime: "Included",
  },
  {
    feature: "View examples and learn content",
    free: "Included",
    account: "Included",
    pro: "Included",
    lifetime: "Included",
  },
  {
    feature: "Copy and share results",
    free: "Included",
    account: "Included",
    pro: "Included",
    lifetime: "Included",
  },
  {
    feature: "Saved scenarios",
    free: "Not included",
    account: "1 scenario",
    pro: "Unlimited",
    lifetime: "Unlimited",
  },
  {
    feature: "Watchlist",
    free: "Not included",
    account: "Basic",
    pro: "Full watchlist",
    lifetime: "Full watchlist",
  },
  {
    feature: "Daily purchasing-power snapshot",
    free: "Preview",
    account: "Limited preview",
    pro: "Included",
    lifetime: "Included",
  },
  {
    feature: "Weekly cost-of-life report",
    free: "Preview",
    account: "Limited preview",
    pro: "Included",
    lifetime: "Included",
  },
  {
    feature: "BTC movement impact",
    free: "Preview",
    account: "1 scenario",
    pro: "All scenarios",
    lifetime: "All scenarios",
  },
  {
    feature: "Compare with the day you saved",
    free: "Not included",
    account: "1 scenario",
    pro: "Included",
    lifetime: "Included",
  },
  {
    feature: "Email reports",
    free: "Not included",
    account: "Not included",
    pro: "Included",
    lifetime: "Included",
  },
  {
    feature: "Private share links and PDF exports",
    free: "Not included",
    account: "Not included",
    pro: "Planned",
    lifetime: "Planned",
  },
  {
    feature: "Custom categories and assumption presets",
    free: "Not included",
    account: "Not included",
    pro: "Planned",
    lifetime: "Planned",
  },
];

export default async function PlansPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const { plan, quote } = await searchParams;
  const selection = checkoutSelection(plan, quote);
  const offer = lifetimeOffer();
  const enabled = isPaidCheckoutEnabled() && billingTargetMatches() && !shouldBlockProductionPaidCheckout();
  const offerEnd = enabled && offer.ends && process.env.STRIPE_FOUNDING_PROMOTION_CODE_ID
    ? new Date(offer.ends).toLocaleString("en-US", {
        timeZone: "America/New_York", month: "short", day: "numeric", year: "numeric",
        hour: "numeric", minute: "2-digit", timeZoneName: "short",
      })
    : null;
  return (
    <Layout>
      <section className="container py-12 md:py-16">
        <header className="border-b border-[var(--line)] pb-8">
          <p className="eyebrow">Plans</p>
          <h1 className="mt-3 text-4xl md:text-6xl">
            Compare <em>plans</em>
          </h1>
          <p className="mt-5 max-w-2xl text-lg leading-8 text-[var(--text-muted)]">
            Run scenarios and share your results for free. Create an account to
            save a goal, or compare the options for tracking more over time.
          </p>
        </header>

        <div className="mt-10 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
          {tiers.map((tier) => {
            const Icon = tier.icon;
            const lifetime = tier.checkoutPlanIds[0] === "lifetime";
            const promo = lifetime && offerEnd;
            const canBuy = enabled && (!lifetime || (offer.available && (!offer.ends || promo)));

            return (
              <article
                key={tier.name}
                className={`panel flex rounded-lg p-5 md:p-6 ${
                  tier.featured ? "border-[var(--accent-line-strong)]" : ""
                }`}
              >
                <div className="flex w-full flex-col">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="eyebrow">{tier.eyebrow}</p>
                      <h2 className="mt-3 text-2xl font-medium text-[var(--text-primary)]">
                        {tier.name}
                      </h2>
                    </div>
                    <div className="rounded-full border border-[var(--accent-line)] bg-[var(--surface-soft)] p-3 text-[var(--accent-text)]">
                      <Icon size={20} />
                    </div>
                  </div>

                  <div className="mt-6">
                    <p className="metric text-4xl text-[var(--text-primary)]">
                      {promo ? formatPlanPrice(offer.amount) : tier.price}
                    </p>
                    <p className="mt-2 text-sm text-[var(--accent-text)]">
                      {promo ? <>One time, normally <s>{tier.price}</s></> : tier.cadence}
                    </p>
                    {promo && (
                      <p className="mt-3 text-sm leading-6 text-[var(--text-secondary)]">
                        <strong>{foundingCode}</strong> saves {formatPlanPrice(foundingDiscount)} automatically.
                        {" "}Start checkout before {offerEnd}.
                      </p>
                    )}
                  </div>

                  <p className="mt-6 text-lg leading-7 text-[var(--text-primary)]">
                    {tier.summary}
                  </p>
                  <p className="mt-4 text-sm leading-6 text-[var(--text-muted)]">
                    {tier.body}
                  </p>

                  <div className="mt-auto space-y-3 pt-6">
                    {canBuy && tier.checkoutPlanIds.length > 0 ? (
                      tier.checkoutPlanIds.map((planId) => (
                        <CheckoutButton
                          key={planId}
                          planId={planId}
                          selectedQuote={selection?.id === planId ? selection.amount : undefined}
                          expectedAmount={lifetime ? offer.amount : checkoutPlans[planId].amountCents}
                          featured={tier.featured}
                        />
                      ))
                    ) : (
                      <Link
                        className={`block rounded-md px-4 py-3 text-center text-sm font-semibold ${
                          tier.featured
                            ? "copper-button"
                            : "outline-button text-[var(--accent-text)]"
                        }`}
                        href={tier.href}
                      >
                        {tier.cta}
                      </Link>
                    )}
                    {canBuy && tier.checkoutPlanIds.length > 0 ? (
                      <Link
                        className="block rounded-md border border-[var(--accent-line)] px-4 py-3 text-center text-sm text-[var(--text-secondary)]"
                        href={tier.href}
                      >
                        {tier.cta}
                      </Link>
                    ) : null}
                  </div>
                </div>
              </article>
            );
          })}
        </div>

        <section id="matrix" className="mt-10">
          <div className="mb-5 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="eyebrow">Plan comparison</p>
              <h2 className="mt-3 text-3xl font-medium text-[var(--text-primary)] md:text-4xl">
                What each plan includes
              </h2>
            </div>
            <p className="max-w-xl text-sm leading-6 text-[var(--text-muted)]">
              You can calculate costs, explore examples, and share results
              without signing in.
            </p>
          </div>

          <div className="divide-y divide-[var(--line)] border-y border-[var(--line)] lg:hidden">
            {features.map(({ feature, free, account, pro, lifetime }) => (
              <details key={feature} className="group py-4">
                <summary className="flex list-none items-center justify-between gap-4 font-medium">
                  {feature}
                  <ChevronDown
                    size={18}
                    className="copper-text shrink-0 group-open:rotate-180"
                  />
                </summary>
                <dl className="mt-3 grid grid-cols-2 gap-y-2 text-sm text-[var(--text-muted)]">
                  {[free, account, pro, lifetime].map((value, index) => (
                    <div key={tiers[index].name} className="contents">
                      <dt>{tiers[index].name}</dt>
                      <dd className="text-right text-[var(--text-primary)]">
                        {value}
                      </dd>
                    </div>
                  ))}
                </dl>
              </details>
            ))}
          </div>
          <div className="hidden lg:block">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--accent-line-soft)] text-[var(--text-primary)]">
                    <th className="w-[31%] px-5 py-4 font-medium">Feature</th>
                    <th className="px-5 py-4 font-medium">Free</th>
                    <th className="px-5 py-4 font-medium">Free Account</th>
                    <th className="px-5 py-4 font-medium">Pro</th>
                    <th className="px-5 py-4 font-medium">Lifetime</th>
                  </tr>
                </thead>
                <tbody>
                  {features.map((row) => (
                    <tr
                      key={row.feature}
                      className="border-b border-[var(--accent-line-soft)] last:border-b-0"
                    >
                      <th className="px-5 py-4 font-medium text-[var(--text-primary)]">
                        {row.feature}
                      </th>
                      <td className="px-5 py-4 text-[var(--text-muted)]">
                        {row.free}
                      </td>
                      <td className="px-5 py-4 text-[var(--text-muted)]">
                        {row.account}
                      </td>
                      <td className="px-5 py-4 text-[var(--accent-text)]">
                        {row.pro}
                      </td>
                      <td className="px-5 py-4 text-[var(--accent-text)]">
                        {row.lifetime}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <div className="mt-10 grid gap-5 md:grid-cols-[1.1fr_0.9fr]">
          <section className="panel rounded-lg p-6">
            <div className="flex items-start gap-4">
              <div className="rounded-full border border-[var(--accent-line)] bg-[var(--surface-soft)] p-3 text-[var(--accent-text)]">
                <Lock size={20} />
              </div>
              <div>
                <p className="eyebrow">Free access</p>
                <h2 className="mt-3 text-3xl font-medium text-[var(--text-primary)]">
                  The calculator stays free.
                </h2>
                <p className="mt-4 leading-7 text-[var(--text-muted)]">
                  Change your assumptions and run as many scenarios as you like,
                  without an account or subscription.
                </p>
              </div>
            </div>
          </section>

          <section className="panel rounded-lg p-6">
            <p className="eyebrow">Disclaimer</p>
            <p className="mt-4 leading-7 text-[var(--text-muted)]">
              {DISCLAIMER}
            </p>
            <div className="mt-5 flex flex-wrap gap-4 text-sm">
              <Link className="text-[var(--accent-text)]" href="/legal/terms">
                Terms
              </Link>
              <Link className="text-[var(--accent-text)]" href="/legal/privacy">
                Privacy
              </Link>
              <Link className="text-[var(--accent-text)]" href="/legal/refunds">
                Refunds
              </Link>
              <Link className="text-[var(--accent-text)]" href="/billing">
                Manage billing
              </Link>
            </div>
          </section>
        </div>
      </section>
    </Layout>
  );
}
