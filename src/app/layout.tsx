import type { Metadata } from "next";
import { ClerkProvider } from "@clerk/nextjs";
import localFont from "next/font/local";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { Presence } from "@/components/Presence";
import { ConvexClientProvider } from "@/components/ConvexClientProvider";
import { isClerkConfigured, signInPath, signUpPath } from "@/lib/auth";
import { isConvexConfigured } from "@/lib/convex";
import { deploymentStage } from "@/lib/deployment";
import { siteConfig } from "@/lib/site";
import { themeInitScript } from "@/lib/theme";
import "./globals.css";

const sans = localFont({
  src: "./fonts/dm-sans-latin-wght-normal.woff2",
  variable: "--font-dm",
  weight: "100 900",
});

const display = localFont({
  src: [
    { path: "./fonts/newsreader-latin-wght-normal.woff2", weight: "200 800" },
    {
      path: "./fonts/newsreader-latin-wght-italic.woff2",
      weight: "200 800",
      style: "italic",
    },
  ],
  variable: "--font-newsreader",
  adjustFontFallback: "Times New Roman",
});

export const metadata: Metadata = {
  metadataBase: new URL(siteConfig.url),
  applicationName: siteConfig.name,
  title: {
    default: siteConfig.title,
    template: `%s | ${siteConfig.name}`,
  },
  description: siteConfig.description,
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    url: siteConfig.url,
    siteName: siteConfig.name,
    title: siteConfig.title,
    description: siteConfig.description,
    images: [
      {
        url: siteConfig.ogImage,
        width: 1254,
        height: 1254,
        alt: "Denominated logo and purchasing-power brand card",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: siteConfig.title,
    description: siteConfig.description,
    images: [siteConfig.ogImage],
  },
  robots: {
    index: deploymentStage() !== "preview",
    follow: deploymentStage() !== "preview",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const clerkConfigured = isClerkConfigured();
  const convexConfigured = isConvexConfigured();
  const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL;
  const page =
    clerkConfigured && convexConfigured && convexUrl ? (
      <ConvexClientProvider url={convexUrl}>{children}</ConvexClientProvider>
    ) : (
      children
    );
  const app = (
    <html
      lang="en"
      data-theme="dark"
      suppressHydrationWarning
      className={`${sans.variable} ${display.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="min-h-full flex flex-col">
        {page}
        {process.env.NEXT_PUBLIC_ACTIVITY_ENABLED === "true" && <Presence />}
        {process.env.VERCEL_ENV && <Analytics />}
        {process.env.VERCEL_ENV && <SpeedInsights />}
      </body>
    </html>
  );
  if (!clerkConfigured) {
    return app;
  }

  return (
    <ClerkProvider signInUrl={signInPath} signUpUrl={signUpPath}>
      {app}
    </ClerkProvider>
  );
}
