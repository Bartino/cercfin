import { NextResponse } from "next/server";
import { CandidateProfileSchema, type CandidateProfile } from "@/lib/profile";

const PARSE_PROMPT = `Extract the candidate's CV into strictly valid JSON matching this exact schema:
{
  "personal": {
    "fullName": "First Last",
    "email": "email@example.com",
    "phone": "+39 ...",
    "location": "Milan, Italy",
    "linkedinUrl": "",
    "workAuthorizationEU": true,
    "noticePeriod": "1 month"
  },
  "languages": [{ "name": "Italian", "level": "Native" }],
  "education": [
    {
      "institution": "University Name",
      "degree": "Bachelor / Master in ...",
      "location": "Milan, Italy",
      "startDate": "2020-09",
      "endDate": "2023-07",
      "grade": "",
      "highlights": []
    }
  ],
  "experience": [
    {
      "company": "Company Name",
      "role": "Job Title",
      "location": "Milan, Italy",
      "startDate": "2023-09",
      "endDate": "Present",
      "bullets": ["Task or achievement 1", "Task or achievement 2"]
    }
  ],
  "skills": {
    "financial": [],
    "technical": [],
    "certifications": []
  }
}

Rules:
- Preserve ALL universities (Bachelor, Master, exchange) and ALL work experiences from the CV (filtering of irrelevant roles happens later during CV generation).
- Use empty string "" or [] if a field is not present.
- Ensure email is a valid email if found, otherwise "candidate@example.com".
- Return ONLY JSON.`;

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const file = formData.get("file");

    if (!file || !(file instanceof File)) {
      return NextResponse.json(
        { ok: false, error: "Please upload a PDF or TXT CV file." },
        { status: 400 }
      );
    }

    const bytes = Buffer.from(await file.arrayBuffer());
    const mimeType =
      file.type ||
      (file.name.toLowerCase().endsWith(".pdf")
        ? "application/pdf"
        : "text/plain");

    const geminiKey = process.env.GEMINI_API_KEY?.trim();
    if (!geminiKey) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "GEMINI_API_KEY is required in .env.local to parse uploaded PDF CVs automatically.",
        },
        { status: 400 }
      );
    }

    const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(geminiKey)}`;

    const parts =
      mimeType === "application/pdf"
        ? [
            {
              inline_data: {
                mime_type: "application/pdf",
                data: bytes.toString("base64"),
              },
            },
            { text: PARSE_PROMPT },
          ]
        : [
            {
              text: `${PARSE_PROMPT}\n\nCV TEXT:\n${bytes
                .toString("utf8")
                .slice(0, 20000)}`,
            },
          ];

    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts }],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: "application/json",
        },
      }),
      signal: AbortSignal.timeout(30000),
    });

    if (!res.ok) {
      const errText = await res.text();
      return NextResponse.json(
        { ok: false, error: `Gemini CV parse failed: ${errText.slice(0, 200)}` },
        { status: 502 }
      );
    }

    const data = (await res.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };
    const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) {
      return NextResponse.json(
        { ok: false, error: "Gemini returned an empty response." },
        { status: 502 }
      );
    }

    const parsedJson = JSON.parse(rawText);
    const validated: CandidateProfile = CandidateProfileSchema.parse(parsedJson);

    return NextResponse.json({ ok: true, profile: validated });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 400 }
    );
  }
}
