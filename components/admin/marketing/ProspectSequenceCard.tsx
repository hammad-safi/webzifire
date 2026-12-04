"use client";

import React, { useState } from "react";
import {
  Mail,
  Linkedin,
  Copy,
  Check,
  Send,
  Clock,
  Bell,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Sparkles,
  ShieldCheck,
  Pencil,
  Save,
  X,
  Lock
} from "lucide-react";
import { OutreachRecord } from "@/lib/marketing/types";
import { auditEmailSpamShield } from "@/lib/marketing/spamShield";

export interface MatchedProofInfo {
  title: string;
  category: string;
  metrics: string;
  slug: string;
}

export interface ProspectSequenceGroup {
  key: string;
  contactName: string;
  contactTitle?: string;
  contactEmail?: string;
  contactEmailStatus?: string;
  linkedinUrl?: string;
  companyName: string;
  companyDomain: string;
  leadScore?: number;
  leadPriority?: string;
  companyId: string;
  contactId?: string;
  industry?: string;
  matchedProof?: MatchedProofInfo;
  linkedinMessage?: OutreachRecord;
  initialEmail?: OutreachRecord;
  followUpEmail?: OutreachRecord;
  hasFollowUpDue: boolean;
  daysUntilFollowUp?: number;
  emailSentCount?: number;
  linkedinSentCount?: number;
  lastSentAt?: string | null;
  newestCreatedAt?: string;
  sequenceStatus: "ready_initial" | "waiting_followup" | "followup_due" | "completed" | "replied";
}

interface ProspectSequenceCardProps {
  sequence: ProspectSequenceGroup;
  copiedId: string | null;
  sendingEmailId: string | null;
  onCopyText: (text: string, id: string) => void;
  onLaunchLinkedIn: (msg: OutreachRecord) => void;
  onDirectSendEmail: (outreachId: string) => Promise<void>;
  onApproveOutreach: (outreachId: string) => Promise<void>;
  onMarkSentOutreach: (outreachId: string) => Promise<void>;
  onMarkReplied: (outreachId: string) => Promise<void>;
  isSelected?: boolean;
  onToggleSelect?: (key: string) => void;
  onSendWhatsApp?: (contactName: string, phone: string | undefined, message: string) => void;
  onOutreachUpdated?: (
    outreachId: string,
    updatedSubject: string | null,
    updatedContent: string,
    updatedEmail?: string | null,
    updatedLinkedInUrl?: string | null
  ) => void;
}

