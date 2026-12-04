import { callGeminiStructuredJson } from "@/lib/automation/geminiClient";
import { B2BCampaign, B2BOpportunity, LeadPriority, OpportunityType, OutreachChannel, OutreachMessageType, ScoreRationale } from "@/lib/marketing/types";
import { calculateLeadPriority } from "@/lib/marketing/verifier";
import { matchPortfolioProof } from "@/lib/marketing/portfolioMatcher";
import {
  extractSiteContactInfo,
  isDirectLinkedInCompanyUrl,
  isDirectLinkedInProfileUrl,
  SiteContactInfo,
} from "@/lib/marketing/emailDiscovery";
import {
  buildSpaciousColdEmail,
  buildSpaciousFollowUpEmail,
  getNicheServiceCopy,
  normalizeToSpaciousEmailBody,
  WEBZIFIRE_SIGNATURE_TEXT,
} from "@/lib/marketing/emailFormatter";
import { DiscoveredCompanyCandidate } from "./companyFinder";
import { CompanyResearchResult } from "./researchAgent";
import { QualificationResult } from "./qualificationAgent";
import { DecisionMakerCandidate } from "./decisionMakerAgent";

export interface UnifiedProspectBundle {
  research: CompanyResearchResult;
  qualification: QualificationResult;
  decision_makers: DecisionMakerCandidate[];
  opportunities: Array<{
    opportunity_type: OpportunityType;
    title: string;
    description: string;
    source_url?: string;
    required_skills: string[];
    match_score: number;
    match_rationale?: string;
    compensation?: string;
  }>;
  outreach_messages: Array<{
    channel: OutreachChannel;
    message_type: OutreachMessageType;
    subject?: string | null;
    message_content: string;
    notes?: string;
  }>;
}

interface RawUnifiedGeminiResponse {
  description?: string;
  products?: string[];
  services?: string[];
  tech_stack?: string[];
  linkedin_url?: string;
  official_email?: string;
  phone?: string;
  growth_signals?: string[];
  potential_needs?: string[];
  business_model?: string;
  team_size_estimate?: string;
  lead_score?: number;
  confidence_score?: number;
  score_rationale?: ScoreRationale;
  contacts?: DecisionMakerCandidate[];
  opportunities?: Array<{
    opportunity_type?: OpportunityType;
    title?: string;
    description?: string;
    required_skills?: string[];
    match_score?: number;
    match_rationale?: string;
  }>;
  outreach?: {
    linkedin_note?: string;
    cold_email_subject?: string;
    cold_email_body?: string;
    follow_up_subject?: string;
    follow_up_body?: string;
  };
}

