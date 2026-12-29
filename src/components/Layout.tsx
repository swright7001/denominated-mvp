import type { BTCPriceResult } from "@/lib/btc-price";
import { Footer } from "./Footer";
import { Navbar } from "./Navbar";
import { isClerkConfigured } from "@/lib/auth";
import { isNetlifyPreview } from "@/lib/deployment";

export function Layout({
  children,
  btcPrice,
}: {
  children: React.ReactNode;
  btcPrice?: BTCPriceResult;
}) {
  return (
    <div className="page-shell flex min-h-screen flex-col">
      {isNetlifyPreview() && (
        <p className="bg-[var(--accent-surface)] px-4 py-2 text-center text-sm text-[var(--text-primary)]">
          Test site only. Use test accounts and test cards. No real payments.
        </p>
      )}
      <Navbar btcPrice={btcPrice} realAccountsEnabled={isClerkConfigured()} />
      <main className="relative z-10 flex-1">{children}</main>
      <Footer />
    </div>
  );
}