export function ProspectSequenceCard({
  sequence,
  copiedId,
  sendingEmailId,
  onCopyText,
  onLaunchLinkedIn,
  onDirectSendEmail,
  onApproveOutreach,
  onMarkSentOutreach,
  onMarkReplied,
  isSelected,
  onToggleSelect,
  onSendWhatsApp,
  onOutreachUpdated
}: ProspectSequenceCardProps) {
  // Active sub-tab inside the sequence card
  const [activeStep, setActiveStep] = useState<"initial_email" | "follow_up" | "linkedin">(
    sequence.hasFollowUpDue && sequence.followUpEmail ? "follow_up" : "initial_email"
  );

  // Inline editing state
  const [isEditing, setIsEditing] = useState(false);
  const [draftEmail, setDraftEmail] = useState("");
  const [draftLinkedinUrl, setDraftLinkedinUrl] = useState("");
  const [draftSubject, setDraftSubject] = useState("");
  const [draftBody, setDraftBody] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [localEdits, setLocalEdits] = useState<Record<string, { subject: string | null; message_content: string }>>({});
  const [localEmailEdit, setLocalEmailEdit] = useState<{ email: string | null; status: string } | null>(null);
  const [localLinkedinEdit, setLocalLinkedinEdit] = useState<string | null | undefined>(undefined);

  const effectiveEmail = localEmailEdit ? localEmailEdit.email : sequence.contactEmail || null;
  const effectiveEmailStatus = localEmailEdit
    ? localEmailEdit.status
    : sequence.contactEmailStatus || (effectiveEmail ? "unverified" : "missing");
  const effectiveLinkedinUrl =
    localLinkedinEdit !== undefined ? localLinkedinEdit : sequence.linkedinUrl || null;
  const isDirectLinkedinProfile = Boolean(
    effectiveLinkedinUrl &&
      /linkedin\.com\/in\//i.test(effectiveLinkedinUrl) &&
      !/search\/results/i.test(effectiveLinkedinUrl)
  );

  const rawActiveMsg: OutreachRecord | undefined =
    activeStep === "initial_email"
      ? sequence.initialEmail
      : activeStep === "follow_up"
      ? sequence.followUpEmail
      : sequence.linkedinMessage;

  const activeMsg: OutreachRecord | undefined = rawActiveMsg
    ? {
        ...rawActiveMsg,
        subject:
          localEdits[rawActiveMsg.id] !== undefined
            ? localEdits[rawActiveMsg.id].subject
            : rawActiveMsg.subject,
        message_content:
          localEdits[rawActiveMsg.id] !== undefined
            ? localEdits[rawActiveMsg.id].message_content
            : rawActiveMsg.message_content
      }
    : undefined;

  const handleStartEdit = () => {
    if (!activeMsg) return;
    setDraftEmail(effectiveEmail || "");
    setDraftLinkedinUrl(
      effectiveLinkedinUrl && !/search\/results/i.test(effectiveLinkedinUrl)
        ? effectiveLinkedinUrl
        : ""
    );
    setDraftSubject(activeMsg.subject || "");
    setDraftBody(activeMsg.message_content || "");
    setEditError(null);
    setIsEditing(true);
  };

  const handleCancelEdit = () => {
    setIsEditing(false);
    setEditError(null);
  };

  const handleSaveEdit = async () => {
    if (!activeMsg) return;
    if (!draftBody.trim()) {
      setEditError("Message content cannot be empty.");
      return;
    }

    const cleanEmail = draftEmail.trim();
    if (cleanEmail && !/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(cleanEmail)) {
      setEditError("Recipient email format is invalid.");
      return;
    }

    const cleanLinkedin = draftLinkedinUrl.trim();
    if (cleanLinkedin && !/^https?:\/\/(?:[a-z]{2,3}\.)?linkedin\.com\//i.test(cleanLinkedin)) {
      setEditError("LinkedIn URL must start with https://www.linkedin.com/...");
      return;
    }

    setSavingEdit(true);
    setEditError(null);
    try {
      const nextSubject = activeMsg.channel === "email" ? draftSubject.trim() : null;
      const nextBody = draftBody.trim();

      // Update outreach copy & subject
      const res = await fetch("/api/admin/marketing/outreach", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: activeMsg.id,
          subject: nextSubject,
          message_content: nextBody
        })
      });

      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setEditError(json?.error || "Failed to save message changes.");
        return;
      }

      // Also persist updated recipient email and/or LinkedIn URL if changed and contactId exists
      let updatedEmailOut: string | null | undefined = undefined;
      let updatedLinkedinOut: string | null | undefined = undefined;
      const currentSavedLinkedin =
        effectiveLinkedinUrl && !/search\/results/i.test(effectiveLinkedinUrl)
          ? effectiveLinkedinUrl
          : "";
      const emailChanged = cleanEmail !== (effectiveEmail || "");
      const linkedinChanged = cleanLinkedin !== currentSavedLinkedin;

      if (sequence.contactId && (emailChanged || linkedinChanged)) {
        const contactPatch: Record<string, any> = { id: sequence.contactId };
        const nextStatus = cleanEmail ? "verified" : "missing";
        if (emailChanged) {
          contactPatch.email = cleanEmail || null;
          contactPatch.email_status = nextStatus;
        }
        if (linkedinChanged) {
          contactPatch.linkedin_url = cleanLinkedin || null;
        }

        const cRes = await fetch("/api/admin/marketing/contacts", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(contactPatch)
        });
        if (!cRes.ok) {
          const cJson = await cRes.json().catch(() => ({}));
          setEditError(cJson?.error || "Saved text, but failed updating contact details.");
          return;
        }
        if (emailChanged) {
          setLocalEmailEdit({ email: cleanEmail || null, status: nextStatus });
          updatedEmailOut = cleanEmail || null;
        }
        if (linkedinChanged) {
          setLocalLinkedinEdit(cleanLinkedin || null);
          updatedLinkedinOut = cleanLinkedin || null;
        }
      }

      setLocalEdits((prev) => ({
        ...prev,
        [activeMsg.id]: { subject: nextSubject, message_content: nextBody }
      }));
      setIsEditing(false);
      onOutreachUpdated?.(activeMsg.id, nextSubject, nextBody, updatedEmailOut, updatedLinkedinOut);
    } catch (err: any) {
      setEditError(err?.message || "Network error saving changes.");
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <div
      className={`rounded-2xl border transition-all duration-200 overflow-hidden shadow-lg ${
        sequence.hasFollowUpDue
          ? "bg-[#180A0E] border-amber-500/60 shadow-amber-500/10 ring-1 ring-amber-500/30"
          : "bg-[#120709] border-[#2C181B] hover:border-[#D6334A]/40"
      }`}
    >
      {/* Prospect Header Summary */}
      <div className="p-4 sm:p-5 border-b border-[#2C181B] flex flex-col md:flex-row items-start md:items-center justify-between gap-3 bg-[#15080B]/80">
        <div className="flex items-start gap-3">
          {onToggleSelect && (
            <input
              type="checkbox"
              checked={Boolean(isSelected)}
              onChange={() => onToggleSelect(sequence.key)}
              className="w-4 h-4 mt-0.5 rounded border-[#2C181B] bg-[#140A0C] text-[#D6334A] focus:ring-[#D6334A] cursor-pointer"
              title="Select for bulk action"
            />
          )}
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-sm font-mono font-bold text-white flex items-center gap-2">
                <span>{sequence.contactName}</span>
                {sequence.contactTitle && (
                  <span className="text-xs font-normal text-[#B8AEA3]">
                    ({sequence.contactTitle})
                  </span>
                )}
              </h4>
              <span className="text-xs font-mono text-[#D6334A] font-semibold">
                @ {sequence.companyName}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-[#8A8175]">
              {effectiveEmail ? (
                <span className="flex items-center gap-1.5 text-[#FAF7F2]">
                  <Mail className="w-3 h-3 text-zinc-400" />
                  <span>{effectiveEmail}</span>
                  {effectiveEmailStatus === "verified" ? (
                    <span className="px-1.5 py-0.2 rounded text-[9px] uppercase bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                      Verified
                    </span>
                  ) : effectiveEmailStatus === "bounced" ? (
                    <span
                      className="px-1.5 py-0.2 rounded text-[9px] uppercase bg-rose-500/20 text-rose-300 border border-rose-500/40"
                      title="Previously bounced — edit and replace with a valid email before sending"
                    >
                      Bounced
                    </span>
                  ) : (
                    <span
                      className="px-1.5 py-0.2 rounded text-[9px] uppercase bg-amber-500/20 text-amber-300 border border-amber-500/30"
                      title="Unverified email — verify via company website/LinkedIn or edit via Edit Text to avoid bounces"
                    >
                      Unverified
                    </span>
                  )}
                </span>
              ) : (
                <span className="flex items-center gap-1 text-amber-300/90 text-[11px]">
                  <Mail className="w-3 h-3" />
                  <span>No verified email yet — use Edit Text to add or connect via LinkedIn</span>
                </span>
              )}
            {isDirectLinkedinProfile && effectiveLinkedinUrl ? (
              <a
                href={effectiveLinkedinUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1 text-sky-400 hover:text-sky-300 transition-colors"
                title="Direct LinkedIn profile URL"
              >
                <Linkedin className="w-3 h-3" />
                <span>LinkedIn Profile</span>
                <ExternalLink className="w-2.5 h-2.5" />
              </a>
            ) : (sequence.linkedinMessage || sequence.initialEmail || sequence.followUpEmail) ? (
              <button
                type="button"
                onClick={() =>
                  onLaunchLinkedIn(
                    (sequence.linkedinMessage || sequence.initialEmail || sequence.followUpEmail)!
                  )
                }
                className="flex items-center gap-1 text-amber-300/90 hover:text-sky-300 transition-colors cursor-pointer"
                title="Resolve direct LinkedIn /in/ profile or company People directory"
              >
                <Linkedin className="w-3 h-3" />
                <span>
                  {effectiveLinkedinUrl && /linkedin\.com\/company\//i.test(effectiveLinkedinUrl)
                    ? "Company People"
                    : "Find LinkedIn Profile"}
                </span>
                <ExternalLink className="w-2.5 h-2.5" />
              </button>
            ) : null}
            {sequence.companyDomain && (
              <span className="text-[#635B50]">
                domain: {sequence.companyDomain}
              </span>
            )}
          </div>
        </div>
      </div>

        {/* Status Indicators & Lead Score */}
        <div className="flex flex-wrap items-center gap-2">
          {(sequence.emailSentCount ?? 0) > 0 && (
            <span
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-mono font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
              title={
                sequence.lastSentAt
                  ? `Last sent on ${new Date(sequence.lastSentAt).toLocaleString()}`
                  : "Email message has been sent"
              }
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Sent {sequence.emailSentCount}x</span>
            </span>
          )}

          {(sequence.linkedinSentCount ?? 0) > 0 && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-mono bg-sky-500/20 text-sky-300 border border-sky-500/30">
              <Linkedin className="w-3 h-3" />
              <span>LI Sent {sequence.linkedinSentCount}x</span>
            </span>
          )}

          {sequence.hasFollowUpDue ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-mono font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40 animate-pulse">
              <Bell className="w-3.5 h-3.5" />
              <span>Follow-Up Due (4+ Days)</span>
            </span>
          ) : sequence.sequenceStatus === "waiting_followup" && sequence.daysUntilFollowUp ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-mono bg-[#1C0D11] text-amber-400/90 border border-amber-500/20">
              <Clock className="w-3 h-3" />
              Follow-up in {sequence.daysUntilFollowUp} days
            </span>
          ) : sequence.sequenceStatus === "replied" ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-mono bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-bold">
              <CheckCircle2 className="w-3 h-3" />
              Client Replied
            </span>
          ) : (sequence.emailSentCount ?? 0) === 0 ? (
            <span className="px-2.5 py-1 rounded-full text-[11px] font-mono bg-[#1C0D11] text-[#8A8175] border border-[#2C181B]">
              Ready for Review
            </span>
          ) : null}

          {sequence.leadScore !== undefined && (
            <span className="px-2 py-0.5 rounded text-[11px] font-mono font-bold bg-[#1C0D11] text-[#D6334A] border border-[#2C181B]">
              {sequence.leadScore}/100
            </span>
          )}
        </div>
      </div>

      {/* Sequence Step Tabs (Idea 1: All messages for this person grouped in 1 box) */}
      <div className="flex items-center border-b border-[#2C181B] bg-[#120709] px-4 sm:px-5 text-xs font-mono">
        {sequence.initialEmail && (
          <button
            type="button"
            onClick={() => {
              setActiveStep("initial_email");
              setIsEditing(false);
            }}
            className={`py-2.5 px-3.5 border-b-2 font-medium transition-colors flex items-center gap-2 cursor-pointer ${
              activeStep === "initial_email"
                ? "border-[#D6334A] text-white font-bold bg-[#1A0C10]"
                : "border-transparent text-[#8A8175] hover:text-[#FAF7F2]"
            }`}
          >
            <Mail className="w-3 h-3 text-[#D6334A]" />
            <span>Step 1: Cold Email</span>
            <span
              className={`px-1.5 py-0.2 rounded text-[9px] uppercase ${
                sequence.initialEmail.status === "sent"
                  ? "bg-emerald-500/20 text-emerald-300"
                  : "bg-amber-500/20 text-amber-300"
              }`}
            >
              {sequence.initialEmail.status}
            </span>
          </button>
        )}

        {sequence.followUpEmail && (
          <button
            type="button"
            onClick={() => {
              setActiveStep("follow_up");
              setIsEditing(false);
            }}
            className={`py-2.5 px-3.5 border-b-2 font-medium transition-colors flex items-center gap-2 cursor-pointer ${
              activeStep === "follow_up"
                ? "border-[#D6334A] text-white font-bold bg-[#1A0C10]"
                : "border-transparent text-[#8A8175] hover:text-[#FAF7F2]"
            }`}
          >
            <Clock className={`w-3 h-3 ${sequence.hasFollowUpDue ? "text-amber-400 animate-bounce" : "text-zinc-500"}`} />
            <span>Step 2: Follow-Up</span>
            {sequence.hasFollowUpDue ? (
              <span className="px-1.5 py-0.2 rounded text-[9px] uppercase bg-amber-500/30 text-amber-200 font-bold border border-amber-400/40">
                DUE NOW
              </span>
            ) : (
              <span
                className={`px-1.5 py-0.2 rounded text-[9px] uppercase ${
                  sequence.followUpEmail.status === "sent"
                    ? "bg-emerald-500/20 text-emerald-300"
                    : "bg-zinc-800 text-zinc-400"
                }`}
              >
                {sequence.followUpEmail.status}
              </span>
            )}
          </button>
        )}

        {sequence.linkedinMessage && (
          <button
            type="button"
            onClick={() => {
              setActiveStep("linkedin");
              setIsEditing(false);
            }}
            className={`py-2.5 px-3.5 border-b-2 font-medium transition-colors flex items-center gap-2 cursor-pointer ${
              activeStep === "linkedin"
                ? "border-[#D6334A] text-white font-bold bg-[#1A0C10]"
                : "border-transparent text-[#8A8175] hover:text-[#FAF7F2]"
            }`}
          >
            <Linkedin className="w-3 h-3 text-sky-400" />
            <span>LinkedIn Connect</span>
            <span
              className={`px-1.5 py-0.2 rounded text-[9px] uppercase ${
                sequence.linkedinMessage.status === "sent"
                  ? "bg-emerald-500/20 text-emerald-300"
                  : "bg-sky-500/20 text-sky-300"
              }`}
            >
              {sequence.linkedinMessage.status}
            </span>
          </button>
        )}
      </div>

      {/* Step Content Card */}
      <div className="p-4 sm:p-5 space-y-3.5">
        {/* Idea 3: Smart Matched Portfolio Proof Badge */}
        {sequence.matchedProof && (
          <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-[#14080B] border border-[#2C181B] text-xs font-mono">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2 py-0.5 rounded text-[10px] uppercase font-bold bg-[#D6334A]/20 text-[#D6334A] border border-[#D6334A]/30 flex items-center gap-1">
                <Sparkles className="w-3 h-3" />
                <span>Matched Proof</span>
              </span>
              <span className="text-[#FAF7F2] font-semibold">
                {sequence.matchedProof.title}
              </span>
              <span className="text-[#8A8175] text-[11px] hidden md:inline">
                ({sequence.matchedProof.metrics})
              </span>
            </div>
            <a
              href={`/work/${sequence.matchedProof.slug}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[11px] text-[#D6334A] hover:underline"
            >
              <span>View Case Study</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        )}

        {activeMsg ? (
          <>
            {/* Subject & Recipient Email (for email) */}
            {activeMsg.channel === "email" && (
              isEditing ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[10px] font-mono uppercase text-[#8A8175] block">
                      Recipient Email (To):
                    </label>
                    <input
                      type="email"
                      value={draftEmail}
                      onChange={(e) => setDraftEmail(e.target.value)}
                      placeholder="founder@company.com"
                      className="w-full p-2.5 rounded-xl bg-[#180A0E] border border-[#D6334A]/60 text-xs font-mono text-white focus:outline-none focus:border-[#D6334A]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-mono uppercase text-[#8A8175] block">
                      Email Subject Line:
                    </label>
                    <input
                      type="text"
                      value={draftSubject}
                      onChange={(e) => setDraftSubject(e.target.value)}
                      placeholder="Enter email subject..."
                      className="w-full p-2.5 rounded-xl bg-[#180A0E] border border-[#D6334A]/60 text-xs font-mono text-white focus:outline-none focus:border-[#D6334A]"
                    />
                  </div>
                </div>
              ) : (
                activeMsg.subject && (
                  <div className="text-xs font-mono text-[#FAF7F2] bg-[#180A0E] p-2.5 rounded-xl border border-[#2C181B] flex items-center justify-between gap-2">
                    <div>
                      <strong className="text-[#8A8175]">Subject:</strong> {activeMsg.subject}
                    </div>
                  </div>
                )
              )
            )}

            {/* Idea 5: Email Spam & Bounce Shield deliverability score (updates live while editing) */}
            {activeMsg.channel === "email" && (() => {
              const liveEmail = isEditing ? draftEmail : effectiveEmail;
              const liveSubject = isEditing ? draftSubject : activeMsg.subject;
              const liveBody = isEditing ? draftBody : activeMsg.message_content;
              const shield = auditEmailSpamShield(liveEmail, liveSubject, liveBody);
              return (
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-[#14080B] border border-[#2C181B] text-[11px] font-mono">
                  <div className="flex items-center gap-1.5">
                    <ShieldCheck className={`w-3.5 h-3.5 ${shield.isSafeToSend ? "text-emerald-400" : "text-amber-400"}`} />
                    <span className="text-white font-semibold">
                      Spam Shield: {shield.score}/100
                    </span>
                    <span className="text-[#8A8175] hidden sm:inline">
                      {shield.isSafeToSend
                        ? "— Clean deliverability, zero spam trigger words"
                        : `— Warning: ${shield.issues[0] || "Review copy"}`}
                    </span>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                      shield.isSafeToSend
                        ? "bg-emerald-500/10 text-emerald-300 border border-emerald-500/20"
                        : "bg-amber-500/10 text-amber-300 border border-amber-500/20"
                    }`}
                  >
                    {shield.rating === "clean" ? "Primary Inbox Ready" : shield.rating}
                  </span>
                </div>
              );
            })()}

            {/* Message Body (Editable or Preview) */}
            {isEditing ? (
              <div className="space-y-3">
                <div className="space-y-1">
                  <label className="text-[10px] font-mono uppercase text-[#8A8175] block">
                    Direct LinkedIn Profile URL (https://www.linkedin.com/in/...):
                  </label>
                  <input
                    type="url"
                    value={draftLinkedinUrl}
                    onChange={(e) => setDraftLinkedinUrl(e.target.value)}
                    placeholder="https://www.linkedin.com/in/founder-name"
                    className="w-full p-2.5 rounded-xl bg-[#180A0E] border border-[#2C181B] focus:border-[#D6334A] text-xs font-mono text-white focus:outline-none"
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-mono uppercase text-[#8A8175] block">
                    Message Content (Editable):
                  </label>
                <textarea
                  rows={8}
                  value={draftBody}
                  onChange={(e) => setDraftBody(e.target.value)}
                  className="w-full p-4 rounded-xl bg-[#180A0E] border border-[#D6334A]/60 text-xs text-[#FAF7F2] leading-relaxed font-sans focus:outline-none focus:border-[#D6334A] resize-y"
                />
                {editError && (
                  <p className="text-xs font-mono text-rose-400">{editError}</p>
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleSaveEdit}
                    disabled={savingEdit}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#D6334A] hover:bg-[#e0324b] text-white font-mono text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    {savingEdit ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                    <span>{savingEdit ? "Saving..." : "Save Changes"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCancelEdit}
                    disabled={savingEdit}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1C0D11] border border-[#2C181B] text-[#B8AEA3] hover:text-white font-mono text-xs cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Cancel</span>
                  </button>
                </div>
                </div>
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-[#180A0E] border border-[#2C181B] text-xs text-[#FAF7F2] whitespace-pre-wrap leading-relaxed font-sans">
                {activeMsg.message_content}
              </div>
            )}

            {/* Sequence Status Hint */}
            <div className="text-[11px] font-mono text-[#8A8175] flex items-center justify-between">
              {activeStep === "initial_email" ? (
                <span>
                  💡 <strong>Recommendation:</strong> Edit or send this email when ready. Once sent, the 4-day follow-up timer starts automatically.
                </span>
              ) : activeStep === "follow_up" ? (
                <span>
                  💡 <strong>Follow-up Strategy:</strong> {sequence.hasFollowUpDue ? "Over 4 days have passed without a reply. Send this bump now!" : "Scheduled for 4 days after Step 1 is delivered."}
                </span>
              ) : (
                <span>
                  💡 <strong>LinkedIn Strategy:</strong> Short connection invite (under 300 chars). Safe to send on Day 1 alongside Email #1.
                </span>
              )}

              {activeMsg.sent_at && (
                <span className="text-zinc-500">
                  Sent: {new Date(activeMsg.sent_at).toLocaleDateString()}
                </span>
              )}
            </div>

            {/* Actions Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#2C181B]/60">
              <div className="flex flex-wrap items-center gap-2">
                {!isEditing && activeMsg.status !== "sent" && (
                  <button
                    type="button"
                    onClick={handleStartEdit}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1C0D11] border border-[#D6334A]/40 hover:border-[#D6334A] text-xs font-mono text-[#FAF7F2] hover:text-white transition-colors cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5 text-[#D6334A]" />
                    <span>Edit Text</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onCopyText(activeMsg.message_content, activeMsg.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1C0D11] border border-[#2C181B] hover:border-[#D6334A]/50 text-xs font-mono text-[#B8AEA3] hover:text-white transition-colors cursor-pointer"
                >
                  {copiedId === activeMsg.id ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Text</span>
                    </>
                  )}
                </button>

                {/* Option A: Direct Send Email via SMTP (Locked after 1x send; Step 2 locked until Day 4) */}
                {activeMsg.channel === "email" &&
                  (activeMsg.status === "sent" || activeMsg.status === "replied" ? (
                    <button
                      type="button"
                      disabled
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-950/50 border border-emerald-500/30 text-emerald-300 font-mono text-xs font-semibold opacity-80 cursor-not-allowed"
                      title="This message was already sent — re-sending is disabled"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>Sent (Locked)</span>
                    </button>
                  ) : (
                    (() => {
                      const followUpLockedNotSent =
                        activeStep === "follow_up" && sequence.initialEmail?.status !== "sent";
                      const followUpLockedCooldown =
                        activeStep === "follow_up" &&
                        sequence.initialEmail?.status === "sent" &&
                        !sequence.hasFollowUpDue;

                      return (
                        <button
                          type="button"
                          onClick={() => onDirectSendEmail(activeMsg.id)}
                          disabled={
                            sendingEmailId === activeMsg.id ||
                            !effectiveEmail ||
                            effectiveEmailStatus === "bounced" ||
                            followUpLockedNotSent ||
                            followUpLockedCooldown
                          }
                          title={
                            !effectiveEmail
                              ? "Add a recipient email via Edit Text first"
                              : effectiveEmailStatus === "bounced"
                              ? "Email previously bounced — edit to replace before sending"
                              : followUpLockedNotSent
                              ? "Send Step 1 Cold Email first"
                              : followUpLockedCooldown
                              ? `Manual Follow-Up unlocks in ${sequence.daysUntilFollowUp || 4} days`
                              : "Send via safe guarded SMTP"
                          }
                          className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-mono text-xs font-bold transition-all shadow-md shadow-emerald-600/20 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          {sendingEmailId === activeMsg.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : followUpLockedNotSent || followUpLockedCooldown ? (
                            <Lock className="w-3.5 h-3.5" />
                          ) : (
                            <Send className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {sendingEmailId === activeMsg.id
                              ? "Sending..."
                              : !effectiveEmail
                              ? "Add Email to Send"
                              : followUpLockedNotSent
                              ? "Send Step 1 First"
                              : followUpLockedCooldown
                              ? `Follow-Up Locked (${sequence.daysUntilFollowUp || 4}d)`
                              : activeStep === "follow_up"
                              ? "Send Follow-Up via SMTP"
                              : "Send via SMTP (1-Click)"}
                          </span>
                        </button>
                      );
                    })()
                  ))}

                {/* Option A: Launch on LinkedIn */}
                {activeMsg.channel === "linkedin" && (
                  <button
                    type="button"
                    onClick={() => onLaunchLinkedIn(activeMsg)}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-mono text-xs font-bold transition-all shadow-md shadow-sky-600/20 cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Launch on LinkedIn</span>
                  </button>
                )}

                {/* Option B: Send via WhatsApp */}
                {onSendWhatsApp && (
                  <button
                    type="button"
                    onClick={() => onSendWhatsApp(sequence.contactName, (sequence as any).contactPhone, activeMsg.message_content)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700/80 hover:bg-emerald-600 text-white font-mono text-xs font-semibold transition-all shadow-md shadow-emerald-700/20 cursor-pointer"
                    title="Open message in WhatsApp Web"
                  >
                    <span>💬 WhatsApp</span>
                  </button>
                )}
              </div>

              {/* Status Toggles: Mark Sent / Mark Replied */}
              <div className="flex items-center gap-2">
                {activeMsg.status !== "sent" && activeMsg.status !== "replied" && (
                  <button
                    type="button"
                    onClick={() => onMarkSentOutreach(activeMsg.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1C0D11] hover:bg-[#2C181B] text-[#B8AEA3] hover:text-white border border-[#2C181B] text-xs font-mono transition-all cursor-pointer"
                  >
                    <Send className="w-3 h-3" />
                    <span>Mark as Sent</span>
                  </button>
                )}

                {activeMsg.status === "sent" && (
                  <button
                    type="button"
                    onClick={() => onMarkReplied(activeMsg.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 text-xs font-mono font-medium transition-all cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Client Replied!</span>
                  </button>
                )}
              </div>
            </div>
          </>
        ) : (
          <div className="p-6 text-center text-xs font-mono text-[#8A8175]">
            No message draft available for this step.
          </div>
        )}
      </div>
    </div>
  );
}