function buildDeterministicBundle(
  candidate: DiscoveredCompanyCandidate,
  siteInfo: SiteContactInfo = { emails: [], personLinkedInUrls: [] }
): UnifiedProspectBundle {
  const matchedProof = matchPortfolioProof(candidate.industry, candidate.discovery_reason, ["React", "Next.js", "TypeScript"]);
  const domain = candidate.domain;
  const realSiteEmail = siteInfo.emails[0] || undefined;
  const realPersonLinkedIn = siteInfo.personLinkedInUrls[0] || undefined;
  const realCompanyLinkedIn = siteInfo.companyLinkedInUrl || undefined;
  const score = 78;
  const priority: LeadPriority = calculateLeadPriority(score);

  const coldBody = buildSpaciousColdEmail({
    companyName: candidate.name,
    industry: candidate.industry,
    contextText: candidate.discovery_reason,
  });

  const followUpBody = buildSpaciousFollowUpEmail({
    companyName: candidate.name,
    industry: candidate.industry,
    contextText: candidate.discovery_reason,
  });

  return {
    research: {
      description: `${candidate.name} is an active ${candidate.industry} company based in ${candidate.country}. ${candidate.discovery_reason}.`,
      products: [candidate.name],
      services: [candidate.industry],
      tech_stack: ["React", "Next.js", "TypeScript", "Node.js", "PostgreSQL"],
      linkedin_url: realCompanyLinkedIn || undefined,
      official_email: realSiteEmail,
      growth_signals: ["Active product roadmap and web presence"],
      potential_needs: [
        "Next.js & React frontend speed optimization",
        "Custom SaaS features and API integrations",
        "Dedicated senior engineering support"
      ],
      business_model: candidate.company_type || "SaaS",
      team_size_estimate: candidate.company_size || "11-50 employees"
    },
    qualification: {
      lead_score: score,
      lead_priority: priority,
      confidence_score: 75,
      score_rationale: {
        tech_alignment_score: 24,
        tech_alignment_reasons: ["Modern web application profile matching Next.js/React stack"],
        opportunity_score: 21,
        opportunity_reasons: [candidate.discovery_reason],
        budget_scale_score: 18,
        outreach_feasibility_score: 15,
        summary: `Strong technical fit for WebziFire in ${candidate.industry}.`,
        recommended_service: "Full-Stack Next.js & SaaS Engineering",
        confidence_rating: "medium"
      }
    },
    decision_makers: [
      {
        full_name: `${candidate.name} Engineering / Founder Lead`,
        job_title: "Founder / CTO",
        department: "Engineering & Product",
        linkedin_url:
          realPersonLinkedIn ||
          (realCompanyLinkedIn ? `${realCompanyLinkedIn}/people/` : undefined),
        email: realSiteEmail,
        email_status: realSiteEmail ? "verified" : "missing",
        is_decision_maker: true,
        relevance_score: 85,
        selection_reason: "Primary technical & product decision-maker.",
        source_url: candidate.website_url
      }
    ],
    opportunities: [
      {
        opportunity_type: "Custom Dev Project",
        title: `Full-Stack Web & SaaS Engineering for ${candidate.name}`,
        description: candidate.discovery_reason,
        source_url: candidate.website_url,
        required_skills: ["React", "Next.js", "TypeScript", "Node.js"],
        match_score: 82,
        match_rationale: `Matched with WebziFire proof: ${matchedProof.projectTitle}`
      }
    ],
    outreach_messages: [
      {
        channel: "linkedin",
        message_type: "connection_request",
        subject: null,
        message_content: `Hi! Following what you're building at ${candidate.name} (${candidate.industry})—really solid product execution. Would love to connect here!`,
        notes: `Fallback LinkedIn draft with matched proof: ${matchedProof.projectTitle}`
      },
      {
        channel: "email",
        message_type: "cold_email",
        subject: `Engineering support for ${candidate.name}`,
        message_content: coldBody,
        notes: `Fallback cold email with matched proof: ${matchedProof.projectTitle}`
      },
      {
        channel: "email",
        message_type: "follow_up",
        subject: `Re: Engineering support for ${candidate.name}`,
        message_content: followUpBody,
        notes: "Day-4 follow-up draft"
      }
    ]
  };
}

/**
 * Single-Pass High-Speed B2B Prospecting Pipeline Agent.
 * Combines research, qualification, decision-maker identification, opportunity detection,
 * and personalized B2B outreach generation into ONE structured Gemini call (~1.8-2.5s total)
 * so batches run well below Vercel's 10-second serverless execution limit.
 */
