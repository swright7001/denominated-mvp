import { getBillingStatusNotice, type BillingSnapshot } from "@/lib/billing";
import Link from "next/link";
import { isProEntitled } from "@/lib/entitlements";
import { BillingPortalButton } from "./BillingPortalButton";

type AccountBillingState = Pick<BillingSnapshot, "subscriptionStatus" | "stripeCustomerId"> & {
  planTier: NonNullable<BillingSnapshot["planTier"]>;
};

const lifetimeAccess = "Lifetime gives you full access for as long as Denominated offers the product. No renewal is needed.";

export function AccountBilling({ account, showFree = false }: {
  account: AccountBillingState;
  showFree?: boolean;
}) {
  const notice = getBillingStatusNotice(account);
  const paid = isProEntitled(account.planTier);
  if (!paid && !notice) {
    if (!showFree) return null;
    return (
      <>
        <p className="mt-4">This account is on the free plan.</p>
        {account.stripeCustomerId ? <BillingPortalButton /> : null}
      </>
    );
  }

  if (!account.stripeCustomerId && !notice) {
    return (
      <p className="mt-5 text-sm leading-6 text-[var(--text-muted)]">
        {account.planTier === "lifetime"
          ? lifetimeAccess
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
            ? lifetimeAccess
            : "Manage your subscription, payment method, and invoices securely through Stripe."}
        </p>
      )}
      {account.stripeCustomerId ? <BillingPortalButton /> : null}
    </div>
  );
}
