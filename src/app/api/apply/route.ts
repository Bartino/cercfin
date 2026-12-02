import { NextResponse } from "next/server";
import { getJobById, listApplications } from "@/lib/db";
import { ensureToolsRegistered, toolRegistry } from "@/tools";

export async function GET() {
  const applications = listApplications(50);
  return NextResponse.json({
    ok: true,
    count: applications.length,
    applications,
  });
}

export async function POST(request: Request) {
  ensureToolsRegistered();
  const body = (await request.json().catch(() => ({}))) as {
    jobId?: number;
    cvId?: number;
    mode?: "dry_run" | "submit" | "copilot";
  };

  if (!body.jobId) {
    return NextResponse.json(
      { ok: false, error: "jobId is required" },
      { status: 400 }
    );
  }

  const job = getJobById(body.jobId);
  if (!job) {
    return NextResponse.json(
      { ok: false, error: "Job not found" },
      { status: 404 }
    );
  }

  const isTier1 =
    job.ats === "greenhouse" || job.ats === "lever" || job.ats === "ashby";
  const useCopilot = body.mode === "copilot" || !isTier1;

  const result = useCopilot
    ? await toolRegistry.invoke("browser.apply.copilot", {
        jobId: body.jobId,
        cvId: body.cvId,
      })
    : await toolRegistry.invoke("browser.apply.tier1", {
        jobId: body.jobId,
        cvId: body.cvId,
        mode: body.mode === "submit" ? "submit" : "dry_run",
      });

  return NextResponse.json(result, { status: result.ok ? 200 : 400 });
}
