import { siteConfig } from "./site";
import { previewTargetErrors } from "./convex";
import { deploymentStage } from "./deployment";

const productionActivity = "https://quirky-pony-428.convex.cloud";

// Only the isolated QA environment co-locates activity and test accounts.
export function activityTarget(requestUrl: string, env: Record<string, string | undefined> = process.env) {
  const stage = deploymentStage(env);
  const origin = new URL(requestUrl).origin;
  if (origin !== env.NEXT_PUBLIC_APP_URL) return null;
  if (stage === "preview" && previewTargetErrors(env).length === 0) {
    return env.NEXT_PUBLIC_CONVEX_URL ?? null;
  }
  if (stage !== "production" || origin !== siteConfig.url ||
      env.CLERK_JWT_ISSUER_DOMAIN !== "https://clerk.getdenominated.com") return null;
  return productionActivity;
}
