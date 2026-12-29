import { fetchQuery } from "convex/nextjs";
import { api } from "../../../../../convex/_generated/api";
import { ownerSession } from "@/lib/owner";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };

export async function GET() {
  try {
    const session = await ownerSession();
    if (!session || process.env.NEXT_PUBLIC_ACTIVITY_ENABLED !== "true") {
      return new Response(null, { status: 404, headers });
    }
    const token = await session.getToken({ template: "convex" });
    if (!token) return new Response(null, { status: 403, headers });
    const data = await fetchQuery(api.activity.summary, {}, { token });
    if (!data) return new Response(null, { status: 403, headers });
    return Response.json(data, { headers });
  } catch {
    return new Response(null, { status: 503, headers });
  }
}
