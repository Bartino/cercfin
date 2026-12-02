"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileText,
  Loader2,
  Send,
} from "lucide-react";
import type { ApplicationRecord, GeneratedCvRecord } from "@/lib/db";

export function ApplicationsTracker() {
  const [cvs, setCvs] = useState<GeneratedCvRecord[]>([]);
  const [apps, setApps] = useState<ApplicationRecord[]>([]);
  const [loading, setLoading] = useState(true);

  async function loadAll() {
    setLoading(true);
    try {
      const [cvRes, appRes] = await Promise.all([
        fetch("/api/cv/generate"),
        fetch("/api/apply"),
      ]);
      const cvData = await cvRes.json();
      const appData = await appRes.json();
      if (cvData.ok) setCvs(cvData.cvs);
      if (appData.ok) setApps(appData.applications);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center rounded-2xl border border-gray-200 bg-white py-16 text-xs text-gray-500">
        <Loader2 className="mr-2 h-4 w-4 animate-spin text-emerald-600" />
        Loading generated 1-page CVs and applications...
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      {/* Generated 1-Page ATS CVs */}
      <section className="space-y-3">
        <h2 className="flex items-center gap-2 text-sm font-bold text-gray-900">
          <FileText className="h-4 w-4 text-emerald-600" />
          Generated 1-Page ATS CVs ({cvs.length})
        </h2>

        {cvs.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-gray-300 bg-white p-8 text-center text-xs text-gray-500">
            No 1-page CVs generated yet. Click any Milan job card and select{" "}
            <strong>Generate 1-Page ATS CV</strong>.
          </div>
        ) : (
          <div className="space-y-3">
            {cvs.map((cv) => (
              <div
                key={cv.id}
                className="rounded-2xl border border-gray-200 bg-white p-4 shadow-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-emerald-700">
                      {cv.companyName ?? `Job #${cv.jobId}`}
                    </div>
                    <div className="text-sm font-bold text-gray-900">
                      {cv.jobTitle ?? cv.fileName}
                    </div>
                  </div>
                  <span className="rounded-lg bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-700 ring-1 ring-emerald-200">
                    ATS {cv.atsScore}%
                  </span>
                </div>

                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {cv.matchedKeywords.slice(0, 6).map((kw) => (
                    <span
                      key={kw}
                      className="rounded-md bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700"
                    >
                      ✓ {kw}
                    </span>
                  ))}
                  {cv.missingKeywords.slice(0, 4).map((kw) => (
                    <span
                      key={kw}
                      className="rounded-md bg-gray-100 px-2 py-0.5 text-[10px] text-gray-600"
                    >
                      + {kw}
                    </span>
                  ))}
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-gray-100 pt-2.5 text-[11px]">
                  <span className="text-gray-500">
                    1-Page A4 · {cv.language.toUpperCase()} · {cv.tailoringEngine}
                  </span>
                  <a
                    href={`/api/cv/${cv.id}/pdf`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline"
                  >
                    Open 1-Page PDF <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Auto-Apply & Copilot Runs */}
      <section className="space-y-3">
        <h2 className="flex items-center gap-2 text-sm font-bold text-gray-900">
          <Send className="h-4 w-4 text-emerald-600" />
          Auto-Apply & Copilot History ({apps.length})
        </h2>

        {apps.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-gray-300 bg-white p-8 text-center text-xs text-gray-500">
            No applications run yet. Open any job card to run{" "}
            <strong>Auto-Apply (Dry Run)</strong> or{" "}
            <strong>Copilot Pack</strong>.
          </div>
        ) : (
          <div className="space-y-3">
            {apps.map((app) => (
              <div
                key={app.id}
                className="rounded-2xl border border-gray-200 bg-white p-4 shadow-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-medium text-gray-500">
                      {app.companyName ?? `Job #${app.jobId}`} ·{" "}
                      <span className="uppercase">{app.ats}</span>
                    </div>
                    <div className="text-sm font-bold text-gray-900">
                      {app.jobTitle ?? `Application #${app.id}`}
                    </div>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-semibold ${
                      app.status === "submitted"
                        ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
                        : "bg-gray-100 text-gray-700 ring-1 ring-gray-200"
                    }`}
                  >
                    {app.status === "submitted" ? (
                      <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                    ) : (
                      <AlertTriangle className="h-3 w-3 text-gray-500" />
                    )}
                    {app.status}
                  </span>
                </div>

                <p className="mt-2 text-xs text-gray-600">{app.notes}</p>

                {app.filledFields.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {app.filledFields.map((f) => (
                      <span
                        key={f}
                        className="rounded bg-gray-100 px-1.5 py-0.5 text-[10px] text-gray-600"
                      >
                        {f}
                      </span>
                    ))}
                  </div>
                )}

                {app.applyUrl && (
                  <div className="mt-3 flex justify-end border-t border-gray-100 pt-2 text-[11px]">
                    <a
                      href={app.applyUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline"
                    >
                      Open Portal <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
