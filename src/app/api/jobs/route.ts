import { NextResponse } from "next/server";
import { z } from "zod";
import { getJobStats, queryJobs, updateJobStatus } from "@/lib/db";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);

  const jobs = queryJobs({
    q: searchParams.get("q") ?? undefined,
    vertical: searchParams.get("vertical") ?? undefined,
    firmType: searchParams.get("firmType") ?? undefined,
    language: searchParams.get("language") ?? undefined,
    status: searchParams.get("status") ?? undefined,
    milanOnly: searchParams.get("milanOnly") !== "false",
    pureFinanceOnly: searchParams.get("pureFinanceOnly") !== "false",
    sortBy: searchParams.get("sortBy") === "score" ? "score" : "date",
    limit: Number(searchParams.get("limit") ?? "200") || 200,
  });

  const stats = getJobStats();
  return NextResponse.json({ ok: true, stats, count: jobs.length, jobs });
}

const PatchJobSchema = z.object({
  id: z.number().int().positive(),
  status: z.enum([
    "new",
    "saved",
    "queued",
    "applied",
    "interview",
    "rejected",
    "archived",
  ]),
});

export async function PATCH(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = PatchJobSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "Invalid job status payload" },
      { status: 400 }
    );
  }

  const updated = updateJobStatus(parsed.data.id, parsed.data.status);
  if (!updated) {
    return NextResponse.json(
      { ok: false, error: "Job not found" },
      { status: 404 }
    );
  }

  return NextResponse.json({ ok: true, stats: getJobStats() });
}
