import { NextResponse } from "next/server";
import { isAuthenticatedAdmin } from "@/lib/auth/adminAuth";
import {
  discoverSprintCandidates,
  processSprintBatch,
  finalizeSprintReport,
  runProspectingSprint
} from "@/lib/marketing/orchestrator";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request) {
  const authed = await isAuthenticatedAdmin();
  if (!authed) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const mode = body.mode as "discover" | "process_batch" | "finalize" | undefined;
    const campaignId = body.campaign_id;
    const preset = body.preset || "general";

    // Phase 1: Discover up to 50 candidate companies in <3s
    if (mode === "discover") {
      const batchLimit = Math.min(Math.max(body.batch_limit || 10, 1), 50);
      const result = await discoverSprintCandidates(campaignId, batchLimit, preset);
      if (!result.success) {
        return NextResponse.json(
          { success: false, error: result.errors.join("; ") || "Discovery returned no new targets", result },
          { status: 400 }
        );
      }
      return NextResponse.json({ success: true, result });
    }

    // Phase 2: Analyze + Draft outreach for 1-3 candidates in parallel in <4s
    if (mode === "process_batch") {
      const candidates = Array.isArray(body.candidates) ? body.candidates.slice(0, 4) : [];
      if (candidates.length === 0) {
        return NextResponse.json({ success: false, error: "No candidates supplied for batch processing" }, { status: 400 });
      }
      const result = await processSprintBatch({ candidates, campaignId, preset });
      return NextResponse.json({ success: true, result });
    }

    // Phase 3: Save rollup report in <2s
    if (mode === "finalize") {
      const result = await finalizeSprintReport({
        campaignId,
        processedCompanies: Array.isArray(body.processed_companies) ? body.processed_companies : [],
        qualifiedCount: Number(body.qualified_count || 0),
        contactsCreated: Number(body.contacts_created || 0),
        opportunitiesCreated: Number(body.opportunities_created || 0),
        outreachCreated: Number(body.outreach_created || 0)
      });
      return NextResponse.json({ success: true, result });
    }

    // Default single-request mode (capped to 3 companies for safe <5s completion)
    const batchLimit = Math.min(Math.max(body.batch_limit || 3, 1), 4);
    const sprintResult = await runProspectingSprint(campaignId, batchLimit, preset);

    if (!sprintResult.success) {
      return NextResponse.json(
        {
          success: false,
          error: sprintResult.errors.join("; ") || "Failed to run prospecting sprint",
          result: sprintResult
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      result: sprintResult
    });
  } catch (err: any) {
    console.error("[MarketingRunAPI] Error running sprint:", err);
    return NextResponse.json(
      {
        success: false,
        error: err?.message || "Internal error running prospecting sprint"
      },
      { status: 500 }
    );
  }
}
