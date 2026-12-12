import test from "node:test";
import assert from "node:assert/strict";
import { previewTarget } from "./fixtures/preview";
import {
  billingTargetMatches,
  getMissingPaidLaunchEnvVars,
  getPaidPreviewReadinessSummary,
  getPaidPreviewVerificationChecks,
  getProductionReadinessChecks,
  isPaidPreviewProviderSetupReady,
  isPaidLaunchReady,
  shouldBlockProductionPaidCheckout,
} from "../src/lib/production-readiness";

const productionProviders = {
  VERCEL_PROJECT_ID: "prj_Denominated",
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_live_123",
  CLERK_SECRET_KEY: "sk_live_123",
  CONVEX_DEPLOYMENT: "prod:handsome-tortoise-483",
  NEXT_PUBLIC_CONVEX_URL: "https://handsome-tortoise-483.convex.cloud",
  CLERK_JWT_ISSUER_DOMAIN: "https://clerk.getdenominated.com",
  STRIPE_SECRET_KEY: "sk_live_123",
  STRIPE_PRO_MONTHLY_PRICE_ID: "price_monthly",
  STRIPE_PRO_ANNUAL_PRICE_ID: "price_annual",
  STRIPE_LIFETIME_PRICE_ID: "price_lifetime",
  STRIPE_WEBHOOK_SECRET: "whsec_123",
  DENOMINATED_STRIPE_WEBHOOK_SYNC_SECRET: "sync_123",
  RESEND_API_KEY: "re_123",
  DENOMINATED_EMAIL_FROM: "Denominated <reports@reports.getdenominated.com>",
  NEXT_PUBLIC_APP_URL: "https://getdenominated.com",
};

const paidLaunchDecisionEnv = {
  DENOMINATED_VERIFIED_COMMERCIAL_PROJECT_ID: "prj_Denominated",
  DENOMINATED_PAID_LAUNCH_AT: "2020-01-01T00:00:00Z",
  DENOMINATED_STRIPE_BRANDING_CONFIRMED: "true",
  DENOMINATED_LEGAL_SIGNOFF: "true",
  DENOMINATED_OPERATOR_NAME: "Denominated test operator",
  DENOMINATED_LEGAL_EFFECTIVE_DATE: "2026-07-10",
  DENOMINATED_GOVERNING_JURISDICTION: "Test jurisdiction",
  DENOMINATED_REFUND_WINDOW_DAYS: "14",
  DENOMINATED_TAX_SIGNOFF: "true",
  DENOMINATED_STRIPE_AUTOMATIC_TAX_ENABLED: "false",
  DENOMINATED_SUPPORT_EMAIL: "support@getdenominated.com",
  DENOMINATED_SUPPORT_EMAIL_VERIFIED: "true",
  NEXT_PUBLIC_SUPPORT_URL: "https://getdenominated.com/support",
};

test("paid checkout requires the same verified support page shown on Stripe", () => {
  const env = { ...productionProviders, ...paidLaunchDecisionEnv };
  for (const url of ["https://example.test/support", "https://getdenominated.com/other"]) {
    assert.ok(getMissingPaidLaunchEnvVars({ ...env, NEXT_PUBLIC_SUPPORT_URL: url })
      .includes("NEXT_PUBLIC_SUPPORT_URL"));
  }
  assert.equal(isPaidLaunchReady(env), true);
});

test("paid launch readiness reports missing provider env vars", () => {
  const checks = getProductionReadinessChecks({});
  const authCheck = checks.find((check) => check.id === "auth");

  assert.equal(authCheck?.status, "missing");
  assert.deepEqual(authCheck?.missingEnvVars, [
    "NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY",
    "CLERK_SECRET_KEY",
  ]);
  assert.equal(isPaidLaunchReady({}), false);
});

test("email cannot be omitted from paid readiness using the retired deferral flag", () => {
  for (const flag of [undefined, "false", "true"]) {
    const env = { DENOMINATED_ENABLE_EMAIL_REPORTS: flag };
    const check = getProductionReadinessChecks(env).find((item) => item.id === "email");
    assert.equal(check?.status, "missing");
    assert.deepEqual(check?.missingEnvVars, ["RESEND_API_KEY", "DENOMINATED_EMAIL_FROM"]);
    assert.equal(shouldBlockProductionPaidCheckout({ ...env, VERCEL_ENV: "production" }), true);
  }
});

test("paid launch readiness passes environment checks when providers are configured", () => {
  const env = {
    ...productionProviders,
    ...paidLaunchDecisionEnv,
  };

  assert.equal(getMissingPaidLaunchEnvVars(env).length, 0);
  assert.equal(isPaidLaunchReady(env), true);
});

