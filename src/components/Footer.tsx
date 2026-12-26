import Link from "next/link";
import { BrandMark } from "./BrandMark";

export const DISCLAIMER =
  "This tool is educational only. It does not provide financial advice. Future Bitcoin prices, inflation rates, and item prices are assumptions, not guarantees.";

export function Footer() {
  return (
    <footer className="border-t border-[var(--accent-line-soft)] py-10">
      <div className="container grid gap-8 md:grid-cols-[1.2fr_1fr] md:items-end">
        <div className="space-y-5">
          <BrandMark />
          <p className="max-w-2xl text-sm leading-6 text-[var(--text-muted)]">
            {DISCLAIMER}
          </p>
        </div>
        <div className="flex flex-wrap gap-4 text-sm text-[var(--text-secondary)] md:justify-end">
          <Link prefetch={false} href="/calculator">Calculator</Link>
          <Link prefetch={false} href="/examples">Examples</Link>
          <Link prefetch={false} href="/examples/price-history">Price history</Link>
          <Link prefetch={false} href="/watchlist">Watchlist</Link>
          <Link prefetch={false} href="/dashboard">Dashboard</Link>
          <Link prefetch={false} href="/walkthrough">Walkthrough</Link>
          <Link prefetch={false} href="/plans">Plans</Link>
          <Link prefetch={false} href="/account">Account</Link>
          <Link prefetch={false} href="/learn">Learn</Link>
          <Link prefetch={false} href="/support">Support</Link>
          <Link prefetch={false} href="/billing">Billing</Link>
          <Link prefetch={false} href="/legal/terms">Terms</Link>
          <Link prefetch={false} href="/legal/privacy">Privacy</Link>
          <Link prefetch={false} href="/legal/refunds">Refunds</Link>
        </div>
      </div>
    </footer>
  );
}
