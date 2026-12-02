import { z } from "zod";
import {
  classifyPureFinance,
  detectLanguage,
  isMilanLocation,
  stripHtml,
} from "@/lib/classifier";
import type { AtsProvider, FinanceFirmType, NormalizedJob } from "@/lib/types";
import type { ToolDefinition } from "../types";

const USER_AGENT =
  "CercFin/0.1 (+https://github.com/cercfin; Milan Finance Job Aggregator)";

const CommonCompanyMetaSchema = z.object({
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
});

function buildNormalizedJob(params: {
  externalId: string;
  companyId: string;
  companyName: string;
  firmType: FinanceFirmType;
  ats: AtsProvider;
  title: string;
  location: string;
  department: string | null;
  employmentType: string | null;
  url: string;
  applyUrl: string;
  descriptionText: string;
  postedAt: string | null;
  rawSource: string;
}): NormalizedJob {
  const isMilan = isMilanLocation(params.location, params.title);
  const classification = classifyPureFinance(
    params.title,
    params.department,
    params.descriptionText
  );
  const language = detectLanguage(params.title, params.descriptionText);

  return {
    ...params,
    language,
    isMilan,
    isPureFinance: classification.isPureFinance,
    vertical: classification.vertical,
    financeScore: classification.financeScore,
  };
}

// 1. GREENHOUSE
const GreenhouseInputSchema = CommonCompanyMetaSchema.extend({
  boardSlug: z.string().min(1),
});

export const greenhouseFetchTool: ToolDefinition<
  typeof GreenhouseInputSchema,
  NormalizedJob[]
> = {
  id: "ats.greenhouse.fetch",
  name: "Greenhouse Board Fetcher",
  description:
    "Fetches live job postings from a public Greenhouse job board JSON API.",
  category: "ats",
  tags: ["ats", "greenhouse", "jobs", "json", "free"],
  rateLimitMs: 300,
  costPerCallUsd: 0,
  inputSchema: GreenhouseInputSchema,
  async execute(input, ctx) {
    const endpoint = `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(
      input.boardSlug
    )}/jobs?content=true`;
    const res = await fetch(endpoint, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: ctx.signal,
    });
    if (!res.ok) {
      throw new Error(`Greenhouse ${input.boardSlug} HTTP ${res.status}`);
    }
    const payload = (await res.json()) as {
      jobs?: Array<{
        id: number | string;
        title?: string;
        location?: { name?: string };
        absolute_url?: string;
        updated_at?: string;
        content?: string;
        departments?: Array<{ name?: string }>;
      }>;
    };

    return (payload.jobs ?? []).map((j) => {
      const descriptionText = stripHtml(j.content ?? "");
      const url = j.absolute_url ?? "";
      return buildNormalizedJob({
        externalId: String(j.id),
        companyId: input.companyId,
        companyName: input.companyName,
        firmType: input.firmType,
        ats: "greenhouse",
        title: j.title ?? "Untitled Role",
        location: j.location?.name ?? "Unknown",
        department: j.departments?.[0]?.name ?? null,
        employmentType: null,
        url,
        applyUrl: url,
        descriptionText,
        postedAt: j.updated_at ?? null,
        rawSource: endpoint,
      });
    });
  },
};

// 2. LEVER
const LeverInputSchema = CommonCompanyMetaSchema.extend({
  boardSlug: z.string().min(1),
});

export const leverFetchTool: ToolDefinition<
  typeof LeverInputSchema,
  NormalizedJob[]
