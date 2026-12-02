import * as cheerio from "cheerio";
import { z } from "zod";
import {
  classifyPureFinance,
  detectLanguage,
  isMilanLocation,
  stripHtml,
} from "@/lib/classifier";
import type { FinanceFirmType, NormalizedJob } from "@/lib/types";
import type { ToolDefinition } from "../types";

const ItalianBankScrapeSchema = z.object({
  companyId: z.string().min(1),
  companyName: z.string().min(1),
  firmType: z.enum([
    "investment_bank",
    "commercial_bank",
    "asset_management",
    "private_equity_vc",
    "fintech_payments",
    "insurance",
    "big4_consulting",
    "market_infrastructure",
  ]),
  careersUrl: z.string().url(),
});

const FINANCE_LINK_HINT =
  /\b(analyst|associate|intern|stage|bank|finance|credit|risk|audit|treasury|wealth|asset|m&a|capital|advisory|compliance|controller|actuar|quant|trading|portfolio|investment|finanza|rischio|bilancio)\b/i;

/**
 * Self-hosted Italian / Milan Bank Career Portal Scraper.
 * Extracts schema.org JobPosting JSON-LD and finance job links from custom portals
 * (Intesa Sanpaolo, UniCredit, Mediobanca, Generali, Fineco, etc.).
 */
export const milanBanksScraperTool: ToolDefinition<
  typeof ItalianBankScrapeSchema,
  NormalizedJob[]
> = {
  id: "scraper.milan_banks.fetch",
  name: "Milan Italian Bank Portal Scraper",
  description:
    "Extracts job postings from custom Italian bank & insurance career portals using JSON-LD JobPosting metadata and career link heuristics.",
  category: "scraper",
  tags: ["scraper", "italian-banks", "milan", "json-ld", "custom-portal", "free"],
  rateLimitMs: 1000,
  costPerCallUsd: 0,
  inputSchema: ItalianBankScrapeSchema,
  async execute(input, ctx) {
    const res = await fetch(input.careersUrl, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "en-US,en;q=0.9,it;q=0.8",
      },
      signal: ctx.signal,
    });

    if (!res.ok) {
      throw new Error(`HTTP ${res.status} fetching ${input.careersUrl}`);
    }

    const html = await res.text();
    const $ = cheerio.load(html);
    const jobs: NormalizedJob[] = [];
    const seenUrls = new Set<string>();

    // 1. Prefer structured schema.org JobPosting JSON-LD
    $('script[type="application/ld+json"]').each((_, el) => {
      try {
        const parsed = JSON.parse($(el).text());
        const items = Array.isArray(parsed) ? parsed : [parsed];
        for (const item of items) {
          if (!item || item["@type"] !== "JobPosting") continue;
          const title = String(item.title ?? "").trim();
          if (!title) continue;
          const desc = stripHtml(String(item.description ?? ""));
          const loc =
            item.jobLocation?.address?.addressLocality ??
            item.jobLocation?.address?.addressRegion ??
            "Milan, Italy";
          const url = String(item.url ?? input.careersUrl);
          if (seenUrls.has(url)) continue;
          seenUrls.add(url);

          const classification = classifyPureFinance(title, null, desc);
          jobs.push({
            externalId: String(item.identifier?.value ?? url),
            companyId: input.companyId,
            companyName: input.companyName,
            firmType: input.firmType as FinanceFirmType,
            ats: "custom",
            title,
            location: String(loc),
            department: null,
            employmentType: item.employmentType ? String(item.employmentType) : null,
            url,
            applyUrl: url,
            descriptionText: desc,
            postedAt: item.datePosted ? String(item.datePosted) : null,
            language: detectLanguage(title, desc),
            vertical: classification.vertical,
            isMilan: isMilanLocation(String(loc), title),
            isPureFinance: classification.isPureFinance,
            financeScore: classification.financeScore,
            rawSource: input.careersUrl,
          });
        }
      } catch {
        // ignore malformed JSON-LD
      }
    });

    // 2. Fallback: extract finance-looking job links on the career page
    if (jobs.length === 0) {
      $("a[href]").each((_, el) => {
        if (jobs.length >= 25) return;
        const text = $(el).text().replace(/\s+/g, " ").trim();
        const href = $(el).attr("href");
        if (!href || text.length < 10 || text.length > 140) return;
        if (!FINANCE_LINK_HINT.test(text)) return;

        let absUrl: string;
        try {
          absUrl = new URL(href, input.careersUrl).toString();
        } catch {
          return;
        }
        if (seenUrls.has(absUrl)) return;
        seenUrls.add(absUrl);

        const classification = classifyPureFinance(text, null, text);
        if (!classification.isPureFinance) return;

        jobs.push({
          externalId: absUrl,
          companyId: input.companyId,
          companyName: input.companyName,
          firmType: input.firmType as FinanceFirmType,
          ats: "custom",
          title: text,
          location: "Milan, Italy",
          department: null,
          employmentType: null,
          url: absUrl,
          applyUrl: absUrl,
          descriptionText: `${text} — extracted from ${input.companyName} careers portal.`,
          postedAt: null,
          language: detectLanguage(text, ""),
          vertical: classification.vertical,
          isMilan: true,
          isPureFinance: true,
          financeScore: classification.financeScore,
          rawSource: input.careersUrl,
        });
      });
    }

    return jobs;
  },
};
