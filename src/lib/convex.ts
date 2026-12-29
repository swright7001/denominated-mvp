import { deploymentStage, previewOrigin } from "./deployment";

type Env = Record<string, string | undefined>;

// DEN-136: the public site uses a dev-typed database, so a "dev:" prefix
// alone cannot establish isolation. Check the public client and server pair.
// Next inlines public settings in the built client. The server can still
// receive different runtime values, so require both views to agree.
export function builtClientTarget(env: Env) {
  return env === process.env ? {
    NEXT_PUBLIC_CONVEX_URL: process.env.NEXT_PUBLIC_CONVEX_URL,
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY,
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
  } : env;
}

export function previewTargetErrors(env: Env = process.env, client: Env = builtClientTarget(env)): string[] {
  if (deploymentStage(env) !== "preview") return [];
  const deployment = /^(?:dev|preview):([a-z0-9-]+)$/.exec(env.CONVEX_DEPLOYMENT ?? "")?.[1];
  const errors: string[] = [];
  if (!deployment || deployment === "strong-sandpiper-314" || deployment === "handsome-tortoise-483" ||
      deployment === "quirky-pony-428" ||
      env.NEXT_PUBLIC_CONVEX_URL !== `https://${deployment}.convex.cloud` ||
      client.NEXT_PUBLIC_CONVEX_URL !== env.NEXT_PUBLIC_CONVEX_URL) {
    errors.push("CONVEX_DEPLOYMENT", "NEXT_PUBLIC_CONVEX_URL");
  }
  const issuer = "absolute-mullet-59.clerk.accounts.dev";
  if (env.CLERK_JWT_ISSUER_DOMAIN !== "https://" + issuer) errors.push("CLERK_JWT_ISSUER_DOMAIN");
  if (env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY !== "pk_test_" + btoa(issuer + "$").replace(/=+$/, "") ||
      client.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY !== env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY) {
    errors.push("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY");
  }
  if (!env.CLERK_SECRET_KEY?.startsWith("sk_test_")) errors.push("CLERK_SECRET_KEY");
  if (env.NEXT_PUBLIC_APP_URL !== previewOrigin(env) ||
      client.NEXT_PUBLIC_APP_URL !== env.NEXT_PUBLIC_APP_URL) {
    errors.push("NEXT_PUBLIC_APP_URL");
  }
  return errors;
}

export function isConvexConfigured(
  env: Record<string, string | undefined> = process.env,
) {
  return Boolean(env.NEXT_PUBLIC_CONVEX_URL) && previewTargetErrors(env).length === 0;
}

export function getMissingAccountStorageEnvVars(
  env: Record<string, string | undefined> = process.env,
) {
  const errors = previewTargetErrors(env);
  if (errors.length) return errors;
  return [
    "CLERK_SECRET_KEY",
    "CLERK_JWT_ISSUER_DOMAIN",
    "NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY",
    "NEXT_PUBLIC_CONVEX_URL",
  ].filter((key) => !env[key]);
}
