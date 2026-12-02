import type { z } from "zod";

export type ToolCategory = "ats" | "scraper" | "filter" | "cv" | "browser";

export interface ToolContext {
  signal?: AbortSignal;
  requestId: string;
}

export interface ToolDefinition<
  TInputSchema extends z.ZodTypeAny = z.ZodTypeAny,
  TOutput = unknown,
> {
  id: string;
  name: string;
  description: string;
  category: ToolCategory;
  tags: string[];
  /** Minimum delay in ms between consecutive calls to this tool */
  rateLimitMs?: number;
  /** Whether this tool is free/self-hosted (always true in CercFin) */
  costPerCallUsd: 0;
  inputSchema: TInputSchema;
  execute: (input: z.infer<TInputSchema>, ctx: ToolContext) => Promise<TOutput>;
}

export interface ToolMetadata {
  id: string;
  name: string;
  description: string;
  category: ToolCategory;
  tags: string[];
  rateLimitMs: number;
  costPerCallUsd: 0;
  inputJsonSchema: Record<string, unknown>;
  stats: {
    calls: number;
    failures: number;
    avgDurationMs: number;
    lastCalledAt: string | null;
  };
}

export interface ToolInvocationResult<TOutput = unknown> {
  ok: boolean;
  toolId: string;
  requestId: string;
  durationMs: number;
  data?: TOutput;
  error?: string;
}
