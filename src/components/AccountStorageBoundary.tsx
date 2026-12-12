"use client";

import { useAuth } from "@clerk/nextjs";
import { useConvexAuth } from "convex/react";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";

export function AccountStorageBoundary({
  children,
  loading,
}: {
  children: ReactNode;
  loading: ReactNode;
}) {
  // A Clerk session can be ready before Convex has accepted its token.
  const { isAuthenticated, isLoading } = useConvexAuth();
  if (isAuthenticated) return children;
  if (isLoading) return <Connecting>{loading}</Connecting>;
  return <StorageUnavailable />;
}

function Connecting({ children }: { children: ReactNode }) {
  const [timedOut, setTimedOut] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setTimedOut(true), 12000);
    return () => window.clearTimeout(timer);
  }, []);
  return timedOut ? <StorageUnavailable /> : children;
}

function StorageUnavailable() {
  const { signOut } = useAuth();
  return (
    <section className="container py-10">
      <p className="eyebrow">Account</p>
      <h1 className="mt-3 text-4xl font-medium">Saved scenarios unavailable</h1>
      <p role="status" className="mt-4 max-w-xl leading-7 text-[var(--text-muted)]">
        You are signed in, but we could not connect to your saved scenarios.
        Try again or keep using the free calculator.
      </p>
      <div className="mt-6 flex flex-wrap items-center gap-4">
        <button
          type="button"
          className="copper-button rounded-md px-5 py-3 font-semibold"
          onClick={() => window.location.reload()}
        >
          Try again
        </button>
        <Link href="/calculator" className="outline-button rounded-md px-5 py-3">
          Run a Scenario
        </Link>
        <button type="button" onClick={() => void signOut({ redirectUrl: "/" })}>
          Sign out
        </button>
      </div>
    </section>
  );
}