test("paid production readiness rejects development and test provider values", () => {
  const env = {
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_test_123",
    CLERK_SECRET_KEY: "sk_test_123",
    CONVEX_DEPLOYMENT: "dev:denominated",
    NEXT_PUBLIC_CONVEX_URL: "http://localhost:3210",
    CLERK_JWT_ISSUER_DOMAIN: "http://localhost:3000",
    STRIPE_SECRET_KEY: "sk_test_123",
    STRIPE_PRO_MONTHLY_PRICE_ID: "price_monthly",
    STRIPE_PRO_ANNUAL_PRICE_ID: "price_annual",
    STRIPE_LIFETIME_PRICE_ID: "price_lifetime",
    STRIPE_WEBHOOK_SECRET: "whsec_123",
    DENOMINATED_STRIPE_WEBHOOK_SYNC_SECRET: "sync_123",
    RESEND_API_KEY: "re_123",
    DENOMINATED_EMAIL_FROM: "Denominated <reports@reports.getdenominated.com>",
    NEXT_PUBLIC_APP_URL: "http://localhost:3000",
    ...paidLaunchDecisionEnv,
  };

  assert.equal(isPaidLaunchReady(env), false);
  assert.deepEqual(getMissingPaidLaunchEnvVars(env), [
    "NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY",
    "CLERK_SECRET_KEY",
    "CONVEX_DEPLOYMENT",
    "NEXT_PUBLIC_CONVEX_URL",
    "CLERK_JWT_ISSUER_DOMAIN",
    "STRIPE_SECRET_KEY",
    "NEXT_PUBLIC_APP_URL",
    "DENOMINATED_VERIFIED_COMMERCIAL_PROJECT_ID",
  ]);
});

test("paid production readiness rejects malformed legal and support values", () => {
  const env = {
    ...productionProviders,
    ...paidLaunchDecisionEnv,
    DENOMINATED_LEGAL_EFFECTIVE_DATE: "2026-02-31",
    DENOMINATED_SUPPORT_EMAIL: "not-an-email",
    NEXT_PUBLIC_SUPPORT_URL: "http://localhost:3000/support",
  };

  assert.equal(isPaidLaunchReady(env), false);
  assert.deepEqual(getMissingPaidLaunchEnvVars(env), [
    "DENOMINATED_LEGAL_EFFECTIVE_DATE",
    "DENOMINATED_SUPPORT_EMAIL",
    "DENOMINATED_SUPPORT_EMAIL_VERIFIED",
    "NEXT_PUBLIC_SUPPORT_URL",
  ]);
});

test("paid launch readiness stays false until business decisions are explicit", () => {
  const env = {
    ...productionProviders,
  };

  assert.equal(isPaidLaunchReady(env), false);
  assert.deepEqual(getMissingPaidLaunchEnvVars(env), [
    "DENOMINATED_VERIFIED_COMMERCIAL_PROJECT_ID",
    "DENOMINATED_STRIPE_BRANDING_CONFIRMED",
    "DENOMINATED_LEGAL_SIGNOFF",
    "DENOMINATED_OPERATOR_NAME",
    "DENOMINATED_LEGAL_EFFECTIVE_DATE",
    "DENOMINATED_GOVERNING_JURISDICTION",
    "DENOMINATED_REFUND_WINDOW_DAYS",
    "DENOMINATED_TAX_SIGNOFF",
    "DENOMINATED_STRIPE_AUTOMATIC_TAX_ENABLED",
    "DENOMINATED_SUPPORT_EMAIL",
    "DENOMINATED_SUPPORT_EMAIL_VERIFIED",
    "NEXT_PUBLIC_SUPPORT_URL",
    "DENOMINATED_PAID_LAUNCH_AT",
  ]);
});

test("paid launch readiness requires an explicit Stripe automatic-tax decision", () => {
  const baseEnv = {
    ...productionProviders,
    ...paidLaunchDecisionEnv,
  };

  assert.equal(isPaidLaunchReady(baseEnv), true);
  assert.equal(
    isPaidLaunchReady({
      ...baseEnv,
      DENOMINATED_STRIPE_AUTOMATIC_TAX_ENABLED: "yes",
    }),
    false,
  );
  assert.deepEqual(
    getMissingPaidLaunchEnvVars({
      ...baseEnv,
      DENOMINATED_STRIPE_AUTOMATIC_TAX_ENABLED: "",
    }),
    ["DENOMINATED_STRIPE_AUTOMATIC_TAX_ENABLED"],
  );
});

