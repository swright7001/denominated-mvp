import test from "node:test";
import assert from "node:assert/strict";
import { previewTarget } from "./fixtures/preview";
import { isClerkConfigured, isClerkProxyConfigured } from "../src/lib/auth";
import { billingOrigin, deploymentStage } from "../src/lib/deployment";
import {
  billingTargetMatches, getPaidPreviewReadinessSummary, getProductionReadinessChecks,
  shouldBlockProductionPaidCheckout,
} from "../src/lib/production-readiness";
import { getWeeklyReportEmailEnv } from "../src/lib/weekly-report-email";
import { stripeKeyMatchesEnvironment } from "../src/lib/stripe";
import { GET } from "../src/app/api/readiness/paid-preview/route";

const netlify = {
  SITE_ID: "site", SITE_NAME: "denominated-qa",
  URL: "https://denominated-qa.netlify.app",
  DENOMINATED_NETLIFY_CONTEXT: "production",
};
const live = {
  ...netlify, URL: "https://getdenominated.com",
  DENOMINATED_ENV: "production", STRIPE_SECRET_KEY: "sk_live_fixture",
};

test("a published Netlify QA site is still isolated test mode at build and runtime", () => {
  const qa = { ...previewTarget, VERCEL_ENV: undefined, ...netlify, NEXT_PUBLIC_APP_URL: netlify.URL };
  for (const env of [qa, { ...qa, NETLIFY: "true", CONTEXT: "production" }]) {
    assert.equal(deploymentStage(env), "preview");
    assert.equal(isClerkConfigured(env), true);
    assert.equal(billingTargetMatches(env), true);
    assert.equal(stripeKeyMatchesEnvironment({ ...env, STRIPE_SECRET_KEY: "sk_test_fixture" }), true);
    for (const invalid of [
      { NEXT_PUBLIC_APP_URL: live.URL }, { URL: "https://other.netlify.app" },
      { CONVEX_DEPLOYMENT: "dev:strong-sandpiper-314", NEXT_PUBLIC_CONVEX_URL: "https://strong-sandpiper-314.convex.cloud" },
      { CLERK_SECRET_KEY: "sk_live_fixture" },
    ]) {
      assert.equal(isClerkConfigured({ ...env, ...invalid }), false);
      assert.equal(billingTargetMatches({ ...env, ...invalid }), false);
    }
  }
});

test("the Netlify edge proxy can use public build metadata without relaxing server checks", () => {
  const edge = { ...previewTarget, VERCEL_ENV: undefined, NEXT_PUBLIC_APP_URL: netlify.URL,
    DENOMINATED_NETLIFY_CONTEXT: "production", DENOMINATED_ENV: "preview" };
  const proxy = (overrides = {}, origin = netlify.URL) => isClerkProxyConfigured(
    origin, { ...edge, ...overrides }, netlify.SITE_NAME, netlify.URL, "production", netlify.SITE_ID,
  );
  assert.equal(proxy(), true);
  assert.equal(proxy({ URL: "http://denominated-qa.netlify.app" }), true);
  assert.equal(proxy({}, live.URL), false);
  assert.equal(proxy({}, "https://other.netlify.app"), false);
  assert.equal(isClerkConfigured(edge), false);
  assert.equal(billingTargetMatches(edge), false);
  for (const invalid of [
    { CLERK_SECRET_KEY: "sk_live_wrong" }, { NEXT_PUBLIC_APP_URL: live.URL },
    { CONVEX_DEPLOYMENT: "dev:strong-sandpiper-314" },
  ]) assert.equal(proxy(invalid), false);
  assert.equal(isClerkProxyConfigured(previewTarget.NEXT_PUBLIC_APP_URL, previewTarget, "", "", ""), true);
});

test("Netlify QA requires mail isolation instead of claiming delivery is ready", () => {
  const qa = {
    ...previewTarget, VERCEL_ENV: undefined, ...netlify, NEXT_PUBLIC_APP_URL: netlify.URL,
    STRIPE_SECRET_KEY: "sk_test_example", STRIPE_PRO_MONTHLY_PRICE_ID: "price_m",
    STRIPE_PRO_ANNUAL_PRICE_ID: "price_y", STRIPE_LIFETIME_PRICE_ID: "price_l",
    STRIPE_WEBHOOK_SECRET: "whsec_example", DENOMINATED_STRIPE_WEBHOOK_SYNC_SECRET: "sync",
    DENOMINATED_ENABLE_RECURRING_EMAIL: "false",
  };
  const summary = getPaidPreviewReadinessSummary(qa);
  assert.equal(summary.providerSetupReady, true);
  assert.ok(summary.readyProviderGroups.includes("email-isolation"));
  assert.ok(!summary.readyProviderGroups.includes("email"));
  const mail = {
    RESEND_API_KEY: "re_example",
    DENOMINATED_EMAIL_FROM: "Denominated <reports@reports.getdenominated.com>",
  };
  for (const invalid of [
    { DENOMINATED_ENABLE_RECURRING_EMAIL: undefined },
    { DENOMINATED_ENABLE_RECURRING_EMAIL: "true" },
    { RESEND_API_KEY: mail.RESEND_API_KEY },
    { DENOMINATED_EMAIL_FROM: mail.DENOMINATED_EMAIL_FROM },
  ]) {
    assert.equal(getPaidPreviewReadinessSummary({ ...qa, ...invalid }).providerSetupReady, false);
  }
  assert.equal(getWeeklyReportEmailEnv({ ...qa, ...mail }), null);
  const production = { ...live, NEXT_PUBLIC_APP_URL: live.URL, DENOMINATED_ENABLE_RECURRING_EMAIL: "false" };
  assert.equal(getProductionReadinessChecks(production).find(c => c.id === "email")?.status, "missing");
  assert.ok(getWeeklyReportEmailEnv({ ...production, ...mail }));
});

test("Netlify drafts and misconfigured targets cannot inherit live Stripe access", () => {
  for (const invalid of [
    { DENOMINATED_NETLIFY_CONTEXT: "deploy-preview" }, { DENOMINATED_NETLIFY_CONTEXT: "branch-deploy" },
    { DENOMINATED_NETLIFY_CONTEXT: undefined }, { DENOMINATED_ENV: undefined },
    { SITE_ID: undefined }, { URL: netlify.URL }, { VERCEL_ENV: "production" },
  ]) {
    const env = { ...live, ...invalid };
    assert.equal(deploymentStage(env), "preview");
    assert.equal(stripeKeyMatchesEnvironment(env), false);
    assert.equal(stripeKeyMatchesEnvironment({ ...env, STRIPE_SECRET_KEY: "rk_live_fixture" }), false);
    assert.equal(billingTargetMatches(env), false);
  }
});

test("Netlify live keeps readiness gates, hides diagnostics and pins the billing return", async () => {
  assert.equal(deploymentStage(live), "production");
  assert.equal(stripeKeyMatchesEnvironment(live), true);
  assert.equal(stripeKeyMatchesEnvironment({ ...live, STRIPE_SECRET_KEY: "rk_live_fixture" }), true);
  assert.equal(shouldBlockProductionPaidCheckout(live), true);
  const path = netlify.URL + "/api/checkout/stripe";
  assert.equal(billingOrigin(path, live), live.URL);
  assert.equal(billingOrigin(path, netlify), netlify.URL);
  assert.equal(billingOrigin(path, { VERCEL_ENV: "production" }), live.URL);
  const original = process.env;
  try {
    process.env = { ...original, ...live };
    assert.equal((await GET()).status, 404);
  } finally {
    process.env = original;
  }
});
