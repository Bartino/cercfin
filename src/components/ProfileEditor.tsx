"use client";

import { useEffect, useRef, useState } from "react";
import {
  Briefcase,
  CheckCircle2,
  FileUp,
  GraduationCap,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Trash2,
} from "lucide-react";
import type { CandidateProfile } from "@/lib/profile";

interface ProfileEditorProps {
  onSyncMilanJobs?: () => Promise<void>;
  syncing?: boolean;
  onGoToJobs?: () => void;
}

function splitFullName(fullName: string): { firstName: string; lastName: string } {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length <= 1) return { firstName: parts[0] ?? "", lastName: "" };
  return { firstName: parts[0], lastName: parts.slice(1).join(" ") };
}

export function ProfileEditor({
  onSyncMilanJobs,
  syncing = false,
  onGoToJobs,
}: ProfileEditorProps) {
  const [profile, setProfile] = useState<CandidateProfile | null>(null);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [saving, setSaving] = useState(false);
  const [parsingCv, setParsingCv] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    fetch("/api/profile")
      .then((r) => r.json())
      .then((d) => {
        if (d.ok) {
          setProfile(d.profile);
          const { firstName: fn, lastName: ln } = splitFullName(
            d.profile.personal.fullName
          );
          setFirstName(fn);
          setLastName(ln);
        }
      });
  }, []);

  function buildPayload(): CandidateProfile | null {
    if (!profile) return null;
    const fullName = `${firstName.trim()} ${lastName.trim()}`.trim();
    return {
      ...profile,
      personal: {
        ...profile.personal,
        fullName,
      },
    };
  }

  async function saveCurrentProfile(): Promise<boolean> {
    const payload = buildPayload();
    if (!payload) return false;

    setSaving(true);
    setSavedMsg(null);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (data.ok) {
        setProfile(data.profile);
        setSavedMsg("Profile saved locally to data/profile.local.json.");
        return true;
      }
      setErrorMsg(data.error ?? "Failed to save profile");
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveAndSync() {
    const ok = await saveCurrentProfile();
    if (ok && onSyncMilanJobs) {
      await onSyncMilanJobs();
    }
  }

  async function handleCvUpload(file: File) {
    setParsingCv(true);
    setErrorMsg(null);
    setSavedMsg(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/profile/parse-cv", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (data.ok && data.profile) {
        setProfile(data.profile);
        const { firstName: fn, lastName: ln } = splitFullName(
          data.profile.personal.fullName
        );
        setFirstName(fn);
        setLastName(ln);
        setSavedMsg(
          `Extracted profile from "${file.name}"! Review below and click Sync Jobs in Milan.`
        );
      } else {
        setErrorMsg(data.error ?? "Could not parse uploaded CV.");
      }
    } finally {
      setParsingCv(false);
    }
  }

  if (!profile) {
    return (
      <div className="flex items-center justify-center rounded-2xl border border-gray-200 bg-white py-20 text-sm text-gray-500 shadow-xs">
        <Loader2 className="mr-2 h-4 w-4 animate-spin text-emerald-600" />
        Loading your profile...
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {/* Intro Banner */}
      <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">
              Step 1 · Your Finance Profile
            </span>
            <h2 className="mt-2 text-xl font-bold tracking-tight text-gray-900">
              Fill in your profile — or upload your old CV
            </h2>
            <p className="mt-1 text-xs text-gray-600">
              When generating a 1-page ATS CV for each Milan role, Gemini tailors
              your experience to the job description and automatically filters
              out irrelevant roles (like McDonald&apos;s or unrelated side jobs).
            </p>
          </div>
          <button
            onClick={() => void saveCurrentProfile()}
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-gray-50 px-4 py-2 text-xs font-semibold text-gray-700 transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800 disabled:opacity-60"
          >
            {saving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            Save Only
          </button>
        </div>
      </div>

      {savedMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          {savedMsg}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
          {errorMsg}
        </div>
      )}

      {/* Upload Old CV Card */}
      <section className="rounded-2xl border border-dashed border-emerald-300 bg-emerald-50/40 p-6">
        <div className="flex flex-col items-center justify-between gap-4 sm:flex-row">
          <div className="flex items-center gap-3.5">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-xs">
              <FileUp className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-gray-900">
                Upload your Old CV (PDF or TXT)
              </h3>
              <p className="text-xs text-gray-600">
                Gemini will read it and auto-fill your personal info, universities,
                and work experience below.
              </p>
            </div>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.txt,.md"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleCvUpload(f);
              e.target.value = "";
            }}
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={parsingCv}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-60"
          >
            {parsingCv ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <FileUp className="h-4 w-4" />
            )}
            {parsingCv ? "Reading CV with Gemini..." : "Upload Old CV"}
          </button>
        </div>
      </section>

      {/* Personal Details */}
      <section className="rounded-2xl border border-gray-200 bg-white p-6 shadow-xs">
        <h3 className="mb-4 text-xs font-bold uppercase tracking-wider text-emerald-700">
          Personal Details
        </h3>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="text-xs font-medium text-gray-700">Name</span>
            <input
              type="text"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              placeholder="e.g. Marco"
              className="mt-1 w-full rounded-xl border border-gray-200 bg-gray-50/70 px-3.5 py-2.5 text-sm text-gray-900 focus:border-emerald-500 focus:bg-white focus:outline-none"
            />
          </label>

          <label className="block">
            <span className="text-xs font-medium text-gray-700">Surname</span>
            <input
              type="text"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              placeholder="e.g. Rossi"
              className="mt-1 w-full rounded-xl border border-gray-200 bg-gray-50/70 px-3.5 py-2.5 text-sm text-gray-900 focus:border-emerald-500 focus:bg-white focus:outline-none"
            />
          </label>

          <label className="block">
            <span className="text-xs font-medium text-gray-700">Email</span>
            <input
              type="email"
              value={profile.personal.email}
              onChange={(e) =>
                setProfile({
                  ...profile,
                  personal: { ...profile.personal, email: e.target.value },
                })
              }
              placeholder="marco.rossi@email.com"
              className="mt-1 w-full rounded-xl border border-gray-200 bg-gray-50/70 px-3.5 py-2.5 text-sm text-gray-900 focus:border-emerald-500 focus:bg-white focus:outline-none"
            />
          </label>

          <label className="block">
            <span className="text-xs font-medium text-gray-700">
              Phone Number
            </span>
            <input
              type="tel"
              value={profile.personal.phone}
              onChange={(e) =>
                setProfile({
                  ...profile,
                  personal: { ...profile.personal, phone: e.target.value },
                })
              }
              placeholder="+39 333 000 0000"
              className="mt-1 w-full rounded-xl border border-gray-200 bg-gray-50/70 px-3.5 py-2.5 text-sm text-gray-900 focus:border-emerald-500 focus:bg-white focus:outline-none"
            />
          </label>
        </div>
      </section>

      {/* Universities (with + underneath to add Bachelor + Master's) */}
      <section className="rounded-2xl border border-gray-200 bg-white p-6 shadow-xs">
        <div className="mb-4 flex items-center gap-2">
          <GraduationCap className="h-4 w-4 text-emerald-600" />
          <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-700">
            Universities (Bachelor, Master&apos;s, Exchange)
          </h3>
        </div>

        <div className="space-y-4">
          {profile.education.map((edu, idx) => (
            <div
              key={idx}
              className="rounded-xl border border-gray-200 bg-gray-50/60 p-4"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-semibold text-gray-500">
                  University #{idx + 1}
                </span>
                {profile.education.length > 1 && (
                  <button
                    onClick={() =>
                      setProfile({
                        ...profile,
                        education: profile.education.filter((_, i) => i !== idx),
                      })
                    }
                    className="text-gray-400 hover:text-red-600"
                    title="Remove university"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>

              <div className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="text-[11px] font-medium text-gray-600">
                    University Name
                  </span>
                  <input
                    value={edu.institution}
                    onChange={(e) => {
                      const next = [...profile.education];
                      next[idx] = { ...edu, institution: e.target.value };
                      setProfile({ ...profile, education: next });
                    }}
                    placeholder="e.g. Università Bocconi"
                    className="mt-1 w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs text-gray-900 focus:border-emerald-500 focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="text-[11px] font-medium text-gray-600">
                    Degree (Bachelor / Master&apos;s)
                  </span>
                  <input
                    value={edu.degree}
                    onChange={(e) => {
                      const next = [...profile.education];
                      next[idx] = { ...edu, degree: e.target.value };
                      setProfile({ ...profile, education: next });
                    }}
                    placeholder="e.g. MSc in Finance"
                    className="mt-1 w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs text-gray-900 focus:border-emerald-500 focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="text-[11px] font-medium text-gray-600">
                    Start Date
                  </span>
                  <input
                    value={edu.startDate}
                    onChange={(e) => {
                      const next = [...profile.education];
                      next[idx] = { ...edu, startDate: e.target.value };
                      setProfile({ ...profile, education: next });
                    }}
                    placeholder="e.g. 2022-09"
                    className="mt-1 w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs text-gray-900 focus:border-emerald-500 focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="text-[11px] font-medium text-gray-600">
                    End Date
                  </span>
                  <input
                    value={edu.endDate}
                    onChange={(e) => {
                      const next = [...profile.education];
                      next[idx] = { ...edu, endDate: e.target.value };
                      setProfile({ ...profile, education: next });
                    }}
                    placeholder="e.g. 2024-07 or Present"
                    className="mt-1 w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs text-gray-900 focus:border-emerald-500 focus:outline-none"
                  />
                </label>
              </div>
            </div>
          ))}
        </div>

        {/* + Button underneath */}
        <button
          onClick={() =>
            setProfile({
              ...profile,
              education: [
                ...profile.education,
                {
                  institution: "",
                  degree: "",
                  location: "Milan, Italy",
                  startDate: "",
                  endDate: "",
                  grade: "",
                  highlights: [],
                },
              ],
            })
          }
          className="mt-4 flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-emerald-300 bg-emerald-50/50 py-2.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-50"
        >
          <Plus className="h-4 w-4" />
          Add University (e.g. Bachelor + Master&apos;s)
        </button>
      </section>

      {/* Work Experience (with + underneath to add multiple) */}
      <section className="rounded-2xl border border-gray-200 bg-white p-6 shadow-xs">
        <div className="mb-4 flex items-center gap-2">
          <Briefcase className="h-4 w-4 text-emerald-600" />
          <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-700">
            Work Experience
          </h3>
        </div>

        <div className="space-y-4">
          {profile.experience.map((exp, idx) => (
            <div
              key={idx}
              className="rounded-xl border border-gray-200 bg-gray-50/60 p-4"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-semibold text-gray-500">
                  Experience #{idx + 1}
                </span>
                <button
                  onClick={() =>
                    setProfile({
                      ...profile,
                      experience: profile.experience.filter((_, i) => i !== idx),
                    })
                  }
                  className="text-gray-400 hover:text-red-600"
                  title="Remove work experience"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="text-[11px] font-medium text-gray-600">
                    Company Name
                  </span>
                  <input
                    value={exp.company}
                    onChange={(e) => {
                      const next = [...profile.experience];
                      next[idx] = { ...exp, company: e.target.value };
                      setProfile({ ...profile, experience: next });
                    }}
                    placeholder="e.g. Mediobanca"
                    className="mt-1 w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs text-gray-900 focus:border-emerald-500 focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="text-[11px] font-medium text-gray-600">
                    Role
                  </span>
                  <input
                    value={exp.role}
                    onChange={(e) => {
                      const next = [...profile.experience];
                      next[idx] = { ...exp, role: e.target.value };
                      setProfile({ ...profile, experience: next });
                    }}
                    placeholder="e.g. M&A Off-Cycle Intern"
                    className="mt-1 w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs text-gray-900 focus:border-emerald-500 focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="text-[11px] font-medium text-gray-600">
                    Start Date
                  </span>
                  <input
                    value={exp.startDate}
                    onChange={(e) => {
                      const next = [...profile.experience];
                      next[idx] = { ...exp, startDate: e.target.value };
                      setProfile({ ...profile, experience: next });
                    }}
                    placeholder="e.g. 2024-09"
                    className="mt-1 w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs text-gray-900 focus:border-emerald-500 focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="text-[11px] font-medium text-gray-600">
                    End Date
                  </span>
                  <input
                    value={exp.endDate}
                    onChange={(e) => {
                      const next = [...profile.experience];
                      next[idx] = { ...exp, endDate: e.target.value };
                      setProfile({ ...profile, experience: next });
                    }}
                    placeholder="e.g. Present"
                    className="mt-1 w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs text-gray-900 focus:border-emerald-500 focus:outline-none"
                  />
                </label>
              </div>

              <label className="mt-3 block">
                <span className="text-[11px] font-medium text-gray-600">
                  Description of Tasks (one bullet per line)
                </span>
                <textarea
                  rows={3}
                  value={exp.bullets.join("\n")}
                  onChange={(e) => {
                    const next = [...profile.experience];
                    next[idx] = {
                      ...exp,
                      bullets: e.target.value
                        .split("\n")
                        .map((s) => s.trim())
                        .filter(Boolean),
                    };
                    setProfile({ ...profile, experience: next });
                  }}
                  placeholder="Describe your tasks, valuation models, deals, or responsibilities..."
                  className="mt-1 w-full rounded-lg border border-gray-200 bg-white p-2.5 text-xs leading-relaxed text-gray-900 focus:border-emerald-500 focus:outline-none"
                />
              </label>
            </div>
          ))}
        </div>

        {/* + Button underneath */}
        <button
          onClick={() =>
            setProfile({
              ...profile,
              experience: [
                ...profile.experience,
                {
                  company: "",
                  role: "",
                  location: "Milan, Italy",
                  startDate: "",
                  endDate: "",
                  bullets: [],
                },
              ],
            })
          }
          className="mt-4 flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-emerald-300 bg-emerald-50/50 py-2.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-50"
        >
          <Plus className="h-4 w-4" />
          Add Work Experience
        </button>
      </section>

      {/* Big Primary CTA: Sync Jobs in Milan */}
      <div className="flex flex-col items-center gap-3 rounded-2xl border border-emerald-200 bg-white p-6 text-center shadow-xs">
        <button
          onClick={() => void handleSaveAndSync()}
          disabled={saving || syncing}
          className="inline-flex w-full items-center justify-center gap-2.5 rounded-2xl bg-emerald-600 px-8 py-4 text-base font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-60 sm:w-auto"
        >
          {syncing || saving ? (
            <Loader2 className="h-5 w-5 animate-spin" />
          ) : (
            <RefreshCw className="h-5 w-5" />
          )}
          {syncing
            ? "Scraping Milan Finance Jobs..."
            : "Sync Jobs in Milan (Scraper)"}
        </button>

        {onGoToJobs && (
          <button
            onClick={onGoToJobs}
            className="text-xs font-medium text-gray-500 hover:text-emerald-700 hover:underline"
          >
            Already synced? Go directly to Filter Milan Jobs →
          </button>
        )}
      </div>
    </div>
  );
}
