import fs from "node:fs";
import path from "node:path";
import { z } from "zod";

export const CandidateProfileSchema = z.object({
  personal: z.object({
    fullName: z.string().default(""),
    email: z.string().default(""),
    phone: z.string().default(""),
    location: z.string().default("Milan, Italy"),
    linkedinUrl: z.string().optional().default(""),
    workAuthorizationEU: z.boolean().default(true),
    noticePeriod: z.string().default("1 month"),
    expectedRalEur: z.number().int().nonnegative().optional(),
  }),
  languages: z
    .array(
      z.object({
        name: z.string().default(""),
        level: z.string().default(""),
      })
    )
    .default([]),
  education: z
    .array(
      z.object({
        institution: z.string().default(""),
        degree: z.string().default(""),
        location: z.string().default(""),
        startDate: z.string().default(""),
        endDate: z.string().default(""),
        grade: z.string().optional().default(""),
        highlights: z.array(z.string()).default([]),
      })
    )
    .default([]),
  experience: z
    .array(
      z.object({
        company: z.string().default(""),
        role: z.string().default(""),
        location: z.string().default(""),
        startDate: z.string().default(""),
        endDate: z.string().default(""),
        bullets: z.array(z.string()).default([]),
      })
    )
    .default([]),
  skills: z.object({
    financial: z.array(z.string()).default([]),
    technical: z.array(z.string()).default([]),
    certifications: z.array(z.string()).default([]),
  }),
});

export type CandidateProfile = z.infer<typeof CandidateProfileSchema>;

const LOCAL_PROFILE_PATH = path.join(
  process.cwd(),
  "data",
  "profile.local.json"
);

export function createEmptyProfile(): CandidateProfile {
  return {
    personal: {
      fullName: "",
      email: "",
      phone: "",
      location: "Milan, Italy",
      linkedinUrl: "",
      workAuthorizationEU: true,
      noticePeriod: "1 month",
    },
    languages: [],
    education: [
      {
        institution: "",
        degree: "",
        location: "",
        startDate: "",
        endDate: "",
        grade: "",
        highlights: [],
      },
    ],
    experience: [
      {
        company: "",
        role: "",
        location: "",
        startDate: "",
        endDate: "",
        bullets: [],
      },
    ],
    skills: {
      financial: [],
      technical: [],
      certifications: [],
    },
  };
}

export function loadCandidateProfile(): {
  profile: CandidateProfile;
  isExample: boolean;
} {
  if (!fs.existsSync(LOCAL_PROFILE_PATH)) {
    return {
      profile: createEmptyProfile(),
      isExample: true,
    };
  }

  const raw = JSON.parse(fs.readFileSync(LOCAL_PROFILE_PATH, "utf8"));
  const parsed = CandidateProfileSchema.parse(raw);

  return {
    profile: parsed,
    isExample: false,
  };
}

export function saveCandidateProfile(input: unknown): CandidateProfile {
  const parsed = CandidateProfileSchema.parse(input);
  fs.mkdirSync(path.dirname(LOCAL_PROFILE_PATH), { recursive: true });
  fs.writeFileSync(
    LOCAL_PROFILE_PATH,
    JSON.stringify(parsed, null, 2),
    "utf8"
  );
  return parsed;
}
