import { NextResponse } from "next/server";
import { isAuthenticatedAdmin } from "@/lib/auth/adminAuth";
import { getSupabaseAdmin, isSupabaseAdminConfigured } from "@/lib/supabase";
import {
  buildSpaciousColdEmail,
  buildSpaciousFollowUpEmail,
} from "@/lib/marketing/emailFormatter";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const authed = await isAuthenticatedAdmin();
  if (!authed) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!isSupabaseAdminConfigured()) {
    return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });
  }

  try {
    const { searchParams } = new URL(req.url);
    const status = searchParams.get("status");
    const channel = searchParams.get("channel");
    const companyId = searchParams.get("company_id");
    const limit = parseInt(searchParams.get("limit") || "500", 10);

    const supabase = getSupabaseAdmin();
    let query = supabase.from("b2b_outreach").select("*, b2b_companies(name, domain, lead_score, linkedin_url), b2b_contacts(full_name, job_title, email, email_status, linkedin_url)").order("created_at", { ascending: false });

    if (status) {
      query = query.eq("status", status);
    }
    if (channel) {
      query = query.eq("channel", channel);
    }
    if (companyId) {
      query = query.eq("company_id", companyId);
    }
    if (limit) {
      query = query.limit(limit);
    }

    const { data: outreach, error } = await query;
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ outreach: outreach || [] });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  const authed = await isAuthenticatedAdmin();
  if (!authed) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const {
      id,
      subject,
      content,
      status,
      action // 'approve' | 'mark_sent' | 'mark_replied'
    } = body;

    if (!id) {
      return NextResponse.json({ error: "Outreach ID required" }, { status: 400 });
    }

    const updates: Record<string, any> = {
      updated_at: new Date().toISOString()
    };
    if (subject !== undefined) updates.subject = subject;
    if (content !== undefined) updates.message_content = content;
    if (body.message_content !== undefined) updates.message_content = body.message_content;

    const now = new Date().toISOString();
    if (action === "approve") {
      updates.status = "approved";
      updates.approved_at = now;
    } else if (action === "mark_sent") {
      updates.status = "sent";
      updates.sent_at = now;
    } else if (action === "mark_replied") {
      updates.status = "replied";
      updates.replied_at = now;
      if (body.response_sentiment || body.reply_sentiment) {
        updates.reply_sentiment = body.response_sentiment || body.reply_sentiment;
      }
    } else if (status !== undefined) {
      updates.status = status;
      if (status === "approved") {
        updates.approved_at = now;
      }
    }

    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("b2b_outreach")
      .update(updates)
      .eq("id", id)
      .select("*")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ outreach: data });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const authed = await isAuthenticatedAdmin();
  if (!authed) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const action = body.action as string | undefined;

    if (action === "upgrade_spacious_format") {
      const supabase = getSupabaseAdmin();
      const { data: drafts, error: fetchErr } = await supabase
        .from("b2b_outreach")
        .select(
          "id, message_type, message_content, subject, b2b_companies(name, industry, description), b2b_contacts(full_name)"
        )
        .eq("channel", "email")
        .eq("status", "draft");

      if (fetchErr) {
        return NextResponse.json({ error: fetchErr.message }, { status: 500 });
      }

      let updatedCount = 0;
      for (const draft of (drafts || []) as Array<any>) {
        const companyName = draft.b2b_companies?.name || "your team";
        const industry = draft.b2b_companies?.industry || "";
        const description = draft.b2b_companies?.description || "";
        const contactName = draft.b2b_contacts?.full_name || "";

        const formattedBody =
          draft.message_type === "follow_up"
            ? buildSpaciousFollowUpEmail({
                companyName,
                contactName,
                industry,
                contextText: description,
              })
            : buildSpaciousColdEmail({
                companyName,
                contactName,
                industry,
                contextText: description,
              });

        const needsUpdate =
          draft.message_content !== formattedBody ||
          /nexora|full-lead|full-stack lead/i.test(draft.message_content || "");

        if (!needsUpdate) continue;

        const { error: upErr } = await supabase
          .from("b2b_outreach")
          .update({
            message_content: formattedBody,
            updated_at: new Date().toISOString(),
          })
          .eq("id", draft.id);

        if (!upErr) updatedCount++;
      }

      return NextResponse.json({ success: true, upgraded_count: updatedCount });
    }

    if (action !== "strip_meeting_links") {
      return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();
    const { data: drafts, error: fetchErr } = await supabase
      .from("b2b_outreach")
      .select("id, message_content")
      .eq("status", "draft");

    if (fetchErr) {
      return NextResponse.json({ error: fetchErr.message }, { status: 500 });
    }

    const targets = (drafts || []).filter(
      (d: { id: string; message_content?: string }) =>
        d.message_content && /cal\.com/i.test(d.message_content)
    );

    let updatedCount = 0;
    const replacementCta =
      "If this aligns with anything on your current engineering roadmap, happy to share a quick technical breakdown or relevant examples here.";

    for (const draft of targets) {
      let cleaned = (draft.message_content || "")
        // Replace entire sentence/paragraph mentioning cal.com booking link
        .replace(/[^\n]*https?:\/\/cal\.com\/[^\s\n]+[^\n]*/gi, replacementCta)
        .replace(/\n{3,}/g, "\n\n")
        .trim();

      const { error: upErr } = await supabase
        .from("b2b_outreach")
        .update({ message_content: cleaned, updated_at: new Date().toISOString() })
        .eq("id", draft.id);

      if (!upErr) updatedCount++;
    }

    return NextResponse.json({ success: true, cleaned_count: updatedCount });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
