import crypto from "node:crypto";
import { z } from "zod";
import type {
  ToolCategory,
  ToolDefinition,
  ToolInvocationResult,
  ToolMetadata,
} from "./types";

interface ToolStats {
  calls: number;
  failures: number;
  totalDurationMs: number;
  lastCalledAt: string | null;
  lastRunEpochMs: number;
}

/**
 * Self-hosted Tool Registry & Router.
 * Registers local tools with Zod schemas, polite rate limiting,
 * discovery metadata, and uniform invocation telemetry.
 */
class ToolRegistry {
  private tools = new Map<string, ToolDefinition>();
  private stats = new Map<string, ToolStats>();

  register<TInput extends z.ZodTypeAny, TOutput>(
    tool: ToolDefinition<TInput, TOutput>
  ): void {
    this.tools.set(tool.id, tool as unknown as ToolDefinition);
    if (!this.stats.has(tool.id)) {
      this.stats.set(tool.id, {
        calls: 0,
        failures: 0,
        totalDurationMs: 0,
        lastCalledAt: null,
        lastRunEpochMs: 0,
      });
    }
  }

  get(id: string): ToolDefinition | undefined {
    return this.tools.get(id);
  }

  list(filter?: { category?: ToolCategory; query?: string }): ToolMetadata[] {
    const q = filter?.query?.trim().toLowerCase();
    const results: ToolMetadata[] = [];

    for (const tool of this.tools.values()) {
      if (filter?.category && tool.category !== filter.category) continue;
      if (q) {
        const haystack = [
          tool.id,
          tool.name,
          tool.description,
          ...tool.tags,
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) continue;
      }

      const st = this.stats.get(tool.id)!;
      let inputJsonSchema: Record<string, unknown> = {};
      try {
        inputJsonSchema = z.toJSONSchema(tool.inputSchema) as Record<
          string,
          unknown
        >;
      } catch {
        inputJsonSchema = { type: "object" };
      }

      results.push({
        id: tool.id,
        name: tool.name,
        description: tool.description,
        category: tool.category,
        tags: tool.tags,
        rateLimitMs: tool.rateLimitMs ?? 0,
        costPerCallUsd: 0,
        inputJsonSchema,
        stats: {
          calls: st.calls,
          failures: st.failures,
          avgDurationMs:
            st.calls > 0 ? Math.round(st.totalDurationMs / st.calls) : 0,
          lastCalledAt: st.lastCalledAt,
        },
      });
    }

    return results.sort((a, b) => a.id.localeCompare(b.id));
  }

  async invoke<TOutput = unknown>(
    toolId: string,
    rawInput: unknown,
    signal?: AbortSignal
  ): Promise<ToolInvocationResult<TOutput>> {
    const requestId = crypto.randomUUID();
    const start = Date.now();
    const tool = this.tools.get(toolId);

    if (!tool) {
      return {
        ok: false,
        toolId,
        requestId,
        durationMs: 0,
        error: `Tool "${toolId}" is not registered.`,
      };
    }

    const st = this.stats.get(toolId)!;

    // Polite per-tool rate limiting
    const rateLimitMs = tool.rateLimitMs ?? 0;
    if (rateLimitMs > 0 && st.lastRunEpochMs > 0) {
      const elapsed = Date.now() - st.lastRunEpochMs;
      if (elapsed < rateLimitMs) {
        await new Promise((resolve) =>
          setTimeout(resolve, rateLimitMs - elapsed)
        );
      }
    }

    const parsed = tool.inputSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        toolId,
        requestId,
        durationMs: Date.now() - start,
        error: `Invalid input for "${toolId}": ${parsed.error.issues
          .map((i) => `${i.path.join(".")}: ${i.message}`)
          .join("; ")}`,
      };
    }

    st.lastRunEpochMs = Date.now();
    try {
      const data = (await tool.execute(parsed.data, {
        signal,
        requestId,
      })) as TOutput;
      const durationMs = Date.now() - start;
      st.calls += 1;
      st.totalDurationMs += durationMs;
      st.lastCalledAt = new Date().toISOString();

      return {
        ok: true,
        toolId,
        requestId,
        durationMs,
        data,
      };
    } catch (err) {
      const durationMs = Date.now() - start;
      st.calls += 1;
      st.failures += 1;
      st.totalDurationMs += durationMs;
      st.lastCalledAt = new Date().toISOString();

      return {
        ok: false,
        toolId,
        requestId,
        durationMs,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }
}

// Preserve singleton across Next.js dev hot reloads
const globalForTools = globalThis as unknown as {
  __cercfinToolRegistry?: ToolRegistry;
};

export const toolRegistry =
  globalForTools.__cercfinToolRegistry ?? new ToolRegistry();

if (process.env.NODE_ENV !== "production") {
  globalForTools.__cercfinToolRegistry = toolRegistry;
}
