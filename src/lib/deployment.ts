import { resolveRequestAppOrigin, siteConfig } from "./site";

type Env = Record<string, string | undefined>;

// Netlify exposes CONTEXT at build time only. A draft on a production site
// can share its URL and variables, so neither is proof of a production build.
export function deploymentStage(
  env: Env = process.env,
  context = env === process.env
    ? process.env.DENOMINATED_NETLIFY_CONTEXT
    : env.DENOMINATED_NETLIFY_CONTEXT,
) {
  if (context || env.NETLIFY === "true" || env.SITE_ID) {
    return context === "production" && env.DENOMINATED_ENV === "production" &&
      env.SITE_ID && env.URL === siteConfig.url && !env.VERCEL_ENV
      ? "production"
      : "preview";
  }
  return env.VERCEL_ENV ?? "local";
}

export function previewOrigin(env: Env) {
  if (env.SITE_ID || env.NETLIFY === "true") {
    const origin = `https://${env.SITE_NAME}.netlify.app`;
    return env.SITE_NAME && /^[a-z0-9-]+$/.test(env.SITE_NAME) && env.URL === origin
      ? origin : null;
  }
  return "https://denominated-paid-v2-preview.vercel.app";
}

export function isNetlifyPreview(env: Env = process.env) {
  return deploymentStage(env) === "preview" && Boolean(env.SITE_ID || env.NETLIFY === "true");
}

export function billingOrigin(requestUrl: string, env: Env = process.env) {
  return deploymentStage(env) === "production"
    ? siteConfig.url
    : resolveRequestAppOrigin({ requestUrl, configuredAppUrl: env.NEXT_PUBLIC_APP_URL });
}
