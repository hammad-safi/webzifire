import { NextResponse } from "next/server";
import { isAuthenticatedAdmin } from "@/lib/auth/adminAuth";
import { getSupabaseAdmin, isSupabaseAdminConfigured } from "@/lib/supabase";
import {
  extractSiteContactInfo,
  isDirectLinkedInCompanyUrl,
  isDirectLinkedInProfileUrl,
} from "@/lib/marketing/emailDiscovery";
import { callGeminiStructuredJson } from "@/lib/automation/geminiClient";

export const dynamic = "force-dynamic";

interface ResolvedLinkedInResponse {
  founder_name?: string;
  job_title?: string;
  person_linkedin_url?: string;
  company_linkedin_url?: string;
}

export async function POST(req: Request) {
  const authed = await isAuthenticatedAdmin();
  if (!authed) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!isSupabaseAdminConfigured()) {
    return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const { contact_id, company_id } = body as {
      contact_id?: string;
      company_id?: string;
    };

    if (!contact_id && !company_id) {
      return NextResponse.json(
        { error: "contact_id or company_id required" },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdmin();

    const [contactRes, companyRes] = await Promise.all([
      contact_id
        ? supabase.from("b2b_contacts").select("*").eq("id", contact_id).single()
        : Promise.resolve({ data: null }),
      company_id
        ? supabase.from("b2b_companies").select("*").eq("id", company_id).single()
        : Promise.resolve({ data: null }),
    ]);

    const contact = contactRes.data as any;
    const company = companyRes.data as any;

    // 1. If contact already has a direct /in/... profile URL, return immediately
    if (isDirectLinkedInProfileUrl(contact?.linkedin_url)) {
      return NextResponse.json({
        success: true,
        resolved_url: contact.linkedin_url.trim(),
        resolved_type: "profile",
      });
    }

    const companyName = company?.name || "Target Company";
    const domain = company?.domain || "";
    const websiteUrl = company?.website_url || (domain ? `https://${domain}` : "");
    const existingName = contact?.full_name || "";

    // 2. Scrape the target website HTML (/, /about, /about-us, /team, /contact) for direct /in/ or /company/ links
    let personUrl: string | null = null;
    let companyLinkedInUrl: string | null = isDirectLinkedInCompanyUrl(company?.linkedin_url)
      ? company.linkedin_url.replace(/\/people\/?$/i, "").replace(/\/+$/, "")
      : null;

    if (websiteUrl && domain) {
      const siteInfo = await extractSiteContactInfo(websiteUrl, domain).catch(() => ({
        emails: [],
        personLinkedInUrls: [],
        companyLinkedInUrl: undefined,
      }));
      if (siteInfo.personLinkedInUrls.length > 0) {
        personUrl = siteInfo.personLinkedInUrls[0];
      }
      if (!companyLinkedInUrl && siteInfo.companyLinkedInUrl) {
        companyLinkedInUrl = siteInfo.companyLinkedInUrl;
      }
    }

    // 3. If website HTML had no personal /in/... link, run quick AI lookup for real founder /in/ slug
    let resolvedName: string | null = null;
    let resolvedTitle: string | null = null;

    if (!personUrl) {
      try {
        const prompt = `Identify the real Founder, Co-Founder, or CEO of "${companyName}" (${websiteUrl || domain}) and their real LinkedIn profile URL if known with high confidence.
Current placeholder contact name: "${existingName}".

STRICT RULES:
- ONLY output person_linkedin_url if you are confident of the real direct URL format https://www.linkedin.com/in/<slug>.
- NEVER invent fake placeholder slugs or /search/ URLs. If unsure, return empty string "".
- Also return company_linkedin_url (https://www.linkedin.com/company/<slug>) if known.

Output strict JSON:
{
  "founder_name": "Full Name or empty string",
  "job_title": "Founder & CEO",
  "person_linkedin_url": "",
  "company_linkedin_url": ""
}`;

        const { data } = await callGeminiStructuredJson<ResolvedLinkedInResponse>({
          prompt,
          jobType: "b2b_decision_maker",
          temperature: 0.1,
          maxOutputTokens: 1400,
          timeoutMs: 4500,
          maxRetries: 0,
          maxModelAttempts: 3,
        });

        if (data?.person_linkedin_url && isDirectLinkedInProfileUrl(data.person_linkedin_url)) {
          personUrl = data.person_linkedin_url.trim();
        }
        if (
          !companyLinkedInUrl &&
          data?.company_linkedin_url &&
          isDirectLinkedInCompanyUrl(data.company_linkedin_url)
        ) {
          companyLinkedInUrl = data.company_linkedin_url
            .trim()
            .replace(/\/people\/?$/i, "")
            .replace(/\/+$/, "");
        }
        if (
          data?.founder_name &&
          data.founder_name.trim().length > 2 &&
          !/founder lead|decision-maker|unknown/i.test(data.founder_name)
        ) {
          resolvedName = data.founder_name.trim();
        }
        if (data?.job_title && data.job_title.trim().length > 2) {
          resolvedTitle = data.job_title.trim();
        }
      } catch {
        // Non-blocking fallback
      }
    }

    // 4. Determine best destination URL and persist to Supabase
    let resolvedType: "profile" | "company_people" | "search" = "search";
    let resolvedUrl = "";

    if (personUrl) {
      resolvedType = "profile";
      resolvedUrl = personUrl;
    } else if (companyLinkedInUrl) {
      resolvedType = "company_people";
      resolvedUrl = `${companyLinkedInUrl}/people/`;
    } else {
      const searchName = resolvedName || (
        /founder lead|decision-maker/i.test(existingName) ? `${companyName} founder` : existingName || companyName
      );
      resolvedType = "search";
      resolvedUrl = `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(
        searchName
      )}`;
    }

    const now = new Date().toISOString();
    if (contact?.id && (personUrl || resolvedType === "company_people")) {
      const contactUpdate: Record<string, any> = {
        linkedin_url: resolvedUrl,
        updated_at: now,
      };
      if (resolvedName && /founder lead|decision-maker/i.test(existingName)) {
        contactUpdate.full_name = resolvedName;
      }
      if (resolvedTitle && /founder lead/i.test(existingName)) {
        contactUpdate.job_title = resolvedTitle;
      }
      await supabase.from("b2b_contacts").update(contactUpdate).eq("id", contact.id);
    }

    if (company?.id && companyLinkedInUrl && companyLinkedInUrl !== company.linkedin_url) {
      await supabase
        .from("b2b_companies")
        .update({ linkedin_url: companyLinkedInUrl, updated_at: now })
        .eq("id", company.id);
    }

    return NextResponse.json({
      success: true,
      resolved_url: resolvedUrl,
      resolved_type: resolvedType,
      founder_name: resolvedName || existingName || undefined,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed resolving LinkedIn profile" },
      { status: 500 }
    );
  }
}
