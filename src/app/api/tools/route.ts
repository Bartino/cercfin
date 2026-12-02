import { NextResponse } from "next/server";
import { ensureToolsRegistered, toolRegistry, type ToolCategory } from "@/tools";

export async function GET(request: Request) {
  ensureToolsRegistered();
  const { searchParams } = new URL(request.url);
  const category = searchParams.get("category") as ToolCategory | null;
  const query = searchParams.get("q") ?? undefined;

  const tools = toolRegistry.list({
    category: category ?? undefined,
    query,
  });

  return NextResponse.json({
    ok: true,
    runtime: "cercfin-self-hosted-tool-router",
    count: tools.length,
    tools,
  });
}
