import { MILAN_FINANCE_COMPANIES } from "@/data/milan-finance-companies";
import { recordSyncRun, upsertJobs } from "./db";
import type { NormalizedJob, TargetCompany } from "./types";
import { ensureToolsRegistered, toolRegistry } from "@/tools";

export interface SyncSummary {
  runId: number;
  startedAt: string;
  finishedAt: string;
  companiesChecked: number;
  totalFetched: number;
  milanMatched: number;
  milanFinanceMatched: number;
  newJobsInserted: number;
  updatedJobs: number;
  perCompany: Array<{
    companyId: string;
    companyName: string;
    ats: string;
    fetched: number;
    milanFinance: number;
    durationMs: number;
    error?: string;
  }>;
}

async function fetchCompanyViaTool(
  company: TargetCompany,
  signal?: AbortSignal
) {
  const baseInput = {
    companyId: company.id,
    companyName: company.name,
    firmType: company.firmType,
  };

  switch (company.ats) {
    case "greenhouse":
      return toolRegistry.invoke<NormalizedJob[]>(
        "ats.greenhouse.fetch",
        {
          ...baseInput,
          boardSlug: company.boardSlug,
        },
        signal
      );
    case "lever":
      return toolRegistry.invoke<NormalizedJob[]>(
        "ats.lever.fetch",
        {
          ...baseInput,
          boardSlug: company.boardSlug,
        },
        signal
      );
    case "ashby":
      return toolRegistry.invoke<NormalizedJob[]>(
        "ats.ashby.fetch",
        {
          ...baseInput,
          boardSlug: company.boardSlug,
        },
        signal
      );
    case "smartrecruiters":
      return toolRegistry.invoke<NormalizedJob[]>(
        "ats.smartrecruiters.fetch",
        {
          ...baseInput,
          boardSlug: company.boardSlug,
          query: "Milan",
        },
        signal
      );
    case "workday":
      if (!company.workday) {
        return {
          ok: false,
          toolId: "ats.workday.fetch",
          requestId: "",
          durationMs: 0,
          error: "Missing Workday host/tenant/site configuration",
        };
      }
      return toolRegistry.invoke<NormalizedJob[]>(
        "ats.workday.fetch",
        {
          ...baseInput,
          host: company.workday.host,
          tenant: company.workday.tenant,
          site: company.workday.site,
          searchText: "Milan",
          limit: 20,
        },
        signal
      );
    case "custom":
      return toolRegistry.invoke<NormalizedJob[]>(
        "scraper.milan_banks.fetch",
        {
          ...baseInput,
          careersUrl: company.careersUrl,
        },
        signal
      );
    default:
      return null;
  }
}

export async function runMilanFinanceSync(
  companyIds?: string[],
  includeCustomPortals = true
): Promise<SyncSummary> {
  ensureToolsRegistered();

  const startedAt = new Date().toISOString();
  const targets = MILAN_FINANCE_COMPANIES.filter(
    (c) =>
      (includeCustomPortals || c.ats !== "custom") &&
      (!companyIds || companyIds.length === 0 || companyIds.includes(c.id))
  );

  const allMilanJobs: NormalizedJob[] = [];
  const errors: Array<{ companyId: string; error: string }> = [];
  const perCompany: SyncSummary["perCompany"] = [];
  let totalFetched = 0;

  // Run with bounded concurrency so syncing 80+ Milan firms completes in seconds
  const CONCURRENCY = 8;
  let cursor = 0;

  async function worker() {
    while (cursor < targets.length) {
      const company = targets[cursor++];
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      try {
        const result = await fetchCompanyViaTool(company, controller.signal);
        if (!result) continue;

        if (!result.ok || !result.data) {
          errors.push({
            companyId: company.id,
            error: result.error ?? "Unknown error",
          });
          perCompany.push({
            companyId: company.id,
            companyName: company.name,
            ats: company.ats,
            fetched: 0,
            milanFinance: 0,
            durationMs: result.durationMs,
            error: result.error,
          });
          continue;
        }

        const fetched = result.data;
        totalFetched += fetched.length;

        const milanJobs = fetched.filter((j) => j.isMilan);
        const milanFinanceCount = milanJobs.filter((j) => j.isPureFinance).length;
        allMilanJobs.push(...milanJobs);

        perCompany.push({
          companyId: company.id,
          companyName: company.name,
          ats: company.ats,
          fetched: fetched.length,
          milanFinance: milanFinanceCount,
          durationMs: result.durationMs,
        });
      } finally {
        clearTimeout(timeout);
      }
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, targets.length) }, () => worker())
  );

  const { inserted, updated } = upsertJobs(allMilanJobs);
  const milanFinanceMatched = allMilanJobs.filter((j) => j.isPureFinance).length;
  const finishedAt = new Date().toISOString();

  const runId = recordSyncRun({
    startedAt,
    finishedAt,
    companiesChecked: targets.length,
    totalFetched,
    milanFinanceMatched,
    newJobsInserted: inserted,
    errors,
  });

  return {
    runId,
    startedAt,
    finishedAt,
    companiesChecked: targets.length,
    totalFetched,
    milanMatched: allMilanJobs.length,
    milanFinanceMatched,
    newJobsInserted: inserted,
    updatedJobs: updated,
    perCompany,
  };
}
