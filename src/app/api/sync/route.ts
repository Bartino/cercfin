import { NextResponse } from "next/server";
import { MILAN_FINANCE_COMPANIES } from "@/data/milan-finance-companies";
import { getRecentSyncRuns } from "@/lib/db";
import { runMilanFinanceSync } from "@/lib/sync";

export async function GET() {
  return NextResponse.json({
    ok: true,
    companies: MILAN_FINANCE_COMPANIES,
    recentRuns: getRecentSyncRuns(5),
  });
}

export async function POST(request: Request) {
  let companyIds: string[] | undefined;
  try {
    const body = (await request.json()) as { companyIds?: string[] };
    if (Array.isArray(body?.companyIds)) {
      companyIds = body.companyIds;
    }
  } catch {
    // empty body means sync all configured ATS companies
  }

  const summary = await runMilanFinanceSync(companyIds);
  return NextResponse.json({ ok: true, summary });
}
