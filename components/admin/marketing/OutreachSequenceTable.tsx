"use client";

import React, { useState } from "react";
import {
  Mail,
  Linkedin,
  Send,
  ExternalLink,
  Loader2,
  ShieldCheck,
  Pencil,
  CheckCircle2,
  Clock,
  Bell,
  X,
  MessageCircle,
  Lock
} from "lucide-react";
import { OutreachRecord } from "@/lib/marketing/types";
import { auditEmailSpamShield } from "@/lib/marketing/spamShield";
import { ProspectSequenceCard, ProspectSequenceGroup } from "./ProspectSequenceCard";

interface OutreachSequenceTableProps {
  sequences: ProspectSequenceGroup[];
  selectedKeys: Set<string>;
  copiedId: string | null;
  sendingEmailId: string | null;
  onToggleSelect: (key: string) => void;
  onToggleSelectAll: () => void;
  onCopyText: (text: string, id: string) => void;
  onLaunchLinkedIn: (msg: OutreachRecord) => void;
  onSendWhatsApp: (contactName: string, phone: string | undefined, message: string) => void;
  onDirectSendEmail: (outreachId: string) => Promise<void>;
  onApproveOutreach: (outreachId: string) => Promise<void>;
  onMarkSentOutreach: (outreachId: string) => Promise<void>;
  onMarkReplied: (outreachId: string) => Promise<void>;
  onOutreachUpdated: (
    outreachId: string,
    updatedSubject: string | null,
    updatedContent: string,
    updatedEmail?: string | null,
    updatedLinkedInUrl?: string | null
  ) => void;
}

