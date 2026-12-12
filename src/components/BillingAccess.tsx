"use client";

import { useUser } from "@clerk/nextjs";
import { useQuery } from "convex/react";
import Link from "next/link";
import { api } from "../../convex/_generated/api";
import { AccountBilling } from "./AccountBilling";
import { AccountStorageBoundary } from "./AccountStorageBoundary";
import { BillingPortalButton } from "./BillingPortalButton";

const loading = <p role="status" className="mt-4">Loading billing details...</p>;

export function BillingAccess() {
  const { isLoaded, isSignedIn } = useUser();
  if (!isLoaded) return loading;
  if (!isSignedIn) {
    return (
      <Link href="/sign-in" className="mt-4 inline-block text-[var(--accent-text)]">
        Sign in to manage billing
      </Link>
    );
  }
  return (
    <AccountStorageBoundary loading={loading}>
      <SignedInBilling />
    </AccountStorageBoundary>
  );
}

function SignedInBilling() {
  const account = useQuery(api.accounts.getViewerAccount);
  if (account === undefined) return loading;
  if (account && account.planTier !== "freeAccount") {
    return <AccountBilling account={account} />;
  }
  if (account?.stripeCustomerId) return <BillingPortalButton />;
  return <p className="mt-4">No active subscription on this account.</p>;
}
