import { callGeminiStructuredJson } from "@/lib/automation/geminiClient";
import { B2BCampaign } from "@/lib/marketing/types";
import { normalizeDomain } from "@/lib/marketing/verifier";

export interface DiscoveredCompanyCandidate {
  name: string;
  website_url: string;
  domain: string;
  country: string;
  city?: string;
  industry: string;
  company_size: string;
  company_type: string;
  discovery_reason: string;
}

export type ProspectingPreset = "appsumo_saas" | "ecommerce" | "real_estate" | "general";

export interface CompanyFinderOptions {
  limit?: number;
  preset?: ProspectingPreset;
}

const CURATED_FALLBACK_CATALOG: Record<ProspectingPreset, DiscoveredCompanyCandidate[]> = {
  appsumo_saas: [
    {
      name: "Hexowatch",
      website_url: "https://hexowatch.com",
      domain: "hexowatch.com",
      country: "United States",
      city: "Dover",
      industry: "SaaS & AI Monitoring",
      company_size: "11-50 employees",
      company_type: "SaaS",
      discovery_reason: "Fast-scaling AI visual monitoring tool featured on AppSumo needing Next.js frontend scaling"
    },
    {
      name: "Taskade",
      website_url: "https://taskade.com",
      domain: "taskade.com",
      country: "United States",
      city: "San Francisco",
      industry: "AI Productivity & Collaboration",
      company_size: "11-50 employees",
      company_type: "SaaS",
      discovery_reason: "High-growth AI workspace platform expanding web app capabilities with React and real-time collaboration"
    },
    {
      name: "Postoplan",
      website_url: "https://postoplan.app",
      domain: "postoplan.app",
      country: "United States",
      city: "New York",
      industry: "Social Media Automation",
      company_size: "11-50 employees",
      company_type: "SaaS",
      discovery_reason: "Popular AppSumo automated marketing platform needing dashboard refactoring and API scaling"
    },
    {
      name: "Plutio",
      website_url: "https://plutio.com",
      domain: "plutio.com",
      country: "United Kingdom",
      city: "London",
      industry: "Business Management Software",
      company_size: "11-50 employees",
      company_type: "SaaS",
      discovery_reason: "All-in-one business management platform requiring complex full-stack Next.js/React portal engineering"
    },
    {
      name: "Retable",
      website_url: "https://retable.io",
      domain: "retable.io",
      country: "United Kingdom",
      city: "London",
      industry: "Online Database & Spreadsheet",
      company_size: "11-50 employees",
      company_type: "SaaS",
      discovery_reason: "AppSumo top-seller collaborative spreadsheet platform requiring high-performance web architecture"
    },
    {
      name: "Vadootv",
      website_url: "https://vadoo.tv",
      domain: "vadoo.tv",
      country: "United States",
      city: "Austin",
      industry: "Video Hosting & Marketing",
      company_size: "11-50 employees",
      company_type: "SaaS",
      discovery_reason: "Video hosting and AI transcription tool needing modern React video player and cloud API integration"
    },
    {
      name: "Warmy",
      website_url: "https://warmy.io",
      domain: "warmy.io",
      country: "United States",
      city: "Miami",
      industry: "Email Deliverability SaaS",
      company_size: "11-50 employees",
      company_type: "SaaS",
      discovery_reason: "Email deliverability engine expanding analytics dashboards with TypeScript and PostgreSQL"
    },
    {
      name: "Ocoya",
      website_url: "https://ocoya.com",
      domain: "ocoya.com",
      country: "United Kingdom",
      city: "London",
      industry: "AI Content & E-Commerce",
      company_size: "11-50 employees",
      company_type: "SaaS",
      discovery_reason: "Top AppSumo AI social & ecommerce copy generator needing automated frontend integrations"
    },
    {
      name: "Publer",
      website_url: "https://publer.io",
      domain: "publer.io",
      country: "United States",
      city: "Wilmington",
      industry: "Social Media Platform",
      company_size: "11-50 employees",
      company_type: "SaaS",
      discovery_reason: "Fast-growing social management tool needing React UI component optimization and REST APIs"
    },
    {
      name: "Closely",
      website_url: "https://closelyhq.com",
      domain: "closelyhq.com",
      country: "United States",
      city: "San Francisco",
      industry: "B2B Sales Intelligence",
      company_size: "11-50 employees",
      company_type: "SaaS",
      discovery_reason: "Sales intelligence and lead scraping SaaS platform looking to augment engineering velocity"
    },
    {
      name: "Traqq",
      website_url: "https://traqq.com",
      domain: "traqq.com",
      country: "Australia",
      city: "Sydney",
      industry: "Time Tracking & Analytics",
      company_size: "11-50 employees",
      company_type: "SaaS",
      discovery_reason: "Remote team productivity platform modernizing reporting dashboards with Next.js"
    },
    {
      name: "Novoresume",
      website_url: "https://novoresume.com",
      domain: "novoresume.com",
      country: "Denmark",
      city: "Copenhagen",
      industry: "Career SaaS & EdTech",
      company_size: "11-50 employees",
      company_type: "SaaS",
      discovery_reason: "Global resume builder seeking interactive web app enhancements and real-time PDF generation"
    },
    {
      name: "Encharge",
      website_url: "https://encharge.io",
      domain: "encharge.io",
      country: "United States",
      city: "Boston",
      industry: "Marketing Automation SaaS",
      company_size: "11-50 employees",
      company_type: "SaaS",
      discovery_reason: "Behavior-based marketing automation platform seeking dedicated React/Node.js staff augmentation"
    },
    {
      name: "Salesflare",
      website_url: "https://salesflare.com",
      domain: "salesflare.com",
      country: "Belgium",
      city: "Antwerp",
      industry: "Intelligent CRM",
      company_size: "11-50 employees",
      company_type: "SaaS",
      discovery_reason: "Intelligent B2B CRM requiring high-performance web app syncing and mobile responsive engineering"
    },
    {
      name: "Woodpecker",
      website_url: "https://woodpecker.co",
      domain: "woodpecker.co",
      country: "United States",
      city: "New York",
      industry: "Sales Automation",
      company_size: "51-200 employees",
      company_type: "SaaS",
      discovery_reason: "Outbound sales automation software expanding enterprise integrations and Next.js frontend"
    }
  ],
  ecommerce: [
    {
      name: "The Ridge",
      website_url: "https://ridge.com",
      domain: "ridge.com",
      country: "United States",
      city: "Santa Monica",
      industry: "DTC Everyday Carry",
      company_size: "51-200 employees",
      company_type: "E-Commerce",
      discovery_reason: "High-volume DTC brand scaling international store performance and custom Next.js storefront"
    },
    {
      name: "Chubbies",
      website_url: "https://chubbieshorts.com",
      domain: "chubbieshorts.com",
      country: "United States",
      city: "Austin",
      industry: "Apparel & Retail",
      company_size: "51-200 employees",
      company_type: "E-Commerce",
      discovery_reason: "Fast-growing apparel brand needing mobile checkout speed optimizations"
    },
    {
      name: "Brooklinen",
      website_url: "https://brooklinen.com",
      domain: "brooklinen.com",
      country: "United States",
      city: "New York",
      industry: "Home & Luxury Goods",
      company_size: "51-200 employees",
      company_type: "E-Commerce",
      discovery_reason: "Luxury home goods retailer upgrading web experience to headless commerce architecture"
    },
    {
      name: "Beardbrand",
      website_url: "https://beardbrand.com",
      domain: "beardbrand.com",
      country: "United States",
      city: "Austin",
      industry: "Men's Grooming",
      company_size: "11-50 employees",
      company_type: "E-Commerce",
      discovery_reason: "Leading grooming brand seeking custom quiz logic and tailored Next.js product customizer"
    },
    {
      name: "MVMT",
      website_url: "https://mvmt.com",
      domain: "mvmt.com",
      country: "United States",
      city: "Los Angeles",
      industry: "Watches & Accessories",
      company_size: "51-200 employees",
      company_type: "E-Commerce",
      discovery_reason: "Omnichannel lifestyle accessories brand requiring headless frontend maintenance"
    },
    {
      name: "Koala",
      website_url: "https://koala.com",
      domain: "koala.com",
      country: "Australia",
      city: "Sydney",
      industry: "Furniture & Living",
      company_size: "51-200 employees",
      company_type: "E-Commerce",
      discovery_reason: "Modern furniture retailer investing heavily in interactive 3D web configurations and React"
    }
  ],
  real_estate: [
    {
      name: "Betterhomes",
      website_url: "https://betterhomes.com",
      domain: "betterhomes.com",
      country: "United Arab Emirates",
      city: "Dubai",
      industry: "Real Estate & Brokerage",
      company_size: "51-200 employees",
      company_type: "Real Estate",
      discovery_reason: "Premier UAE real estate firm requiring bespoke property listings portal and automated lead CRM"
    },
    {
      name: "Haus & Haus",
      website_url: "https://hausandhaus.com",
      domain: "hausandhaus.com",
      country: "United Arab Emirates",
      city: "Dubai",
      industry: "Luxury Property Brokerage",
      company_size: "51-200 employees",
      company_type: "Real Estate",
      discovery_reason: "Top-tier Dubai real estate agency modernizing search filters, interactive maps, and client portal"
    },
    {
      name: "Allsopp & Allsopp",
      website_url: "https://allsoppandallsopp.com",
      domain: "allsoppandallsopp.com",
      country: "United Arab Emirates",
      city: "Dubai",
      industry: "Real Estate & Investments",
      company_size: "51-200 employees",
      company_type: "Real Estate",
      discovery_reason: "High-volume property developer and agency seeking full-stack web portal modernization"
    },
    {
      name: "D&B Properties",
      website_url: "https://dandbdubai.com",
      domain: "dandbdubai.com",
      country: "United Arab Emirates",
      city: "Dubai",
      industry: "Commercial & Residential Real Estate",
      company_size: "51-200 employees",
      company_type: "Real Estate",
      discovery_reason: "Full-service real estate company requiring automated WhatsApp lead capture and CRM sync"
    },
    {
      name: "Compass",
      website_url: "https://compass.com",
      domain: "compass.com",
      country: "United States",
      city: "New York",
      industry: "PropTech & Brokerage",
      company_size: "500+ employees",
      company_type: "PropTech",
      discovery_reason: "Leading technology-driven real estate platform utilizing modern React and Next.js portals"
    }
  ],
  general: [
    {
      name: "Cal.com",
      website_url: "https://cal.com",
      domain: "cal.com",
      country: "United States",
      city: "San Francisco",
      industry: "Open Source Scheduling SaaS",
      company_size: "11-50 employees",
      company_type: "SaaS",
      discovery_reason: "High-growth scheduling platform built on Next.js, React, and TypeScript"
    },
    {
      name: "Dub.co",
      website_url: "https://dub.co",
      domain: "dub.co",
      country: "United States",
      city: "San Francisco",
      industry: "Link Management & Analytics",
      company_size: "1-10 employees",
      company_type: "SaaS",
      discovery_reason: "Modern link infrastructure platform seeking senior developer augmentation"
    },
    {
      name: "Inngest",
      website_url: "https://inngest.com",
      domain: "inngest.com",
      country: "United States",
      city: "New York",
      industry: "Developer Tools & Workflows",
      company_size: "11-50 employees",
      company_type: "SaaS",
      discovery_reason: "Serverless queue and workflow automation platform scaling web SDKs and dashboard"
    },
    {
      name: "Trigger.dev",
      website_url: "https://trigger.dev",
      domain: "trigger.dev",
      country: "United Kingdom",
      city: "London",
      industry: "Developer Infrastructure",
      company_size: "1-10 employees",
      company_type: "SaaS",
      discovery_reason: "Background jobs platform for TypeScript looking to expand frontend analytics"
    },
    {
      name: "Liveblocks",
      website_url: "https://liveblocks.io",
      domain: "liveblocks.io",
      country: "United States",
      city: "San Francisco",
      industry: "Collaborative Software Infrastructure",
      company_size: "11-50 employees",
      company_type: "SaaS",
      discovery_reason: "Real-time collaborative infrastructure platform built with Next.js and React"
    }
  ]
};