> = {
  id: "ats.lever.fetch",
  name: "Lever Board Fetcher",
  description:
    "Fetches live job postings from a public Lever postings JSON endpoint.",
  category: "ats",
  tags: ["ats", "lever", "jobs", "json", "free"],
  rateLimitMs: 300,
  costPerCallUsd: 0,
  inputSchema: LeverInputSchema,
  async execute(input, ctx) {
    const endpoint = `https://api.lever.co/v0/postings/${encodeURIComponent(
      input.boardSlug
    )}?mode=json`;
    const res = await fetch(endpoint, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: ctx.signal,
    });
    if (!res.ok) {
      throw new Error(`Lever ${input.boardSlug} HTTP ${res.status}`);
    }
    const items = (await res.json()) as Array<{
      id: string;
      text?: string;
      hostedUrl?: string;
      applyUrl?: string;
      createdAt?: number;
      descriptionPlain?: string;
      description?: string;
      categories?: {
        location?: string;
        department?: string;
        team?: string;
        commitment?: string;
      };
    }>;

    return (Array.isArray(items) ? items : []).map((j) =>
      buildNormalizedJob({
        externalId: j.id,
        companyId: input.companyId,
        companyName: input.companyName,
        firmType: input.firmType,
        ats: "lever",
        title: j.text ?? "Untitled Role",
        location: j.categories?.location ?? "Unknown",
        department: j.categories?.department ?? j.categories?.team ?? null,
        employmentType: j.categories?.commitment ?? null,
        url: j.hostedUrl ?? "",
        applyUrl: j.applyUrl ?? j.hostedUrl ?? "",
        descriptionText:
          j.descriptionPlain ?? stripHtml(j.description ?? ""),
        postedAt: j.createdAt ? new Date(j.createdAt).toISOString() : null,
        rawSource: endpoint,
      })
    );
  },
};

// 3. ASHBY
const AshbyInputSchema = CommonCompanyMetaSchema.extend({
  boardSlug: z.string().min(1),
});

export const ashbyFetchTool: ToolDefinition<
  typeof AshbyInputSchema,
  NormalizedJob[]
> = {
  id: "ats.ashby.fetch",
  name: "Ashby Board Fetcher",
  description:
    "Fetches live job postings from a public AshbyHQ job board API.",
  category: "ats",
  tags: ["ats", "ashby", "jobs", "json", "free"],
  rateLimitMs: 300,
  costPerCallUsd: 0,
  inputSchema: AshbyInputSchema,
  async execute(input, ctx) {
    const endpoint = `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(
      input.boardSlug
    )}`;
    const res = await fetch(endpoint, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: ctx.signal,
    });
    if (!res.ok) {
      throw new Error(`Ashby ${input.boardSlug} HTTP ${res.status}`);
    }
    const payload = (await res.json()) as {
      jobs?: Array<{
        id: string;
        title?: string;
        location?: string;
        department?: string;
        team?: string;
        employmentType?: string;
        jobUrl?: string;
        applyUrl?: string;
        publishedAt?: string;
        descriptionPlain?: string;
        descriptionHtml?: string;
      }>;
    };

    return (payload.jobs ?? []).map((j) =>
      buildNormalizedJob({
        externalId: j.id,
        companyId: input.companyId,
        companyName: input.companyName,
        firmType: input.firmType,
        ats: "ashby",
        title: j.title ?? "Untitled Role",
        location: j.location ?? "Unknown",
        department: j.department ?? j.team ?? null,
        employmentType: j.employmentType ?? null,
        url: j.jobUrl ?? "",
        applyUrl: j.applyUrl ?? j.jobUrl ?? "",
        descriptionText:
          j.descriptionPlain ?? stripHtml(j.descriptionHtml ?? ""),
        postedAt: j.publishedAt ?? null,
        rawSource: endpoint,
      })
    );
  },
};

// 4. SMARTRECRUITERS
const SmartRecruitersInputSchema = CommonCompanyMetaSchema.extend({
  boardSlug: z.string().min(1),
  query: z.string().optional(),
});

export const smartRecruitersFetchTool: ToolDefinition<
  typeof SmartRecruitersInputSchema,
  NormalizedJob[]
