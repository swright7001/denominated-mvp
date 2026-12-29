import test from "node:test";
import { isClerkConfigured } from "../src/lib/auth";
import { billingTargetMatches, getPaidPreviewReadinessSummary } from "../src/lib/production-readiness";
import { previewTarget } from "./fixtures/preview";
import assert from "node:assert/strict";
import {
  getMissingAccountStorageEnvVars,
  isConvexConfigured,
  previewTargetErrors,
} from "../src/lib/convex";

test("Preview blocks a build-time client that disagrees with its runtime", () => {
  for (const key of ["NEXT_PUBLIC_CONVEX_URL", "NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY", "NEXT_PUBLIC_APP_URL"]) {
    const client = { ...previewTarget, [key]: "different" };
    assert.ok(previewTargetErrors(previewTarget, client).includes(key));
  }
});

test("Preview refuses both live databases, inconsistent URLs and mixed environments", () => {
  assert.equal(isClerkConfigured(previewTarget), true);
  assert.equal(isConvexConfigured(previewTarget), true);
  assert.equal(billingTargetMatches(previewTarget), true);
  assert.deepEqual(getMissingAccountStorageEnvVars(previewTarget), []);
  for (const bad of [
    ...["strong-sandpiper-314", "handsome-tortoise-483"].map(name => ({
      CONVEX_DEPLOYMENT: "dev:" + name,
      NEXT_PUBLIC_CONVEX_URL: "https://" + name + ".convex.cloud",
    })),
    { CONVEX_DEPLOYMENT: "prod:isolated-123" },
    { NEXT_PUBLIC_CONVEX_URL: "https://other.convex.cloud" },
    { NEXT_PUBLIC_APP_URL: "https://getdenominated.com" },
    { CLERK_SECRET_KEY: "sk_live_fixture" },
    { CLERK_JWT_ISSUER_DOMAIN: "https://clerk.getdenominated.com" },
    { CLERK_JWT_ISSUER_DOMAIN: "https://other.clerk.accounts.dev" },
    { NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_test_wrong" },
  ]) {
    const env = { ...previewTarget, ...bad };
    assert.equal(isClerkConfigured(env), false);
    assert.equal(isConvexConfigured(env), false);
    assert.equal(billingTargetMatches(env), false);
    assert.ok(getMissingAccountStorageEnvVars(env).length);
    assert.ok(getPaidPreviewReadinessSummary(env).missingProviderGroups.some(group =>
      ["auth", "storage", "app-url"].includes(group.id)));
  }
});

test("Convex configuration requires the public deployment URL", () => {
  assert.equal(isConvexConfigured({}), false);
  assert.equal(
    isConvexConfigured({
      NEXT_PUBLIC_CONVEX_URL: "https://convex.test",
    }),
    true,
  );
});

test("account storage env helper requires Clerk and Convex trust", () => {
  assert.deepEqual(getMissingAccountStorageEnvVars({}), [
    "CLERK_SECRET_KEY",
    "CLERK_JWT_ISSUER_DOMAIN",
    "NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY",
    "NEXT_PUBLIC_CONVEX_URL",
  ]);
  assert.deepEqual(
    getMissingAccountStorageEnvVars({
      CLERK_SECRET_KEY: "sk_test_clerk",
      CLERK_JWT_ISSUER_DOMAIN: "https://clerk.test",
      NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_test_clerk",
      NEXT_PUBLIC_CONVEX_URL: "https://convex.test",
    }),
    [],
  );
});
