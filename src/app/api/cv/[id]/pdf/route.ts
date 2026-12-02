import fs from "node:fs";
import { NextResponse } from "next/server";
import { getGeneratedCvById } from "@/lib/db";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const cvId = Number(id);
  if (Number.isNaN(cvId)) {
    return NextResponse.json({ ok: false, error: "Invalid CV id" }, { status: 400 });
  }

  const cv = getGeneratedCvById(cvId);
  if (!cv || !fs.existsSync(cv.pdfPath)) {
    return NextResponse.json({ ok: false, error: "CV PDF not found" }, { status: 404 });
  }

  const pdfBytes = fs.readFileSync(cv.pdfPath);
  return new NextResponse(pdfBytes, {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${cv.fileName}"`,
      "Cache-Control": "no-store",
    },
  });
}