function getFallbackPresetCompanies(
  preset: ProspectingPreset,
  existingDomains: Set<string>,
  limit: number
): DiscoveredCompanyCandidate[] {
  const catalog = CURATED_FALLBACK_CATALOG[preset] || CURATED_FALLBACK_CATALOG.appsumo_saas;
  const filtered = catalog.filter((c) => {
    const d = normalizeDomain(c.website_url);
    return d && !existingDomains.has(d);
  });

  // If preset items are all already in db, fallback to remaining across other presets
  if (filtered.length < limit) {
    const allPresets: ProspectingPreset[] = ["appsumo_saas", "ecommerce", "real_estate", "general"];
    for (const p of allPresets) {
      if (filtered.length >= limit) break;
      for (const item of CURATED_FALLBACK_CATALOG[p]) {
        const d = normalizeDomain(item.website_url);
        if (d && !existingDomains.has(d) && !filtered.some((x) => x.domain === d)) {
          filtered.push(item);
          if (filtered.length >= limit) break;
        }
      }
    }
  }

  return filtered.slice(0, limit);
}

export async function findTargetCompanies(
  campaign: B2BCampaign,
  existingDomains: Set<string>,
  limitOrOptions: number | CompanyFinderOptions = 10
): Promise<DiscoveredCompanyCandidate[]> {
  const limit = typeof limitOrOptions === "number" ? limitOrOptions : (limitOrOptions.limit || 10);
  const preset: ProspectingPreset = typeof limitOrOptions === "object" && limitOrOptions.preset ? limitOrOptions.preset : "general";

  let presetGuidance = "";
  if (preset === "appsumo_saas") {
    presetGuidance = `
TARGET SPECIALIZATION: AppSumo SaaS & Micro-Startups
- Focus heavily on active software tools, SaaS products, AI applications, and digital platforms featured on AppSumo, ProductHunt, or early-stage software launchpads.
- Target products that have customer traction but small core engineering teams where WebziFire's React/Next.js/Supabase engineering can accelerate their product roadmap, rebuild slow frontends, or add custom APIs.`;
  } else if (preset === "ecommerce") {
    presetGuidance = `
TARGET SPECIALIZATION: High-Growth E-Commerce & DTC Brands
- Focus on fast-growing e-commerce brands, retail platforms, and omnichannel merchants.
- Target brands with custom catalog, inventory, or speed bottlenecks where Next.js/Headless architectures dramatically improve checkout conversions.`;
  } else if (preset === "real_estate") {
    presetGuidance = `
TARGET SPECIALIZATION: High-Ticket Real Estate, PropTech & Architecture
- Focus on premier real estate agencies, property development firms, and brokerage portals in high-value markets (e.g., Dubai, US, UK, Pakistan).
- Target firms needing bespoke property search portals, CRM integrations, and interactive lead calculators.`;
  }

  const excludedDomainsSample = Array.from(existingDomains).slice(0, 100);
  const exclusionRule =
    excludedDomainsSample.length > 0
      ? `\nDO NOT include any of these domains (they are already in our CRM):\n${excludedDomainsSample.join(", ")}\n`
      : "";

  const prompt = `
You are the Target Company Discovery Agent for WebziFire, an elite international software development agency.

WebziFire Core Competencies:
- React.js, Next.js, Node.js, TypeScript, PostgreSQL, MongoDB, Supabase, Tailwind CSS
- Services: Custom full-stack web applications, SaaS platform development, Custom ERP & POS systems, API integrations, software maintenance, and senior developer staff augmentation.

Campaign Targeting Criteria:
- Target Countries: ${campaign.target_countries.join(", ")}
- Target Industries: ${campaign.target_industries.join(", ")}
- Target Company Sizes: ${campaign.company_sizes.join(", ")}
- Company Types: ${campaign.company_types.join(", ")}
- Relevant Tech Keywords: ${campaign.tech_keywords.join(", ")}
${presetGuidance}
${exclusionRule}
TASK:
Identify ${Math.max(limit * 2, 20)} real, verifiable, FRESH companies in ${campaign.target_countries.join(", ")} that fit these criteria and are NOT in the excluded domain list above.
Prioritize:
1. Growing SaaS businesses, digital tools, and tech startups building active web products.
2. Companies actively needing or using modern web technologies (React, Next.js, Node.js, TypeScript).
3. Businesses with clear, identifiable founders or technical decision-makers.

DO NOT invent fake domain names or fake companies. Output real, active businesses.

Output strict JSON with an array of objects matching:
{
  "companies": [
    {
      "name": "Acme Systems",
      "website_url": "https://acme.com",
      "country": "United States",
      "city": "Austin",
      "industry": "SaaS & Software",
      "company_size": "11-50 employees",
      "company_type": "SaaS",
      "discovery_reason": "High-growth B2B SaaS platform utilizing modern web architecture"
    }
  ]
}
`;

  try {
    const { data } = await callGeminiStructuredJson<{ companies: DiscoveredCompanyCandidate[] }>({
      prompt,
      jobType: "b2b_company_discovery",
      temperature: 0.45,
      timeoutMs: 9000,
      maxRetries: 0,
      maxModelAttempts: 4,
    });

    const uniqueCandidates: DiscoveredCompanyCandidate[] = [];
    const seenInBatch = new Set<string>();

    if (data && Array.isArray(data.companies)) {
      for (const c of data.companies) {
        if (!c.name || !c.website_url) continue;
        const domain = normalizeDomain(c.website_url);
        if (!domain) continue;

        if (!existingDomains.has(domain) && !seenInBatch.has(domain)) {
          seenInBatch.add(domain);
          uniqueCandidates.push({
            ...c,
            domain,
          });
          if (uniqueCandidates.length >= limit) break;
        }
      }
    }

    if (uniqueCandidates.length < limit) {
      const combinedExisting = new Set<string>(Array.from(existingDomains));
      seenInBatch.forEach((d) => combinedExisting.add(d));
      const topUp = getFallbackPresetCompanies(preset, combinedExisting, limit - uniqueCandidates.length);
      uniqueCandidates.push(...topUp);
    }

    if (uniqueCandidates.length === 0) {
      console.warn(`[companyFinder] AI discovery returned 0 new unique candidates for preset "${preset}". Falling back to curated catalog.`);
      return getFallbackPresetCompanies(preset, existingDomains, limit);
    }

    return uniqueCandidates;
  } catch (err) {
    console.warn(`[companyFinder] AI discovery threw an error (${err instanceof Error ? err.message : String(err)}). Engaging resilient target catalog.`);
    return getFallbackPresetCompanies(preset, existingDomains, limit);
  }
}