test("commercial hosting approval is project-specific and only gates new production purchases", () => {
  const env = { ...productionProviders, ...paidLaunchDecisionEnv, VERCEL_ENV: "production" };
  for (const invalid of [
    { DENOMINATED_VERIFIED_COMMERCIAL_PROJECT_ID: undefined },
    { DENOMINATED_VERIFIED_COMMERCIAL_PROJECT_ID: "prj_Other" },
    { VERCEL_PROJECT_ID: undefined },
    { VERCEL_PROJECT_ID: "true", DENOMINATED_VERIFIED_COMMERCIAL_PROJECT_ID: "true" },
  ]) {
    const denied = { ...env, ...invalid };
    assert.deepEqual(getMissingPaidLaunchEnvVars(denied), ["DENOMINATED_VERIFIED_COMMERCIAL_PROJECT_ID"]);
    assert.equal(shouldBlockProductionPaidCheckout(denied), true);
    assert.equal(billingTargetMatches(denied), true);
    assert.equal(shouldBlockProductionPaidCheckout({ ...denied, VERCEL_ENV: "preview" }), false);
  }
});

test("Production checkout fails closed while Preview checkout stays testable", () => {
  assert.equal(
    shouldBlockProductionPaidCheckout({ VERCEL_ENV: "production" }),
    true,
  );
  assert.equal(shouldBlockProductionPaidCheckout({ VERCEL_ENV: "preview" }), false);
  assert.equal(
    shouldBlockProductionPaidCheckout({
      VERCEL_ENV: "production",
      ...productionProviders,
      ...paidLaunchDecisionEnv,
    }),
    false,
  );
});

test("production checkout waits for opening and requires the promotion for exactly 168 hours", () => {
  const start = "2027-03-10T16:00:00Z";
  const t = Date.parse(start);
  const end = t + 168 * 3_600_000;
  const env = {
    ...productionProviders, ...paidLaunchDecisionEnv,
    VERCEL_ENV: "production", DENOMINATED_PAID_LAUNCH_AT: start,
    STRIPE_FOUNDING_PROMOTION_CODE_ID: "promo_Fixture123",
  };
  assert.equal(isPaidLaunchReady(env, t - 1), false);
  assert.equal(isPaidLaunchReady(env, t), true);
  for (const value of [undefined, "FOUNDING30", "promo_", "coupon_not_promo"]) {
    const missing = { ...env, STRIPE_FOUNDING_PROMOTION_CODE_ID: value };
    assert.equal(isPaidLaunchReady(missing, t), false);
    assert.equal(isPaidLaunchReady(missing, end - 1), false);
    assert.equal(isPaidLaunchReady(missing, end), true);
  }
  assert.equal(isPaidLaunchReady({ ...env, DENOMINATED_PAID_LAUNCH_AT: "2027-02-31T16:00:00Z" }, t), false);
});

test("production billing requires the approved data target even with a production label", () => {
  const env = { ...productionProviders, ...paidLaunchDecisionEnv, VERCEL_ENV: "production" };
  for (const badTarget of [
    { NEXT_PUBLIC_CONVEX_URL: "https://strong-sandpiper-314.convex.cloud" },
    { CONVEX_DEPLOYMENT: "prod:other", NEXT_PUBLIC_CONVEX_URL: "https://other.convex.cloud" },
    { CONVEX_DEPLOYMENT: "dev:handsome-tortoise-483" },
    { CLERK_JWT_ISSUER_DOMAIN: "https://dev.clerk.accounts.dev" },
    { NEXT_PUBLIC_APP_URL: "https://preview.example.test" },
  ]) {
    assert.equal(shouldBlockProductionPaidCheckout({ ...env, ...badTarget }), true);
    assert.equal(billingTargetMatches({ ...env, ...badTarget }), false);
  }
  for (const badSale of [
    { DENOMINATED_PAID_LAUNCH_AT: undefined },
    { DENOMINATED_EMAIL_FROM: "reports@other.example" },
    { STRIPE_PRO_MONTHLY_PRICE_ID: env.STRIPE_PRO_ANNUAL_PRICE_ID },
  ]) {
    assert.equal(shouldBlockProductionPaidCheckout({ ...env, ...badSale }), true);
    assert.equal(billingTargetMatches({ ...env, ...badSale }), true);
  }
  assert.equal(billingTargetMatches({ ...env, DENOMINATED_ENABLE_PAID_CHECKOUT: "false" }), true);
  assert.equal(billingTargetMatches({ VERCEL_ENV: "preview" }), false);
});