> = {
  id: "ats.smartrecruiters.fetch",
  name: "SmartRecruiters Board Fetcher",
  description:
    "Fetches live job postings from a public SmartRecruiters company postings API.",
  category: "ats",
  tags: ["ats", "smartrecruiters", "jobs", "json", "free"],
  rateLimitMs: 350,
  costPerCallUsd: 0,
  inputSchema: SmartRecruitersInputSchema,
  async execute(input, ctx) {
    const qs = new URLSearchParams({ limit: "100" });
    if (input.query) qs.set("q", input.query);
    const endpoint = `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(
      input.boardSlug
    )}/postings?${qs.toString()}`;

    const res = await fetch(endpoint, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: ctx.signal,
    });
    if (!res.ok) {
      throw new Error(`SmartRecruiters ${input.boardSlug} HTTP ${res.status}`);
    }
    const payload = (await res.json()) as {
      content?: Array<{
        id: string;
        name?: string;
        releasedDate?: string;
        location?: { city?: string; region?: string; country?: string };
        department?: { label?: string };
        typeOfEmployment?: { label?: string };
        ref?: string;
      }>;
    };

    return (payload.content ?? []).map((j) => {
      const locParts = [
        j.location?.city,
        j.location?.region,
        j.location?.country?.toUpperCase(),
      ].filter(Boolean);
      const url = `https://jobs.smartrecruiters.com/${encodeURIComponent(
        input.boardSlug
      )}/${encodeURIComponent(j.id)}`;
      return buildNormalizedJob({
        externalId: j.id,
        companyId: input.companyId,
        companyName: input.companyName,
        firmType: input.firmType,
        ats: "smartrecruiters",
        title: j.name ?? "Untitled Role",
        location: locParts.join(", ") || "Unknown",
        department: j.department?.label ?? null,
        employmentType: j.typeOfEmployment?.label ?? null,
        url,
        applyUrl: url,
        descriptionText: `${j.name ?? ""} ${j.department?.label ?? ""}`,
        postedAt: j.releasedDate ?? null,
        rawSource: endpoint,
      });
    });
  },
};

// 5. WORKDAY CXS (used by major global banks, asset managers, insurers)
const WorkdayInputSchema = CommonCompanyMetaSchema.extend({
  host: z.string().min(1),
  tenant: z.string().min(1),
  site: z.string().min(1),
  searchText: z.string().default("Milan"),
  limit: z.number().int().min(1).max(50).default(20),
});

export const workdayFetchTool: ToolDefinition<
  typeof WorkdayInputSchema,
  NormalizedJob[]
> = {
  id: "ats.workday.fetch",
  name: "Workday CXS Job Fetcher",
  description:
    "Queries a company's public Workday CXS jobs endpoint (used by major global banks and asset managers).",
  category: "ats",
  tags: ["ats", "workday", "banks", "jobs", "json", "free"],
  rateLimitMs: 500,
  costPerCallUsd: 0,
  inputSchema: WorkdayInputSchema,
  async execute(input, ctx) {
    const endpoint = `https://${input.host}/wday/cxs/${encodeURIComponent(
      input.tenant
    )}/${encodeURIComponent(input.site)}/jobs`;

    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "User-Agent": USER_AGENT,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        appliedFacets: {},
        limit: input.limit,
        offset: 0,
        searchText: input.searchText,
      }),
      signal: ctx.signal,
    });

    if (!res.ok) {
      throw new Error(`Workday ${input.tenant}/${input.site} HTTP ${res.status}`);
    }

    const payload = (await res.json()) as {
      jobPostings?: Array<{
        title?: string;
        externalPath?: string;
        locationsText?: string;
        postedOn?: string;
        bulletFields?: string[];
      }>;
    };

    const basePublicUrl = `https://${input.host}/en-US/${input.site}`;

    return (payload.jobPostings ?? []).map((j, idx) => {
      const externalPath = j.externalPath ?? `job-${idx}`;
      const url = externalPath.startsWith("http")
        ? externalPath
        : `${basePublicUrl}${externalPath}`;
      return buildNormalizedJob({
        externalId: externalPath,
        companyId: input.companyId,
        companyName: input.companyName,
        firmType: input.firmType,
        ats: "workday",
        title: j.title ?? "Untitled Role",
        location: j.locationsText ?? input.searchText,
        department: null,
        employmentType: null,
        url,
        applyUrl: url,
        descriptionText: [j.title, j.locationsText, ...(j.bulletFields ?? [])]
          .filter(Boolean)
          .join(" | "),
        postedAt: null,
        rawSource: endpoint,
      });
    });
  },
};
