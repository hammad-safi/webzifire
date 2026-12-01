import { NextResponse } from "next/server";
import { isAuthenticatedAdmin } from "@/lib/auth/adminAuth";
import { runProspectingSprint } from "@/lib/marketing/orchestrator";

export const dynamic = "force-dynamic";
export const maxDuration = 60; // 60s for full multi-agent workflow

export async function POST(req: Request) {
  const authed = await isAuthenticatedAdmin();
  if (!authed) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const campaignId = body.campaign_id;
    // Cap single HTTP request batch to safe limit (1-10) to reliably complete well under Vercel serverless execution bounds
    const batchLimit = Math.min(Math.max(body.batch_limit || 5, 1), 10);
    const preset = body.preset || "general";

    const sprintResult = await runProspectingSprint(campaignId, batchLimit, preset);

    if (!sprintResult.success) {
      return NextResponse.json({
        success: false,
        error: sprintResult.errors.join("; ") || "Failed to run prospecting sprint",
        result: sprintResult
      }, { status: 400 });
    }

    return NextResponse.json({
      success: true,
      result: sprintResult
    });
  } catch (err: any) {
    console.error("[MarketingRunAPI] Error running sprint:", err);
    return NextResponse.json({
      success: false,
      error: err?.message || "Internal error running prospecting sprint"
    }, { status: 500 });
  }
}
