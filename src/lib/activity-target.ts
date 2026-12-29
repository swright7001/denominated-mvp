import { siteConfig } from "./site";

const productionActivity = "https://quirky-pony-428.convex.cloud";

// Activity has its own retention schedule and never writes to the accounts database.
export function activityTarget(requestUrl: string, env: Record<string, string | undefined> = process.env) {
  if (env.VERCEL_ENV !== "production" || env.NETLIFY || env.SITE_ID ||
      new URL(requestUrl).origin !== siteConfig.url || env.NEXT_PUBLIC_APP_URL !== siteConfig.url ||
      env.CLERK_JWT_ISSUER_DOMAIN !== "https://clerk.getdenominated.com") return null;
  return productionActivity;
}
