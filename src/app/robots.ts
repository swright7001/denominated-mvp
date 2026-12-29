import type { MetadataRoute } from "next";
import { siteConfig } from "@/lib/site";
import { deploymentStage } from "@/lib/deployment";

export default function robots(): MetadataRoute.Robots {
  if (deploymentStage() === "preview") {
    return { rules: { userAgent: "*", disallow: "/" } };
  }
  return {
    rules: {
      userAgent: "*",
      allow: "/",
    },
    sitemap: `${siteConfig.url}/sitemap.xml`,
  };
}
