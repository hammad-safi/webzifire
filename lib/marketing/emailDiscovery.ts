import dns from "dns/promises";
import { normalizeDomain } from "./verifier";

const BLOCKED_EMAIL_FRAGMENTS = [
  "noreply",
  "no-reply",
  "donotreply",
  "do-not-reply",
  "mailer-daemon",
  "example.com",
  "domain.com",
  "sentry.io",
  "wixpress.com",
  "yourdomain",
  "email.com",
  "test@",
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".svg",
  ".webp",
  ".woff",
  ".css",
  ".js"
];

/**
 * Checks whether a domain has valid DNS MX mail exchange records before attempting SMTP dispatch.
 */
export async function verifyDomainHasMx(domainOrEmail: string): Promise<{
  hasMx: boolean;
  mxHost?: string;
  domain: string;
}> {
  const domain = domainOrEmail.includes("@")
    ? domainOrEmail.split("@")[1].trim().toLowerCase()
    : normalizeDomain(domainOrEmail);

  if (!domain || !domain.includes(".")) {
    return { hasMx: false, domain };
  }

  try {
    const mxRecords = await Promise.race([
      dns.resolveMx(domain),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 2000)),
    ]);

    if (Array.isArray(mxRecords) && mxRecords.length > 0) {
      const sorted = [...mxRecords].sort((a, b) => a.priority - b.priority);
      return { hasMx: true, mxHost: sorted[0]?.exchange, domain };
    }

    // RFC 5321 fallback: check A record if MX absent
    const aRecords = await Promise.race([
      dns.resolve4(domain),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
    ]);

    if (Array.isArray(aRecords) && aRecords.length > 0) {
      return { hasMx: false, domain }; // Has web A record, no dedicated mail MX
    }

    return { hasMx: false, domain };
  } catch {
    return { hasMx: false, domain };
  }
}

export interface SiteContactInfo {
  emails: string[];
  personLinkedInUrls: string[];
  companyLinkedInUrl?: string;
}

const INVALID_LINKEDIN_SLUGS = new Set([
  "share",
  "sharing",
  "company",
  "school",
  "in",
  "pub",
  "feed",
  "jobs",
  "learning",
  "sales",
  "recruiter",
  "placeholder",
]);

export function isDirectLinkedInProfileUrl(url?: string | null): boolean {
  if (!url || typeof url !== "string") return false;
  const trimmed = url.trim();
  if (/search\/results|\.\.\.|alex-mercer|example|john-doe/i.test(trimmed)) return false;
  const match = trimmed.match(
    /^https?:\/\/(?:[a-z]{2,3}\.)?linkedin\.com\/in\/([a-zA-Z0-9._%-]{2,90})\/?(?:\?.*)?$/i
  );
  if (!match) return false;
  return !INVALID_LINKEDIN_SLUGS.has(match[1].toLowerCase());
}

export function isDirectLinkedInCompanyUrl(url?: string | null): boolean {
  if (!url || typeof url !== "string") return false;
  const trimmed = url.trim();
  if (/search\/results|\.\.\.|example/i.test(trimmed)) return false;
  const match = trimmed.match(
    /^https?:\/\/(?:[a-z]{2,3}\.)?linkedin\.com\/company\/([a-zA-Z0-9._%-]{2,90})(?:\/people)?\/?(?:\?.*)?$/i
  );
  if (!match) return false;
  const slug = match[1].toLowerCase();
  return !INVALID_LINKEDIN_SLUGS.has(slug) && slug !== "linkedin";
}

/**
 * Fetches public homepage, /contact, /about, and /team pages (2s cap)
 * to extract real published emails AND direct LinkedIn profile/company URLs.
 */
export async function extractSiteContactInfo(
  websiteUrl: string,
  domain: string
): Promise<SiteContactInfo> {
  const cleanDomain = normalizeDomain(domain || websiteUrl);
  if (!cleanDomain) return { emails: [], personLinkedInUrls: [] };

  const baseUrl = websiteUrl.startsWith("http")
    ? websiteUrl.replace(/\/+$/, "")
    : `https://${cleanDomain}`;

  const urls = [
    baseUrl,
    `${baseUrl}/contact`,
    `${baseUrl}/about`,
    `${baseUrl}/about-us`,
    `${baseUrl}/team`,
  ];

  const fetchHtml = async (url: string): Promise<string> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2000);
    try {
      const res = await fetch(url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; WebziFireBot/1.0; +https://webzifire.com)",
          Accept: "text/html,application/xhtml+xml",
        },
        redirect: "follow",
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!res.ok) return "";
      const text = await res.text();
      return text.slice(0, 220000);
    } catch {
      clearTimeout(timer);
      return "";
    }
  };

  const pages = await Promise.all(urls.map(fetchHtml));
  const combined = pages.join("\n");
  if (!combined) return { emails: [], personLinkedInUrls: [] };

  const matches = combined.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,15}/g) || [];
  const seen = new Set<string>();
  const domainMatches: string[] = [];
  const otherMatches: string[] = [];

  for (const raw of matches) {
    const email = raw.toLowerCase().trim();
    if (seen.has(email)) continue;
    if (BLOCKED_EMAIL_FRAGMENTS.some((frag) => email.includes(frag))) continue;
    if (email.length > 80) continue;
    seen.add(email);

    const emailDomain = email.split("@")[1];
    if (emailDomain === cleanDomain || emailDomain.endsWith(`.${cleanDomain}`)) {
      domainMatches.push(email);
    } else {
      otherMatches.push(email);
    }
  }

  const rawLinkedIn =
    combined.match(
      /https?:\/\/(?:[a-z]{2,3}\.)?linkedin\.com\/(?:in|company)\/[a-zA-Z0-9._%-]{2,90}/gi
    ) || [];

  const personSeen = new Set<string>();
  const personLinkedInUrls: string[] = [];
  let companyLinkedInUrl: string | undefined;

  for (const rawUrl of rawLinkedIn) {
    const cleaned = rawUrl.replace(/\/+$/, "").split("?")[0];
    if (isDirectLinkedInProfileUrl(cleaned)) {
      const normalized = cleaned.replace(/^http:\/\//i, "https://");
      if (!personSeen.has(normalized.toLowerCase())) {
        personSeen.add(normalized.toLowerCase());
        personLinkedInUrls.push(normalized);
      }
    } else if (!companyLinkedInUrl && isDirectLinkedInCompanyUrl(cleaned)) {
      companyLinkedInUrl = cleaned.replace(/^http:\/\//i, "https://");
    }
  }

  return {
    emails: [...domainMatches, ...otherMatches].slice(0, 5),
    personLinkedInUrls: personLinkedInUrls.slice(0, 5),
    companyLinkedInUrl,
  };
}

/**
 * Fetches public homepage and /contact page (1.8s cap) to extract real published emails
 * instead of guessing unverified `hello@domain` mailboxes.
 */
export async function extractSitePublicEmails(
  websiteUrl: string,
  domain: string
): Promise<string[]> {
  const info = await extractSiteContactInfo(websiteUrl, domain);
  return info.emails;
}
