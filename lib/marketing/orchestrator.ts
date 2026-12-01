import { getSupabaseAdmin } from "@/lib/supabase";
import { normalizeDomain } from "./verifier";
import { findTargetCompanies, DiscoveredCompanyCandidate, ProspectingPreset } from "./agents/companyFinder";
import { analyzeAndPitchCompanyFast } from "./agents/fastPipelineAgent";
import { generateDailyMarketingReport } from "./agents/reportAgent";
import { B2BCampaign, B2BContact } from "./types";

export interface SprintResult {
  success: boolean;
  campaign_id?: string;
  companies_evaluated: number;
  companies_qualified: number;
  contacts_created: number;
  opportunities_created: number;
  outreach_drafts_created: number;
  errors: string[];
  processed_companies: Array<{
    name: string;
    domain: string;
    score: number;
    priority: string;
  }>;
}

export interface DiscoverResult {
  success: boolean;
  candidates: DiscoveredCompanyCandidate[];
  existing_count: number;
  errors: string[];
}

const DEFAULT_CAMPAIGN: B2BCampaign = {
  id: "default-campaign",
  name: "Global High-Growth SaaS & Agencies",
  description: "International companies in US, UK, Canada, Australia, Germany, Netherlands, France",
  target_countries: ["United States", "United Kingdom", "Canada", "Australia", "Germany", "Netherlands"],
  target_industries: ["SaaS & Software", "Technology Startups", "Software Agency", "Cloud Services"],
  company_sizes: ["11-50 employees", "51-200 employees", "1-10 employees"],
  company_types: ["SaaS", "Software Agency", "Startup"],
  tech_keywords: ["Next.js", "React", "Node.js", "TypeScript", "PostgreSQL", "MongoDB"],
  target_job_titles: ["CTO", "Founder", "Co-Founder", "Head of Engineering", "Engineering Manager"],
  services_promoted: ["Custom Web App Development", "SaaS Engineering", "ERP/POS Systems", "API Integration"],
  opportunity_types: ["Remote Job", "Contract Job", "Custom Dev Project", "SaaS Development"],
  min_lead_score: 50,
  max_leads_per_run: 25,
  meeting_booking_url: "https://cal.com/webzifire",
  include_meeting_link: true,
  is_active: true,
  last_run_at: null,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString()
};

async function loadCampaignAndDomains(campaignId?: string): Promise<{
  campaign: B2BCampaign;
  existingDomains: Set<string>;
  tableMissingError?: string;
  errors: string[];
}> {
  const supabase = getSupabaseAdmin();
  const errors: string[] = [];
  let campaign: B2BCampaign = { ...DEFAULT_CAMPAIGN };

  if (campaignId) {
    const { data: campaignData, error: campaignError } = await supabase
      .from("b2b_campaigns")
      .select("*")
      .eq("id", campaignId)
      .single();

    if (campaignError || !campaignData) {
      errors.push(`Campaign ${campaignId} not found: ${campaignError?.message || "unknown"}`);
    } else {
      campaign = { ...campaign, ...campaignData };
    }
  }

  const existingDomains = new Set<string>();
  const { data: existingRows, error: tableCheckErr } = await supabase
    .from("b2b_companies")
    .select("domain");

  if (
    tableCheckErr &&
    (tableCheckErr.message?.includes("b2b_companies") ||
      tableCheckErr.message?.includes("schema cache") ||
      tableCheckErr.message?.includes("PGRST205"))
  ) {
    return {
      campaign,
      existingDomains,
      tableMissingError:
        "Supabase tables for AI Marketing are not created yet. Please execute 'supabase/migrations/20261127_b2b_prospecting.sql' in your Supabase SQL Editor.",
      errors
    };
  }

  if (existingRows) {
    existingRows.forEach((r: { domain: string }) => {
      if (r.domain) existingDomains.add(r.domain.toLowerCase());
    });
  }

  return { campaign, existingDomains, errors };
}

/**
 * Phase 1 (Sub-3s): Discover candidate companies that aren't already in Supabase.
 */
export async function discoverSprintCandidates(
  campaignId?: string,
  batchLimit: number = 10,
  preset: ProspectingPreset = "general"
): Promise<DiscoverResult> {
  const { campaign, existingDomains, tableMissingError, errors } = await loadCampaignAndDomains(campaignId);

  if (tableMissingError) {
    return {
      success: false,
      candidates: [],
      existing_count: 0,
      errors: [tableMissingError]
    };
  }

  const candidates = await findTargetCompanies(campaign, existingDomains, {
    limit: batchLimit,
    preset
  });

  if (candidates.length === 0) {
    return {
      success: false,
      candidates: [],
      existing_count: existingDomains.size,
      errors: [
        "All candidate companies for this preset are already present in your database. Switch presets (e.g. from AppSumo SaaS to E-Commerce or Real Estate) to discover fresh companies."
      ]
    };
  }

  return {
    success: true,
    candidates,
    existing_count: existingDomains.size,
    errors
  };
}