test("paid preview readiness keeps checkout disabled until verification starts", () => {
  const checks = getPaidPreviewVerificationChecks({});
  const checkoutFlagCheck = checks.find(
    (check) => check.id === "paid-checkout-flag",
  );
  const previewCheckoutCheck = checks.find(
    (check) => check.id === "preview-pro-checkout",
  );

  assert.equal(checkoutFlagCheck?.status, "ready");
  assert.match(
    checkoutFlagCheck?.details ?? "",
    /Keep it off in Production until the paid launch PR passes Preview verification/,
  );
  assert.equal(previewCheckoutCheck?.status, "manual");
});

test("paid preview readiness warns when checkout flag is already enabled", () => {
  const checks = getPaidPreviewVerificationChecks({
    DENOMINATED_ENABLE_PAID_CHECKOUT: "true",
  });
  const checkoutFlagCheck = checks.find(
    (check) => check.id === "paid-checkout-flag",
  );

  assert.equal(checkoutFlagCheck?.status, "manual");
  assert.match(
    checkoutFlagCheck?.details ?? "",
    /Only keep it enabled while running verified Preview Stripe tests/,
  );
});

test("paid preview provider setup is separate from manual preview verification", () => {
  const env = {
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_test_123",
    CLERK_SECRET_KEY: "sk_test_123",
    CONVEX_DEPLOYMENT: "dev:denominated",
    NEXT_PUBLIC_CONVEX_URL: "https://convex.test",
    CLERK_JWT_ISSUER_DOMAIN: "https://clerk.test",
    STRIPE_SECRET_KEY: "sk_test_123",
    STRIPE_PRO_MONTHLY_PRICE_ID: "price_monthly",
    STRIPE_PRO_ANNUAL_PRICE_ID: "price_annual",
    STRIPE_LIFETIME_PRICE_ID: "price_lifetime",
    STRIPE_WEBHOOK_SECRET: "whsec_123",
    DENOMINATED_STRIPE_WEBHOOK_SYNC_SECRET: "sync_123",
    RESEND_API_KEY: "re_123",
    DENOMINATED_EMAIL_FROM: "Denominated <onboarding@resend.dev>",
    NEXT_PUBLIC_APP_URL: "https://preview.denominated.test",
  };

  const checks = getPaidPreviewVerificationChecks(env);

  assert.equal(isPaidPreviewProviderSetupReady(env), true);
  assert.equal(
    checks.some((check) => check.status === "manual"),
    true,
  );
});

test("paid preview readiness summary separates missing providers from manual E2E", () => {
  const summary = getPaidPreviewReadinessSummary({
    VERCEL_ENV: "preview",
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: previewTarget.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY,
    CLERK_SECRET_KEY: "sk_test_123",
  });

  assert.equal(summary.environment, "preview");
  assert.equal(summary.providerSetupReady, false);
  assert.equal(summary.checkoutFlagEnabled, false);
  assert.deepEqual(summary.readyProviderGroups, ["auth"]);
  assert.deepEqual(
    summary.missingProviderGroups.map((group) => group.id),
    ["storage", "stripe", "webhooks", "email", "app-url"],
  );
  assert.ok(
    summary.manualVerificationGroups.some(
      (group) => group.id === "preview-pro-checkout",
    ),
  );
});

test("paid preview readiness summary reports provider-ready flag state", () => {
  const summary = getPaidPreviewReadinessSummary({
    ...previewTarget,
    DENOMINATED_ENABLE_PAID_CHECKOUT: "true",
    STRIPE_SECRET_KEY: "sk_test_123",
    STRIPE_PRO_MONTHLY_PRICE_ID: "price_monthly",
    STRIPE_PRO_ANNUAL_PRICE_ID: "price_annual",
    STRIPE_LIFETIME_PRICE_ID: "price_lifetime",
    STRIPE_WEBHOOK_SECRET: "whsec_123",
    DENOMINATED_STRIPE_WEBHOOK_SYNC_SECRET: "sync_123",
    RESEND_API_KEY: "re_123",
    DENOMINATED_EMAIL_FROM: "Denominated <onboarding@resend.dev>",
  });

  assert.equal(summary.providerSetupReady, true);
  assert.equal(summary.checkoutFlagEnabled, true);
  assert.deepEqual(summary.missingProviderGroups, []);
  assert.deepEqual(summary.readyProviderGroups, [
    "auth",
    "storage",
    "stripe",
    "webhooks",
    "email",
    "app-url",
  ]);
});
