"use client";

import { useUser } from "@clerk/nextjs";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { use, useEffect, useId, useState } from "react";
import { Bitcoin, Menu, X } from "lucide-react";
import { BrandMark } from "./BrandMark";
import { QuoteBoundary } from "./QuoteBoundary";
import type { HomePrice } from "./Layout";
import { formatCurrency } from "@/lib/currency";
import { ThemeToggle } from "./ThemeToggle";

const primaryNavItems = [
  { href: "/", label: "Home" },
  { href: "/calculator", label: "Calculator" },
  { href: "/examples", label: "Examples" },
  { href: "/watchlist", label: "Watchlist" },
  { href: "/dashboard", label: "Dashboard" },
  { href: "/plans", label: "Plans" },
  { href: "/learn", label: "Learn" },
];

export function Navbar({
  realAccountsEnabled = false,
  btcPrice,
}: {
  realAccountsEnabled?: boolean;
  btcPrice?: HomePrice;
}) {
  if (realAccountsEnabled) return <AuthAwareNavbar btcPrice={btcPrice} />;

  return (
    <NavbarShell
      btcPrice={btcPrice}
      accountItem={{ href: "/account", label: "Account" }}
    />
  );
}

function AuthAwareNavbar({ btcPrice }: { btcPrice?: HomePrice }) {
  const { isLoaded, isSignedIn } = useUser();
  const accountItem =
    isLoaded && isSignedIn
      ? { href: "/account", label: "Account" }
      : { href: "/sign-in", label: "Sign in" };

  return <NavbarShell btcPrice={btcPrice} accountItem={accountItem} />;
}

function BenchmarkPrice({ price }: { price: HomePrice }) {
  const { status, stale, priceUSD } = "then" in price ? use(price) : price;
  return (
    <>
      <span>{status === "fallback" ? "Fallback" : stale ? "Stale" : "BTC"}</span>
      {formatCurrency(priceUSD)}
    </>
  );
}

function NavbarShell({
  accountItem,
  btcPrice,
}: {
  btcPrice?: HomePrice;
  accountItem: { href: string; label: string };
}) {
  const pathname = usePathname();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const mobileMenuId = useId();
  const MobileMenuIcon = isMenuOpen ? X : Menu;

  useEffect(() => {
    if (!isMenuOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsMenuOpen(false);
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isMenuOpen]);

  const closeMenu = () => setIsMenuOpen(false);
  const navItems = [...primaryNavItems, accountItem];

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--accent-line-soft)] bg-[var(--nav-background)] backdrop-blur-xl">
      <div className="container flex h-16 items-center justify-between gap-2 sm:h-20">
        <Link
          className="min-w-0 shrink"
          href="/"
          aria-label="Denominated home"
          onClick={closeMenu}
        >
          <BrandMark />
        </Link>
        <nav className="hidden items-center gap-4 text-sm text-[var(--text-muted)] xl:gap-7 xl:text-[15px] lg:flex">
          {navItems.map((item) => (
            <Link
              key={item.href}
              aria-current={pathname === item.href ? "page" : undefined}
              className="flex h-20 items-center whitespace-nowrap border-b-2 border-transparent transition aria-[current=page]:border-[var(--accent)] hover:text-[var(--accent-text)]"
              href={item.href}
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="flex shrink-0 items-center gap-1 sm:gap-3">
          <Link
            className="outline-button hidden items-center px-4 text-sm sm:inline-flex lg:hidden"
            href="/calculator"
          >
            Run a Scenario
          </Link>
          {btcPrice && (
            <a
              href="#btc-reference"
              className="benchmark"
              aria-label="Bitcoin price details"
            >
              <Bitcoin size={17} />
              <QuoteBoundary
                key={"then" in btcPrice ? "stream" : "resolved"}
                unavailable="BTC unavailable"
                fallback={
                  <>
                    <span>BTC</span>Loading…
                  </>
                }
              >
                <BenchmarkPrice price={btcPrice} />
              </QuoteBoundary>
            </a>
          )}
          <ThemeToggle />
          <button
            aria-controls={mobileMenuId}
            aria-expanded={isMenuOpen}
            aria-label={isMenuOpen ? "Close navigation" : "Open navigation"}
            className="outline-button rounded-md p-2 lg:hidden"
            type="button"
            onClick={() => setIsMenuOpen((current) => !current)}
          >
            <MobileMenuIcon size={20} />
          </button>
        </div>
      </div>
      <div
        id={mobileMenuId}
        className={`container lg:hidden ${isMenuOpen ? "block" : "hidden"}`}
      >
        <nav className="mb-4 max-h-[72svh] overflow-y-auto rounded-lg border border-[var(--accent-line)] bg-[var(--menu-background)] p-3 shadow-2xl">
          {navItems.map((item) => (
            <Link
              key={item.href}
              aria-current={pathname === item.href ? "page" : undefined}
              className="block rounded-md px-4 py-3 text-sm text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)] hover:text-[var(--accent-text)]"
              href={item.href}
              onClick={closeMenu}
            >
              {item.label}
            </Link>
          ))}
          <Link
            className="copper-button mt-2 block rounded-md px-4 py-3 text-center text-sm font-semibold"
            href="/calculator"
            onClick={closeMenu}
          >
            Run a Scenario
          </Link>
        </nav>
      </div>
    </header>
  );
}