export async function analyzeAndPitchCompanyFast(
  candidate: DiscoveredCompanyCandidate,
  campaign: B2BCampaign
): Promise<UnifiedProspectBundle> {
  const matchedProof = matchPortfolioProof(
    candidate.industry,
    candidate.discovery_reason,
    campaign.tech_keywords
  );

  // Extract real public contact emails and LinkedIn links directly from the target website (2s cap)
  const siteInfo: SiteContactInfo = await extractSiteContactInfo(
    candidate.website_url,
    candidate.domain
  ).catch(() => ({ emails: [], personLinkedInUrls: [] }));
  const siteEmails = siteInfo.emails;
  const siteEmailHint =
    siteEmails.length > 0
      ? `Verified public emails found on site: ${siteEmails.join(", ")}`
      : "No public email found on site — NEVER invent or guess 'hello@domain' if unknown; set email to null and email_status to 'missing'.";
  const siteLinkedInHint =
    siteInfo.personLinkedInUrls.length > 0 || siteInfo.companyLinkedInUrl
      ? `LinkedIn links found on site: ${[
          ...siteInfo.personLinkedInUrls,
          siteInfo.companyLinkedInUrl,
        ]
          .filter(Boolean)
          .join(", ")}`
      : "No direct LinkedIn URL found on site HTML — output linkedin_url as null unless you know the exact real https://www.linkedin.com/in/<slug> profile URL (NEVER output /search/ URLs).";

  const nicheCopy = getNicheServiceCopy({
    companyName: candidate.name,
    industry: candidate.industry,
    contextText: candidate.discovery_reason,
  });

  const prompt = `You are WebziFire's B2B Prospecting & Outreach Engine.
Founder: Hammad Khan | Phone: +92 314 5660928 | Email: inquire@webzifire.com | Website: webzifire.com

Target Company:
- Name: ${candidate.name}
- Domain: ${candidate.domain}
- Website: ${candidate.website_url}
- Country: ${candidate.country}
- Industry: ${candidate.industry}
- Niche Angle (${nicheCopy.vertical}): ${nicheCopy.capabilitiesLine}
- Reason: ${candidate.discovery_reason}
- ${siteEmailHint}
- ${siteLinkedInHint}

TASK: Output ONE concise JSON object covering:
1. Company research summary, likely tech stack, 2-3 growth signals, 2-3 engineering needs.
2. ICP Lead Score (0-100) + confidence_score + score_rationale.
3. 1-2 key technical decision-makers (CTO, Founder, Head of Engineering, Managing Director) with public email ONLY if confirmed (${siteEmails[0] || "null if unknown — do not guess hello@"}), and LinkedIn URL/search URL.
4. 1 specific high-ROI software/digital opportunity for WebziFire.
5. 3 outreach drafts:
   - linkedin_note (<280 chars, friendly, zero links, no pitch)
   - cold_email_subject (3-6 words, lowercase/sentence case, no spam words or ALL CAPS)
   - cold_email_body:
     STRICT SPACIOUS FORMAT RULES:
     * Write in plain, warm, easy English (65-95 words).
     * Separate EVERY single sentence/paragraph with a blank line (\\n\\n) so it reads cleanly and spaciously.
     * Start with "Hi <FirstName or Team>," then blank line.
     * Paragraph 1: Short genuine opener about ${candidate.name} (${nicheCopy.vertical}).
     * Paragraph 2: What WebziFire does cleanly for their niche (ONLY present relevant WebziFire software services — DO NOT mention Nexora, Nexora ERP, or any unrelated past case study names).
     * Paragraph 3: Specific services we can help with (${nicheCopy.capabilitiesLine}).
     * Paragraph 4: Low-pressure closing ("I'd be happy to discuss whether there's an opportunity to work together.") — NO meeting/calendar links.
     * Sign off strictly with:\n${WEBZIFIRE_SIGNATURE_TEXT}
   - follow_up_subject & follow_up_body (short 40-word gentle Day-4 bump in the same Spacious \\n\\n format, NO Nexora ERP mentions, signed with the exact same signature above).

Output STRICT JSON:
{
  "description": "2 sentence overview",
  "products": ["string"],
  "services": ["string"],
  "tech_stack": ["React", "Next.js", "TypeScript"],
  "linkedin_url": "https://www.linkedin.com/company/...",
  "official_email": "hello@${candidate.domain}",
  "growth_signals": ["string"],
  "potential_needs": ["string"],
  "business_model": "B2B SaaS",
  "team_size_estimate": "${candidate.company_size || "11-50 employees"}",
  "lead_score": 84,
  "confidence_score": 82,
  "score_rationale": {
    "tech_alignment_score": 26,
    "tech_alignment_reasons": ["string"],
    "opportunity_score": 22,
    "opportunity_reasons": ["string"],
    "budget_scale_score": 18,
    "outreach_feasibility_score": 14,
    "summary": "string",
    "recommended_service": "Custom Next.js & SaaS Engineering",
    "confidence_rating": "high"
  },
  "contacts": [
    {
      "full_name": "Name",
      "job_title": "Founder & CTO",
      "department": "Engineering",
      "linkedin_url": "https://www.linkedin.com/in/...",
      "email": "name@${candidate.domain}",
      "email_status": "unverified",
      "is_decision_maker": true,
      "relevance_score": 92,
      "selection_reason": "string"
    }
  ],
  "opportunities": [
    {
      "opportunity_type": "Custom Dev Project",
      "title": "string",
      "description": "string",
      "required_skills": ["Next.js", "React"],
      "match_score": 85,
      "match_rationale": "string"
    }
  ],
  "outreach": {
    "linkedin_note": "string",
    "cold_email_subject": "string",
    "cold_email_body": "string",
    "follow_up_subject": "string",
    "follow_up_body": "string"
  }
}`;

  try {
    const { data } = await callGeminiStructuredJson<RawUnifiedGeminiResponse>({
      prompt,
      jobType: "b2b_company_research",
      temperature: 0.35,
      maxOutputTokens: 2500,
      timeoutMs: 8500,
      maxRetries: 0,
      maxModelAttempts: 4,
    });

    if (!data) {
      return buildDeterministicBundle(candidate, siteInfo);
    }

    const fallback = buildDeterministicBundle(candidate, siteInfo);
    const score = Math.max(0, Math.min(100, Math.round(data.lead_score ?? 78)));
    const priority = calculateLeadPriority(score);

    const contacts: DecisionMakerCandidate[] =
      Array.isArray(data.contacts) && data.contacts.length > 0
        ? data.contacts.map((c, idx) => {
            const candidateEmail =
              c.email && !/^hello@/i.test(c.email)
                ? c.email
                : siteEmails[0] || undefined;

            const candidateLinkedIn = isDirectLinkedInProfileUrl(c.linkedin_url)
              ? c.linkedin_url!.trim()
              : siteInfo.personLinkedInUrls[idx] ||
                siteInfo.personLinkedInUrls[0] ||
                (isDirectLinkedInCompanyUrl(data.linkedin_url)
                  ? `${data.linkedin_url!.replace(/\/+$/, "")}/people/`
                  : siteInfo.companyLinkedInUrl
                  ? `${siteInfo.companyLinkedInUrl}/people/`
                  : undefined);

            return {
              full_name: c.full_name || `${candidate.name} Lead`,
              job_title: c.job_title || "Founder / CTO",
              department: c.department || "Engineering",
              linkedin_url: candidateLinkedIn,
              email: candidateEmail,
              email_status: candidateEmail
                ? siteEmails.includes(candidateEmail.toLowerCase())
                  ? "verified"
                  : c.email_status || "unverified"
                : "missing",
              is_decision_maker: c.is_decision_maker ?? true,
              relevance_score: Math.max(50, Math.min(100, c.relevance_score ?? 88)),
              selection_reason: c.selection_reason || "Technical decision-maker",
              source_url: candidate.website_url,
            };
          })
        : fallback.decision_makers;

    const opportunities =
      Array.isArray(data.opportunities) && data.opportunities.length > 0
        ? data.opportunities.map((o) => ({
            opportunity_type: (o.opportunity_type || "Custom Dev Project") as OpportunityType,
            title: o.title || `Engineering Support for ${candidate.name}`,
            description: o.description || candidate.discovery_reason,
            source_url: candidate.website_url,
            required_skills: Array.isArray(o.required_skills) ? o.required_skills : ["Next.js", "React"],
            match_score: Math.max(0, Math.min(100, o.match_score ?? 82)),
            match_rationale: o.match_rationale || `Matched proof: ${matchedProof.projectTitle}`,
          }))
        : fallback.opportunities;

    const outreach = data.outreach || {};
    const outreach_messages: UnifiedProspectBundle["outreach_messages"] = [
      {
        channel: "linkedin",
        message_type: "connection_request",
        subject: null,
        message_content: (outreach.linkedin_note || fallback.outreach_messages[0].message_content).slice(0, 295),
        notes: `Matched proof: ${matchedProof.projectTitle}`,
      },
      {
        channel: "email",
        message_type: "cold_email",
        subject: outreach.cold_email_subject || `Software partnership for ${candidate.name}`,
        message_content: normalizeToSpaciousEmailBody(
          outreach.cold_email_body || fallback.outreach_messages[1].message_content
        ),
        notes: `Spacious service draft (${nicheCopy.vertical})`,
      },
      {
        channel: "email",
        message_type: "follow_up",
        subject: outreach.follow_up_subject || `Re: Software partnership for ${candidate.name}`,
        message_content: normalizeToSpaciousEmailBody(
          outreach.follow_up_body || fallback.outreach_messages[2].message_content
        ),
        notes: "Day-4 follow-up draft",
      },
    ];

    return {
      research: {
        description: data.description || fallback.research.description,
        products: Array.isArray(data.products) ? data.products : [],
        services: Array.isArray(data.services) ? data.services : [],
        tech_stack: Array.isArray(data.tech_stack) && data.tech_stack.length > 0 ? data.tech_stack : fallback.research.tech_stack,
        linkedin_url: isDirectLinkedInCompanyUrl(data.linkedin_url)
          ? data.linkedin_url
          : siteInfo.companyLinkedInUrl || fallback.research.linkedin_url,
        official_email: data.official_email || fallback.research.official_email,
        phone: data.phone,
        growth_signals: Array.isArray(data.growth_signals) ? data.growth_signals : fallback.research.growth_signals,
        potential_needs: Array.isArray(data.potential_needs) ? data.potential_needs : fallback.research.potential_needs,
        business_model: data.business_model || fallback.research.business_model,
        team_size_estimate: data.team_size_estimate || candidate.company_size,
      },
      qualification: {
        lead_score: score,
        lead_priority: priority,
        confidence_score: Math.max(0, Math.min(100, data.confidence_score ?? 80)),
        score_rationale: data.score_rationale || fallback.qualification.score_rationale,
      },
      decision_makers: contacts,
      opportunities,
      outreach_messages,
    };
  } catch (err) {
    console.warn(`[FastPipelineAgent] Fallback triggered for ${candidate.name}:`, err instanceof Error ? err.message : String(err));
    return buildDeterministicBundle(candidate, siteInfo);
  }
}
