import { NextResponse } from "next/server";
import { z } from "zod";
import { localScheduler } from "@/lib/scheduler";

export async function GET() {
  return NextResponse.json({
    ok: true,
    scheduler: localScheduler.getStatus(),
  });
}

const ScheduleUpdateSchema = z.object({
  enabled: z.boolean(),
  intervalHours: z.number().int().min(1).max(168).default(12),
});

export async function PUT(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = ScheduleUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "Invalid schedule configuration" },
      { status: 400 }
    );
  }

  const scheduler = localScheduler.configure(
    parsed.data.enabled,
    parsed.data.intervalHours
  );
  return NextResponse.json({ ok: true, scheduler });
}
