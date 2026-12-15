import { clerkMiddleware } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { isClerkProxyConfigured } from "@/lib/auth";

const withClerk = clerkMiddleware();
export default function proxy(...args: Parameters<typeof withClerk>) {
  const configured = isClerkProxyConfigured(args[0].nextUrl.origin);
  return configured ? withClerk(...args) : NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
