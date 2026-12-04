"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  Sparkles,
  RefreshCw,
  Search,
  ExternalLink,
  Linkedin,
  Copy,
  Check,
  Building,
  Target,
  Send,
  Loader2,
  TrendingUp,
  CheckCircle2,
  Bell,
  Clock,
  Layers,
  Flame,
  Mail,
  ShieldCheck,
  Zap,
  Globe,
  Sliders,
  CheckSquare,
  Square,
  Lock,
  LogOut,
  Table2,
  LayoutList
} from "lucide-react";
import { AdminNavHeader } from "../AdminNavHeader";
import { CompanyDrawer } from "./CompanyDrawer";
import { PipelineKanban } from "./PipelineKanban";
import { ProspectSequenceCard, ProspectSequenceGroup } from "./ProspectSequenceCard";
import { OutreachSequenceTable } from "./OutreachSequenceTable";
import { TablePagination } from "./TablePagination";
import { matchPortfolioProof, PORTFOLIO_PROJECTS } from "@/lib/marketing/portfolioMatcher";
import { sanitizeColdEmailCopy } from "@/lib/marketing/spamShield";
import {
  CompanyRecord,
  ContactRecord,
  OpportunityRecord,
  OutreachRecord,
  MarketingTelemetryResponse,
  CampaignRecord
} from "@/lib/marketing/types";
import { ProspectingPreset } from "@/lib/marketing/agents/companyFinder";

function getSequenceTargetEmailMsg(grp: ProspectSequenceGroup) {
  return grp.hasFollowUpDue && grp.followUpEmail
    ? grp.followUpEmail
    : grp.initialEmail?.status === "sent" && grp.followUpEmail
    ? grp.followUpEmail
    : grp.initialEmail;
}

function isSequenceBulkEligible(grp: ProspectSequenceGroup) {
  // Bulk dispatch only sends initial Step 1 emails; Step 2 Follow-Ups are strictly manual after 4 days.
  return (
    Boolean(grp.contactEmail) &&
    grp.contactEmailStatus === "verified" &&
    Boolean(grp.initialEmail) &&
    grp.initialEmail?.status !== "sent" &&
    grp.initialEmail?.status !== "replied"
  );
}

