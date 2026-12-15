"use client";

import Link from "next/link";
import { useState } from "react";
import { CreditCard, Loader2 } from "lucide-react";
import { checkoutAuthPath, formatPlanPrice, getCheckoutPlan, type CheckoutPlanId } from "@/lib/checkout";
import { trackProductEvent } from "@/lib/product-analytics";

type CheckoutButtonProps = {
  planId: CheckoutPlanId;
  expectedAmount: number;
  selectedQuote?: number;
  featured?: boolean;
};

export function CheckoutButton({
  planId,
  expectedAmount,
  selectedQuote,
  featured = false,
}: CheckoutButtonProps) {
  const plan = getCheckoutPlan(planId);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<{ code?: string; message: string } | null>(null);
  const authLink = (action: "sign-in" | "sign-up") => checkoutAuthPath(action, planId, expectedAmount);
  const cadence = planId === "proMonthly" ? "per month" : planId === "proAnnual" ? "per year" : "once";

  async function startCheckout() {
    trackProductEvent({ event: "checkout_started", plan: planId });
    setLoading(true);
    setError(null);

    try {
      const response = await fetch("/api/checkout/stripe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId, expectedAmount }),
      });
      const payload = (await response.json()) as {
        url?: string;
        error?: string;
        code?: string;
      };

      if (!response.ok || !payload.url) {
        setError({
          code: payload.code,
          message: payload.error ?? "Checkout is temporarily unavailable. The calculator is still free.",
        });
        return;
      }

      window.location.href = payload.url;
    } catch {
      setError({ message: "Checkout could not start. Please try again later." });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div id={`checkout-${planId}`} className="scroll-mt-32">
      {selectedQuote !== undefined && (
        <p className="mb-2 text-sm leading-6 text-[var(--accent-text)]">
          {selectedQuote !== expectedAmount ? "The price has changed. Review before continuing." : "Your selection:"}
          {" "}{plan.shortLabel}, {formatPlanPrice(expectedAmount)} {cadence}.
        </p>
      )}
      <button
        type="button"
        className={`inline-flex w-full items-center justify-center gap-2 rounded-md px-4 py-3 text-sm font-semibold ${
          featured ? "copper-button" : "outline-button text-[var(--accent-text)]"
        }`}
        disabled={loading}
        onClick={startCheckout}
      >
        {loading ? (
          <Loader2 size={16} />
        ) : (
          <CreditCard size={16} />
        )}
        {plan.label}
      </button>
      {error ? (
        <p role="status" className="mt-2 text-sm leading-6 text-[var(--text-muted)]">
          {error.code === "ACCOUNT_REQUIRED" ? (
            <>
              <Link className="text-[var(--accent-text)] underline" href={authLink("sign-in")}>Sign in</Link>
              {" or "}
              <Link className="text-[var(--accent-text)] underline" href={authLink("sign-up")}>create a free account</Link>
              {" "}to continue with {plan.shortLabel}.
            </>
          ) : error.message}{" "}
          {error.message.includes("billing") ? (
            <Link className="text-[var(--accent-text)]" href="/billing">
              Manage billing
            </Link>
          ) : error.code === "REFRESH_PRICE" ? (
            <button className="text-[var(--accent-text)] underline" type="button" onClick={() => window.location.reload()}>Refresh prices</button>
          ) : error.code === "ACCOUNT_EMAIL_REQUIRED" ? (
            <Link className="text-[var(--accent-text)]" href="/account">
              Go to account
            </Link>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}