export function OutreachSequenceTable({
  sequences,
  selectedKeys,
  copiedId,
  sendingEmailId,
  onToggleSelect,
  onToggleSelectAll,
  onCopyText,
  onLaunchLinkedIn,
  onSendWhatsApp,
  onDirectSendEmail,
  onApproveOutreach,
  onMarkSentOutreach,
  onMarkReplied,
  onOutreachUpdated
}: OutreachSequenceTableProps) {
  const [inspectKey, setInspectKey] = useState<string | null>(null);

  const inspectedSequence = inspectKey
    ? sequences.find((s) => s.key === inspectKey) || null
    : null;

  const allSelected = sequences.length > 0 && sequences.every((s) => selectedKeys.has(s.key));

  return (
    <>
      <div className="max-h-[65vh] overflow-auto rounded-2xl border border-[#2C181B] bg-[#120709] shadow-xl">
        <table className="w-full text-left border-collapse">
          <thead className="sticky top-0 z-10 bg-[#180A0E]/95 backdrop-blur-md border-b border-[#2C181B] text-[11px] font-mono uppercase tracking-wider text-[#8A8175]">
            <tr>
              <th className="p-3.5 w-10 text-center">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={onToggleSelectAll}
                  className="w-4 h-4 rounded border-[#2C181B] bg-[#140A0C] text-[#D6334A] focus:ring-[#D6334A] cursor-pointer"
                  title="Select all visible rows"
                />
              </th>
              <th className="p-3.5">Company &amp; Contact</th>
              <th className="p-3.5">Email &amp; LinkedIn</th>
              <th className="p-3.5">Email Pitch &amp; Spam Shield</th>
              <th className="p-3.5">Status</th>
              <th className="p-3.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#2C181B]/60 text-xs">
            {sequences.map((seq) => {
              const emailSentCount = seq.emailSentCount ?? (seq.initialEmail?.status === "sent" ? 1 : 0);
              const linkedinSentCount = seq.linkedinSentCount ?? 0;

              const targetEmailMsg =
                seq.hasFollowUpDue && seq.followUpEmail
                  ? seq.followUpEmail
                  : emailSentCount >= 2 && seq.followUpEmail
                  ? seq.followUpEmail
                  : seq.initialEmail;

              const shield = targetEmailMsg
                ? auditEmailSpamShield(
                    seq.contactEmail,
                    targetEmailMsg.subject,
                    targetEmailMsg.message_content
                  )
                : null;

              const isBounced = seq.contactEmailStatus === "bounced";
              const awaitingCooldown =
                seq.initialEmail?.status === "sent" && !seq.hasFollowUpDue;
              const canSendEmail =
                Boolean(seq.contactEmail) &&
                !isBounced &&
                !awaitingCooldown &&
                Boolean(targetEmailMsg) &&
                targetEmailMsg?.status !== "sent" &&
                targetEmailMsg?.status !== "replied";

              const isSendingThis = Boolean(
                targetEmailMsg && sendingEmailId === targetEmailMsg.id
              );

              return (
                <tr
                  key={seq.key}
                  className={`transition-colors ${
                    seq.hasFollowUpDue
                      ? "bg-amber-950/15 hover:bg-amber-950/25"
                      : "hover:bg-[#180A0E]/80"
                  }`}
                >
                  {/* Select Checkbox */}
                  <td className="p-3.5 text-center align-top pt-4">
                    <input
                      type="checkbox"
                      checked={selectedKeys.has(seq.key)}
                      onChange={() => onToggleSelect(seq.key)}
                      className="w-4 h-4 rounded border-[#2C181B] bg-[#140A0C] text-[#D6334A] focus:ring-[#D6334A] cursor-pointer"
                    />
                  </td>

                  {/* Company & Contact */}
                  <td className="p-3.5 align-top min-w-[200px]">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-white font-mono text-sm">
                        {seq.companyName}
                      </span>
                      {seq.leadScore !== undefined && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-[#1C0D11] text-[#D6334A] border border-[#2C181B]">
                          {seq.leadScore}/100
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] font-mono text-[#B8AEA3] mt-0.5 truncate max-w-[240px]">
                      {seq.contactName}
                      {seq.contactTitle ? ` • ${seq.contactTitle}` : ""}
                    </div>
                    {seq.companyDomain && (
                      <a
                        href={`https://${seq.companyDomain}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[10px] font-mono text-[#8A8175] hover:text-[#D6334A] mt-0.5"
                      >
                        <span>{seq.companyDomain}</span>
                        <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    )}
                  </td>

                  {/* Email & LinkedIn */}
                  <td className="p-3.5 align-top min-w-[210px]">
                    <div className="space-y-1.5 font-mono">
                      {seq.contactEmail ? (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[#FAF7F2] text-[11px] break-all">
                            {seq.contactEmail}
                          </span>
                          {seq.contactEmailStatus === "verified" ? (
                            <span className="px-1.5 py-0.2 rounded text-[9px] uppercase bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                              Verified
                            </span>
                          ) : seq.contactEmailStatus === "bounced" ? (
                            <span
                              className="px-1.5 py-0.2 rounded text-[9px] uppercase bg-rose-500/20 text-rose-300 border border-rose-500/40"
                              title="Hard bounce detected — click Edit to replace email before sending"
                            >
                              Bounced
                            </span>
                          ) : (
                            <span
                              className="px-1.5 py-0.2 rounded text-[9px] uppercase bg-amber-500/20 text-amber-300 border border-amber-500/30"
                              title="Click Edit to replace unverified email before sending"
                            >
                              Unverified
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-[11px] text-amber-300/90 block">
                          No email (click Edit to add)
                        </span>
                      )}

                      {seq.linkedinUrl &&
                      /linkedin\.com\/in\//i.test(seq.linkedinUrl) &&
                      !/search\/results/i.test(seq.linkedinUrl) ? (
                        <a
                          href={seq.linkedinUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] text-sky-400 hover:text-sky-300"
                          title="Direct LinkedIn personal profile"
                        >
                          <Linkedin className="w-3 h-3" />
                          <span>LinkedIn Profile</span>
                        </a>
                      ) : (seq.linkedinMessage || targetEmailMsg) ? (
                        <button
                          type="button"
                          onClick={() =>
                            onLaunchLinkedIn((seq.linkedinMessage || targetEmailMsg)!)
                          }
                          className="inline-flex items-center gap-1 text-[11px] text-amber-300/90 hover:text-sky-300 cursor-pointer"
                          title="Resolve direct LinkedIn /in/ profile or company People directory"
                        >
                          <Linkedin className="w-3 h-3" />
                          <span>
                            {seq.linkedinUrl && /linkedin\.com\/company\//i.test(seq.linkedinUrl)
                              ? "Company People"
                              : "Find Profile"}
                          </span>
                        </button>
                      ) : null}
                    </div>
                  </td>

                  {/* Pitch Subject & Spam Shield */}
                  <td className="p-3.5 align-top min-w-[240px] max-w-[320px]">
                    {targetEmailMsg ? (
                      <div className="space-y-1">
                        <div className="font-mono text-[11px] font-semibold text-white truncate">
                          {targetEmailMsg.subject || "(No subject)"}
                        </div>
                        <p className="text-[11px] text-[#8A8175] line-clamp-2 leading-snug">
                          {targetEmailMsg.message_content}
                        </p>
                        {shield && (
                          <div className="inline-flex items-center gap-1.5 pt-0.5 text-[10px] font-mono">
                            <ShieldCheck
                              className={`w-3 h-3 ${
                                shield.isSafeToSend ? "text-emerald-400" : "text-amber-400"
                              }`}
                            />
                            <span
                              className={
                                shield.isSafeToSend ? "text-emerald-300" : "text-amber-300"
                              }
                            >
                              Spam Shield {shield.score}/100
                            </span>
                          </div>
                        )}
                      </div>
                    ) : (
                      <span className="text-[11px] font-mono text-[#635B50]">
                        LinkedIn draft only
                      </span>
                    )}
                  </td>

                  {/* Sequence Status */}
                  <td className="p-3.5 align-top whitespace-nowrap">
                    <div className="flex flex-col items-start gap-1">
                      {emailSentCount > 0 && (
                        <span
                          className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                          title={
                            seq.lastSentAt
                              ? `Sent ${emailSentCount} time(s) — Last sent ${new Date(seq.lastSentAt).toLocaleString()}`
                              : `Sent ${emailSentCount} time(s)`
                          }
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Sent {emailSentCount}x</span>
                        </span>
                      )}

                      {linkedinSentCount > 0 && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-mono bg-sky-500/20 text-sky-300 border border-sky-500/30">
                          <Linkedin className="w-2.5 h-2.5" />
                          <span>LI Sent {linkedinSentCount}x</span>
                        </span>
                      )}

                      {seq.sequenceStatus === "replied" ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                          <CheckCircle2 className="w-3 h-3" />
                          Replied
                        </span>
                      ) : seq.hasFollowUpDue ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40 animate-pulse">
                          <Bell className="w-3 h-3" />
                          Follow-Up Due
                        </span>
                      ) : seq.sequenceStatus === "waiting_followup" ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono bg-[#1C0D11] text-amber-300 border border-amber-500/20">
                          <Clock className="w-2.5 h-2.5" />
                          Follow-up {seq.daysUntilFollowUp}d wait
                        </span>
                      ) : emailSentCount === 0 ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-mono bg-[#1C0D11] text-[#D6CEC5] border border-[#2C181B]">
                          Draft Ready
                        </span>
                      ) : null}

                      {seq.lastSentAt && emailSentCount > 0 && (
                        <span className="text-[9px] font-mono text-[#8A8175]">
                          {new Date(seq.lastSentAt).toLocaleDateString()}
                        </span>
                      )}
                    </div>
                  </td>

                  {/* Quick Actions */}
                  <td className="p-3.5 align-top text-right whitespace-nowrap">
                    <div className="inline-flex items-center justify-end gap-1.5 flex-wrap">
                      <button
                        type="button"
                        onClick={() => setInspectKey(seq.key)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#1C0D11] border border-[#D6334A]/40 hover:border-[#D6334A] text-[11px] font-mono text-[#FAF7F2] cursor-pointer"
                        title="Preview and edit email, subject, or recipient"
                      >
                        <Pencil className="w-3 h-3 text-[#D6334A]" />
                        <span>Edit</span>
                      </button>

                      {targetEmailMsg &&
                      targetEmailMsg.status !== "sent" &&
                      targetEmailMsg.status !== "replied" &&
                      !awaitingCooldown ? (
                        <button
                          type="button"
                          onClick={() => onDirectSendEmail(targetEmailMsg.id)}
                          disabled={isSendingThis || !canSendEmail}
                          title={
                            !seq.contactEmail
                              ? "Click Edit to add recipient email first"
                              : isBounced
                              ? "Email previously bounced — click Edit to replace it"
                              : seq.hasFollowUpDue
                              ? "Send Follow-Up via safe guarded SMTP"
                              : "Send Cold Email via safe guarded SMTP"
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-mono font-bold cursor-pointer disabled:opacity-45"
                        >
                          {isSendingThis ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Send className="w-3 h-3" />
                          )}
                          <span>
                            {isSendingThis ? "..." : seq.hasFollowUpDue ? "Send Follow-Up" : "Send"}
                          </span>
                        </button>
                      ) : awaitingCooldown ? (
                        <span
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#180A0E] border border-[#2C181B] text-[10px] font-mono text-[#8A8175]"
                          title="Step 1 sent — re-sending disabled; manual Follow-Up unlocks after 4 days"
                        >
                          <Lock className="w-3 h-3 text-emerald-400" />
                          <span>Locked ({seq.daysUntilFollowUp || 4}d)</span>
                        </span>
                      ) : emailSentCount >= 2 ? (
                        <span
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-950/40 border border-emerald-500/30 text-[10px] font-mono text-emerald-300"
                          title="All outreach emails sent — re-sending disabled"
                        >
                          <Lock className="w-3 h-3" />
                          <span>Sent 2x</span>
                        </span>
                      ) : null}

                      {seq.linkedinMessage && (
                        <button
                          type="button"
                          onClick={() => onLaunchLinkedIn(seq.linkedinMessage!)}
                          className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-sky-600/80 hover:bg-sky-500 text-white text-[11px] font-mono cursor-pointer"
                          title="Copy LinkedIn note & open profile"
                        >
                          <Linkedin className="w-3 h-3" />
                        </button>
                      )}

                      {targetEmailMsg && (
                        <button
                          type="button"
                          onClick={() =>
                            onSendWhatsApp(
                              seq.contactName,
                              undefined,
                              targetEmailMsg.message_content
                            )
                          }
                          className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-emerald-800/70 hover:bg-emerald-700 text-white text-[11px] font-mono cursor-pointer"
                          title="Send message via WhatsApp Web"
                        >
                          <MessageCircle className="w-3 h-3" />
                        </button>
                      )}

                      {targetEmailMsg?.status === "sent" && (
                        <button
                          type="button"
                          onClick={() => onMarkReplied(targetEmailMsg.id)}
                          className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 text-[11px] font-mono cursor-pointer"
                          title="Mark client as Replied"
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Replied</span>
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Edit & Preview Modal (Reuses full ProspectSequenceCard cleanly) */}
      {inspectedSequence && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => setInspectKey(null)}
        >
          <div
            className="w-full max-w-3xl my-8 relative"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-2 px-1">
              <span className="text-xs font-mono uppercase tracking-wider text-[#D6334A] font-bold">
                Preview &amp; Edit Sequence — {inspectedSequence.companyName}
              </span>
              <button
                type="button"
                onClick={() => setInspectKey(null)}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-[#1C0D11] border border-[#2C181B] text-xs font-mono text-[#FAF7F2] hover:border-[#D6334A] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Close</span>
              </button>
            </div>

            <ProspectSequenceCard
              sequence={inspectedSequence}
              copiedId={copiedId}
              sendingEmailId={sendingEmailId}
              isSelected={selectedKeys.has(inspectedSequence.key)}
              onToggleSelect={onToggleSelect}
              onSendWhatsApp={onSendWhatsApp}
              onOutreachUpdated={onOutreachUpdated}
              onCopyText={onCopyText}
              onLaunchLinkedIn={onLaunchLinkedIn}
              onDirectSendEmail={onDirectSendEmail}
              onApproveOutreach={onApproveOutreach}
              onMarkSentOutreach={onMarkSentOutreach}
              onMarkReplied={onMarkReplied}
            />
          </div>
        </div>
      )}
    </>
  );
}
