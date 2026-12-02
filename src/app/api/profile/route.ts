import { NextResponse } from "next/server";
import { loadCandidateProfile, saveCandidateProfile } from "@/lib/profile";

export async function GET() {
  try {
    const { profile, isExample } = loadCandidateProfile();
    return NextResponse.json({
      ok: true,
      hasSavedProfile: !isExample,
      profile,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}

export async function PUT(request: Request) {
  try {
    const body = await request.json();
    const profile = saveCandidateProfile(body);
    return NextResponse.json({ ok: true, hasSavedProfile: true, profile });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 400 }
    );
  }
}
