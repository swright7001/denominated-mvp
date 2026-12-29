import { fetchMutation } from "convex/nextjs";
import { api } from "../../../../../activity-runtime/convex/_generated/api";
import { activityTarget } from "@/lib/activity-target";
import { isConvexConfigured } from "@/lib/convex";
import { browserId } from "@/lib/activity";
import { NextResponse } from "next/server";
import { buildProductAnalyticsEvent } from "@/lib/product-analytics";

const MAX_EVENT_BYTES = 256;

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json(
      { error: "Invalid request origin." },
      { status: 403 },
    );
  }

  if (Number(request.headers.get("content-length") ?? 0) > MAX_EVENT_BYTES) {
    return NextResponse.json({ error: "Invalid event." }, { status: 413 });
  }

  const body = await request.text();
  if (new TextEncoder().encode(body).length > MAX_EVENT_BYTES) {
    return NextResponse.json({ error: "Invalid event." }, { status: 413 });
  }

  let input: unknown;
  try {
    input = JSON.parse(body);
  } catch {
    return NextResponse.json({ error: "Invalid event." }, { status: 400 });
  }

  if (request.headers.get("dnt") === "1" || request.headers.get("sec-gpc") === "1") {
    return new Response(null, { status: 204 });
  }

  if (input && typeof input === "object" && "event" in input && input.event === "presence") {
    if (!("id" in input) || typeof input.id !== "string" || !browserId.test(input.id)) {
      return NextResponse.json({ error: "Invalid event." }, { status: 400 });
    }
    await record(request, { event: "presence", browser: input.id });
    return new Response(null, { status: 204 });
  }

  const event = buildProductAnalyticsEvent(input);
  if (!event) {
    return NextResponse.json({ error: "Invalid event." }, { status: 400 });
  }

  console.info(JSON.stringify(event));
  if (event.event === "calculator_used") {
    await record(request, { event: event.event, preset: event.preset });
  } else if (event.event === "preset_opened" || event.event === "result_copied") {
    await record(request, { event: event.event });
  }
  return new Response(null, { status: 204 });
}

async function record(request: Request, input:
  | { event: "presence"; browser: string }
  | { event: "calculator_used"; preset?: string }
  | { event: "preset_opened" | "result_copied" }
) {
  const secret = process.env.DENOMINATED_ACTIVITY_WRITE_SECRET;
  const url = activityTarget(request.url);
  if (!url || process.env.NEXT_PUBLIC_ACTIVITY_ENABLED !== "true" || !isConvexConfigured() ||
      !secret || secret.length < 32) return;
  try {
    await fetchMutation(api.activity.record, { ...input, secret }, { url });
  } catch {
    console.warn("Site activity unavailable");
  }
}

function isSameOriginRequest(request: Request) {
  const requestUrl = new URL(request.url);
  return request.headers.get("origin") === requestUrl.origin;
}
