import fs from "node:fs";
import { chromium, type Page } from "playwright";
import { z } from "zod";
import {
  getGeneratedCvById,
  getJobById,
  insertApplication,
  listGeneratedCvs,
  updateJobStatus,
} from "@/lib/db";
import { loadCandidateProfile } from "@/lib/profile";
import type { ToolDefinition } from "../types";

const Tier1ApplyInputSchema = z.object({
  jobId: z.number().int().positive(),
  cvId: z.number().int().positive().optional(),
  mode: z.enum(["dry_run", "submit"]).default("dry_run"),
});

export interface ApplyToolResult {
  applicationId: number;
  jobId: number;
  cvId: number | null;
  ats: string;
  mode: "dry_run" | "submit" | "copilot";
  status: "dry_run_ready" | "submitted" | "needs_action" | "failed";
  filledFields: string[];
  unansweredRequiredCount: number;
  notes: string;
  applyUrl: string;
}

async function detectGateOrCaptcha(page: Page): Promise<string | null> {
  const html = (await page.content()).toLowerCase();
  if (
    html.includes("recaptcha") ||
    html.includes("hcaptcha") ||
    html.includes("cf-turnstile") ||
    html.includes("verify you are human")
  ) {
    return "CAPTCHA / human verification gate detected. Paused for manual user completion.";
  }
  const hasPasswordField = (await page.locator('input[type="password"]').count()) > 0;
  if (hasPasswordField) {
    return "Account login / password wall detected. Paused for manual sign-in.";
  }
  return null;
}

async function tryFillFirst(
  page: Page,
  selectors: string[],
  value: string,
  label: string,
  filled: string[]
): Promise<boolean> {
  if (!value) return false;
  for (const sel of selectors) {
    const loc = page.locator(sel).first();
    if ((await loc.count()) > 0 && (await loc.isVisible().catch(() => false))) {
      try {
        await loc.fill(value, { timeout: 2500 });
        filled.push(label);
        return true;
      } catch {
        // try next selector
      }
    }
  }
  return false;
}

/**
 * Self-hosted Tier 1 Auto-Apply Tool (Greenhouse, Lever, Ashby).
 * Defaults to dry_run; never bypasses CAPTCHAs or login walls.
 */
export const tier1AutoApplyTool: ToolDefinition<
  typeof Tier1ApplyInputSchema,
  ApplyToolResult
