import type { CandidateProfile } from "./profile";
import type { StoredJob } from "./types";

export interface TailoredCvData {
  language: "en" | "it";
  targetRole: string;
  targetCompany: string;
  summaryLine?: string;
  personal: CandidateProfile["personal"];
  education: CandidateProfile["education"];
  experience: CandidateProfile["experience"];
  skills: CandidateProfile["skills"];
  languages: CandidateProfile["languages"];
  atsScore: number;
  matchedKeywords: string[];
  missingKeywords: string[];
  tailoringEngine: "openai" | "anthropic" | "gemini" | "ollama" | "deterministic";
}

const FINANCE_KEYWORDS = [
  "m&a",
  "mergers",
  "acquisitions",
  "dcf",
  "lbo",
  "valuation",
  "financial modeling",
  "3-statement",
  "comparable",
  "comps",
  "due diligence",
  "pitchbook",
  "capital markets",
  "ecm",
  "dcm",
  "leveraged finance",
  "structured finance",
  "project finance",
  "private equity",
  "private debt",
  "asset management",
  "portfolio management",
  "wealth management",
  "fixed income",
  "equity research",
  "derivatives",
  "credit risk",
  "market risk",
  "operational risk",
  "liquidity risk",
  "regulatory reporting",
  "ifrs",
  "gaap",
  "basel",
  "mifid",
  "aml",
  "kyc",
  "financial crime",
  "compliance",
  "fp&a",
  "budgeting",
  "forecasting",
  "controlling",
  "controllo di gestione",
  "bilancio",
  "contabilita",
  "treasury",
  "tesoreria",
  "audit",
  "bloomberg",
  "factset",
  "capital iq",
  "excel",
  "vba",
  "python",
  "sql",
  "power bi",
  "sap",
  "cfa",
  "frm",
  "italian",
  "english",
];

export function analyzeAtsKeywords(
  profile: CandidateProfile,
  jobText: string
): {
  atsScore: number;
  matchedKeywords: string[];
  missingKeywords: string[];
} {
  const jdLower = jobText.toLowerCase();
  const profileCorpus = [
    ...profile.education.flatMap((e) => [
      e.institution,
      e.degree,
      e.grade,
      ...e.highlights,
    ]),
    ...profile.experience.flatMap((ex) => [
      ex.company,
      ex.role,
      ...ex.bullets,
    ]),
    ...profile.skills.financial,
    ...profile.skills.technical,
    ...profile.skills.certifications,
    ...profile.languages.map((l) => `${l.name} ${l.level}`),
  ]
    .join(" ")
    .toLowerCase();

  const jdKeywords = FINANCE_KEYWORDS.filter((kw) => jdLower.includes(kw));
  const targetKeywords =
    jdKeywords.length > 0
      ? jdKeywords
      : ["financial modeling", "valuation", "excel", "english", "italian"];

  const matchedKeywords = targetKeywords.filter((kw) =>
    profileCorpus.includes(kw)
  );
  const missingKeywords = targetKeywords.filter(
    (kw) => !profileCorpus.includes(kw)
  );

  const rawRatio =
    targetKeywords.length > 0
      ? matchedKeywords.length / targetKeywords.length
      : 0.7;
  const atsScore = Math.min(98, Math.max(35, Math.round(rawRatio * 100)));

  return { atsScore, matchedKeywords, missingKeywords };
}

