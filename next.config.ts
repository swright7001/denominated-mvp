import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  env: {
    DENOMINATED_NETLIFY_CONTEXT: process.env.NETLIFY === "true"
      ? process.env.CONTEXT || "unknown" : "",
    // Netlify's edge proxy lacks the read-only site metadata available to functions.
    DENOMINATED_NETLIFY_SITE_NAME: process.env.NETLIFY === "true" ? process.env.SITE_NAME || "" : "",
    DENOMINATED_NETLIFY_SITE_URL: process.env.NETLIFY === "true" ? process.env.URL || "" : "",
    DENOMINATED_NETLIFY_SITE_ID: process.env.NETLIFY === "true" ? process.env.SITE_ID || "" : "",
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "X-Frame-Options",
            value: "DENY",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Permissions-Policy",
            value:
              "camera=(), microphone=(), geolocation=(), payment=()",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
