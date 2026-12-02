import * as cheerio from "cheerio";
import { z } from "zod";
import type { ToolDefinition } from "../types";

const WebExtractInputSchema = z.object({
  url: z.string().url(),
  maxChars: z.number().int().min(500).max(50000).default(15000),
});

export interface WebExtractOutput {
  url: string;
  title: string;
  text: string;
  jsonLdJobPostings: Array<Record<string, unknown>>;
  links: Array<{ text: string; href: string }>;
}

/**
 * Self-hosted web page and JobPosting JSON-LD extractor.
 * Extracts clean text, links, and schema.org JobPosting JSON-LD from any career page.
 */
export const webExtractTool: ToolDefinition<
  typeof WebExtractInputSchema,
  WebExtractOutput
> = {
  id: "scraper.webpage.extract",
  name: "Webpage & JobPosting Extractor",
  description:
    "Fetches a web page and extracts clean readable text, links, and embedded schema.org JobPosting JSON-LD metadata.",
  category: "scraper",
  tags: ["scraper", "html", "json-ld", "career-page", "free"],
  rateLimitMs: 500,
  costPerCallUsd: 0,
  inputSchema: WebExtractInputSchema,
  async execute(input, ctx) {
    const res = await fetch(input.url, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml",
      },
      signal: ctx.signal,
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} fetching ${input.url}`);
    }

    const html = await res.text();
    const $ = cheerio.load(html);

    const jsonLdJobPostings: Array<Record<string, unknown>> = [];
    $('script[type="application/ld+json"]').each((_, el) => {
      try {
        const parsed = JSON.parse($(el).text());
        const items = Array.isArray(parsed) ? parsed : [parsed];
        for (const item of items) {
          if (item && item["@type"] === "JobPosting") {
            jsonLdJobPostings.push(item as Record<string, unknown>);
          }
        }
      } catch {
        // ignore malformed json-ld
      }
    });

    const title = $("title").first().text().trim();
    const links: Array<{ text: string; href: string }> = [];
    $("a[href]").each((_, el) => {
      const href = $(el).attr("href");
      const text = $(el).text().replace(/\s+/g, " ").trim();
      if (href && text && links.length < 150) {
        try {
          const abs = new URL(href, input.url).toString();
          links.push({ text, href: abs });
        } catch {
          // skip invalid href
        }
      }
    });

    $("script, style, noscript, svg, nav, footer").remove();
    const text = $("body")
      .text()
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, input.maxChars);

    return {
      url: input.url,
      title,
      text,
      jsonLdJobPostings,
      links,
    };
  },
};
