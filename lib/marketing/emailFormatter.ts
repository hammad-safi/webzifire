export const WEBZIFIRE_CONTACT = {
  senderName: "Hammad Khan",
  roleTitle: "Founder | WebziFire",
  phone: "+92 314 5660928",
  email: "inquire@webzifire.com",
  website: "webzifire.com",
  websiteUrl: "https://webzifire.com",
} as const;

export const WEBZIFIRE_SIGNATURE_TEXT = [
  "Best regards,",
  "",
  WEBZIFIRE_CONTACT.senderName,
  WEBZIFIRE_CONTACT.roleTitle,
  WEBZIFIRE_CONTACT.phone,
  WEBZIFIRE_CONTACT.email,
  WEBZIFIRE_CONTACT.website,
].join("\n");

export const OPT_OUT_PS_LINE =
  "PS: If you're not the right person or this isn't on your roadmap, just reply 'opt-out' and I won't reach out again.";

export type NicheVertical = "real_estate" | "ecommerce" | "saas" | "general";

export interface NicheServiceCopy {
  vertical: NicheVertical;
  introLine: string;
  serviceOverview: string;
  capabilitiesLine: string;
  followUpHighlight: string;
}

export function detectNicheVertical(
  industry?: string | null,
  contextText?: string | null
): NicheVertical {
  const combined = `${industry || ""} ${contextText || ""}`.toLowerCase();

  if (
    /real estate|proptech|property|brokerage|realty|housing|architecture|mortgage/.test(
      combined
    )
  ) {
    return "real_estate";
  }

  if (
    /e-commerce|ecommerce|retail|shopify|dtc|storefront|apparel|furniture|commerce|restaurant ordering|pos/.test(
      combined
    )
  ) {
    return "ecommerce";
  }

  if (
    /saas|software|cloud|developer|api|analytics|crm|productivity|automation|ai|fintech|edtech|career/.test(
      combined
    )
  ) {
    return "saas";
  }

  return "general";
}

export function getNicheServiceCopy(params: {
  companyName: string;
  industry?: string | null;
  contextText?: string | null;
}): NicheServiceCopy {
  const name = params.companyName || "your company";
  const vertical = detectNicheVertical(params.industry, params.contextText);

  if (vertical === "real_estate") {
    return {
      vertical,
      introLine: `I recently explored ${name} and noticed your work in real estate and property services.`,
      serviceOverview:
        "At WebziFire, we build modern software and digital platforms tailored for real estate agencies and property developers.",
      capabilitiesLine:
        "Our team can help with custom property listing portals, interactive search and map experiences, CRM and WhatsApp lead automation, and client dashboards.",
      followUpHighlight:
        "custom property portals, automated WhatsApp/CRM lead capture, and high-speed listing platforms",
    };
  }

  if (vertical === "ecommerce") {
    return {
      vertical,
      introLine: `I recently explored ${name} and was interested in your brand and online customer experience.`,
      serviceOverview:
        "At WebziFire, we build high-converting web storefronts and custom backend systems for growing commerce brands.",
      capabilitiesLine:
        "Our team can help with fast Next.js storefronts, custom checkout and ordering flows, inventory syncing, and third-party API integrations.",
      followUpHighlight:
        "headless storefronts, custom checkout flows, and inventory or API integrations",
    };
  }

  if (vertical === "saas") {
    return {
      vertical,
      introLine: `I recently explored ${name} and was interested in your software product.`,
      serviceOverview:
        "At WebziFire, we provide modern software development solutions for growing technology businesses.",
      capabilitiesLine:
        "Our team can help with product development, React and Next.js web applications, backend infrastructure, and custom integrations.",
      followUpHighlight:
        "product feature delivery, React/Next.js frontend performance, and scalable backend APIs",
    };
  }

  return {
    vertical,
    introLine: `I recently explored ${name} and was interested in what your team is building.`,
    serviceOverview:
      "At WebziFire, we provide modern software development solutions for growing businesses.",
    capabilitiesLine:
      "Our team can help with custom web applications, backend infrastructure, internal business portals, and custom integrations.",
    followUpHighlight:
      "custom web portals, backend infrastructure, and third-party integrations",
  };
}

export function extractGreetingName(contactName?: string | null): string {
  const raw = (contactName || "").trim();
  if (!raw || /founder lead|decision-maker|engineering \/|team/i.test(raw)) {
    return "Team";
  }
  const first = raw.split(/\s+/)[0];
  return first && first.length >= 2 ? first : "Team";
}

export function buildSpaciousColdEmail(params: {
  companyName: string;
  contactName?: string | null;
  industry?: string | null;
  contextText?: string | null;
}): string {
  const greetingName = extractGreetingName(params.contactName);
  const niche = getNicheServiceCopy({
    companyName: params.companyName,
    industry: params.industry,
    contextText: params.contextText,
  });

  return [
    `Hi ${greetingName},`,
    niche.introLine,
    niche.serviceOverview,
    niche.capabilitiesLine,
    "I'd be happy to discuss whether there's an opportunity to work together.",
    WEBZIFIRE_SIGNATURE_TEXT,
    OPT_OUT_PS_LINE,
  ].join("\n\n");
}

