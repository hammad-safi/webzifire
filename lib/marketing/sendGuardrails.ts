import type { getSupabaseAdmin } from "@/lib/supabase";

type SupabaseAdminClient = ReturnType<typeof getSupabaseAdmin>;

export interface OutreachQuotaPolicy {
  dailyLimit: number;
  hourlyLimit: number;
  minIntervalSeconds: number;
  maxBulkBatch: number;
  companyCooldownDays: number;
  provider: "resend" | "hostinger_smtp" | "smtp";
}

export interface OutreachQuotaStatus extends OutreachQuotaPolicy {
  dailyUsed: number;
  hourlyUsed: number;
  dailyRemaining: number;
  hourlyRemaining: number;
  lastSentAt: string | null;
  cooldownRemainingSeconds: number;
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

export function isResendMarketingEnabled(): boolean {
  if (!process.env.RESEND_API_KEY) return false;
  const transport = (process.env.MARKETING_TRANSPORT || "").toLowerCase().trim();
  if (transport === "resend" || process.env.MARKETING_USE_RESEND === "true") {
    return true;
  }
  return !process.env.MARKETING_SMTP_PASS && !process.env.SMTP_PASS;
}

export function getOutreachQuotaPolicy(): OutreachQuotaPolicy {
  const usingResend = isResendMarketingEnabled();
  const smtpUser = process.env.MARKETING_SMTP_USER || process.env.SMTP_USER || "inquire@webzifire.com";
  const smtpHost = process.env.MARKETING_SMTP_HOST || process.env.SMTP_HOST || "";

  const isHostinger =
    !usingResend &&
    (smtpHost.toLowerCase().includes("hostinger") ||
      smtpHost.toLowerCase().includes("titan") ||
      smtpUser.toLowerCase().includes("webzifire"));

  // Conservative defaults to protect new/starter Hostinger mailboxes from auto-suspension.
  const defaultDaily = usingResend ? 50 : 15;
  const defaultHourly = usingResend ? 20 : 6;
  const defaultMinInterval = usingResend ? 3 : 20;

  return {
    dailyLimit: parsePositiveInt(process.env.MARKETING_DAILY_SEND_LIMIT, defaultDaily),
    hourlyLimit: parsePositiveInt(process.env.MARKETING_HOURLY_SEND_LIMIT, defaultHourly),
    minIntervalSeconds: parsePositiveInt(
      process.env.MARKETING_MIN_INTERVAL_SECONDS,
      defaultMinInterval
    ),
    maxBulkBatch: parsePositiveInt(process.env.MARKETING_MAX_BULK_BATCH, 5),
    companyCooldownDays: parsePositiveInt(process.env.MARKETING_COMPANY_COOLDOWN_DAYS, 7),
    provider: usingResend ? "resend" : isHostinger ? "hostinger_smtp" : "smtp"
  };
}

export async function getOutreachSendQuotaStatus(
  supabase: SupabaseAdminClient
): Promise<OutreachQuotaStatus> {
  const policy = getOutreachQuotaPolicy();
  const now = Date.now();
  const oneDayAgoIso = new Date(now - 24 * 60 * 60 * 1000).toISOString();
  const oneHourMs = 60 * 60 * 1000;

  const { data: recentSends } = await supabase
    .from("b2b_outreach")
    .select("sent_at")
    .eq("channel", "email")
    .in("status", ["sent", "replied"])
    .gte("sent_at", oneDayAgoIso)
    .order("sent_at", { ascending: false });

  const rows = (recentSends || []).filter((r: { sent_at?: string | null }) => Boolean(r.sent_at));
  const dailyUsed = rows.length;
  const hourlyUsed = rows.filter((r: { sent_at?: string | null }) => {
    const t = r.sent_at ? new Date(r.sent_at).getTime() : 0;
    return t > 0 && now - t <= oneHourMs;
  }).length;

  const lastSentAt = rows[0]?.sent_at || null;
  let cooldownRemainingSeconds = 0;
  if (lastSentAt) {
    const elapsedSeconds = Math.floor((now - new Date(lastSentAt).getTime()) / 1000);
    if (elapsedSeconds < policy.minIntervalSeconds) {
      cooldownRemainingSeconds = policy.minIntervalSeconds - elapsedSeconds;
    }
  }

  return {
    ...policy,
    dailyUsed,
    hourlyUsed,
    dailyRemaining: Math.max(0, policy.dailyLimit - dailyUsed),
    hourlyRemaining: Math.max(0, policy.hourlyLimit - hourlyUsed),
    lastSentAt,
    cooldownRemainingSeconds
  };
}

export function isProviderSuspensionError(message: string): boolean {
  const lower = (message || "").toLowerCase();
  return (
    /suspend|blocked|abuse|spam|too many|rate limit|quota exceeded|daily limit|sending disabled|account locked|554 |421 /.test(
      lower
    ) || lower.includes("535 ")
  );
}

export function isHardBounceError(message: string): boolean {
  const lower = (message || "").toLowerCase();
  return /550 |user unknown|no such user|mailbox unavailable|recipient address rejected|address not found|does not exist|invalid recipient/.test(
    lower
  );
}
