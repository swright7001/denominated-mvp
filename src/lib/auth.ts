import { builtClientTarget, previewTargetErrors } from "./convex";

export function isClerkConfigured(
  env: Record<string, string | undefined> = process.env,
  client = builtClientTarget(env),
) {
  return Boolean(
    env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && env.CLERK_SECRET_KEY && !previewTargetErrors(env, client).length,
  );
}

// Netlify edge site metadata differs from the Node function environment.
// Pin the request to the built site; the server checks its own runtime target.
export function isClerkProxyConfigured(
  origin: string,
  env: Record<string, string | undefined> = process.env,
  siteName = process.env.DENOMINATED_NETLIFY_SITE_NAME,
  siteUrl = process.env.DENOMINATED_NETLIFY_SITE_URL,
  context = process.env.DENOMINATED_NETLIFY_CONTEXT,
  siteId = process.env.DENOMINATED_NETLIFY_SITE_ID,
) {
  if (!context) return isClerkConfigured(env);
  if (!siteName || !siteUrl || !siteId || origin !== siteUrl) return false;
  // Edge runtimes can expose variables via property access without enumeration.
  const target = {
    CLERK_SECRET_KEY: env.CLERK_SECRET_KEY,
    CLERK_JWT_ISSUER_DOMAIN: env.CLERK_JWT_ISSUER_DOMAIN,
    CONVEX_DEPLOYMENT: env.CONVEX_DEPLOYMENT,
    NEXT_PUBLIC_APP_URL: env.NEXT_PUBLIC_APP_URL,
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY,
    NEXT_PUBLIC_CONVEX_URL: env.NEXT_PUBLIC_CONVEX_URL,
    DENOMINATED_ENV: env.DENOMINATED_ENV,
    VERCEL_ENV: env.VERCEL_ENV,
    NETLIFY: "true",
    DENOMINATED_NETLIFY_CONTEXT: context,
    SITE_ID: siteId,
    SITE_NAME: siteName,
    URL: siteUrl,
  };
  return isClerkConfigured(target, builtClientTarget(env));
}

export const signInPath = "/sign-in";
export const signUpPath = "/sign-up";
