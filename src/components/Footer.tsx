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
          <Link href="/calculator">Calculator</Link>
          <Link href="/examples">Examples</Link>
          <Link href="/examples/price-history">Price history</Link>
          <Link href="/watchlist">Watchlist</Link>
          <Link href="/dashboard">Dashboard</Link>
          <Link href="/walkthrough">Walkthrough</Link>
          <Link href="/plans">Plans</Link>
          <Link href="/account">Account</Link>
          <Link href="/learn">Learn</Link>
          <Link href="/support">Support</Link>
          <Link href="/billing">Billing</Link>
          <Link href="/legal/terms">Terms</Link>
          <Link href="/legal/privacy">Privacy</Link>
          <Link href="/legal/refunds">Refunds</Link>
        </div>
      </div>
    </footer>
  );
}