export function buildSpaciousFollowUpEmail(params: {
  companyName: string;
  contactName?: string | null;
  industry?: string | null;
  contextText?: string | null;
}): string {
  const greetingName = extractGreetingName(params.contactName);
  const niche = getNicheServiceCopy({
    companyName: params.companyName,
    industry: params.industry,
    contextText: params.contextText,
  });

  return [
    `Hi ${greetingName},`,
    `Just following up on my previous note regarding ${params.companyName}.`,
    `If your team is exploring ${niche.followUpHighlight} over the next quarter, I'd be glad to share how WebziFire can support your roadmap.`,
    WEBZIFIRE_SIGNATURE_TEXT,
    OPT_OUT_PS_LINE,
  ].join("\n\n");
}

/**
 * Normalizes AI-generated or edited cold emails so they preserve the clean
 * Spacious paragraph layout, strip unwanted Nexora ERP references / signature typos,
 * and include phone + email + website consistently.
 */
export function normalizeToSpaciousEmailBody(rawText: string): string {
  if (!rawText) return "";

  let text = rawText.replace(/\r\n/g, "\n").trim();

  // Fix legacy signature typos
  text = text
    .replace(/Founder\s*&\s*Full[-\s]*Lead\s*Lead/gi, WEBZIFIRE_CONTACT.roleTitle)
    .replace(/Founder\s*&\s*Full[-\s]*Stack\s*Lead/gi, WEBZIFIRE_CONTACT.roleTitle)
    .replace(/[ \t]{2,}/g, " ");

  // Extract opt-out and old signature BEFORE paragraph/greeting parsing
  text = text
    .replace(/\n*PS:\s*If you're not the right person[^\n]*/gi, "")
    .trim();

  text = text
    .replace(
      /\n*(?:Best regards|Warm regards|Regards|Sincerely|Thanks),[\s\S]*$/i,
      ""
    )
    .trim();

  // Extract greeting line BEFORE removing Nexora sentences so greeting is never eaten
  const greetingMatch = text.match(/^((?:Hi|Hello|Hey)\s+[^,\n]+,)\s*([\s\S]*)$/i);
  let bodyPart = text;
  let greetingLine = "";
  if (greetingMatch) {
    greetingLine = greetingMatch[1].trim();
    bodyPart = greetingMatch[2].trim();
  }

  // Filter out any sentence mentioning Nexora / Nexora ERP cleanly while preserving surrounding copy
  bodyPart = bodyPart
    .split(/\n{2,}/)
    .map((block) =>
      block
        .replace(/\n+/g, " ")
        .split(/(?<=[.!?])\s+/)
        .map((s) => s.trim())
        .filter((s) => Boolean(s) && !/\bNexora(?:\s+ERP)?\b/i.test(s))
        .join("\n\n")
    )
    .filter(Boolean)
    .join("\n\n");

  // Re-break single dense blocks cleanly into spacious paragraphs
  if (bodyPart && !bodyPart.includes("\n\n") && bodyPart.length > 160) {
    bodyPart = bodyPart
      .split(/(?<=[.!?])\s+(?=[A-Z])/)
      .map((s) => s.trim())
      .filter(Boolean)
      .join("\n\n");
  }

  const sections = [greetingLine, bodyPart, WEBZIFIRE_SIGNATURE_TEXT, OPT_OUT_PS_LINE].filter(
    Boolean
  );

  return sections.join("\n\n").replace(/\n{3,}/g, "\n\n").trim();
}

function escapeHtmlBasic(str: string): string {
  return (str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Converts clean spacious plain-text email copy into explicit HTML <p> paragraphs
 * so Gmail, Outlook, and Apple Mail NEVER collapse blank lines into a single wall of text.
 */
export function renderSpaciousEmailHtml(subject: string, cleanContent: string): string {
  const normalized = cleanContent.replace(/\r\n/g, "\n").trim();
  const paragraphs = normalized
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean);

  const htmlParagraphs = paragraphs
    .map((block, index) => {
      const isPs = /^PS:/i.test(block);
      const isLast = index === paragraphs.length - 1;
      const lines = block.split("\n").map((line) => {
        const trimmed = line.trim();
        if (trimmed === WEBZIFIRE_CONTACT.website) {
          return `<a href="${WEBZIFIRE_CONTACT.websiteUrl}" style="color:#1e1e1e;text-decoration:underline;">${WEBZIFIRE_CONTACT.website}</a>`;
        }
        if (trimmed === WEBZIFIRE_CONTACT.email) {
          return `<a href="mailto:${WEBZIFIRE_CONTACT.email}" style="color:#1e1e1e;text-decoration:none;">${WEBZIFIRE_CONTACT.email}</a>`;
        }
        return escapeHtmlBasic(trimmed);
      });

      const marginBottom = isLast ? "0" : "15px";
      const extraStyle = isPs ? "font-size:13px;color:#555555;margin-top:6px;" : "";
      return `  <p style="margin:0 0 ${marginBottom} 0;padding:0;line-height:1.65;${extraStyle}">${lines.join(
        "<br />\n    "
      )}</p>`;
    })
    .join("\n");

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>${escapeHtmlBasic(subject)}</title>
</head>
<body style="margin:0;padding:24px;background-color:#ffffff;color:#1e1e1e;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.65;">
  <div style="max-width:620px;">
${htmlParagraphs}
  </div>
</body>
</html>`;
}
