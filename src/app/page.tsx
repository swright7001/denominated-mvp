import { QuoteBoundary } from "@/components/QuoteBoundary";
import { Horizon } from "@/components/Horizon";
import Link from "next/link";
import { BTCPriceStatus } from "@/components/BTCPriceStatus";
import { Layout } from "@/components/Layout";
import { PresetScenarioGrid } from "@/components/PresetScenarioGrid";
import { ProductWalkthrough } from "@/components/ProductWalkthrough";
import { DISCLAIMER } from "@/components/Footer";
import { getSharedBTCPrice } from "@/lib/btc-price";
import { applyBTCPriceToScenarios } from "@/lib/live-scenarios";
import { scenarios } from "@/lib/scenarios";

export const dynamic = "force-dynamic";

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // A streamed fallback needs a script to swap in its content. Without scripts,
  // visitors can request the same page with all four price displays resolved.
  const quote = getSharedBTCPrice();
  const stream = (await searchParams).stream !== "0";
  const price = stream ? quote : await quote;
  const status = quote.then((btcPrice) => <BTCPriceStatus btcPrice={btcPrice} />);
  const examples = quote.then(({ priceUSD }) => (
    <PresetScenarioGrid
      scenarios={applyBTCPriceToScenarios(scenarios, priceUSD)}
      limit={6}
      analyticsSurface="home"
    />
  ));

  return (
    <Layout btcPrice={price}>
      {stream && (
        <noscript>
          <Link
            className="container block py-3 underline"
            href="/?stream=0"
            prefetch={false}
          >
            View the Bitcoin price and examples without JavaScript
          </Link>
        </noscript>
      )}
      <Horizon price={price} />
      <div className="container scroll-mt-20 pb-6" id="btc-reference">
        {stream ? (
          <div className="min-h-26 text-sm sm:min-h-20">
            <QuoteBoundary
              fallback={<PriceNotice>Loading Bitcoin price…</PriceNotice>}
              unavailable={<PriceNotice>Bitcoin price unavailable.</PriceNotice>}
            >
              {status}
            </QuoteBoundary>
            {/* Hydrate the link with the controls even if the quote never arrives. */}
            <Link
              className="hidden px-4 pb-3 underline [@media(scripting:enabled)]:peer-data-[retry]:inline-block"
              href="/?stream=0#btc-reference"
              prefetch={false}
            >
              Retry price and examples
            </Link>
          </div>
        ) : await status}
      </div>
      <ProductWalkthrough />

      <section className="container py-8">
        <div className="mb-8 text-center">
          <p className="eyebrow">Popular examples</p>
          <h2 className="mt-3 text-3xl text-[var(--text-primary)]">
            See what life costs in Bitcoin terms
          </h2>
          <p className="mt-3 text-[var(--text-muted)]">
            Free calculator. No signup or payment required.
          </p>
        </div>
        {stream ? (
          <QuoteBoundary fallback={<LoadingExamples />}>{examples}</QuoteBoundary>
        ) : await examples}
      </section>

      <section className="container grid gap-6 py-12 md:grid-cols-3">
        <InfoPanel
          title="How it works"
          copy="Enter today's cost, today's Bitcoin price, a time horizon, and simple annual assumptions. Denominated compares the same expense in dollars and BTC."
        />
        <InfoPanel
          title="Why purchasing power matters"
          copy="A price can rise in dollars while falling against a harder benchmark. That helps explain why a bigger dollar number does not always mean better value."
        />
        <InfoPanel title="Disclaimer" copy={DISCLAIMER} />
      </section>

      <section className="border-t border-[var(--accent-line-soft)] py-12">
        <div className="container flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="eyebrow">Contact</p>
            <h2 className="mt-2 text-3xl text-[var(--text-primary)]">
              Questions or feedback?
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-[var(--text-muted)]">
              Get account help, report a bug, suggest an improvement, or use the
              private security channel.
            </p>
          </div>
          <Link
            href="/support"
            className="outline-button inline-flex shrink-0 items-center justify-center rounded-md px-5 py-3 text-sm font-semibold text-[var(--accent-text)]"
          >
            Contact Denominated
          </Link>
        </div>
      </section>
    </Layout>
  );
}

function PriceNotice({ children }: { children: string }) {
  return (
    <p role="status" data-retry className="peer px-4 pt-3">
      {children}
    </p>
  );
}

function LoadingExamples() {
  return (
    <div aria-busy="true" className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {scenarios.slice(0, 6).map(({ slug }) => (
        <div key={slug} className="h-64 rounded-lg bg-[var(--skeleton-base)]" />
      ))}
    </div>
  );
}

function InfoPanel({ title, copy }: { title: string; copy: string }) {
  return (
    <article className="border-t border-[var(--line)] pt-6">
      <h3 className="text-2xl text-[var(--text-primary)]">{title}</h3>
      <p className="mt-4 text-sm leading-6 text-[var(--text-muted)]">{copy}</p>
    </article>
  );
}
