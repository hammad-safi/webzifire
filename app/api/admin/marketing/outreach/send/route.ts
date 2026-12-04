import { NextResponse } from "next/server";
import { isAuthenticatedAdmin } from "@/lib/auth/adminAuth";
import { getSupabaseAdmin, isSupabaseAdminConfigured } from "@/lib/supabase";
import { sendDirectMarketingEmail, isSmtpConfigured } from "@/lib/email/mailer";
import { auditEmailSpamShield } from "@/lib/marketing/spamShield";
import { verifyDomainHasMx } from "@/lib/marketing/emailDiscovery";
import {
  getOutreachSendQuotaStatus,
  isHardBounceError,
  isProviderSuspensionError,
} from "@/lib/marketing/sendGuardrails";

export const dynamic = "force-dynamic";

export async function GET() {
  const authed = await isAuthenticatedAdmin();
  if (!authed) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!isSupabaseAdminConfigured()) {
    return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });
  }

  try {
    const supabase = getSupabaseAdmin();
    const quota = await getOutreachSendQuotaStatus(supabase);
    return NextResponse.json({
      smtp_configured: isSmtpConfigured(),
      quota,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to load outreach send quota" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const authed = await isAuthenticatedAdmin();
  if (!authed) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!isSupabaseAdminConfigured()) {
    return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });
  }

  if (!isSmtpConfigured()) {
    return NextResponse.json(
      {
        error: "SMTP is not configured. Please set SMTP_USER/SMTP_PASS or RESEND_API_KEY.",
        abort_bulk: true,
      },
      { status: 400 }
    );
  }

  try {
    const body = await req.json();
    const {
      id,
      to_email,
      confirm_unverified = false,
      is_bulk = false,
    } = body as {
      id?: string;
      to_email?: string;
      confirm_unverified?: boolean;
      is_bulk?: boolean;
    };

    if (!id) {
      return NextResponse.json({ error: "Outreach message ID required" }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();
    const { data: outreach, error: fetchErr } = await supabase
      .from("b2b_outreach")
      .select(
        "*, b2b_contacts(id, full_name, email, email_status), b2b_companies(id, name, official_email)"
      )
      .eq("id", id)
      .single();

    if (fetchErr || !outreach) {
      return NextResponse.json({ error: "Outreach record not found" }, { status: 404 });
    }

    if (outreach.status === "sent" || outreach.status === "replied") {
      return NextResponse.json(
        { error: "Already sent — re-sending this email is disabled." },
        { status: 409 }
      );
    }

    // Enforce Step 1 -> 4-day manual Follow-Up rule
    if (outreach.message_type === "follow_up") {
      if (is_bulk) {
        return NextResponse.json(
          { error: "Follow-up emails are manual-only after the 4-day cooldown." },
          { status: 422 }
        );
      }

      let step1Query = supabase
        .from("b2b_outreach")
        .select("id, status, sent_at, updated_at, created_at")
        .eq("company_id", outreach.company_id)
        .eq("message_type", "cold_email")
        .in("status", ["sent", "replied"])
        .order("sent_at", { ascending: false })
        .limit(1);

      if (outreach.contact_id) {
        step1Query = step1Query.eq("contact_id", outreach.contact_id);
      }

      const { data: step1Rows } = await step1Query;
      const step1 = step1Rows?.[0];

      if (!step1) {
        return NextResponse.json(
          { error: "Follow-up locked: Step 1 Cold Email must be sent first." },
          { status: 422 }
        );
      }

      const sentRef = step1.sent_at || step1.updated_at || step1.created_at;
      const daysElapsed = sentRef
        ? (Date.now() - new Date(sentRef).getTime()) / (1000 * 60 * 60 * 24)
        : 0;

      if (daysElapsed < 4) {
        const daysLeft = Math.max(1, Math.ceil(4 - daysElapsed));
        return NextResponse.json(
          {
            error: `Step 1 was already sent. Manual Follow-Up unlocks after 4 days (${daysLeft}d remaining).`
          },
          { status: 422 }
        );
      }
    }

    const targetEmail =
      to_email ||
      outreach.b2b_contacts?.email ||
      outreach.b2b_companies?.official_email;

    if (!targetEmail) {
      return NextResponse.json(
        { error: "No recipient email found for this contact. Please provide a destination email." },
        { status: 400 }
      );
    }

    // 1. Contact Email Verification & Bounce Guard (prevents Hostinger 550 bounce suspensions)
    const contactStatus: string =
      outreach.b2b_contacts?.email_status ||
      (outreach.b2b_contacts?.email ? "unverified" : "missing");

    if (!to_email) {
      if (contactStatus === "bounced") {
        return NextResponse.json(
          {
            error: `Bounce Protection: "${targetEmail}" previously bounced. Click Edit to replace it with a verified address before sending.`,
          },
          { status: 422 }
        );
      }

      if (contactStatus !== "verified") {
        if (is_bulk) {
          return NextResponse.json(
            {
              error: `Skipped unverified address "${targetEmail}". Bulk dispatch only allows VERIFIED emails to protect Hostinger from bounce suspension.`,
            },
            { status: 422 }
          );
        }
        if (!confirm_unverified) {
          return NextResponse.json(
            {
              error: `Unverified recipient "${targetEmail}". Sending to unverified addresses risks hard bounces and Hostinger account suspension. Click Edit to verify/replace it, or confirm manual override.`,
              requires_confirmation: true,
            },
            { status: 422 }
          );
        }
      }
    }

    // 2. Hostinger Anti-Suspension Quota & Pacing Guard
    const quota = await getOutreachSendQuotaStatus(supabase);
    if (quota.dailyRemaining <= 0) {
      return NextResponse.json(
        {
          error: `Daily safe cap reached (${quota.dailyUsed}/${quota.dailyLimit} emails in 24h) to keep inquire@webzifire.com safe from Hostinger suspension. Try again tomorrow or switch to Resend.`,
          abort_bulk: true,
          quota,
        },
        { status: 429 }
      );
    }

    if (quota.hourlyRemaining <= 0) {
      return NextResponse.json(
        {
          error: `Hourly safe cap reached (${quota.hourlyUsed}/${quota.hourlyLimit} emails this hour) to prevent Hostinger outbound rate flags. Wait before sending more.`,
          abort_bulk: true,
          quota,
        },
        { status: 429 }
      );
    }

    if (quota.cooldownRemainingSeconds > 0) {
      return NextResponse.json(
        {
          error: `Safe pacing cooldown: wait ${quota.cooldownRemainingSeconds}s before the next send to prevent Hostinger burst detection.`,
          retry_after_seconds: quota.cooldownRemainingSeconds,
          quota,
        },
        { status: 429 }
      );
    }

    // 3. Per-Company Cooldown (prevents duplicate initial cold emails to the same company within 7 days)
    if (outreach.company_id && outreach.message_type !== "follow_up") {
      const cooldownCutoff = new Date(
        Date.now() - quota.companyCooldownDays * 24 * 60 * 60 * 1000
      ).toISOString();

      const { data: recentCompanySends } = await supabase
        .from("b2b_outreach")
        .select("id, sent_at")
        .eq("company_id", outreach.company_id)
        .eq("channel", "email")
        .in("status", ["sent", "replied"])
        .gte("sent_at", cooldownCutoff)
        .limit(1);

      if (recentCompanySends && recentCompanySends.length > 0) {
        return NextResponse.json(
          {
            error: `Duplicate Prevention: ${outreach.b2b_companies?.name || "This company"} was already emailed within the last ${quota.companyCooldownDays} days.`,
          },
          { status: 409 }
        );
      }
    }

    const subject =
      outreach.subject || `Inquiry for ${outreach.b2b_companies?.name || "your team"}`;

    // 4. Email Spam & Bounce Shield (Pre-flight deliverability check)
    const shieldResult = auditEmailSpamShield(targetEmail, subject, outreach.message_content);
    if (!shieldResult.isSafeToSend) {
      return NextResponse.json(
        {
          error: `Spam & Bounce Shield: ${shieldResult.issues.join("; ")}`,
          shield: shieldResult,
        },
        { status: 422 }
      );
    }

    // 5. DNS MX Check: Block nonexistent / unroutable domains before SMTP send to prevent bounces
    const mxCheck = await verifyDomainHasMx(targetEmail);
    if (!mxCheck.hasMx) {
      return NextResponse.json(
        {
          error: `Bounce Prevention: Domain "${mxCheck.domain}" has no active mail server (MX record missing). Edit the recipient email address first.`,
        },
        { status: 422 }
      );
    }

    const sendResult = await sendDirectMarketingEmail({
      to: targetEmail,
      subject,
      content: outreach.message_content,
    });

    if (!sendResult.success) {
      const errMsg = sendResult.error || "Failed to deliver email";

      if (isHardBounceError(errMsg) && outreach.contact_id) {
        await supabase
          .from("b2b_contacts")
          .update({ email_status: "bounced", updated_at: new Date().toISOString() })
          .eq("id", outreach.contact_id);

        return NextResponse.json(
          {
            error: `Hard bounce from "${targetEmail}". Contact automatically marked as BOUNCED so it cannot trigger future Hostinger penalties.`,
          },
          { status: 422 }
        );
      }

      if (isProviderSuspensionError(errMsg)) {
        return NextResponse.json(
          {
            error: `Provider outbound block/suspension detected (${errMsg}). Sending halted immediately to protect your mailbox.`,
            abort_bulk: true,
            provider_suspended: true,
          },
          { status: 503 }
        );
      }

      return NextResponse.json({ error: errMsg }, { status: 500 });
    }

    const now = new Date().toISOString();
    await supabase
      .from("b2b_outreach")
      .update({
        status: "sent",
        sent_at: now,
        updated_at: now,
      })
      .eq("id", id);

    // If company is in 'ready_outreach' or 'qualified', advance to 'contacted'
    if (outreach.company_id) {
      await supabase
        .from("b2b_companies")
        .update({
          pipeline_stage: "contacted",
          stage_updated_at: now,
        })
        .eq("id", outreach.company_id);
    }

    const updatedQuota = await getOutreachSendQuotaStatus(supabase);

    return NextResponse.json({
      success: true,
      messageId: sendResult.messageId,
      sent_to: targetEmail,
      sent_via: sendResult.sentVia,
      from_email: sendResult.fromEmail,
      saved_to_sent_folder: Boolean(sendResult.savedToSent),
      quota: updatedQuota,
    });
  } catch (err: any) {
    console.error("[MarketingSendAPI] Error:", err);
    return NextResponse.json(
      { error: err?.message || "Internal error sending outreach email" },
      { status: 500 }
    );
  }
}