> = {
  id: "browser.apply.tier1",
  name: "Tier-1 ATS Auto-Apply (Greenhouse / Lever / Ashby)",
  description:
    "Opens a Tier-1 ATS application form in Playwright, fills candidate details and attaches the tailored 1-page PDF CV. Pauses safely on CAPTCHAs, login walls, or custom required questions.",
  category: "browser",
  tags: ["browser", "playwright", "auto-apply", "greenhouse", "lever", "ashby", "free"],
  rateLimitMs: 1500,
  costPerCallUsd: 0,
  inputSchema: Tier1ApplyInputSchema,
  async execute(input) {
    const job = getJobById(input.jobId);
    if (!job) throw new Error(`Job ${input.jobId} not found`);

    const { profile } = loadCandidateProfile();
    const cv =
      (input.cvId ? getGeneratedCvById(input.cvId) : null) ??
      listGeneratedCvs(job.id)[0] ??
      null;

    const nameParts = profile.personal.fullName.trim().split(/\s+/);
    const firstName = nameParts[0] ?? "";
    const lastName = nameParts.slice(1).join(" ") || firstName;

    const filledFields: string[] = [];
    let status: ApplyToolResult["status"] = "dry_run_ready";
    let notes = "";
    let unansweredRequiredCount = 0;

    const browser = await chromium.launch({ headless: true });
    try {
      const page = await browser.newPage();
      await page.goto(job.applyUrl || job.url, {
        waitUntil: "domcontentloaded",
        timeout: 25000,
      });
      await page.waitForTimeout(1500);

      // Click "Apply for this job" button if landing on job description tab (common on Ashby/Lever)
      const applyTrigger = page
        .locator(
          'a:has-text("Apply for this job"), button:has-text("Apply for this job"), a:has-text("Apply Now"), button:has-text("Apply")'
        )
        .first();
      if (
        (await applyTrigger.count()) > 0 &&
        (await applyTrigger.isVisible().catch(() => false))
      ) {
        const tag = await applyTrigger.evaluate((el) => el.tagName.toLowerCase());
        if (tag === "a" || tag === "button") {
          await applyTrigger.click({ timeout: 3000 }).catch(() => {});
          await page.waitForTimeout(1200);
        }
      }

      const gateReason = await detectGateOrCaptcha(page);
      if (gateReason) {
        status = "needs_action";
        notes = gateReason;
      } else {
        // Fill standard fields
        const filledFull = await tryFillFirst(
          page,
          [
            'input[name="name"]',
            'input[autocomplete="name"]',
            'input[placeholder*="Full name" i]',
            'input[id*="full_name" i]',
          ],
          profile.personal.fullName,
          "full_name",
          filledFields
        );
        if (!filledFull) {
          await tryFillFirst(
            page,
            ['input[name="first_name"]', 'input[id*="first_name" i]', 'input[autocomplete="given-name"]'],
            firstName,
            "first_name",
            filledFields
          );
          await tryFillFirst(
            page,
            ['input[name="last_name"]', 'input[id*="last_name" i]', 'input[autocomplete="family-name"]'],
            lastName,
            "last_name",
            filledFields
          );
        }

        await tryFillFirst(
          page,
          ['input[type="email"]', 'input[name="email"]', 'input[id*="email" i]'],
          profile.personal.email,
          "email",
          filledFields
        );

        await tryFillFirst(
          page,
          ['input[type="tel"]', 'input[name="phone"]', 'input[id*="phone" i]'],
          profile.personal.phone,
          "phone",
          filledFields
        );

        await tryFillFirst(
          page,
          [
            'input[name*="linkedin" i]',
            'input[placeholder*="linkedin" i]',
            'input[id*="linkedin" i]',
          ],
          profile.personal.linkedinUrl ?? "",
          "linkedin",
          filledFields
        );

        await tryFillFirst(
          page,
          ['input[name*="location" i]', 'input[placeholder*="location" i]'],
          profile.personal.location,
          "location",
          filledFields
        );

        // Attach tailored 1-page PDF CV if available
        if (cv && fs.existsSync(cv.pdfPath)) {
          const fileInput = page.locator('input[type="file"]').first();
          if ((await fileInput.count()) > 0) {
            try {
              await fileInput.setInputFiles(cv.pdfPath);
              filledFields.push(`resume_pdf:${cv.fileName}`);
            } catch {
              // ignore if hidden/custom uploader rejected direct attach
            }
          }
        }

        // Check for remaining empty required fields
        unansweredRequiredCount = await page.evaluate(() => {
          const req = Array.from(
            document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
              "input[required], textarea[required], select[required]"
            )
          );
          return req.filter((el) => {
            if (el instanceof HTMLInputElement) {
              if (el.type === "hidden" || el.type === "file") return false;
              if (el.type === "checkbox" || el.type === "radio") return !el.checked;
            }
            return !el.value || !el.value.trim();
          }).length;
        });

        if (filledFields.length === 0) {
          status = "needs_action";
          notes =
            "No standard ATS form inputs detected automatically (portal may use a custom iframe or multi-step flow). Open the posting to complete manually.";
        } else if (input.mode === "dry_run") {
          status = "dry_run_ready";
          notes = `Dry run succeeded. Auto-filled ${filledFields.length} field(s)${
            unansweredRequiredCount > 0
              ? `; ${unansweredRequiredCount} custom required field(s) remain for human review`
              : "; ready for submission"
          }.`;
        } else if (unansweredRequiredCount > 0) {
          status = "needs_action";
          notes = `Paused before submit: ${unansweredRequiredCount} custom required question(s) need human input.`;
        } else {
          const submitBtn = page
            .locator(
              'button[type="submit"], input[type="submit"], button:has-text("Submit Application"), button:has-text("Submit")'
            )
            .first();
          if ((await submitBtn.count()) > 0) {
            await submitBtn.click({ timeout: 5000 });
            await page.waitForTimeout(2000);
            status = "submitted";
            notes = `Application submitted with ${filledFields.length} auto-filled field(s).`;
            updateJobStatus(job.id, "applied");
          } else {
            status = "needs_action";
            notes = "Form filled, but Submit button could not be uniquely identified.";
          }
        }
      }
    } catch (err) {
      status = "failed";
      notes = err instanceof Error ? err.message : String(err);
    } finally {
      await browser.close();
    }

    const record = insertApplication({
      jobId: job.id,
      cvId: cv?.id ?? null,
      ats: job.ats,
      mode: input.mode,
      status,
      filledFields,
      notes,
    });

    return {
      applicationId: record.id,
      jobId: job.id,
      cvId: cv?.id ?? null,
      ats: job.ats,
      mode: input.mode,
      status,
      filledFields,
      unansweredRequiredCount,
      notes,
      applyUrl: job.applyUrl || job.url,
    };
  },
};