/**
 * Phase 2 (Sub-4s per 2-3 candidates): Run unified 1-pass AI evaluation + outreach drafting
 * in parallel and persist companies, contacts, opportunities, and outreach drafts to Supabase.
 */
export async function processSprintBatch(params: {
  candidates: DiscoveredCompanyCandidate[];
  campaignId?: string;
  preset?: ProspectingPreset;
}): Promise<SprintResult> {
  const supabase = getSupabaseAdmin();
  const preset = params.preset || "general";
  const { campaign, existingDomains, tableMissingError, errors } = await loadCampaignAndDomains(
    params.campaignId
  );

  if (tableMissingError) {
    return {
      success: false,
      campaign_id: params.campaignId,
      companies_evaluated: 0,
      companies_qualified: 0,
      contacts_created: 0,
      opportunities_created: 0,
      outreach_drafts_created: 0,
      errors: [tableMissingError],
      processed_companies: []
    };
  }

  let qualifiedCount = 0;
  let totalContactsCreated = 0;
  let totalOpportunitiesCreated = 0;
  let totalOutreachCreated = 0;
  const processedCompanies: SprintResult["processed_companies"] = [];

  async function processSingleFast(candidate: DiscoveredCompanyCandidate) {
    const domain = normalizeDomain(candidate.website_url || candidate.domain);
    if (!domain || existingDomains.has(domain)) {
      return;
    }

    // 1-pass unified AI intelligence + pitch generation (~1.8-2.5s)
    const bundle = await analyzeAndPitchCompanyFast(candidate, campaign);
    const { research, qualification, decision_makers, opportunities, outreach_messages } = bundle;

    // Persist Company
    const companyPayload = {
      campaign_id: params.campaignId || null,
      name: candidate.name,
      domain,
      website_url: candidate.website_url,
      country: candidate.country || "United States",
      city: candidate.city || null,
      industry: candidate.industry || "Technology",
      company_size: candidate.company_size || "11-50 employees",
      company_type: candidate.company_type || "SaaS",
      linkedin_url: research.linkedin_url || null,
      official_email: research.official_email || null,
      phone: research.phone || null,
      description: research.description || candidate.discovery_reason,
      products: research.products || [],
      services: research.services || [],
      tech_stack: research.tech_stack || [],
      research_summary: {
        business_model: research.business_model,
        team_size_estimate: research.team_size_estimate
      },
      potential_needs: research.potential_needs || [],
      growth_signals: research.growth_signals || [],
      lead_score: qualification.lead_score,
      lead_priority: qualification.lead_priority,
      score_rationale: qualification.score_rationale,
      confidence_score: qualification.confidence_score,
      pipeline_stage: "qualified",
      source: `AI Discovery Engine (${preset})`,
      last_researched_at: new Date().toISOString()
    };

    const { data: insertedCompany, error: compInsertError } = await supabase
      .from("b2b_companies")
      .insert(companyPayload)
      .select("*")
      .single();

    if (compInsertError || !insertedCompany) {
      errors.push(`Failed to insert company ${candidate.name}: ${compInsertError?.message}`);
      return;
    }

    existingDomains.add(domain);
    processedCompanies.push({
      name: insertedCompany.name,
      domain,
      score: insertedCompany.lead_score,
      priority: insertedCompany.lead_priority
    });

    // Batch persist contacts & opportunities concurrently
    const contactsPayload = decision_makers.map((dm) => ({
      company_id: insertedCompany.id,
      full_name: dm.full_name,
      job_title: dm.job_title,
      department: dm.department,
      linkedin_url: dm.linkedin_url || null,
      email: dm.email || null,
      email_status: dm.email_status || "unverified",
      is_decision_maker: dm.is_decision_maker ?? true,
      relevance_score: dm.relevance_score || 85,
      selection_reason: dm.selection_reason,
      source_url: dm.source_url || candidate.website_url
    }));

    const oppsPayload = opportunities.map((opp) => ({
      company_id: insertedCompany.id,
      opportunity_type: opp.opportunity_type,
      title: opp.title,
      description: opp.description,
      source_url: opp.source_url || candidate.website_url,
      required_skills: opp.required_skills || [],
      match_score: opp.match_score,
      match_rationale: opp.match_rationale || null,
      compensation: opp.compensation || null,
      status: "active",
      discovered_at: new Date().toISOString()
    }));

    const [contactsRes, oppsRes] = await Promise.all([
      contactsPayload.length > 0
        ? supabase.from("b2b_contacts").insert(contactsPayload).select("*")
        : Promise.resolve({ data: [] as B2BContact[] }),
      oppsPayload.length > 0
        ? supabase.from("b2b_opportunities").insert(oppsPayload).select("*")
        : Promise.resolve({ data: [] })
    ]);

    const createdContacts: B2BContact[] = Array.isArray(contactsRes?.data)
      ? contactsRes.data
      : contactsRes?.data
      ? [contactsRes.data]
      : [];
    const createdOpps = Array.isArray(oppsRes?.data)
      ? oppsRes.data
      : oppsRes?.data
      ? [oppsRes.data]
      : [];

    totalContactsCreated += createdContacts.length;
    totalOpportunitiesCreated += createdOpps.length;

    // Batch persist outreach drafts (strictly 'draft' status for human-in-the-loop approval)
    if (createdContacts.length > 0 && outreach_messages.length > 0) {
      const primaryContact = createdContacts[0];
      const outreachPayload = outreach_messages.map((msg) => ({
        company_id: insertedCompany.id,
        contact_id: primaryContact.id,
        channel: msg.channel,
        message_type: msg.message_type,
        subject: msg.subject || null,
        message_content: msg.message_content.trim(),
        status: "draft",
        notes: msg.notes || "AI single-pass draft"
      }));

      const { data: insertedOutreach } = await supabase
        .from("b2b_outreach")
        .insert(outreachPayload)
        .select("id");

      if (Array.isArray(insertedOutreach)) {
        totalOutreachCreated += insertedOutreach.length;
      } else {
        totalOutreachCreated += outreachPayload.length;
      }
    }

    if (qualification.lead_score >= (campaign.min_lead_score || 50)) {
      qualifiedCount++;
    }
  }

  const results = await Promise.allSettled(params.candidates.map((c) => processSingleFast(c)));
  for (const res of results) {
    if (res.status === "rejected") {
      errors.push(res.reason?.message || "Candidate processing error");
    }
  }

  return {
    success: true,
    campaign_id: params.campaignId,
    companies_evaluated: processedCompanies.length,
    companies_qualified: qualifiedCount,
    contacts_created: totalContactsCreated,
    opportunities_created: totalOpportunitiesCreated,
    outreach_drafts_created: totalOutreachCreated,
    errors,
    processed_companies: processedCompanies
  };
}

