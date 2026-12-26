import type { BTCPriceResult } from "@/lib/btc-price";
import { Footer } from "./Footer";
import { Navbar } from "./Navbar";
import { isClerkConfigured } from "@/lib/auth";

export type HomePrice = BTCPriceResult | Promise<BTCPriceResult>;

export function Layout({
  children,
  btcPrice,
}: {
  children: React.ReactNode;
  btcPrice?: HomePrice;
}) {
  return (
    <div className="page-shell flex min-h-screen flex-col">
      <Navbar btcPrice={btcPrice} realAccountsEnabled={isClerkConfigured()} />
      <main className="relative z-10 flex-1">{children}</main>
      <Footer />
    </div>
  );
}