export function MarketingDashboardClient() {
  // Intuitive 3-Step Mode + Advanced Explorer
  const [activeStepTab, setActiveStepTab] = useState<
    "step1_target" | "step2_review" | "step3_pipeline" | "advanced"
  >("step1_target");

  const [advancedSubTab, setAdvancedSubTab] = useState<
    "overview" | "companies" | "contacts" | "opportunities" | "settings"
  >("overview");

  // Step 1: Batch Configuration State
  const [targetPreset, setTargetPreset] = useState<ProspectingPreset>("appsumo_saas");
  const [batchLimit, setBatchLimit] = useState<number>(10);

  // Step 2: Bulk Selection & View State
  const [step2ViewMode, setStep2ViewMode] = useState<"table" | "cards">("table");
  const [selectedSeqKeys, setSelectedSeqKeys] = useState<Set<string>>(new Set());
  const [bulkSending, setBulkSending] = useState(false);
  const [bulkProgress, setBulkProgress] = useState<{
    current: number;
    total: number;
    note?: string;
  } | null>(null);
  const [sendQuota, setSendQuota] = useState<{
    dailyUsed: number;
    dailyLimit: number;
    hourlyUsed: number;
    hourlyLimit: number;
    dailyRemaining: number;
    hourlyRemaining: number;
    minIntervalSeconds: number;
    maxBulkBatch: number;
    provider: string;
  } | null>(null);

  // Telemetry & Data states
  const [telemetry, setTelemetry] = useState<MarketingTelemetryResponse | null>(null);
  const [companies, setCompanies] = useState<CompanyRecord[]>([]);
  const [contacts, setContacts] = useState<ContactRecord[]>([]);
  const [opportunities, setOpportunities] = useState<OpportunityRecord[]>([]);
  const [outreachList, setOutreachList] = useState<OutreachRecord[]>([]);
  const [, setCampaigns] = useState<CampaignRecord[]>([]);

  // Search & Filters
  const [searchTerm, setSearchTerm] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [countryFilter, setCountryFilter] = useState("all");
  const [sequenceFilter, setSequenceFilter] = useState<
    "all" | "followups_due" | "pending_review" | "active" | "replied"
  >("pending_review");

  // Selection & Drawer states
  const [selectedCompany, setSelectedCompany] = useState<CompanyRecord | null>(null);
  const [drawerContacts, setDrawerContacts] = useState<ContactRecord[]>([]);
  const [drawerOpportunities, setDrawerOpportunities] = useState<OpportunityRecord[]>([]);
  const [drawerOutreach, setDrawerOutreach] = useState<OutreachRecord[]>([]);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  // Auth & Loading states
  const [authChecked, setAuthChecked] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);

  const [loading, setLoading] = useState(true);
  const [runningSprint, setRunningSprint] = useState(false);
  const [sprintStatusText, setSprintStatusText] = useState<string>("");
  const [sendingEmailId, setSendingEmailId] = useState<string | null>(null);
  const [sendingDigest, setSendingDigest] = useState(false);
  const [strippingCal, setStrippingCal] = useState(false);
  const [upgradingDrafts, setUpgradingDrafts] = useState(false);
  const [banner, setBanner] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Settings form state
  const [campaignConfig, setCampaignConfig] = useState({
    target_countries: "United States, United Kingdom, Canada, Australia, Germany, Netherlands, France",
    target_industries: "SaaS, Software Agency, Technology Startup, Cloud Services",
    target_technologies: "Next.js, React, Node.js, TypeScript, PostgreSQL, MongoDB",
    min_lead_score: 50,
    portfolio_matching_enabled: true
  });

  // Load campaignConfig from localStorage on client mount
  useEffect(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("webzifire_campaign_config");
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          setCampaignConfig((prev) => ({ ...prev, ...parsed }));
        } catch (e) {
          console.error("Failed to parse campaign config from localStorage:", e);
        }
      }
    }
  }, []);

  const handleSaveCampaignConfig = () => {
    if (typeof window !== "undefined") {
      localStorage.setItem("webzifire_campaign_config", JSON.stringify(campaignConfig));
    }
    setBanner({ type: "ok", text: "Campaign settings saved successfully to browser storage!" });
  };

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const [telRes, compRes, contRes, oppRes, outRes, campRes, quotaRes] = await Promise.all([
        fetch("/api/admin/marketing/telemetry"),
        fetch("/api/admin/marketing/companies"),
        fetch("/api/admin/marketing/contacts"),
        fetch("/api/admin/marketing/opportunities"),
        fetch("/api/admin/marketing/outreach"),
        fetch("/api/admin/marketing/campaigns"),
        fetch("/api/admin/marketing/outreach/send")
      ]);

      if ([telRes, compRes, contRes, oppRes, outRes, campRes].some((r) => r.status === 401)) {
        setAuthenticated(false);
        return;
      }

      if (telRes.ok) {
        const telJson = await telRes.json();
        setTelemetry(telJson);
      }
      if (compRes.ok) {
        const compJson = await compRes.json();
        setCompanies(compJson.companies || []);
      }
      if (contRes.ok) {
        const contJson = await contRes.json();
        setContacts(contJson.contacts || []);
      }
      if (oppRes.ok) {
        const oppJson = await oppRes.json();
        setOpportunities(oppJson.opportunities || []);
      }
      if (outRes.ok) {
        const outJson = await outRes.json();
        setOutreachList(outJson.outreach || []);
      }
      if (campRes.ok) {
        const campJson = await campRes.json();
        setCampaigns(campJson.campaigns || []);
      }
      if (quotaRes.ok) {
        const quotaJson = await quotaRes.json();
        if (quotaJson.quota) setSendQuota(quotaJson.quota);
      }
    } catch (err) {
      console.error("Failed loading marketing data:", err);
      setBanner({ type: "err", text: "Failed to load marketing telemetry data." });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetch("/api/admin/auth")
      .then((r) => r.json())
      .then((res) => {
        setAuthenticated(Boolean(res.authenticated));
        setAuthChecked(true);
        if (res.authenticated) {
          loadData();
        } else {
          setLoading(false);
        }
      })
      .catch(() => {
        setAuthChecked(true);
        setLoading(false);
      });
  }, [loadData]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setLoggingIn(true);
    try {
      const res = await fetch("/api/admin/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password })
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setAuthError(json.error || "Invalid credentials.");
      } else {
        setAuthenticated(true);
        setPassword("");
        loadData();
      }
    } catch {
      setAuthError("Network error while signing in.");
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/admin/auth", { method: "DELETE" });
    setAuthenticated(false);
  };

  // Open Company Slide-over Drawer
  const handleOpenCompanyDrawer = async (company: CompanyRecord) => {
    setSelectedCompany(company);
    setIsDrawerOpen(true);
    try {
      const res = await fetch(`/api/admin/marketing/companies?id=${company.id}`);
      if (res.ok) {
        const json = await res.json();
        setDrawerContacts(json.contacts || []);
        setDrawerOpportunities(json.opportunities || []);
        setDrawerOutreach(json.outreach || []);
      }
    } catch (err) {
      console.error("Error fetching company details:", err);
    }
  };

  // Safe JSON fetch helper for marketing API calls
  const postMarketingRun = async (payload: Record<string, unknown>) => {
    const res = await fetch("/api/admin/marketing/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    const text = await res.text();
    let json: any = null;
    try {
      json = JSON.parse(text);
    } catch {
      if (res.status === 504 || text.includes("An error occurred") || text.includes("FUNCTION_INVOCATION_TIMEOUT")) {
        throw new Error("Server timeout (504): Request exceeded Vercel's 10s execution limit.");
      }
      throw new Error(`Server returned HTTP ${res.status}: ${text.slice(0, 150)}`);
    }
    if (!res.ok || !json?.success) {
      throw new Error(json?.error || `Request failed with status ${res.status}`);
    }
    return json.result;
  };

  // Run Scaled 3-Phase Prospecting Sprint (Discover -> Process 2/chunk -> Finalize, keeping every HTTP call <4s)
  const handleRunSprint = async () => {
    setRunningSprint(true);
    setBanner(null);
    setSprintStatusText(`Phase 1: Discovering up to ${batchLimit} fresh targets...`);

    let totalEvaluated = 0;
    let totalQualified = 0;
    let totalContacts = 0;
    let totalOpportunities = 0;
    let totalOutreach = 0;
    const processedCompanies: Array<{ name: string; domain: string; score: number; priority: string }> = [];
    const chunkErrors: string[] = [];

    try {
      // Phase 1: Discover candidate companies in <3s
      const discoverResult = await postMarketingRun({
        mode: "discover",
        batch_limit: batchLimit,
        preset: targetPreset
      });

      const candidates = Array.isArray(discoverResult?.candidates) ? discoverResult.candidates : [];
      if (candidates.length === 0) {
        setBanner({
          type: "err",
          text: "No new unique companies found for this preset. Try switching presets (e.g. AppSumo SaaS, E-Commerce, Real Estate)."
        });
        return;
      }

      // Phase 2: Evaluate & draft outreach in safe 2-company chunks (<4s per request)
      const CHUNK_SIZE = 2;
      const totalChunks = Math.ceil(candidates.length / CHUNK_SIZE);

      for (let i = 0; i < candidates.length; i += CHUNK_SIZE) {
        const chunkIdx = Math.floor(i / CHUNK_SIZE) + 1;
        const chunk = candidates.slice(i, i + CHUNK_SIZE);

        setSprintStatusText(
          `Phase 2 (${chunkIdx}/${totalChunks}): Analyzing & drafting pitches (${totalEvaluated}/${candidates.length} ready)...`
        );

        try {
          const batchRes = await postMarketingRun({
            mode: "process_batch",
            candidates: chunk,
            preset: targetPreset
          });

          totalEvaluated += Number(batchRes.companies_evaluated || 0);
          totalQualified += Number(batchRes.companies_qualified || 0);
          totalContacts += Number(batchRes.contacts_created || 0);
          totalOpportunities += Number(batchRes.opportunities_created || 0);
          totalOutreach += Number(batchRes.outreach_drafts_created || 0);
          if (Array.isArray(batchRes.processed_companies)) {
            processedCompanies.push(...batchRes.processed_companies);
          }
          if (Array.isArray(batchRes.errors) && batchRes.errors.length > 0) {
            chunkErrors.push(...batchRes.errors);
          }
        } catch (chunkErr: any) {
          chunkErrors.push(chunkErr?.message || `Chunk ${chunkIdx} failed`);
        }

        if (i + CHUNK_SIZE < candidates.length) {
          await new Promise((resolve) => setTimeout(resolve, 250));
        }
      }

      // Phase 3: Finalize daily report (<2s)
      if (totalEvaluated > 0) {
        setSprintStatusText("Phase 3: Saving executive intelligence summary...");
        try {
          await postMarketingRun({
            mode: "finalize",
            processed_companies: processedCompanies,
            qualified_count: totalQualified,
            contacts_created: totalContacts,
            opportunities_created: totalOpportunities,
            outreach_created: totalOutreach
          });
        } catch {
          // Non-critical if report rollup fails
        }

        setBanner({
          type: "ok",
          text: `🎉 AI Sprint Completed! Hunted ${totalEvaluated} targets, qualified ${totalQualified} high-fit leads, identified ${totalContacts} decision-makers, and drafted ${totalOutreach} personalized outreach emails.${
            chunkErrors.length > 0 ? ` (${chunkErrors.length} partial note: ${chunkErrors[0]})` : ""
          }`
        });
        await loadData();
        setActiveStepTab("step2_review");
        setSequenceFilter("pending_review");
      } else {
        setBanner({
          type: "err",
          text: chunkErrors.length > 0 ? `Sprint error: ${chunkErrors.join("; ")}` : "Failed to evaluate targets."
        });
      }
    } catch (err: any) {
      console.error("[MarketingDashboard] Sprint error:", err);
      if (totalEvaluated > 0) {
        await loadData();
        setBanner({
          type: "ok",
          text: `Partial AI Sprint Completed: ${totalEvaluated} targets saved before interruption (${err?.message || "timeout"}).`
        });
      } else {
        setBanner({ type: "err", text: `Sprint error: ${err?.message || "Unknown error"}` });
      }
    } finally {
      setRunningSprint(false);
      setSprintStatusText("");
    }
  };

  // Direct Email Sending via Guarded SMTP / Resend
  const handleDirectSendEmail = async (outreachId: string, confirmUnverified = false) => {
    setSendingEmailId(outreachId);
    try {
      const res = await fetch("/api/admin/marketing/outreach/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: outreachId, confirm_unverified: confirmUnverified })
      });
      const text = await res.text();
      let json: any = {};
      try {
        json = JSON.parse(text);
      } catch {
        throw new Error(text.slice(0, 150) || "Invalid server response");
      }
      if (json.quota) setSendQuota(json.quota);

      if (!res.ok && json.requires_confirmation && !confirmUnverified) {
        const ok = window.confirm(
          `${json.error}\n\nClick OK to manually override and send ONLY to this single contact, or Cancel to Edit/verify the address first.`
        );
        if (ok) {
          return await handleDirectSendEmail(outreachId, true);
        }
        return;
      }

      if (!res.ok || !json.success) {
        setBanner({ type: "err", text: json.error || "Failed to deliver email via SMTP." });
      } else {
        const sentHint = json.saved_to_sent_folder
          ? " • Saved to Hostinger Sent folder"
          : "";
        setBanner({
          type: "ok",
          text: `Cold email delivered to ${json.sent_to || "recipient"} via ${json.sent_via || "SMTP"} (from ${json.from_email || "inquire@webzifire.com"})${sentHint}`
        });
        await loadData();
        if (selectedCompany) handleOpenCompanyDrawer(selectedCompany);
      }
    } catch (err: any) {
      setBanner({ type: "err", text: `SMTP send error: ${err?.message || "Unknown error"}` });
    } finally {
      setSendingEmailId(null);
    }
  };

  // Safe Bulk Send Selected Sequences (Verified-only + Pacing + Circuit Breaker)
  const handleBulkSend = async () => {
    if (selectedSeqKeys.size === 0) return;

    const maxBatch = sendQuota?.maxBulkBatch ?? 5;
    const minInterval = sendQuota?.minIntervalSeconds ?? 20;
    const keys = Array.from(selectedSeqKeys);
    const eligibleGroups = keys
      .map((k) => sequenceGroups.find((g) => g.key === k))
      .filter((grp): grp is ProspectSequenceGroup => Boolean(grp && isSequenceBulkEligible(grp)));

    const skippedUnverifiedOrSent = keys.length - eligibleGroups.length;

    if (eligibleGroups.length === 0) {
      setBanner({
        type: "err",
        text: "No eligible VERIFIED unsent email contacts in selection. Unverified/guessed addresses are blocked from bulk send to protect inquire@webzifire.com from Hostinger suspension."
      });
      return;
    }

    const cappedBatch = eligibleGroups.slice(0, maxBatch);
    const extraSkipped = eligibleGroups.length - cappedBatch.length;

    setBulkSending(true);
    setBulkProgress({
      current: 0,
      total: cappedBatch.length,
      note: `Verified-only safe mode (${minInterval}s pacing)`
    });

    let successCount = 0;
    let failCount = 0;
    let firstError = "";
    let haltedEarly = false;

    for (let i = 0; i < cappedBatch.length; i++) {
      const grp = cappedBatch[i];
      const targetMsg = getSequenceTargetEmailMsg(grp);
      if (!targetMsg) continue;

      setBulkProgress({
        current: i + 1,
        total: cappedBatch.length,
        note: `Sending to ${grp.contactEmail}...`
      });

      try {
        const res = await fetch("/api/admin/marketing/outreach/send", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: targetMsg.id, is_bulk: true })
        });
        const resJson = await res.json().catch(() => ({}));
        if (resJson.quota) setSendQuota(resJson.quota);

        if (res.ok && resJson.success) {
          successCount++;
        } else {
          failCount++;
          if (!firstError && resJson?.error) firstError = resJson.error;

          if (resJson?.abort_bulk || res.status === 503 || (res.status === 429 && !resJson?.retry_after_seconds)) {
            haltedEarly = true;
            break;
          }
        }
      } catch (err: any) {
        failCount++;
        if (!firstError && err?.message) firstError = err.message;
      }

      if (i < cappedBatch.length - 1 && !haltedEarly) {
        const waitSec = minInterval + 1;
        setBulkProgress({
          current: i + 1,
          total: cappedBatch.length,
          note: `Cooling ${waitSec}s to protect Hostinger SMTP...`
        });
        await new Promise((r) => setTimeout(r, waitSec * 1000));
      }
    }

    const skipNotes: string[] = [];
    if (skippedUnverifiedOrSent > 0) {
      skipNotes.push(`${skippedUnverifiedOrSent} unverified/sent skipped`);
    }
    if (extraSkipped > 0) {
      skipNotes.push(`${extraSkipped} deferred (max ${maxBatch}/batch safety cap)`);
    }
    if (haltedEarly) {
      skipNotes.push("batch halted immediately by anti-suspension circuit breaker");
    }

    setBanner({
      type: successCount > 0 && !haltedEarly ? "ok" : "err",
      text: `Safe dispatch finished: ${successCount} sent (${failCount} failed${
        skipNotes.length ? `, ${skipNotes.join("; ")}` : ""
      })${firstError ? ` — ${firstError}` : "."}`
    });
    setSelectedSeqKeys(new Set());
    setBulkSending(false);
    setBulkProgress(null);
    await loadData();
  };

  // Launch on LinkedIn (resolves direct /in/ profile or company People directory instead of search)
  const handleLaunchLinkedIn = async (msg: OutreachRecord) => {
    copyText(msg.message_content, msg.id);
    const existingUrl = msg.b2b_contacts?.linkedin_url || "";
    const isDirectProfile =
      /linkedin\.com\/in\//i.test(existingUrl) && !/search\/results/i.test(existingUrl);

    if (isDirectProfile) {
      window.open(existingUrl, "_blank");
      setBanner({
        type: "ok",
        text: "LinkedIn connection note copied! Direct profile opened in new tab."
      });
      return;
    }

    // Open blank window synchronously inside click event so popup blockers allow redirecting after fetch
    const popup = window.open("about:blank", "_blank");
    try {
      const res = await fetch("/api/admin/marketing/contacts/resolve-linkedin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contact_id: msg.contact_id,
          company_id: msg.company_id
        })
      });
      const json = await res.json().catch(() => ({}));
      const targetUrl =
        json?.resolved_url ||
        (existingUrl && !/search\/results/i.test(existingUrl) ? existingUrl : null) ||
        `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(
          msg.b2b_companies?.name ? `${msg.b2b_companies.name} founder` : msg.b2b_contacts?.full_name || ""
        )}`;

      if (popup && !popup.closed) {
        popup.location.href = targetUrl;
      } else {
        window.open(targetUrl, "_blank");
      }

      if (json?.resolved_type === "profile" || json?.resolved_type === "company_people") {
        setOutreachList((prev) =>
          prev.map((item) =>
            msg.contact_id && item.contact_id === msg.contact_id && item.b2b_contacts
              ? {
                  ...item,
                  b2b_contacts: {
                    ...item.b2b_contacts,
                    linkedin_url: targetUrl,
                    ...(json.founder_name && /founder lead|decision-maker/i.test(item.b2b_contacts.full_name || "")
                      ? { full_name: json.founder_name }
                      : {})
                  }
                }
              : item
          )
        );
      }

      setBanner({
        type: "ok",
        text:
          json?.resolved_type === "profile"
            ? "LinkedIn note copied! Resolved and opened direct /in/ profile."
            : json?.resolved_type === "company_people"
            ? "LinkedIn note copied! Opened company's People directory to pick the Founder/CTO."
            : "LinkedIn note copied! Opened LinkedIn lookup (you can paste the exact /in/ profile URL via Edit)."
      });
    } catch {
      const fallbackUrl =
        existingUrl ||
        `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(
          msg.b2b_contacts?.full_name || ""
        )}`;
      if (popup && !popup.closed) {
        popup.location.href = fallbackUrl;
      }
      setBanner({
        type: "ok",
        text: "LinkedIn connection note copied! Profile lookup opened in new tab."
      });
    }
  };

  // Send via WhatsApp Web
  const handleSendWhatsApp = (contactName: string, phone: string | undefined, message: string) => {
    const cleanPhone = (phone || "").replace(/[^0-9]/g, "");
    const encoded = encodeURIComponent(message);
    const url = cleanPhone
      ? `https://wa.me/${cleanPhone}?text=${encoded}`
      : `https://wa.me/?text=${encoded}`;
    window.open(url, "_blank");
    setBanner({
      type: "ok",
      text: `Opened WhatsApp Web with outreach message for ${contactName}!`
    });
  };

  // Outreach Approval
  const handleApproveOutreach = async (outreachId: string) => {
    try {
      const res = await fetch("/api/admin/marketing/outreach", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: outreachId, action: "approve" })
      });
      if (res.ok) {
        setBanner({ type: "ok", text: "Outreach message approved for delivery!" });
        await loadData();
        if (selectedCompany) handleOpenCompanyDrawer(selectedCompany);
      }
    } catch (err) {
      console.error("Error approving outreach:", err);
    }
  };

  // Mark Outreach Sent
  const handleMarkSentOutreach = async (outreachId: string) => {
    try {
      const res = await fetch("/api/admin/marketing/outreach", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: outreachId, action: "mark_sent" })
      });
      if (res.ok) {
        setBanner({ type: "ok", text: "Outreach marked as sent." });
        await loadData();
        if (selectedCompany) handleOpenCompanyDrawer(selectedCompany);
      }
    } catch (err) {
      console.error("Error updating outreach:", err);
    }
  };

  // Mark Outreach Replied
  const handleMarkReplied = async (outreachId: string) => {
    try {
      const res = await fetch("/api/admin/marketing/outreach", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: outreachId,
          action: "mark_replied",
          response_sentiment: "positive"
        })
      });
      if (res.ok) {
        setBanner({
          type: "ok",
          text: "Prospect marked as Replied! Pipeline stage advanced to In Conversation."
        });
        await loadData();
        if (selectedCompany) handleOpenCompanyDrawer(selectedCompany);
      }
    } catch (err) {
      console.error("Error marking outreach replied:", err);
    }
  };

  // Send Daily Morning Founder Digest
  const handleSendDailyDigest = async () => {
    try {
      setSendingDigest(true);
      const res = await fetch("/api/admin/marketing/digest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to_email: "support@webzen.cloud" })
      });
      const data = await res.json();
      if (res.ok && data.emailSent) {
        setBanner({
          type: "ok",
          text: `Daily Founder Digest delivered via SMTP to ${data.sentTo}!`
        });
      } else if (res.ok && !data.emailSent) {
        setBanner({
          type: "ok",
          text: "Daily Digest generated. (Configure SMTP in .env.local to deliver directly to your phone/inbox)."
        });
      } else {
        setBanner({ type: "err", text: data.error || "Failed to dispatch digest" });
      }
    } catch (err: any) {
      setBanner({ type: "err", text: err?.message || "Error dispatching daily digest" });
    } finally {
      setSendingDigest(false);
    }
  };

  // Sequence Box Grouping (newest prospects first)
  const sequenceGroups = useMemo(() => {
    const groupsMap = new Map<string, ProspectSequenceGroup>();

    outreachList.forEach((msg) => {
      const contact = msg.b2b_contacts;
      const company = msg.b2b_companies;
      const key = msg.contact_id || msg.company_id;

      if (!groupsMap.has(key)) {
        const matched = matchPortfolioProof(
          (company as any)?.industry || "",
          (company as any)?.description || "",
          (company as any)?.tech_stack || []
        );

        groupsMap.set(key, {
          key,
          contactName: contact?.full_name || "Decision-Maker",
          contactTitle: contact?.job_title,
          contactEmail: contact?.email,
          contactEmailStatus: contact?.email_status,
          linkedinUrl: contact?.linkedin_url,
          companyName: company?.name || "Target Company",
          companyDomain: company?.domain || "",
          leadScore: company?.lead_score,
          companyId: msg.company_id,
          contactId: msg.contact_id || undefined,
          industry: (company as any)?.industry,
          matchedProof: {
            title: matched.projectTitle,
            category: matched.category,
            metrics: matched.metricsSnippet,
            slug: matched.caseStudySlug
          },
          hasFollowUpDue: false,
          emailSentCount: 0,
          linkedinSentCount: 0,
          lastSentAt: null,
          newestCreatedAt: msg.created_at,
          sequenceStatus: "ready_initial"
        });
      }

      const grp = groupsMap.get(key)!;
      if (
        msg.created_at &&
        (!grp.newestCreatedAt ||
          new Date(msg.created_at).getTime() > new Date(grp.newestCreatedAt).getTime())
      ) {
        grp.newestCreatedAt = msg.created_at;
      }

      if (msg.channel === "linkedin") {
        grp.linkedinMessage = msg;
      } else if (msg.message_type === "cold_email") {
        grp.initialEmail = msg;
      } else if (msg.message_type === "follow_up") {
        grp.followUpEmail = msg;
      }
    });

    const list = Array.from(groupsMap.values());

    list.forEach((grp) => {
      const initialDone =
        grp.initialEmail?.status === "sent" || grp.initialEmail?.status === "replied";
      const followUpDone =
        grp.followUpEmail?.status === "sent" || grp.followUpEmail?.status === "replied";
      const linkedinDone =
        grp.linkedinMessage?.status === "sent" || grp.linkedinMessage?.status === "replied";

      grp.emailSentCount = (initialDone ? 1 : 0) + (followUpDone ? 1 : 0);
      grp.linkedinSentCount = linkedinDone ? 1 : 0;

      const sentTimestamps = [
        grp.initialEmail?.sent_at,
        grp.followUpEmail?.sent_at,
        grp.linkedinMessage?.sent_at
      ]
        .filter((d): d is string => Boolean(d))
        .sort((a, b) => new Date(b).getTime() - new Date(a).getTime());
      grp.lastSentAt = sentTimestamps[0] || null;

      if (grp.initialEmail?.status === "replied" || grp.followUpEmail?.status === "replied") {
        grp.sequenceStatus = "replied";
      } else if (grp.initialEmail?.status === "sent") {
        const sentRef =
          grp.initialEmail.sent_at || grp.initialEmail.updated_at || grp.initialEmail.created_at;
        const sentTime = sentRef ? new Date(sentRef).getTime() : Date.now();
        const daysElapsed = (Date.now() - sentTime) / (1000 * 60 * 60 * 24);

        if (daysElapsed >= 4 && grp.followUpEmail?.status !== "sent") {
          grp.hasFollowUpDue = true;
          grp.sequenceStatus = "followup_due";
        } else if (grp.followUpEmail?.status !== "sent") {
          grp.daysUntilFollowUp = Math.max(1, Math.ceil(4 - daysElapsed));
          grp.sequenceStatus = "waiting_followup";
        } else {
          grp.sequenceStatus = "completed";
        }
      } else if (grp.initialEmail?.status === "draft") {
        grp.sequenceStatus = "ready_initial";
      }
    });

    // Always place newest sequences on top
    list.sort(
      (a, b) =>
        new Date(b.newestCreatedAt || 0).getTime() -
        new Date(a.newestCreatedAt || 0).getTime()
    );

    return list;
  }, [outreachList]);

  // Count follow-ups due
  const followUpsDueCount = useMemo(() => {
    return sequenceGroups.filter((s) => s.hasFollowUpDue).length;
  }, [sequenceGroups]);

  // Count waiting 4-day follow-up (sent 1x)
  const waitingFollowUpCount = useMemo(() => {
    return sequenceGroups.filter(
      (s) => s.sequenceStatus === "waiting_followup" || s.sequenceStatus === "followup_due"
    ).length;
  }, [sequenceGroups]);

  // Count pending review (unsent Step 1 cold emails, or LinkedIn-only drafts)
  const pendingReviewCount = useMemo(() => {
    return sequenceGroups.filter((s) =>
      s.initialEmail ? s.initialEmail.status === "draft" : s.linkedinMessage?.status === "draft"
    ).length;
  }, [sequenceGroups]);

  // Filtered sequence groups
  const filteredSequences = useMemo(() => {
    return sequenceGroups.filter((grp) => {
      if (sequenceFilter === "followups_due") return grp.hasFollowUpDue;
      if (sequenceFilter === "pending_review") {
        return grp.initialEmail
          ? grp.initialEmail.status === "draft"
          : grp.linkedinMessage?.status === "draft";
      }
      if (sequenceFilter === "active")
        return grp.sequenceStatus === "waiting_followup" || grp.sequenceStatus === "followup_due";
      if (sequenceFilter === "replied") return grp.sequenceStatus === "replied";
      return true;
    });
  }, [sequenceGroups, sequenceFilter]);

  // Multi-select helpers (selects ONLY verified unsent contacts, capped to safe batch limit)
  const eligibleFilteredSequences = useMemo(
    () => filteredSequences.filter((s) => isSequenceBulkEligible(s)),
    [filteredSequences]
  );

  const handleToggleSelectAll = () => {
    const maxBatch = sendQuota?.maxBulkBatch ?? 5;
    if (selectedSeqKeys.size > 0) {
      setSelectedSeqKeys(new Set());
      return;
    }
    if (eligibleFilteredSequences.length === 0) {
      setBanner({
        type: "err",
        text: "No verified unsent leads in this view. Click Edit on any prospect to verify/add their email before bulk sending."
      });
      return;
    }
    setSelectedSeqKeys(new Set(eligibleFilteredSequences.slice(0, maxBatch).map((s) => s.key)));
  };

  const handleToggleSelectKey = (key: string) => {
    setSelectedSeqKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  // Update Company Status / Stage
  const handleUpdateCompanyStatus = async (companyId: string, newStatus: string) => {
    try {
      const res = await fetch("/api/admin/marketing/companies", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: companyId, pipeline_stage: newStatus })
      });
      if (res.ok) {
        setBanner({ type: "ok", text: `Pipeline stage updated to ${newStatus}.` });
        await loadData();
        if (selectedCompany && selectedCompany.id === companyId) {
          setSelectedCompany((prev: CompanyRecord | null) =>
            prev ? ({ ...prev, pipeline_stage: newStatus as any } as CompanyRecord) : null
          );
        }
      }
    } catch (err) {
      console.error("Error updating company status:", err);
    }
  };

  const copyText = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  // Filtered Companies
  const filteredCompanies = companies.filter((c: CompanyRecord) => {
    const techStack: string[] = c.tech_stack || (c as any).technologies || [];
    const matchesSearch =
      !searchTerm ||
      c.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      c.domain.toLowerCase().includes(searchTerm.toLowerCase()) ||
      c.industry?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      techStack.some((t: string) => t.toLowerCase().includes(searchTerm.toLowerCase()));

    const matchesPriority = priorityFilter === "all" || c.lead_priority === priorityFilter;
    const matchesCountry = countryFilter === "all" || c.country === countryFilter;

    return matchesSearch && matchesPriority && matchesCountry;
  });

  // Pagination States (Page + Rows Per Page)
  const [companiesPage, setCompaniesPage] = useState(1);
  const [companiesPageSize, setCompaniesPageSize] = useState(10);
  const [contactsPage, setContactsPage] = useState(1);
  const [contactsPageSize, setContactsPageSize] = useState(10);
  const [opportunitiesPage, setOpportunitiesPage] = useState(1);
  const [opportunitiesPageSize, setOpportunitiesPageSize] = useState(12);
  const [sequencesPage, setSequencesPage] = useState(1);
  const [sequencesPageSize, setSequencesPageSize] = useState(10);

  useEffect(() => {
    setCompaniesPage(1);
  }, [searchTerm, priorityFilter, countryFilter]);

  useEffect(() => {
    setSequencesPage(1);
  }, [sequenceFilter]);

  const paginatedCompanies = useMemo(() => {
    const start = (companiesPage - 1) * companiesPageSize;
    return filteredCompanies.slice(start, start + companiesPageSize);
  }, [filteredCompanies, companiesPage, companiesPageSize]);

  const paginatedContacts = useMemo(() => {
    const start = (contactsPage - 1) * contactsPageSize;
    return contacts.slice(start, start + contactsPageSize);
  }, [contacts, contactsPage, contactsPageSize]);

  const paginatedOpportunities = useMemo(() => {
    const start = (opportunitiesPage - 1) * opportunitiesPageSize;
    return opportunities.slice(start, start + opportunitiesPageSize);
  }, [opportunities, opportunitiesPage, opportunitiesPageSize]);

  const paginatedSequences = useMemo(() => {
    const start = (sequencesPage - 1) * sequencesPageSize;
    return filteredSequences.slice(start, start + sequencesPageSize);
  }, [filteredSequences, sequencesPage, sequencesPageSize]);

  const draftsWithCalCount = useMemo(() => {
    return outreachList.filter(
      (m) => m.status === "draft" && m.message_content && /cal\.com/i.test(m.message_content)
    ).length;
  }, [outreachList]);

  const draftsNeedingSpaciousCount = useMemo(() => {
    return outreachList.filter(
      (m) =>
        m.channel === "email" &&
        m.status === "draft" &&
        m.message_content &&
        (/nexora|full-lead|full-stack lead/i.test(m.message_content) ||
          !m.message_content.includes("+92 314 5660928") ||
          !m.message_content.includes("webzifire.com"))
    ).length;
  }, [outreachList]);

  const handleUpgradeDraftsToSpacious = async () => {
    setUpgradingDrafts(true);
    try {
      const res = await fetch("/api/admin/marketing/outreach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "upgrade_spacious_format" })
      });
      const json = await res.json();
      if (!res.ok) {
        setBanner({ type: "err", text: json?.error || "Failed upgrading drafts." });
      } else {
        setBanner({
          type: "ok",
          text: `Upgraded ${json.upgraded_count || 0} draft(s) to the Spacious service format (+92 314 5660928, webzifire.com, zero Nexora ERP).`
        });
        await loadData();
      }
    } catch (err: any) {
      setBanner({ type: "err", text: err?.message || "Failed upgrading drafts." });
    } finally {
      setUpgradingDrafts(false);
    }
  };

  const handleStripMeetingLinks = async () => {
    setStrippingCal(true);
    try {
      const res = await fetch("/api/admin/marketing/outreach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "strip_meeting_links" })
      });
      const json = await res.json();
      if (!res.ok) {
        setBanner({ type: "err", text: json?.error || "Failed cleaning old meeting links." });
      } else {
        setBanner({
          type: "ok",
          text: `Cleaned ${json.cleaned_count || 0} unsent draft(s) and removed cal.com booking links.`
        });
        await loadData();
      }
    } catch (err: any) {
      setBanner({ type: "err", text: err?.message || "Failed cleaning old meeting links." });
    } finally {
      setStrippingCal(false);
    }
  };

  if (!authChecked) {
    return (
      <div className="min-h-screen bg-[#070405] flex items-center justify-center text-[#FAF7F2]">
        <Loader2 className="w-6 h-6 animate-spin text-[#D6334A]" />
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className="min-h-screen bg-[#070405] text-[#FAF7F2] flex items-center justify-center px-4">
        <form
          onSubmit={handleLogin}
          className="w-full max-w-md p-8 rounded-3xl bg-[#140A0C] border border-[#2C181B] shadow-2xl flex flex-col gap-5"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#D6334A]/15 border border-[#D6334A]/40 flex items-center justify-center text-[#D6334A]">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-display text-xl text-[#F5EFE6]">AI Marketing Admin</h1>
              <p className="text-xs font-mono text-[#8A8175]">WebziFire Client Acquisition Center</p>
            </div>
          </div>

          <input
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter ADMIN_DASHBOARD_PASSWORD"
            className="w-full px-4 py-3 rounded-xl bg-[#0B0607] border border-[#2C181B] text-sm text-[#F5EFE6] placeholder:text-[#8A8175] focus:outline-none focus:border-[#D6334A]"
          />

          {authError && (
            <div className="p-3 rounded-xl bg-[#D6334A]/15 border border-[#D6334A]/50 text-xs text-[#ffb3ae]">
              {authError}
            </div>
          )}

          <button
            type="submit"
            disabled={loggingIn}
            className="w-full py-3 rounded-full bg-[#F5EFE6] hover:bg-white text-[#0B0607] font-mono text-xs uppercase tracking-wider font-bold cursor-pointer disabled:opacity-50"
          >
            {loggingIn ? "Verifying..." : "Unlock Command Center"}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#070405] text-[#FAF7F2] pt-24 pb-20 px-4 sm:px-8 lg:px-12 font-sans">
      <div className="max-w-[1440px] mx-auto space-y-6">
        {/* Navigation Switcher */}
        <AdminNavHeader currentModule="marketing" />

        {/* Executive Header Bar */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[#2C181B]">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#180A0E] border border-[#2C181B] font-mono text-[11px] uppercase tracking-wider text-[#D6334A]">
                <Target className="w-3.5 h-3.5" />
                <span>WebziFire Autonomous Growth Engine</span>
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-950/40 border border-emerald-500/30 font-mono text-[11px] text-emerald-300">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                <span>Hostinger SMTP (inquire@webzifire.com) • SPF/DKIM Active</span>
              </span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-light font-display text-[#FAF7F2]">
              AI Client Acquisition Command Center
            </h1>
            <p className="text-xs font-mono text-[#8A8175]">
              Targeting: US, UK, Canada, Australia, Germany, UAE • Tech Focus: Next.js, React, Node.js, TypeScript, Custom SaaS
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={loadData}
              disabled={loading}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#140A0C] border border-[#2C181B] hover:border-[#D6334A]/50 text-[#F5EFE6] font-mono text-xs uppercase tracking-wider cursor-pointer transition-all"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#140A0C] border border-[#2C181B] text-[#8A8175] hover:text-[#F5EFE6] font-mono text-xs cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>

        {/* Live Banner */}
        {banner && (
          <div
            className={`p-4 rounded-xl border text-xs font-mono flex items-center justify-between gap-4 ${
              banner.type === "ok"
                ? "bg-emerald-950/40 border-emerald-500/40 text-emerald-200"
                : "bg-rose-950/40 border-rose-500/40 text-rose-200"
            }`}
          >
            <span>{banner.text}</span>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="text-[#8A8175] hover:text-white cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* 3-STEP WORKSTATION NAVIGATION SWITCHER */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 border-b border-[#2C181B] pb-4">
          <button
            type="button"
            onClick={() => setActiveStepTab("step1_target")}
            className={`p-4 rounded-2xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
              activeStepTab === "step1_target"
                ? "bg-[#1C0D11] border-[#D6334A] shadow-lg shadow-[#D6334A]/10 ring-1 ring-[#D6334A]/30"
                : "bg-[#120709] border-[#2C181B] hover:border-[#D6334A]/30 text-[#8A8175]"
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono uppercase tracking-wider text-[#D6334A] font-bold">
                Step 1
              </span>
              <Zap className="w-4 h-4 text-[#D6334A]" />
            </div>
            <div className="mt-2">
              <h3 className="text-sm font-bold text-white font-mono">
                1. Target &amp; Launch Batch
              </h3>
              <p className="text-[11px] text-[#8A8175] mt-0.5">
                AppSumo SaaS, E-Commerce, 10–50 Leads
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveStepTab("step2_review")}
            className={`p-4 rounded-2xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
              activeStepTab === "step2_review"
                ? "bg-[#1C0D11] border-[#D6334A] shadow-lg shadow-[#D6334A]/10 ring-1 ring-[#D6334A]/30"
                : "bg-[#120709] border-[#2C181B] hover:border-[#D6334A]/30 text-[#8A8175]"
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono uppercase tracking-wider text-amber-400 font-bold">
                Step 2
              </span>
              {pendingReviewCount > 0 ? (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                  {pendingReviewCount} Ready
                </span>
              ) : (
                <CheckSquare className="w-4 h-4 text-zinc-500" />
              )}
            </div>
            <div className="mt-2">
              <h3 className="text-sm font-bold text-white font-mono">
                2. Review &amp; Bulk Approve
              </h3>
              <p className="text-[11px] text-[#8A8175] mt-0.5">
                Audit, Spam Shield, 1-Click Send
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveStepTab("step3_pipeline")}
            className={`p-4 rounded-2xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
              activeStepTab === "step3_pipeline"
                ? "bg-[#1C0D11] border-[#D6334A] shadow-lg shadow-[#D6334A]/10 ring-1 ring-[#D6334A]/30"
                : "bg-[#120709] border-[#2C181B] hover:border-[#D6334A]/30 text-[#8A8175]"
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono uppercase tracking-wider text-emerald-400 font-bold">
                Step 3
              </span>
              <TrendingUp className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="mt-2">
              <h3 className="text-sm font-bold text-white font-mono">
                3. Active Pipeline &amp; Replies
              </h3>
              <p className="text-[11px] text-[#8A8175] mt-0.5">
                Sent, Follow-ups, Meetings Booked
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveStepTab("advanced")}
            className={`p-4 rounded-2xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
              activeStepTab === "advanced"
                ? "bg-[#1C0D11] border-[#D6334A] shadow-lg shadow-[#D6334A]/10 ring-1 ring-[#D6334A]/30"
                : "bg-[#120709] border-[#2C181B] hover:border-[#D6334A]/30 text-[#8A8175]"
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-400 font-bold">
                Data Hub
              </span>
              <Sliders className="w-4 h-4 text-zinc-400" />
            </div>
            <div className="mt-2">
              <h3 className="text-sm font-bold text-white font-mono">
                Advanced Tables &amp; Config
              </h3>
              <p className="text-[11px] text-[#8A8175] mt-0.5">
                Companies ({companies.length}), Contacts ({contacts.length}), Settings
              </p>
            </div>
          </button>
        </div>

        {/* ================= STEP 1: TARGET & LAUNCH SPRINT ================= */}
        {activeStepTab === "step1_target" && (
          <div className="space-y-6">
            <div className="p-6 sm:p-8 rounded-3xl bg-[#120709] border border-[#2C181B] space-y-6 shadow-xl">
              <div>
                <span className="text-xs font-mono uppercase tracking-wider text-[#D6334A] font-bold">
                  High-Yield Prospecting
                </span>
                <h2 className="text-2xl font-bold font-display text-white mt-1">
                  Configure Autonomous Discovery Sprint
                </h2>
                <p className="text-xs font-mono text-[#8A8175] mt-1">
                  Select your target niche preset and choose how many companies to hunt in this batch. The AI agents will audit each website, find decision-makers on LinkedIn, and write hyper-personalized pitches.
                </p>
              </div>

              {/* Niche Presets Grid */}
              <div className="space-y-3">
                <label className="text-xs font-mono text-[#FAF7F2] font-semibold uppercase tracking-wider block">
                  Select Target Niche &amp; Opportunity Angle:
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {[
                    {
                      id: "appsumo_saas",
                      title: "⚡ AppSumo SaaS Tools",
                      subtitle: "Modernization & React/Next.js scaling",
                      desc: "Targets fast-growing software tools and digital products that need senior frontend engineering or mobile apps."
                    },
                    {
                      id: "ecommerce",
                      title: "🛍️ High-Ticket E-Commerce",
                      subtitle: "Speed, Mobile & Headless Architecture",
                      desc: "Targets lifestyle brands and DTC retailers losing sales on slow monolithic platforms."
                    },
                    {
                      id: "real_estate",
                      title: "🏢 Real Estate & B2B Portals",
                      subtitle: "Custom Client Portals & Automations",
                      desc: "Targets premium agencies and firms needing bespoke client portals and automated CRM workflows."
                    },
                    {
                      id: "general",
                      title: "🌐 Global Tech Startups",
                      subtitle: "Staff Augmentation & Dedicated Devs",
                      desc: "Hunts fast-scaling technology startups across US, UK, Canada, and Europe looking to hire senior engineers."
                    }
                  ].map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setTargetPreset(preset.id as ProspectingPreset)}
                      className={`p-4 rounded-2xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
                        targetPreset === preset.id
                          ? "bg-[#1E0D12] border-[#D6334A] ring-1 ring-[#D6334A]/50 text-white"
                          : "bg-[#15090C] border-[#2C181B] hover:border-[#D6334A]/30 text-[#8A8175]"
                      }`}
                    >
                      <div>
                        <h4 className="text-sm font-bold text-white font-mono">{preset.title}</h4>
                        <span className="text-[10px] font-mono text-[#D6334A] block mt-0.5">
                          {preset.subtitle}
                        </span>
                        <p className="text-[11px] text-[#A69B8F] mt-2 leading-relaxed">
                          {preset.desc}
                        </p>
                      </div>
                      <div className="mt-3 pt-2 border-t border-[#2C181B]/40 flex items-center justify-between text-[10px] font-mono">
                        <span className={targetPreset === preset.id ? "text-emerald-400 font-bold" : "text-zinc-500"}>
                          {targetPreset === preset.id ? "✓ Active Preset" : "Click to select"}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Batch Size Selector */}
              <div className="space-y-3 pt-4 border-t border-[#2C181B]">
                <label className="text-xs font-mono text-[#FAF7F2] font-semibold uppercase tracking-wider block">
                  Select Discovery Batch Scale:
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 max-w-xl">
                  {[
                    { count: 5, label: "5 Targets", hint: "Ultra Fast (~4s)" },
                    { count: 10, label: "10 Targets", hint: "Recommended (~8s)" },
                    { count: 25, label: "25 Targets", hint: "Scale (Auto-Chunked)" }
                  ].map((b) => (
                    <button
                      key={b.count}
                      type="button"
                      onClick={() => setBatchLimit(b.count)}
                      className={`p-3 rounded-xl border text-center transition-all cursor-pointer font-mono ${
                        batchLimit === b.count
                          ? "bg-[#1F0C12] border-[#D6334A] text-white font-bold"
                          : "bg-[#15090C] border-[#2C181B] text-[#8A8175] hover:text-white"
                      }`}
                    >
                      <div className="text-base font-bold">{b.label}</div>
                      <span className="text-[10px] text-zinc-400 block mt-0.5">{b.hint}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Launch Action Button */}
              <div className="pt-4 border-t border-[#2C181B] flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="text-xs font-mono text-[#8A8175]">
                  <span>Execution: </span>
                  <strong className="text-white">
                    Hunting {batchLimit} {targetPreset.replace("_", " ").toUpperCase()} companies
                  </strong>
                </div>

                <button
                  type="button"
                  onClick={handleRunSprint}
                  disabled={runningSprint}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-3 px-8 py-4 rounded-2xl bg-[#D6334A] hover:bg-[#e0324b] text-white font-mono text-sm font-bold uppercase tracking-wider shadow-xl shadow-[#D6334A]/30 cursor-pointer disabled:opacity-50 transition-all"
                >
                  {runningSprint ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin" />
                      <span>{sprintStatusText || `Hunting & Pitching ${batchLimit} Companies...`}</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-5 h-5" />
                      <span>Launch AI Prospecting Sprint</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Quick KPI Overview Tiles */}
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3.5">
              <div className="p-4 rounded-2xl bg-[#120709] border border-[#2C181B] space-y-1">
                <span className="text-[11px] font-mono uppercase text-[#8A8175]">Total Evaluated</span>
                <p className="text-2xl font-bold font-mono text-[#FAF7F2]">
                  {telemetry?.summary.total_companies || companies.length}
                </p>
                <span className="text-[10px] font-mono text-zinc-500">Across 7 Target Nations</span>
              </div>

              <div className="p-4 rounded-2xl bg-[#180A0E] border border-rose-500/30 space-y-1">
                <span className="text-[11px] font-mono uppercase text-rose-400">🔥 Hot Leads</span>
                <p className="text-2xl font-bold font-mono text-rose-300">
                  {telemetry?.summary.hot_leads || 0}
                </p>
                <span className="text-[10px] font-mono text-rose-400/80">Score 85–100</span>
              </div>

              <div className="p-4 rounded-2xl bg-[#120709] border border-amber-500/30 space-y-1">
                <span className="text-[11px] font-mono uppercase text-amber-400">High Priority</span>
                <p className="text-2xl font-bold font-mono text-amber-300">
                  {telemetry?.summary.high_priority || 0}
                </p>
                <span className="text-[10px] font-mono text-amber-400/80">Score 70–84</span>
              </div>

              <div className="p-4 rounded-2xl bg-[#120709] border border-[#2C181B] space-y-1">
                <span className="text-[11px] font-mono uppercase text-[#8A8175]">Decision-Makers</span>
                <p className="text-2xl font-bold font-mono text-[#FAF7F2]">
                  {telemetry?.summary.total_contacts || contacts.length}
                </p>
                <span className="text-[10px] font-mono text-emerald-400">Verified Contacts</span>
              </div>

              <div className="p-4 rounded-2xl bg-[#120709] border border-[#2C181B] space-y-1">
                <span className="text-[11px] font-mono uppercase text-[#8A8175]">Opportunities</span>
                <p className="text-2xl font-bold font-mono text-[#FAF7F2]">
                  {telemetry?.summary.total_opportunities || opportunities.length}
                </p>
                <span className="text-[10px] font-mono text-sky-400">Jobs &amp; Dev Contracts</span>
              </div>

              <div className="p-4 rounded-2xl bg-[#180A0E] border border-[#D6334A]/40 space-y-1">
                <span className="text-[11px] font-mono uppercase text-[#D6334A]">Pending Review</span>
                <p className="text-2xl font-bold font-mono text-white">
                  {pendingReviewCount}
                </p>
                <span className="text-[10px] font-mono text-amber-300">Awaiting 1-Click Send</span>
              </div>
            </div>
          </div>
        )}

        {/* ================= STEP 2: REVIEW & APPROVE QUEUE ================= */}
        {activeStepTab === "step2_review" && (
          <div className="space-y-4">
            {/* Header & Bulk Action Bar */}
            <div className="p-5 rounded-2xl bg-[#120709] border border-[#2C181B] flex flex-col gap-4">
              <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                <div className="space-y-1">
                  <h3 className="text-lg font-mono font-bold text-white flex items-center gap-2">
                    <span>Outreach Review &amp; Dispatch Desk</span>
                    {followUpsDueCount > 0 && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30 animate-pulse">
                        {followUpsDueCount} Follow-Ups Due
                      </span>
                    )}
                  </h3>
                  <p className="text-xs text-[#8A8175] font-mono">
                    Personalized cold email &amp; LinkedIn connection drafts. Verified-only bulk dispatch with Hostinger anti-suspension pacing.
                  </p>
                </div>

                {/* Bulk Actions Controls */}
                <div className="flex flex-wrap items-center gap-2">
                  {draftsNeedingSpaciousCount > 0 && (
                    <button
                      type="button"
                      onClick={handleUpgradeDraftsToSpacious}
                      disabled={upgradingDrafts}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1F0C12] border border-[#D6334A]/50 hover:bg-[#D6334A]/20 text-xs font-mono text-[#FAF7F2] cursor-pointer disabled:opacity-50"
                      title="Reformat queued email drafts to Spacious service layout with phone + website and no Nexora ERP"
                    >
                      {upgradingDrafts ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5 text-[#D6334A]" />}
                      <span>Format Drafts Spacious ({draftsNeedingSpaciousCount})</span>
                    </button>
                  )}

                  {draftsWithCalCount > 0 && (
                    <button
                      type="button"
                      onClick={handleStripMeetingLinks}
                      disabled={strippingCal}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/20 border border-amber-500/40 hover:bg-amber-500/30 text-xs font-mono text-amber-200 cursor-pointer disabled:opacity-50"
                    >
                      {strippingCal ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                      <span>Strip Old cal.com Links ({draftsWithCalCount})</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleToggleSelectAll}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1A0C10] border border-[#2C181B] hover:border-zinc-500 text-xs font-mono text-[#D6CEC5] cursor-pointer"
                    title="Selects only verified unsent leads up to safe batch cap"
                  >
                    {selectedSeqKeys.size > 0 ? (
                      <>
                        <CheckSquare className="w-3.5 h-3.5 text-[#D6334A]" />
                        <span>Clear Selection ({selectedSeqKeys.size})</span>
                      </>
                    ) : (
                      <>
                        <Square className="w-3.5 h-3.5" />
                        <span>
                          Select Verified ({eligibleFilteredSequences.length}, max {sendQuota?.maxBulkBatch ?? 5})
                        </span>
                      </>
                    )}
                  </button>

                  {selectedSeqKeys.size > 0 && (
                    <button
                      type="button"
                      onClick={handleBulkSend}
                      disabled={bulkSending}
                      className="inline-flex items-center gap-2 px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-mono text-xs font-bold shadow-lg shadow-emerald-600/30 cursor-pointer disabled:opacity-50 transition-all"
                    >
                      {bulkSending ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>
                            {bulkProgress?.note
                              ? `(${bulkProgress.current}/${bulkProgress.total}) ${bulkProgress.note}`
                              : `Delivering (${bulkProgress?.current || 0}/${bulkProgress?.total || 0})...`}
                          </span>
                        </>
                      ) : (
                        <>
                          <Send className="w-3.5 h-3.5" />
                          <span>Safe Send Selected ({selectedSeqKeys.size})</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>

              {/* Anti-Suspension & Deliverability Quota Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#2C181B]/70 text-[11px] font-mono">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-300 border border-emerald-500/30">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>
                      {sendQuota?.provider === "resend"
                        ? "Resend API Active"
                        : "Hostinger Anti-Suspension Shield ON"}
                    </span>
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-[#180A0E] border border-[#2C181B] text-[#D6CEC5]">
                    Daily Quota:{" "}
                    <strong className={sendQuota && sendQuota.dailyRemaining <= 2 ? "text-amber-300" : "text-white"}>
                      {sendQuota ? `${sendQuota.dailyUsed}/${sendQuota.dailyLimit}` : "0/15"}
                    </strong>
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-[#180A0E] border border-[#2C181B] text-[#D6CEC5]">
                    Hourly:{" "}
                    <strong className={sendQuota && sendQuota.hourlyRemaining <= 1 ? "text-amber-300" : "text-white"}>
                      {sendQuota ? `${sendQuota.hourlyUsed}/${sendQuota.hourlyLimit}` : "0/6"}
                    </strong>
                  </span>
                </div>
                <span className="text-[#8A8175]">
                  Verified-only bulk • Max {sendQuota?.maxBulkBatch ?? 5}/batch • {sendQuota?.minIntervalSeconds ?? 20}s safe spacing • 7d company dedupe
                </span>
              </div>
            </div>

            {/* Sub-Filters Pill Bar + Table/Card View Switcher */}
            <div className="flex flex-wrap items-center justify-between gap-2 bg-[#140A0C] p-1.5 rounded-2xl border border-[#2C181B]">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSequenceFilter("pending_review")}
                  className={`px-3 py-1.5 rounded-xl text-xs font-mono transition-all cursor-pointer ${
                    sequenceFilter === "pending_review"
                      ? "bg-[#D6334A] text-white font-bold"
                      : "text-[#8A8175] hover:text-white"
                  }`}
                >
                  Pending Review ({pendingReviewCount})
                </button>
                <button
                  type="button"
                  onClick={() => setSequenceFilter("followups_due")}
                  className={`px-3 py-1.5 rounded-xl text-xs font-mono transition-all cursor-pointer flex items-center gap-1.5 ${
                    sequenceFilter === "followups_due"
                      ? "bg-amber-500 text-black font-bold"
                      : "text-amber-400/80 hover:text-amber-300"
                  }`}
                >
                  <Bell className="w-3 h-3" />
                  <span>Follow-Ups Due ({followUpsDueCount})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSequenceFilter("active")}
                  className={`px-3 py-1.5 rounded-xl text-xs font-mono transition-all cursor-pointer ${
                    sequenceFilter === "active"
                      ? "bg-[#D6334A] text-white font-bold"
                      : "text-[#8A8175] hover:text-white"
                  }`}
                >
                  Waiting 4 Days ({waitingFollowUpCount})
                </button>
                <button
                  type="button"
                  onClick={() => setSequenceFilter("replied")}
                  className={`px-3 py-1.5 rounded-xl text-xs font-mono transition-all cursor-pointer ${
                    sequenceFilter === "replied"
                      ? "bg-emerald-500 text-black font-bold"
                      : "text-emerald-400/80 hover:text-emerald-300"
                  }`}
                >
                  Replied
                </button>
                <button
                  type="button"
                  onClick={() => setSequenceFilter("all")}
                  className={`px-3 py-1.5 rounded-xl text-xs font-mono transition-all cursor-pointer ${
                    sequenceFilter === "all"
                      ? "bg-[#D6334A] text-white font-bold"
                      : "text-[#8A8175] hover:text-white"
                  }`}
                >
                  All Sequences ({sequenceGroups.length})
                </button>
              </div>

              <div className="flex items-center gap-1 bg-[#0B0506] p-1 rounded-xl border border-[#2C181B]">
                <button
                  type="button"
                  onClick={() => setStep2ViewMode("table")}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-mono transition-all cursor-pointer ${
                    step2ViewMode === "table"
                      ? "bg-[#1F0C12] text-white border border-[#D6334A]/50 font-bold"
                      : "text-[#8A8175] hover:text-white"
                  }`}
                >
                  <Table2 className="w-3.5 h-3.5" />
                  <span>Table</span>
                </button>
                <button
                  type="button"
                  onClick={() => setStep2ViewMode("cards")}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-mono transition-all cursor-pointer ${
                    step2ViewMode === "cards"
                      ? "bg-[#1F0C12] text-white border border-[#D6334A]/50 font-bold"
                      : "text-[#8A8175] hover:text-white"
                  }`}
                >
                  <LayoutList className="w-3.5 h-3.5" />
                  <span>Cards</span>
                </button>
              </div>
            </div>

            {/* Sequence Review Table / Cards List */}
            <div className="space-y-4">
              {filteredSequences.length === 0 ? (
                <div className="p-12 text-center text-xs font-mono text-[#8A8175] bg-[#120709] rounded-2xl border border-[#2C181B] space-y-3">
                  <p className="text-base text-zinc-400">No prospect sequences match this filter.</p>
                  <p className="text-[11px] text-[#635B50]">
                    {sequenceFilter === "pending_review"
                      ? "All caught up! Switch to Step 1 to launch a new batch of 10–25 prospects."
                      : sequenceFilter === "followups_due"
                      ? "Great news! There are no 4-day follow-up bumps due right now."
                      : "Run an AI Prospecting Sprint from Step 1 to discover prospects and generate pitches."}
                  </p>
                  {sequenceFilter === "pending_review" && (
                    <button
                      type="button"
                      onClick={() => setActiveStepTab("step1_target")}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#D6334A] text-white font-mono text-xs font-bold cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Go to Step 1: Launch Batch</span>
                    </button>
                  )}
                </div>
              ) : step2ViewMode === "table" ? (
                <OutreachSequenceTable
                  sequences={paginatedSequences}
                  selectedKeys={selectedSeqKeys}
                  copiedId={copiedId}
                  sendingEmailId={sendingEmailId}
                  onToggleSelect={handleToggleSelectKey}
                  onToggleSelectAll={handleToggleSelectAll}
                  onCopyText={copyText}
                  onLaunchLinkedIn={handleLaunchLinkedIn}
                  onSendWhatsApp={handleSendWhatsApp}
                  onDirectSendEmail={handleDirectSendEmail}
                  onApproveOutreach={handleApproveOutreach}
                  onMarkSentOutreach={handleMarkSentOutreach}
                  onMarkReplied={handleMarkReplied}
                  onOutreachUpdated={(outreachId, updatedSubject, updatedContent, updatedEmail, updatedLinkedInUrl) => {
                    setOutreachList((prev) =>
                      prev.map((item) => {
                        const matchItem = item.id === outreachId;
                        const matchContact =
                          (updatedEmail !== undefined || updatedLinkedInUrl !== undefined) &&
                          item.contact_id &&
                          item.b2b_contacts &&
                          item.id === outreachId;
                        const targetContactId = prev.find((p) => p.id === outreachId)?.contact_id;
                        const sameContact =
                          (updatedEmail !== undefined || updatedLinkedInUrl !== undefined) &&
                          targetContactId &&
                          item.contact_id === targetContactId &&
                          item.b2b_contacts;
                        return {
                          ...item,
                          ...(matchItem ? { subject: updatedSubject, message_content: updatedContent } : {}),
                          ...(matchContact || sameContact
                            ? {
                                b2b_contacts: {
                                  ...item.b2b_contacts,
                                  ...(updatedEmail !== undefined
                                    ? {
                                        email: updatedEmail || undefined,
                                        email_status: updatedEmail ? "verified" : "missing"
                                      }
                                    : {}),
                                  ...(updatedLinkedInUrl !== undefined
                                    ? { linkedin_url: updatedLinkedInUrl || undefined }
                                    : {})
                                }
                              }
                            : {})
                        };
                      })
                    );
                    setBanner({ type: "ok", text: "Changes saved! Ready to send." });
                  }}
                />
              ) : (
                paginatedSequences.map((seq) => (
                  <ProspectSequenceCard
                    key={seq.key}
                    sequence={seq}
                    copiedId={copiedId}
                    sendingEmailId={sendingEmailId}
                    isSelected={selectedSeqKeys.has(seq.key)}
                    onToggleSelect={handleToggleSelectKey}
                    onSendWhatsApp={handleSendWhatsApp}
                    onOutreachUpdated={(outreachId, updatedSubject, updatedContent, updatedEmail, updatedLinkedInUrl) => {
                      setOutreachList((prev) =>
                        prev.map((item) => {
                          const matchItem = item.id === outreachId;
                          const matchContact =
                            (updatedEmail !== undefined || updatedLinkedInUrl !== undefined) &&
                            seq.contactId &&
                            item.contact_id === seq.contactId &&
                            item.b2b_contacts;
                          return {
                            ...item,
                            ...(matchItem ? { subject: updatedSubject, message_content: updatedContent } : {}),
                            ...(matchContact
                              ? {
                                  b2b_contacts: {
                                    ...item.b2b_contacts,
                                    ...(updatedEmail !== undefined
                                      ? {
                                          email: updatedEmail || undefined,
                                          email_status: updatedEmail ? "verified" : "missing"
                                        }
                                      : {}),
                                    ...(updatedLinkedInUrl !== undefined
                                      ? { linkedin_url: updatedLinkedInUrl || undefined }
                                      : {})
                                  }
                                }
                              : {})
                          };
                        })
                      );
                      setBanner({ type: "ok", text: "Changes saved! Ready to send." });
                    }}
                    onCopyText={copyText}
                    onLaunchLinkedIn={handleLaunchLinkedIn}
                    onDirectSendEmail={handleDirectSendEmail}
                    onApproveOutreach={handleApproveOutreach}
                    onMarkSentOutreach={handleMarkSentOutreach}
                    onMarkReplied={handleMarkReplied}
                  />
                ))
              )}

              {/* Pagination Bar */}
              {filteredSequences.length > 0 && (
                <TablePagination
                  currentPage={sequencesPage}
                  totalItems={filteredSequences.length}
                  pageSize={sequencesPageSize}
                  onPageChange={(p) => setSequencesPage(p)}
                  onPageSizeChange={(size) => {
                    setSequencesPageSize(size);
                    setSequencesPage(1);
                  }}
                  itemLabel="prospects"
                />
              )}
            </div>
          </div>
        )}

        {/* ================= STEP 3: ACTIVE PIPELINE & REPLIES ================= */}
        {activeStepTab === "step3_pipeline" && (
          <div className="space-y-4">
            <div className="p-5 rounded-2xl bg-[#120709] border border-[#2C181B] flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
              <div>
                <h3 className="text-lg font-mono font-bold text-white flex items-center gap-2">
                  <span>Active Deal Pipeline &amp; Funnel</span>
                </h3>
                <p className="text-xs text-[#8A8175] font-mono mt-0.5">
                  Track company progression across stages: Discovered $\to$ Contacted $\to$ In Conversation $\to$ Meeting Booked $\to$ Closed Deal.
                </p>
              </div>
            </div>

            <PipelineKanban
              companies={companies}
              onSelectCompany={handleOpenCompanyDrawer}
              onUpdateStatus={handleUpdateCompanyStatus}
            />
          </div>
        )}

        {/* ================= ADVANCED TABLES & CONFIG ================= */}
        {activeStepTab === "advanced" && (
          <div className="space-y-6">
            {/* Sub-Tabs */}
            <div className="flex items-center gap-2 border-b border-[#2C181B] pb-3 text-xs font-mono overflow-x-auto no-scrollbar">
              {[
                { id: "overview", label: "📈 Full Analytics & Digest" },
                { id: "companies", label: `🏢 Companies (${companies.length})` },
                { id: "contacts", label: `👤 Contacts (${contacts.length})` },
                { id: "opportunities", label: `💼 Opportunities (${opportunities.length})` },
                { id: "settings", label: "⚙️ Campaign Settings" }
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setAdvancedSubTab(t.id as any)}
                  className={`px-4 py-2 rounded-xl transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                    advancedSubTab === t.id
                      ? "bg-[#1F0C12] text-white border border-[#D6334A]/50 font-bold"
                      : "bg-[#120709] text-[#8A8175] hover:text-[#FAF7F2] border border-[#2C181B]"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* SUBTAB: OVERVIEW */}
            {advancedSubTab === "overview" && (
              <div className="space-y-6">
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  <div className="lg:col-span-2 p-6 rounded-2xl bg-[#120709] border border-[#2C181B] space-y-5">
                    <div className="flex items-center justify-between pb-3 border-b border-[#2C181B]">
                      <div className="flex items-center gap-2">
                        <Sparkles className="w-4 h-4 text-[#D6334A]" />
                        <h3 className="text-sm font-mono uppercase tracking-wider font-bold text-[#FAF7F2]">
                          Executive Prospecting Briefing ({telemetry?.latest_daily_report?.report_date || "Today"})
                        </h3>
                      </div>
                      <span className="text-xs font-mono text-[#8A8175]">WebziFire Strategic AI</span>
                    </div>

                    <div className="p-4 rounded-xl bg-[#180A0E] border border-[#2C181B] text-sm text-[#D6CEC5] leading-relaxed">
                      {telemetry?.latest_daily_report?.executive_summary ||
                        "Autonomous prospecting sprint is active. Discovering high-growth companies requiring Next.js, React, and Node.js solutions across North America and Europe."}
                    </div>

                    <div className="pt-3 border-t border-[#2C181B] flex items-center justify-between">
                      <span className="text-xs font-mono text-[#8A8175]">
                        Founder Morning Digest delivered directly via Hostinger SMTP
                      </span>
                      <button
                        type="button"
                        onClick={handleSendDailyDigest}
                        disabled={sendingDigest}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1F0C12] border border-[#D6334A]/40 text-xs font-mono text-[#FAF7F2] hover:bg-[#D6334A] transition-colors cursor-pointer disabled:opacity-50"
                      >
                        {sendingDigest ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                        <span>Send Digest Now</span>
                      </button>
                    </div>
                  </div>

                  <div className="p-6 rounded-2xl bg-[#120709] border border-[#2C181B] space-y-4">
                    <h4 className="text-sm font-mono uppercase font-bold text-[#FAF7F2]">Pipeline Funnel</h4>
                    <div className="space-y-2 text-xs font-mono">
                      {telemetry?.pipeline_funnel &&
                        telemetry.pipeline_funnel.map((item) => (
                          <div key={item.stage} className="flex items-center justify-between p-2 rounded-lg bg-[#180A0E] border border-[#2C181B]/40">
                            <span className="text-[#8A8175] capitalize">{item.stage.replace("_", " ")}</span>
                            <span className="font-bold text-white">{item.count}</span>
                          </div>
                        ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* SUBTAB: COMPANIES TABLE */}
            {advancedSubTab === "companies" && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="relative flex-1 min-w-[240px]">
                    <Search className="w-4 h-4 text-[#8A8175] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="Search company, domain, or technology..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      className="w-full pl-9 pr-4 py-2 rounded-xl bg-[#120709] border border-[#2C181B] text-xs font-mono text-[#FAF7F2] placeholder-[#635B50] focus:border-[#D6334A] outline-none"
                    />
                  </div>
                </div>

                <div className="max-h-[65vh] overflow-auto rounded-2xl border border-[#2C181B] bg-[#120709]">
                  <table className="w-full text-left text-xs font-mono text-[#FAF7F2] border-collapse">
                    <thead className="sticky top-0 z-10 bg-[#180A0E]/95 backdrop-blur-md text-[#8A8175] border-b border-[#2C181B]">
                      <tr>
                        <th className="p-4">Company</th>
                        <th className="p-4">Country</th>
                        <th className="p-4">Industry</th>
                        <th className="p-4">Lead Score</th>
                        <th className="p-4">Pipeline Stage</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#2C181B]/60">
                      {paginatedCompanies.map((c) => (
                        <tr
                          key={c.id}
                          onClick={() => handleOpenCompanyDrawer(c)}
                          className="hover:bg-[#180A0E] cursor-pointer transition-colors"
                        >
                          <td className="p-4 font-bold text-white flex items-center gap-2">
                            <span>{c.name}</span>
                            <span className="text-[10px] text-zinc-500 font-normal">({c.domain})</span>
                          </td>
                          <td className="p-4">{c.country}</td>
                          <td className="p-4">{c.industry}</td>
                          <td className="p-4">
                            <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-rose-500/20 text-rose-300">
                              {c.lead_score}/100
                            </span>
                          </td>
                          <td className="p-4 uppercase text-[10px] text-amber-400">
                            {c.pipeline_stage.replace("_", " ")}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <TablePagination
                  currentPage={companiesPage}
                  totalItems={filteredCompanies.length}
                  pageSize={companiesPageSize}
                  onPageChange={(p) => setCompaniesPage(p)}
                  onPageSizeChange={(size) => {
                    setCompaniesPageSize(size);
                    setCompaniesPage(1);
                  }}
                  itemLabel="companies"
                />
              </div>
            )}

            {/* SUBTAB: CONTACTS TABLE */}
            {advancedSubTab === "contacts" && (
              <div className="space-y-4">
                <div className="max-h-[65vh] overflow-auto rounded-2xl border border-[#2C181B] bg-[#120709]">
                  <table className="w-full text-left text-xs font-mono text-[#FAF7F2] border-collapse">
                    <thead className="sticky top-0 z-10 bg-[#180A0E]/95 backdrop-blur-md text-[#8A8175] border-b border-[#2C181B]">
                      <tr>
                        <th className="p-4">Name &amp; Role</th>
                        <th className="p-4">Company</th>
                        <th className="p-4">Email</th>
                        <th className="p-4">LinkedIn</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#2C181B]/60">
                      {paginatedContacts.map((ct) => (
                        <tr key={ct.id} className="hover:bg-[#180A0E]">
                          <td className="p-4">
                            <span className="font-bold text-white">{ct.full_name}</span>
                            <span className="text-[10px] text-[#8A8175] block">{ct.job_title}</span>
                          </td>
                          <td className="p-4">{ct.b2b_companies?.name || "Company"}</td>
                          <td className="p-4">{ct.email || "N/A"}</td>
                          <td className="p-4">
                            {ct.linkedin_url ? (
                              <a
                                href={ct.linkedin_url}
                                target="_blank"
                                rel="noreferrer"
                                className="text-sky-400 hover:text-sky-300 inline-flex items-center gap-1"
                              >
                                <Linkedin className="w-3 h-3" />
                                <span>Profile</span>
                              </a>
                            ) : (
                              "N/A"
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <TablePagination
                  currentPage={contactsPage}
                  totalItems={contacts.length}
                  pageSize={contactsPageSize}
                  onPageChange={(p) => setContactsPage(p)}
                  onPageSizeChange={(size) => {
                    setContactsPageSize(size);
                    setContactsPage(1);
                  }}
                  itemLabel="contacts"
                />
              </div>
            )}

            {/* SUBTAB: OPPORTUNITIES TABLE */}
            {advancedSubTab === "opportunities" && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {paginatedOpportunities.map((opp) => (
                    <div
                      key={opp.id}
                      className="p-5 rounded-2xl bg-[#120709] border border-[#2C181B] space-y-3 flex flex-col justify-between"
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between">
                          <span className="px-2 py-0.5 rounded text-[10px] font-mono uppercase bg-amber-500/20 text-amber-300 border border-amber-500/30">
                            {opp.opportunity_type}
                          </span>
                          <span className="text-xs font-mono font-bold text-[#D6334A]">
                            {opp.match_score}% Match
                          </span>
                        </div>
                        <h4 className="text-base font-medium text-white">{opp.title}</h4>
                        <p className="text-xs font-mono text-[#8A8175]">
                          Target: {opp.b2b_companies?.name || "Company"}
                        </p>
                        <p className="text-xs text-[#D6CEC5] leading-relaxed line-clamp-3">
                          {opp.description}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
                <TablePagination
                  currentPage={opportunitiesPage}
                  totalItems={opportunities.length}
                  pageSize={opportunitiesPageSize}
                  pageSizeOptions={[12, 24, 48]}
                  onPageChange={(p) => setOpportunitiesPage(p)}
                  onPageSizeChange={(size) => {
                    setOpportunitiesPageSize(size);
                    setOpportunitiesPage(1);
                  }}
                  itemLabel="opportunities"
                />
              </div>
            )}

            {/* SUBTAB: SETTINGS */}
            {advancedSubTab === "settings" && (
              <div className="p-6 rounded-2xl bg-[#120709] border border-[#2C181B] max-w-3xl space-y-6">
                <div>
                  <h3 className="text-base font-mono uppercase font-bold text-white">
                    Global Campaign Targeting Configuration
                  </h3>
                  <p className="text-xs text-[#8A8175] font-mono mt-1">
                    Control countries, technologies, and lead qualification thresholds.
                  </p>
                </div>

                <div className="space-y-4">
                  <div>
                    <label className="text-xs font-mono text-[#FAF7F2] font-semibold block mb-1">
                      Target Countries (comma-separated):
                    </label>
                    <input
                      type="text"
                      value={campaignConfig.target_countries}
                      onChange={(e) =>
                        setCampaignConfig({ ...campaignConfig, target_countries: e.target.value })
                      }
                      className="w-full p-3 rounded-xl bg-[#180A0E] border border-[#2C181B] text-xs font-mono text-white focus:border-[#D6334A] outline-none"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-mono text-[#FAF7F2] font-semibold block mb-1">
                      Target Technologies:
                    </label>
                    <input
                      type="text"
                      value={campaignConfig.target_technologies}
                      onChange={(e) =>
                        setCampaignConfig({ ...campaignConfig, target_technologies: e.target.value })
                      }
                      className="w-full p-3 rounded-xl bg-[#180A0E] border border-[#2C181B] text-xs font-mono text-white focus:border-[#D6334A] outline-none"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={handleSaveCampaignConfig}
                    className="px-6 py-2.5 rounded-xl bg-[#D6334A] hover:bg-[#e0324b] text-white font-mono text-xs font-bold uppercase cursor-pointer"
                  >
                    Save Settings
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Company Slide-over Drawer */}
        <CompanyDrawer
          isOpen={isDrawerOpen}
          company={selectedCompany}
          contacts={drawerContacts}
          opportunities={drawerOpportunities}
          outreach={drawerOutreach}
          onClose={() => setIsDrawerOpen(false)}
          onApproveOutreach={handleApproveOutreach}
          onMarkSentOutreach={handleMarkSentOutreach}
          onUpdateCompanyStatus={handleUpdateCompanyStatus}
        />
      </div>
    </div>
  );
}
