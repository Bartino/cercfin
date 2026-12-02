import { toolRegistry } from "./registry";
import {
  ashbyFetchTool,
  greenhouseFetchTool,
  leverFetchTool,
  smartRecruitersFetchTool,
  workdayFetchTool,
} from "./builtin/ats-fetchers";
import { webExtractTool } from "./builtin/web-scraper";
import { milanBanksScraperTool } from "./builtin/italian-banks";
import { cvAtsScoreTool, cvGenerateOnePageTool } from "./builtin/cv-tools";
import { copilotApplyTool, tier1AutoApplyTool } from "./builtin/browser-apply";

let initialized = false;

export function ensureToolsRegistered(): void {
  if (initialized) return;
  // ATS Fetchers
  toolRegistry.register(greenhouseFetchTool);
  toolRegistry.register(leverFetchTool);
  toolRegistry.register(ashbyFetchTool);
  toolRegistry.register(smartRecruitersFetchTool);
  toolRegistry.register(workdayFetchTool);
  // Scrapers
  toolRegistry.register(webExtractTool);
  toolRegistry.register(milanBanksScraperTool);
  // 1-Page ATS CV Engine
  toolRegistry.register(cvAtsScoreTool);
  toolRegistry.register(cvGenerateOnePageTool);
  // Auto-Apply & Copilot
  toolRegistry.register(tier1AutoApplyTool);
  toolRegistry.register(copilotApplyTool);
  initialized = true;
}

export { toolRegistry };
export * from "./types";
