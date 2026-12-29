const productionActivity = "https://quirky-pony-428.convex.cloud";

// Activity has its own retention schedule and never writes to the accounts database.
export function activityTarget(env: Record<string, string | undefined> = process.env) {
  if (env.VERCEL_ENV !== "production" || env.NETLIFY || env.SITE_ID ||
      env.NEXT_PUBLIC_APP_URL !== "https://getdenominated.com" ||
      env.CLERK_JWT_ISSUER_DOMAIN !== "https://clerk.getdenominated.com") return null;
  return productionActivity;
}
