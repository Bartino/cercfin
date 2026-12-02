import { NextResponse } from "next/server";
import { ensureToolsRegistered, toolRegistry } from "@/tools";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  ensureToolsRegistered();
  const { id } = await context.params;
  const toolId = decodeURIComponent(id);

  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const result = await toolRegistry.invoke(toolId, body, request.signal);
  return NextResponse.json(result, { status: result.ok ? 200 : 400 });
}