function scoreBulletRelevance(bullet: string, jdTokens: Set<string>): number {
  const words = bullet.toLowerCase().match(/[a-z0-9&+#-]+/g) ?? [];
  let hits = 0;
  for (const w of words) {
    if (w.length >= 3 && jdTokens.has(w)) hits++;
  }
  return hits;
}

const IRRELEVANT_EXPERIENCE_PATTERNS = [
  /\bmcdonald'?s\b/i,
  /\bburger king\b/i,
  /\bkfc\b/i,
  /\bstarbucks\b/i,
  /\bdeliveroo\b/i,
  /\bglovo\b/i,
  /\buber eats\b/i,
  /\bwaiter\b/i,
  /\bwaitress\b/i,
  /\bcameriere\b/i,
  /\bbartender\b/i,
  /\bbarista\b/i,
  /\bcashier\b/i,
  /\bcassiere\b/i,
  /\bcommesso\b/i,
  /\bdelivery driver\b/i,
  /\bfattorino\b/i,
  /\bcrew member\b/i,
  /\bdishwasher\b/i,
  /\blifeguard\b/i,
  /\bbabysitter\b/i,
  /\bpromoter\b/i,
];

const CORPORATE_ROLE_OVERRIDE =
  /\b(finance|financial|analyst|associate|intern|accounting|audit|risk|treasury|controlling|fp&a|m&a|investment|banking|strategy|consulting|corporate|economics|data|quant)\b/i;

function isRelevantExperienceForFinance(
  exp: CandidateProfile["experience"][number]
): boolean {
  const titleAndCompany = `${exp.company} ${exp.role}`;
  if (CORPORATE_ROLE_OVERRIDE.test(exp.role)) return true;
  if (IRRELEVANT_EXPERIENCE_PATTERNS.some((re) => re.test(titleAndCompany))) {
    return false;
  }
  return true;
}

function deterministicTailor(
  profile: CandidateProfile,
  job: Pick<StoredJob, "title" | "companyName" | "descriptionText" | "language">
): TailoredCvData {
  const jdText = `${job.title} ${job.descriptionText}`;
  const jdTokens = new Set(
    (jdText.toLowerCase().match(/[a-z0-9&+#-]+/g) ?? []).filter(
      (w) => w.length >= 3
    )
  );

  // Filter out non-relevant roles (e.g. McDonald's crew, waiter, cashier) unless no relevant roles exist
  const relevantExp = profile.experience.filter(isRelevantExperienceForFinance);
  const chosenExp = relevantExp.length > 0 ? relevantExp : profile.experience;

  // Reorder experience bullets by JD keyword relevance (never fabricating content)
  const tailoredExperience = chosenExp.map((exp) => ({
    ...exp,
    bullets: [...exp.bullets].sort(
      (a, b) =>
        scoreBulletRelevance(b, jdTokens) - scoreBulletRelevance(a, jdTokens)
    ),
  }));

  // Prioritize JD-relevant skills first
  const prioritize = (items: string[]) =>
    [...items].sort(
      (a, b) =>
        scoreBulletRelevance(b, jdTokens) - scoreBulletRelevance(a, jdTokens)
    );

  const ats = analyzeAtsKeywords(profile, jdText);

  return {
    language: job.language === "it" ? "it" : "en",
    targetRole: job.title,
    targetCompany: job.companyName,
    personal: profile.personal,
    education: profile.education,
    experience: tailoredExperience,
    skills: {
      financial: prioritize(profile.skills.financial),
      technical: prioritize(profile.skills.technical),
      certifications: profile.skills.certifications,
    },
    languages: profile.languages,
    atsScore: ats.atsScore,
    matchedKeywords: ats.matchedKeywords,
    missingKeywords: ats.missingKeywords,
    tailoringEngine: "deterministic",
  };
}

function buildTailoringPrompt(
  profile: CandidateProfile,
  job: Pick<StoredJob, "title" | "companyName" | "descriptionText" | "language">
): string {
  const lang = job.language === "it" ? "Italian" : "English";
  return `You are a Milan Investment Banking / Pure Finance CV editor (Bocconi / Wall Street 1-page ATS standard).
Analyze the target job description requirements and subtly reword & reorder the candidate's existing experience bullets and skills so they mirror the exact finance terminology and requirements of the JD.

STRICT RULES:
1. NEVER fabricate employers, job titles, dates, degrees, certifications, tools, or quantitative figures not grounded in the Master Profile.
2. OMIT irrelevant non-finance/non-corporate work experiences (for example: fast food / McDonald's crew, waiter, bartender, cashier, delivery driver, retail clerk) when the candidate has relevant finance, consulting, corporate, or analytical experience—only keep experiences that strengthen a Pure Finance application.
3. You MAY slightly reword existing bullets to align phrasing with the JD's exact keywords (e.g., matching "financial due diligence", "credit risk modeling", "regulatory reporting", "DCF/LBO valuation", "IFRS", etc.) ONLY where truthfully supported by the candidate's background.
4. Keep each bullet crisp (1-2 lines max, strong action verb first, quantified impact preserved) so the final CV fits strictly on 1 page.
5. Output in ${lang}.
6. Return ONLY valid JSON with exact shape:
{
  "experience": [
    {
      "company": "...",
      "role": "...",
      "location": "...",
      "startDate": "...",
      "endDate": "...",
      "bullets": ["..."]
    }
  ],
  "skills": {
    "financial": ["..."],
    "technical": ["..."],
    "certifications": ["..."]
  }
}

TARGET JOB:
Company: ${job.companyName}
Role: ${job.title}
Description:
${job.descriptionText.slice(0, 4000)}

CANDIDATE MASTER PROFILE:
${JSON.stringify({ experience: profile.experience, skills: profile.skills })}`;
}

type LlmTailorPatch = {
  experience?: CandidateProfile["experience"];
  skills?: CandidateProfile["skills"];
};

async function tryGeminiTailor(
  profile: CandidateProfile,
  job: Pick<StoredJob, "title" | "companyName" | "descriptionText" | "language">,
  apiKey: string
): Promise<LlmTailorPatch | null> {
  const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [
        {
          role: "user",
          parts: [{ text: buildTailoringPrompt(profile, job) }],
        },
      ],
      generationConfig: {
        temperature: 0.25,
        responseMimeType: "application/json",
      },
    }),
    signal: AbortSignal.timeout(25000),
  });

  if (!res.ok) return null;
  const data = (await res.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) return null;
  return JSON.parse(text) as LlmTailorPatch;
}

