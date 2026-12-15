import type { Metadata } from "next";
import Link from "next/link";
import { CreditCard } from "lucide-react";
import { Layout } from "@/components/Layout";
import { BillingAccess } from "@/components/BillingAccess";
import { isClerkConfigured } from "@/lib/auth";
import { isConvexConfigured } from "@/lib/convex";
import { absoluteUrl } from "@/lib/site";

const description = "Manage your Denominated plan, payment method and invoices, or get billing help.";

export const metadata: Metadata = {
  title: "Billing",
  description,
  alternates: {
    canonical: "/billing",
  },
  openGraph: {
    title: "Billing | Denominated",
    description,
    url: absoluteUrl("/billing"),
  },
};

export const dynamic = "force-dynamic";

export default function BillingPage() {
  return (
    <Layout>
      <section className="container py-12 md:py-16">
        <div className="grid gap-8 lg:grid-cols-[0.95fr_1.05fr] lg:items-start">
          <div>
            <p className="eyebrow">Billing</p>
            <h1 className="mt-3 text-4xl font-medium text-[var(--text-primary)] md:text-6xl">
              Manage your plan
            </h1>
            <p className="mt-5 max-w-2xl text-lg leading-8 text-[var(--text-muted)]">
              You can review your invoices, update your payment method or
              cancel a Pro subscription through Stripe.
            </p>
            <Link className="mt-5 inline-block text-[var(--accent-text)] underline" href="/plans">
              Compare plans
            </Link>
          </div>
          <div className="panel rounded-lg p-5 sm:p-6">
            <div className="flex items-start gap-4">
              <div className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-[var(--accent-line)] bg-[var(--accent-surface)] text-[var(--accent-text)]">
                <CreditCard size={20} />
              </div>
              <div>
                <h2 className="text-2xl font-medium text-[var(--text-primary)]">
                  Your billing details
                </h2>
              </div>
            </div>
            {isClerkConfigured() && isConvexConfigured() ? (
              <BillingAccess />
            ) : (
              <p className="mt-4">Account billing is unavailable.</p>
            )}
          </div>
        </div>

        <nav aria-label="Billing help" className="mt-10 flex flex-wrap gap-x-6 gap-y-4 border-t border-[var(--neutral-line-soft)] pt-6 text-[var(--accent-text)]">
          <Link href="/account">Your account</Link>
          <Link href="/support">Contact support</Link>
          <Link href="/legal/refunds">Refund policy</Link>
          <Link href="/legal/terms">Terms</Link>
          <Link href="/legal/privacy">Privacy</Link>
        </nav>
      </section>
    </Layout>
  );
}
