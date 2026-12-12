import { getBillingStatusNotice, type BillingSnapshot } from "@/lib/billing";
import Link from "next/link";
import { isProEntitled } from "@/lib/entitlements";
import { BillingPortalButton } from "./BillingPortalButton";

type AccountBillingState = Pick<BillingSnapshot, "subscriptionStatus" | "stripeCustomerId"> & {
  planTier: NonNullable<BillingSnapshot["planTier"]>;
};

export function AccountBilling({ account }: { account: AccountBillingState }) {
  const notice = getBillingStatusNotice(account);
  const paid = isProEntitled(account.planTier);
  if (!paid && !notice) return null;

  if (!account.stripeCustomerId && !notice) {
    return (
      <p className="mt-5 text-sm leading-6 text-[var(--text-muted)]">
        {account.planTier === "lifetime"
          ? "Your one-time Lifetime purchase is complete. You have permanent Pro access."
          : "Your Pro access is active."}{" "}
        <Link className="text-[var(--accent-text)] underline" href="/support">
          Contact support for a receipt or billing help
        </Link>
      </p>
    );
  }

  return (
    <div className="mt-5 border-t border-[var(--neutral-line-soft)] pt-5">
      {notice ? (
        <div role="status">
          <p className="font-medium text-[var(--accent-text)]">{notice.title}</p>
          <p className="mt-2 text-sm leading-6 text-[var(--text-muted)]">
            {notice.body}
          </p>
        </div>
      ) : (
        <p className="text-sm leading-6 text-[var(--text-muted)]">
          {account.planTier === "lifetime"
            ? "Your Lifetime access is permanent. Manage your billing details through Stripe."
            : "Manage your subscription, payment method, and invoices securely through Stripe."}
        </p>
      )}
      {account.stripeCustomerId ? <BillingPortalButton /> : null}
    </div>
  );
}