async function tryAnthropicTailor(
  profile: CandidateProfile,
  job: Pick<StoredJob, "title" | "companyName" | "descriptionText" | "language">,
  apiKey: string
): Promise<LlmTailorPatch | null> {
  const model = process.env.ANTHROPIC_MODEL?.trim() || "claude-3-5-haiku-latest";
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model,
      max_tokens: 2048,
      temperature: 0.25,
      messages: [{ role: "user", content: buildTailoringPrompt(profile, job) }],
    }),
    signal: AbortSignal.timeout(25000),
  });

  if (!res.ok) return null;
  const data = (await res.json()) as {
    content?: Array<{ type?: string; text?: string }>;
  };
  const raw = data.content?.find((c) => c.type === "text")?.text ?? "";
  const jsonMatch = raw.match(/\{[\s\S]*\}/);
  if (!jsonMatch) return null;
  return JSON.parse(jsonMatch[0]) as LlmTailorPatch;
}

async function tryOpenAiTailor(
  profile: CandidateProfile,
  job: Pick<StoredJob, "title" | "companyName" | "descriptionText" | "language">,
  apiKey: string,
  baseUrl = "https://api.openai.com/v1",
  model = "gpt-4o-mini"
): Promise<LlmTailorPatch | null> {
  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.25,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content:
            "You return strictly valid JSON for ATS-optimized 1-page finance CVs.",
        },
        { role: "user", content: buildTailoringPrompt(profile, job) },
      ],
    }),
    signal: AbortSignal.timeout(25000),
  });

  if (!res.ok) return null;
  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content;
  if (!content) return null;
  return JSON.parse(content) as LlmTailorPatch;
}

function applyLlmPatch(
  base: TailoredCvData,
  profile: CandidateProfile,
  job: Pick<StoredJob, "title" | "companyName" | "descriptionText" | "language">,
  llm: LlmTailorPatch,
  engine: TailoredCvData["tailoringEngine"]
): TailoredCvData {
  const experience =
    llm.experience && Array.isArray(llm.experience) && llm.experience.length > 0
      ? llm.experience
      : base.experience;
  const skills = llm.skills ?? base.skills;
  const mergedProfile: CandidateProfile = {
    ...profile,
    experience,
    skills,
  };
  const ats = analyzeAtsKeywords(
    mergedProfile,
    `${job.title} ${job.descriptionText}`
  );
  return {
    ...base,
    experience,
    skills,
    atsScore: ats.atsScore,
    matchedKeywords: ats.matchedKeywords,
    missingKeywords: ats.missingKeywords,
    tailoringEngine: engine,
  };
}

export async function tailorCvForJob(
  profile: CandidateProfile,
  job: Pick<StoredJob, "title" | "companyName" | "descriptionText" | "language">
): Promise<TailoredCvData> {
  const base = deterministicTailor(profile, job);

  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const openaiKey = process.env.OPENAI_API_KEY?.trim();
  const anthropicKey = process.env.ANTHROPIC_API_KEY?.trim();
  const ollamaUrl = process.env.OLLAMA_BASE_URL?.trim();

  if (geminiKey) {
    try {
      const llm = await tryGeminiTailor(profile, job, geminiKey);
      if (llm) return applyLlmPatch(base, profile, job, llm, "gemini");
    } catch {
      // fall through to next provider or deterministic fallback
    }
  }

  if (openaiKey) {
    try {
      const llm = await tryOpenAiTailor(
        profile,
        job,
        openaiKey,
        "https://api.openai.com/v1",
        process.env.OPENAI_MODEL || "gpt-4o-mini"
      );
      if (llm) return applyLlmPatch(base, profile, job, llm, "openai");
    } catch {
      // fall through
    }
  }

  if (anthropicKey) {
    try {
      const llm = await tryAnthropicTailor(profile, job, anthropicKey);
      if (llm) return applyLlmPatch(base, profile, job, llm, "anthropic");
    } catch {
      // fall through
    }
  }

  if (ollamaUrl) {
    try {
      const llm = await tryOpenAiTailor(
        profile,
        job,
        "ollama",
        `${ollamaUrl.replace(/\/$/, "")}/v1`,
        process.env.OLLAMA_MODEL || "llama3.1"
      );
      if (llm) return applyLlmPatch(base, profile, job, llm, "ollama");
    } catch {
      // fall through
    }
  }

  return base;
}
