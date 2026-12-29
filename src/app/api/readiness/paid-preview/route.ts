import { NextResponse } from "next/server";
import { deploymentStage } from "@/lib/deployment";
import { getPaidPreviewReadinessSummary } from "@/lib/production-readiness";

export const dynamic = "force-dynamic";

export async function GET() {
  if (deploymentStage() === "production") {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }

  return NextResponse.json(getPaidPreviewReadinessSummary());
}
