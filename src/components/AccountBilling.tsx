import { getBillingStatusNotice, type BillingSnapshot } from "@/lib/billing";
import { isProEntitled } from "@/lib/entitlements";
import { BillingPortalButton } from "./BillingPortalButton";

type AccountBillingState = Pick<BillingSnapshot, "subscriptionStatus" | "stripeCustomerId"> & {
  planTier: NonNullable<BillingSnapshot["planTier"]>;
};

export function AccountBilling({ account }: { account: AccountBillingState }) {
  const notice = getBillingStatusNotice(account);
  const paid = isProEntitled(account.planTier);
  if (!paid && !notice) return null;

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
            ? "Review your purchase and invoices securely through Stripe."
            : "Manage your subscription, payment method, and invoices securely through Stripe."}
        </p>
      )}
      {paid || account.stripeCustomerId ? <BillingPortalButton /> : null}
    </div>
  );
}