const CopilotApplyInputSchema = z.object({
  jobId: z.number().int().positive(),
  cvId: z.number().int().positive().optional(),
});

/**
 * Tier 2/3 Copilot Tool (Workday, SmartRecruiters, Italian Bank Portals).
 * Prepares an instant application pack & logs a human-in-the-loop action item.
 */
export const copilotApplyTool: ToolDefinition<
  typeof CopilotApplyInputSchema,
  ApplyToolResult & {
    quickCopyAnswers: Record<string, string>;
  }
> = {
  id: "browser.apply.copilot",
  name: "Tier-2/3 Bank & Workday Apply Copilot",
  description:
    "Prepares a human-in-the-loop application packet (tailored 1-page CV + copy-ready answers for EU work authorization, notice period, RAL) for Workday and Italian bank portals.",
  category: "browser",
  tags: ["copilot", "workday", "italian-banks", "hitl", "free"],
  rateLimitMs: 200,
  costPerCallUsd: 0,
  inputSchema: CopilotApplyInputSchema,
  async execute(input) {
    const job = getJobById(input.jobId);
    if (!job) throw new Error(`Job ${input.jobId} not found`);

    const { profile } = loadCandidateProfile();
    const cv =
      (input.cvId ? getGeneratedCvById(input.cvId) : null) ??
      listGeneratedCvs(job.id)[0] ??
      null;

    const quickCopyAnswers: Record<string, string> = {
      "Full Name": profile.personal.fullName,
      Email: profile.personal.email,
      Phone: profile.personal.phone,
      Location: profile.personal.location,
      LinkedIn: profile.personal.linkedinUrl || "",
      "EU Work Authorization": profile.personal.workAuthorizationEU
        ? "Yes (Authorized to work in Italy / EU without sponsorship)"
        : "Requires sponsorship",
      "Notice Period": profile.personal.noticePeriod,
      "Expected RAL (EUR)": profile.personal.expectedRalEur
        ? `EUR ${profile.personal.expectedRalEur.toLocaleString("en-US")}`
        : "Negotiable",
    };

    const notes = `Copilot packet ready for ${job.companyName} (${job.ats.toUpperCase()}). ${
      cv ? `Attached 1-page CV: ${cv.fileName} (${cv.atsScore}% ATS).` : "Generate a 1-page CV first for best ATS score."
    } Open portal to sign in & submit.`;

    const record = insertApplication({
      jobId: job.id,
      cvId: cv?.id ?? null,
      ats: job.ats,
      mode: "copilot",
      status: "needs_action",
      filledFields: Object.keys(quickCopyAnswers),
      notes,
    });

    return {
      applicationId: record.id,
      jobId: job.id,
      cvId: cv?.id ?? null,
      ats: job.ats,
      mode: "copilot",
      status: "needs_action",
      filledFields: Object.keys(quickCopyAnswers),
      unansweredRequiredCount: 0,
      notes,
      applyUrl: job.applyUrl || job.url,
      quickCopyAnswers,
    };
  },
};
