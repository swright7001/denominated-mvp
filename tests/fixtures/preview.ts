const developmentHost = "absolute-mullet-59.clerk.accounts.dev";

export const previewTarget = {
  VERCEL_ENV: "preview",
  CONVEX_DEPLOYMENT: "dev:isolated-123",
  NEXT_PUBLIC_CONVEX_URL: "https://isolated-123.convex.cloud",
  NEXT_PUBLIC_APP_URL: "https://denominated-paid-v2-preview.vercel.app",
  CLERK_JWT_ISSUER_DOMAIN: "https://" + developmentHost,
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_test_" + Buffer.from(developmentHost + "$").toString("base64url"),
  CLERK_SECRET_KEY: "sk_test_fixture",
};
