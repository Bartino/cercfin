import { z } from "zod";
import { analyzeAtsKeywords, tailorCvForJob } from "@/lib/cv-tailor";
import { renderStrictOnePageCvPdf } from "@/lib/cv-renderer";
import { getJobById, insertGeneratedCv } from "@/lib/db";
import { loadCandidateProfile } from "@/lib/profile";
import type { ToolDefinition } from "../types";

const AtsScoreInputSchema = z.object({
  jobId: z.number().int().positive(),
});

export const cvAtsScoreTool: ToolDefinition<
  typeof AtsScoreInputSchema,
  {
    jobId: number;
    jobTitle: string;
    companyName: string;
    atsScore: number;
    matchedKeywords: string[];
    missingKeywords: string[];
  }
> = {
  id: "cv.ats_score",
  name: "ATS Keyword Match Scorer",
  description:
    "Scores the candidate Master Profile against a stored job description and reports matched and missing finance ATS keywords.",
  category: "cv",
  tags: ["cv", "ats", "keywords", "finance", "free"],
  rateLimitMs: 0,
  costPerCallUsd: 0,
  inputSchema: AtsScoreInputSchema,
  async execute(input) {
    const job = getJobById(input.jobId);
    if (!job) throw new Error(`Job ${input.jobId} not found`);
    const { profile } = loadCandidateProfile();
    const res = analyzeAtsKeywords(
      profile,
      `${job.title} ${job.descriptionText}`
    );
    return {
      jobId: job.id,
      jobTitle: job.title,
      companyName: job.companyName,
      ...res,
    };
  },
};

const GenerateCvInputSchema = z.object({
  jobId: z.number().int().positive(),
  forceLanguage: z.enum(["en", "it"]).optional(),
});

export const cvGenerateOnePageTool: ToolDefinition<
  typeof GenerateCvInputSchema,
  {
    cvId: number;
    jobId: number;
    fileName: string;
    pdfUrl: string;
    pageCount: 1;
    atsScore: number;
    matchedKeywords: string[];
    missingKeywords: string[];
    language: "en" | "it";
    tailoringEngine: string;
  }
> = {
  id: "cv.generate_1page",
  name: "Strict 1-Page Wall Street / Bocconi ATS CV Generator",
  description:
    "Tailors the Master Profile to a Milan finance job description and compiles a guaranteed 1-page A4 ATS-parseable PDF.",
  category: "cv",
  tags: ["cv", "pdf", "1-page", "ats", "wall-street", "bocconi", "free"],
  rateLimitMs: 250,
  costPerCallUsd: 0,
  inputSchema: GenerateCvInputSchema,
  async execute(input) {
    const job = getJobById(input.jobId);
    if (!job) throw new Error(`Job ${input.jobId} not found`);
    const { profile } = loadCandidateProfile();

    const tailored = await tailorCvForJob(profile, {
      ...job,
      language: input.forceLanguage ?? job.language,
    });

    const slug = `${job.companyId}_${job.title}`;
    const rendered = await renderStrictOnePageCvPdf(tailored, slug);

    const record = insertGeneratedCv({
      jobId: job.id,
      fileName: rendered.fileName,
      pdfPath: rendered.pdfPath,
      language: tailored.language,
      atsScore: tailored.atsScore,
      matchedKeywords: tailored.matchedKeywords,
      missingKeywords: tailored.missingKeywords,
      tailoringEngine: tailored.tailoringEngine,
    });

    return {
      cvId: record.id,
      jobId: job.id,
      fileName: record.fileName,
      pdfUrl: `/api/cv/${record.id}/pdf`,
      pageCount: 1,
      atsScore: record.atsScore,
      matchedKeywords: record.matchedKeywords,
      missingKeywords: record.missingKeywords,
      language: record.language,
      tailoringEngine: record.tailoringEngine,
    };
  },
};
