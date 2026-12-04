import { callGeminiStructuredJson } from "@/lib/automation/geminiClient";
import { DiscoveredCompanyCandidate } from "./companyFinder";
import { CompanyResearchResult } from "./researchAgent";
import { B2BContact, B2BOpportunity, B2BOutreach, OutreachChannel, OutreachMessageType } from "@/lib/marketing/types";
import { matchPortfolioProof, MatchedPortfolioProof } from "../portfolioMatcher";
import {
  buildSpaciousColdEmail,
  getNicheServiceCopy,
  normalizeToSpaciousEmailBody,
  WEBZIFIRE_SIGNATURE_TEXT,
} from "@/lib/marketing/emailFormatter";

interface OutreachGenerationResult {
  messages: Array<{
    channel: OutreachChannel;
    message_type: OutreachMessageType;
    subject?: string;
    message_content: string;
  }>;
}

export interface OutreachGenerationOptions {
  meetingBookingUrl?: string;
  includeMeetingLink?: boolean;
}

export async function generateProspectOutreach(
  candidate: DiscoveredCompanyCandidate,
  research: CompanyResearchResult,
  contact: B2BContact,
  opportunity?: B2BOpportunity,
  companyId?: string,
  options?: OutreachGenerationOptions
): Promise<Array<Omit<B2BOutreach, "id" | "created_at" | "updated_at">>> {
  const cId = companyId || contact.company_id;

  // Idea 3: Smart Portfolio Matching (Select optimal live production case study)
  const matchedProof: MatchedPortfolioProof = matchPortfolioProof(
    candidate.industry,
    `${research.description || candidate.discovery_reason} ${research.business_model}`,
    research.tech_stack
  );

  const nicheCopy = getNicheServiceCopy({
    companyName: candidate.name,
    industry: candidate.industry,
    contextText: `${research.description || candidate.discovery_reason} ${research.business_model}`,
  });

  const prompt = `You are a world-class B2B Enterprise Business Development & Outreach copywriter for WebziFire.

WebziFire Background:
- Founder: Hammad Khan (Founder | WebziFire)
- Phone: +92 314 5660928 | Email: inquire@webzifire.com | Website: webzifire.com
- Core Technologies: React, Next.js, Node.js, Express, TypeScript, PostgreSQL, MongoDB, Supabase
- Core Services: Custom SaaS Development, Modern Web Applications, Real Estate Portals & CRM Automation, E-Commerce Storefronts, REST/GraphQL APIs, Custom Integrations
- Email Sign-off: Always sign cold emails cleanly as:
${WEBZIFIRE_SIGNATURE_TEXT}

Prospect Information:
Company: ${candidate.name}
Industry: ${candidate.industry} (${nicheCopy.vertical})
Recommended Service Capabilities: ${nicheCopy.capabilitiesLine}
Website: ${candidate.website_url}
Business Model: ${research.business_model}
Tech Stack: ${research.tech_stack.join(", ")}
Growth Signals: ${research.growth_signals.join("; ")}
Potential Needs: ${research.potential_needs.join("; ")}

Contact Person:
Name: ${contact.full_name}
Role: ${contact.job_title}
Department: ${contact.department || "Engineering"}
LinkedIn: ${contact.linkedin_url || "N/A"}

Key Opportunity Identified:
Type: ${opportunity?.opportunity_type || "Custom Dev Project"}
Title: ${opportunity?.title || "Software & Platform Support"}

STRICT STYLE RULES:
1. SPACIOUS PARAGRAPH FORMAT: Put a blank line (\\n\\n) between EVERY sentence/paragraph so Gmail renders clean breathing room.
2. SERVICE-FOCUSED (NO CASE STUDIES): Present WebziFire's relevant services clearly for ${candidate.industry}. DO NOT mention Nexora or Nexora ERP.
3. SIMPLE ENGLISH: Plain, warm, conversational English (60-95 words). Zero corporate buzzwords. No calendar/booking links.
4. For LinkedIn Connection Request: Under 280 chars, zero pitch, zero links.
5. For Cold Email: Short subject (3-6 words, lowercase/sentence case), spacious opener, service alignment, polite CTA ("I'd be happy to discuss whether there's an opportunity to work together."), full WebziFire signature (Name, Role, Phone, Email, Website).
6. For Follow-Up Email: Short Day-4 bump in the same spacious format and signature.

Generate 3 personalized message drafts:
1. LinkedIn Connection Request (channel: "linkedin", message_type: "connection_request")
2. Cold Email (channel: "email", message_type: "cold_email")
3. Follow-Up Email (channel: "email", message_type: "follow_up")

Output STRICT JSON matching schema:
{
  "messages": [
    {
      "channel": "linkedin" | "email",
      "message_type": "connection_request" | "cold_email" | "follow_up",
      "subject": "Email subject line (null or omit for LinkedIn)",
      "message_content": "The exact body text of the message"
    }
  ]
}
`;

  try {
    const result = await callGeminiStructuredJson<OutreachGenerationResult>({
      prompt,
      jobType: "b2b_opportunity" // safe registered job type
    });

    if (!result?.data || !Array.isArray(result.data.messages)) {
      return [];
    }

    return result.data.messages.map((msg) => ({
      company_id: cId,
      contact_id: contact.id,
      channel: msg.channel,
      message_type: msg.message_type,
      subject: msg.subject || (msg.channel === "email" ? `Software partnership for ${candidate.name}` : null),
      message_content:
        msg.channel === "email"
          ? normalizeToSpaciousEmailBody(msg.message_content)
          : msg.message_content.trim(),
      status: "draft" as const,
      notes: `Spacious service draft (${nicheCopy.vertical})`
    }));
  } catch (error) {
    console.error(`[OutreachAgent] Error generating outreach for ${contact.full_name} @ ${candidate.name}:`, error);

    const firstName = contact.full_name.split(" ")[0] || contact.full_name;
    const linkedinConnect = `Hi ${firstName}, noticed your work at ${candidate.name}. Would love to connect and follow your updates!`;
    const coldEmail = buildSpaciousColdEmail({
      companyName: candidate.name,
      contactName: contact.full_name,
      industry: candidate.industry,
      contextText: `${research.description || candidate.discovery_reason} ${research.business_model}`,
    });

    return [
      {
        company_id: cId,
        contact_id: contact.id,
        channel: "linkedin" as const,
        message_type: "connection_request" as const,
        subject: null,
        message_content: linkedinConnect,
        status: "draft" as const,
        notes: `Fallback draft with matched proof: ${matchedProof.projectTitle}`
      },
      {
        company_id: cId,
        contact_id: contact.id,
        channel: "email" as const,
        message_type: "cold_email" as const,
        subject: `Engineering support for ${candidate.name}`,
        message_content: coldEmail,
        status: "draft" as const,
        notes: `Fallback cold email with matched proof: ${matchedProof.projectTitle}`
      }
    ];
  }
}