/**
 * Phase 3 (Sub-2s): Update campaign timestamp & save daily executive report.
 */
export async function finalizeSprintReport(params: {
  campaignId?: string;
  processedCompanies: SprintResult["processed_companies"];
  qualifiedCount: number;
  contactsCreated: number;
  opportunitiesCreated: number;
  outreachCreated: number;
}): Promise<{ success: boolean }> {
  const supabase = getSupabaseAdmin();

  if (params.campaignId) {
    try {
      await supabase
        .from("b2b_campaigns")
        .update({ last_run_at: new Date().toISOString() })
        .eq("id", params.campaignId);
    } catch (err) {
      console.error("[Orchestrator] Failed updating campaign:", err);
    }
  }

  try {
    const todayStr = new Date().toISOString().split("T")[0];
    const reportData = await generateDailyMarketingReport({
      date: todayStr,
      total_evaluated: params.processedCompanies.length,
      qualified_count: params.qualifiedCount,
      hot_leads_count: params.processedCompanies.filter((c) => c.score >= 85).length,
      opportunities_count: params.opportunitiesCreated,
      contacts_count: params.contactsCreated,
      outreach_drafts_count: params.outreachCreated,
      top_prospects: params.processedCompanies.slice(0, 10).map((c) => ({
        name: c.name,
        domain: c.domain,
        lead_score: c.score,
        priority: c.priority
      }))
    });

    await supabase.from("b2b_daily_reports").insert(reportData);
  } catch (repErr) {
    console.error("[Orchestrator] Failed saving daily report:", repErr);
  }

  return { success: true };
}

/**
 * Unified single-call sprint helper (automatically caps batch to keep execution fast).
 */
export async function runProspectingSprint(
  campaignId?: string,
  batchLimit: number = 3,
  preset: ProspectingPreset = "general"
): Promise<SprintResult> {
  const discover = await discoverSprintCandidates(campaignId, batchLimit, preset);
  if (!discover.success || discover.candidates.length === 0) {
    return {
      success: false,
      campaign_id: campaignId,
      companies_evaluated: 0,
      companies_qualified: 0,
      contacts_created: 0,
      opportunities_created: 0,
      outreach_drafts_created: 0,
      errors: discover.errors,
      processed_companies: []
    };
  }

  const batchResult = await processSprintBatch({
    candidates: discover.candidates,
    campaignId,
    preset
  });

  await finalizeSprintReport({
    campaignId,
    processedCompanies: batchResult.processed_companies,
    qualifiedCount: batchResult.companies_qualified,
    contactsCreated: batchResult.contacts_created,
    opportunitiesCreated: batchResult.opportunities_created,
    outreachCreated: batchResult.outreach_drafts_created
  });

  return batchResult;
}
