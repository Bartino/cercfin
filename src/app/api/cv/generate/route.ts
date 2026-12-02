import { NextResponse } from "next/server";
import { listGeneratedCvs } from "@/lib/db";
import { ensureToolsRegistered, toolRegistry } from "@/tools";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const jobIdParam = searchParams.get("jobId");
  const jobId = jobIdParam ? Number(jobIdParam) : undefined;
  const cvs = listGeneratedCvs(jobId && !Number.isNaN(jobId) ? jobId : undefined);
  return NextResponse.json({ ok: true, count: cvs.length, cvs });
}

export async function POST(request: Request) {
  ensureToolsRegistered();
  const body = await request.json().catch(() => ({}));
  const result = await toolRegistry.invoke("cv.generate_1page", body);
  return NextResponse.json(result, { status: result.ok ? 200 : 400 });
}
