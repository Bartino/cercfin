"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ArrowUpDown,
  Building2,
  Calendar,
  CalendarClock,
  CheckCircle2,
  ExternalLink,
  FileText,
  Filter,
  Loader2,
  RefreshCw,
  Search,
  Send,
  User,
  Wrench,
  X,
} from "lucide-react";
import type { StoredJob, TargetCompany } from "@/lib/types";
import type { ToolMetadata } from "@/tools/types";
import { ProfileEditor } from "./ProfileEditor";
import { ApplicationsTracker } from "./ApplicationsTracker";

interface SyncSummary {
  companiesChecked: number;
  totalFetched: number;
  milanMatched: number;
  milanFinanceMatched: number;
  newJobsInserted: number;
  updatedJobs: number;
}

interface GeneratedCvFeedback {
  cvId: number;
  fileName: string;
  pdfUrl: string;
  atsScore: number;
  matchedKeywords: string[];
  missingKeywords: string[];
  language: string;
  tailoringEngine: string;
}

interface ApplyFeedback {
  status: string;
  notes: string;
  filledFields: string[];
  applyUrl: string;
}

interface SchedulerState {
  enabled: boolean;
  intervalHours: number;
  lastRunAt: string | null;
  nextRunAt: string | null;
}

const SECTOR_LABELS: Record<string, string> = {
  all: "All Finance Sectors",
  investment_banking_ma: "IB & M&A",
  private_equity_vc: "PE / VC / Private Debt",
  asset_wealth_management: "Asset & Wealth Mgmt",
  markets_trading: "Markets & Trading",
  risk_compliance: "Risk & Compliance",
  corporate_finance_fpa: "Corp Finance / FP&A",
  audit_advisory: "Audit & Deal Advisory",
  credit_lending: "Credit & Corp Banking",
  fintech_finance_ops: "Finance Ops & Clearing",
  other_finance: "General Finance",
};

const FIRM_LABELS: Record<string, string> = {
  all: "All Firm Types",
  investment_bank: "Investment Bank",
  commercial_bank: "Commercial Bank",
  asset_management: "Asset Management / HF",
  private_equity_vc: "PE / VC",
  fintech_payments: "Fintech / Payments",
  insurance: "Insurance",
  big4_consulting: "Big 4 / FS Advisory",
  market_infrastructure: "Market Infrastructure",
};

function formatPostedDate(postedAt: string | null, firstSeenAt: string): string {
  const raw = postedAt || firstSeenAt;
  if (!raw) return "Recently posted";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return "Recently posted";

  const diffMs = Date.now() - d.getTime();
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  const shortDate = d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

  if (diffDays <= 0) return `Today · ${shortDate}`;
  if (diffDays === 1) return `1d ago · ${shortDate}`;
  if (diffDays < 30) return `${diffDays}d ago · ${shortDate}`;
  return shortDate;
}

export function Dashboard() {
  // First page is Profile onboarding; skips to Jobs if a local profile is already saved
  const [activeTab, setActiveTab] = useState<
    "profile" | "jobs" | "tracker" | "tools" | "companies"
  >("profile");

  const [jobs, setJobs] = useState<StoredJob[]>([]);
  const [selectedJob, setSelectedJob] = useState<StoredJob | null>(null);
  const [tools, setTools] = useState<ToolMetadata[]>([]);
  const [companies, setCompanies] = useState<TargetCompany[]>([]);
  const [scheduler, setScheduler] = useState<SchedulerState>({
    enabled: false,
    intervalHours: 12,
    lastRunAt: null,
    nextRunAt: null,
  });

  // Filter state — jobs only reveal after applying filters
  const [q, setQ] = useState("");
  const [vertical, setVertical] = useState("all");
  const [firmType, setFirmType] = useState("all");
  const [language, setLanguage] = useState("all");
  const [pureFinanceOnly, setPureFinanceOnly] = useState(true);
  const [sortBy, setSortBy] = useState<"date" | "score">("date");
  const [hasFiltered, setHasFiltered] = useState(false);

  const [loadingJobs, setLoadingJobs] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [lastSync, setLastSync] = useState<SyncSummary | null>(null);

  // Per-job modal CV & Auto-Apply states
  const [generatingCv, setGeneratingCv] = useState(false);
  const [cvResult, setCvResult] = useState<GeneratedCvFeedback | null>(null);
  const [applying, setApplying] = useState(false);
  const [applyResult, setApplyResult] = useState<ApplyFeedback | null>(null);

  const fetchMeta = useCallback(async () => {
    const [toolsRes, syncRes, schedRes] = await Promise.all([
      fetch("/api/tools"),
      fetch("/api/sync"),
      fetch("/api/schedule"),
    ]);
    const toolsData = await toolsRes.json();
    const syncData = await syncRes.json();
    const schedData = await schedRes.json();
    if (toolsData.ok) setTools(toolsData.tools);
    if (syncData.ok) setCompanies(syncData.companies);
    if (schedData.ok) setScheduler(schedData.scheduler);
  }, []);

  useEffect(() => {
    void fetchMeta();
    fetch("/api/profile")
      .then((r) => r.json())
      .then((d) => {
        if (d.ok && d.hasSavedProfile) {
          setActiveTab("jobs");
        }
      })
      .catch(() => {});
  }, [fetchMeta]);

  const fetchFilteredJobs = useCallback(async () => {
    setLoadingJobs(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set("q", q.trim());
      if (vertical !== "all") params.set("vertical", vertical);
      if (firmType !== "all") params.set("firmType", firmType);
      if (language !== "all") params.set("language", language);
      params.set("pureFinanceOnly", String(pureFinanceOnly));
      params.set("milanOnly", "true");
      params.set("sortBy", sortBy);

      const res = await fetch(`/api/jobs?${params.toString()}`);
      const data = await res.json();
      if (data.ok) {
        setJobs(data.jobs);
        setHasFiltered(true);
      }
    } finally {
      setLoadingJobs(false);
    }
  }, [q, vertical, firmType, language, pureFinanceOnly, sortBy]);

  async function handleSyncMilanJobs(moveToJobs = true) {
    setSyncing(true);
    try {
      const res = await fetch("/api/sync", { method: "POST" });
      const data = await res.json();
      if (data.ok) {
        setLastSync(data.summary);
        await fetchMeta();
        if (moveToJobs) {
          setActiveTab("jobs");
          setHasFiltered(false); // Force filter-first reveal after fresh sync
        } else if (hasFiltered) {
          await fetchFilteredJobs();
        }
      }
    } finally {
      setSyncing(false);
    }
  }

  async function handleGenerateCv(jobId: number) {
    setGeneratingCv(true);
    setCvResult(null);
    try {
      const res = await fetch("/api/cv/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId }),
      });
      const json = await res.json();
      if (json.ok && json.data) {
        setCvResult(json.data);
        await fetchMeta();
      }
    } finally {
      setGeneratingCv(false);
    }
  }

  async function handleAutoApply(
    jobId: number,
    mode: "dry_run" | "submit" | "copilot"
  ) {
    setApplying(true);
    setApplyResult(null);
    try {
      const res = await fetch("/api/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobId,
          cvId: cvResult?.cvId,
          mode,
        }),
      });
      const json = await res.json();
      if (json.ok && json.data) {
        setApplyResult(json.data);
        await fetchMeta();
      }
    } finally {
      setApplying(false);
    }
  }

  async function handleSchedulerUpdate(enabled: boolean, intervalHours: number) {
    const res = await fetch("/api/schedule", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled, intervalHours }),
    });
    const data = await res.json();
    if (data.ok) setScheduler(data.scheduler);
  }

  const isSelectedTier1 =
    selectedJob &&
    (selectedJob.ats === "greenhouse" ||
      selectedJob.ats === "lever" ||
      selectedJob.ats === "ashby");

  return (
    <div className="min-h-screen text-gray-900">
      {/* Top Header (White + Light Gray + Green + White Stonks Logo) */}
      <header className="sticky top-0 z-20 border-b border-gray-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <button
            onClick={() => setActiveTab("profile")}
            className="flex items-center gap-3 text-left"
          >
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-600 p-1.5 shadow-xs">
              <img
                src="/logo-white.png"
                alt="FIN Logo"
                className="h-full w-full object-contain"
              />
            </div>
            <div>
              <div className="text-base font-extrabold tracking-tight text-gray-900">
                FIN
              </div>
              <div className="text-xs font-medium text-gray-500">
                apply without wasting time
              </div>
            </div>
          </button>

          <nav className="flex flex-wrap items-center gap-1 rounded-xl border border-gray-200 bg-gray-100/80 p-1">
            {(
              [
                ["profile", "1. Profile", User],
                ["jobs", "2. Milan Jobs", Filter],
                ["tracker", "CVs & Apply", FileText],
                ["tools", `Tools (${tools.length})`, Wrench],
                ["companies", `Firms (${companies.length})`, Building2],
              ] as const
            ).map(([tabId, label, Icon]) => (
              <button
                key={tabId}
                onClick={() => setActiveTab(tabId)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  activeTab === tabId
                    ? "bg-white text-emerald-700 shadow-xs ring-1 ring-gray-200"
                    : "text-gray-600 hover:text-gray-900"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        {/* Sync Status Banner */}
        {lastSync && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900">
            <span className="font-medium">
              Scraped {lastSync.companiesChecked} Milan finance sources · scanned{" "}
              {lastSync.totalFetched} postings · found{" "}
              <strong>{lastSync.milanFinanceMatched}</strong> Milan Pure Finance
              roles ({lastSync.newJobsInserted} new).
            </span>
            <span className="font-semibold text-emerald-700">
              Now set your filters below to view jobs
            </span>
          </div>
        )}

        {/* PAGE 1: PROFILE ONBOARDING */}
        {activeTab === "profile" && (
          <ProfileEditor
            onSyncMilanJobs={() => handleSyncMilanJobs(true)}
            syncing={syncing}
            onGoToJobs={() => setActiveTab("jobs")}
          />
        )}

        {/* PAGE 2: SYNC + FILTER FIRST -> SQUARE JOB CARDS */}
        {activeTab === "jobs" && (
          <div className="space-y-6">
            {/* Big Sync Jobs in Milan CTA + Filter Panel */}
            <section className="rounded-2xl border border-gray-200 bg-white p-6 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-gray-100 pb-5">
                <div>
                  <span className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">
                    Step 2 · Filter Milan Finance Jobs
                  </span>
                  <h2 className="mt-2 text-lg font-bold text-gray-900">
                    Choose your filters to reveal matching Milan openings
                  </h2>
                </div>

                <button
                  onClick={() => void handleSyncMilanJobs(false)}
                  disabled={syncing}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-60"
                >
                  {syncing ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <RefreshCw className="h-4 w-4" />
                  )}
                  {syncing ? "Scraping Milan..." : "Sync Jobs in Milan (Scraper)"}
                </button>
              </div>

              {/* Filters Grid */}
              <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
                <div className="relative lg:col-span-2">
                  <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
                  <input
                    type="text"
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    placeholder="Keyword (e.g. M&A, Risk, Analyst, Satispay...)"
                    className="w-full rounded-xl border border-gray-200 bg-gray-50 py-2 pl-9 pr-3 text-xs text-gray-900 placeholder:text-gray-400 focus:border-emerald-500 focus:bg-white focus:outline-none"
                  />
                </div>

                <select
                  value={vertical}
                  onChange={(e) => setVertical(e.target.value)}
                  className="rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-xs text-gray-800 focus:border-emerald-500 focus:bg-white focus:outline-none"
                >
                  {Object.entries(SECTOR_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>

                <select
                  value={firmType}
                  onChange={(e) => setFirmType(e.target.value)}
                  className="rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-xs text-gray-800 focus:border-emerald-500 focus:bg-white focus:outline-none"
                >
                  {Object.entries(FIRM_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>

                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-xs text-gray-800 focus:border-emerald-500 focus:bg-white focus:outline-none"
                >
                  <option value="all">EN + IT</option>
                  <option value="en">English Only</option>
                  <option value="it">Italian Only</option>
                </select>

                <select
                  value={sortBy}
                  onChange={(e) =>
                    setSortBy(e.target.value === "score" ? "score" : "date")
                  }
                  className="rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-xs font-medium text-gray-800 focus:border-emerald-500 focus:bg-white focus:outline-none"
                >
                  <option value="date">Sort: Most Recent Date</option>
                  <option value="score">Sort: Finance Match</option>
                </select>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-gray-700">
                  <input
                    type="checkbox"
                    checked={pureFinanceOnly}
                    onChange={(e) => setPureFinanceOnly(e.target.checked)}
                    className="h-4 w-4 accent-emerald-600"
                  />
                  Pure Finance roles only (exclude software engineering & support)
                </label>

                <button
                  onClick={() => void fetchFilteredJobs()}
                  disabled={loadingJobs}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-6 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-60"
                >
                  {loadingJobs ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Filter className="h-4 w-4" />
                  )}
                  Apply Filters & Show Jobs
                </button>
              </div>
            </section>

            {/* Jobs only shown AFTER user clicks Apply Filters */}
            {!hasFiltered ? (
              <div className="rounded-2xl border border-dashed border-gray-300 bg-white/80 p-12 text-center">
                <Filter className="mx-auto mb-3 h-7 w-7 text-emerald-600" />
                <h3 className="text-sm font-bold text-gray-900">
                  Select your filters above and click &ldquo;Apply Filters & Show Jobs&rdquo;
                </h3>
                <p className="mt-1 text-xs text-gray-500">
                  Matching Milan finance openings will appear here as clean
                  square cards sorted by date.
                </p>
              </div>
            ) : loadingJobs ? (
              <div className="flex items-center justify-center rounded-2xl border border-gray-200 bg-white py-20 text-xs text-gray-500">
                <Loader2 className="mr-2 h-4 w-4 animate-spin text-emerald-600" />
                Filtering Milan finance jobs...
              </div>
            ) : jobs.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-gray-300 bg-white p-12 text-center">
                <h3 className="text-sm font-bold text-gray-900">
                  No jobs match these filters
                </h3>
                <p className="mt-1 text-xs text-gray-500">
                  Try widening your sector/language filter or click{" "}
                  <strong>Sync Jobs in Milan (Scraper)</strong>.
                </p>
              </div>
            ) : (
              <div>
                <div className="mb-3 flex items-center justify-between text-xs text-gray-600">
                  <span>
                    Showing <strong>{jobs.length}</strong> matching Milan jobs
                  </span>
                  <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                    <ArrowUpDown className="h-3.5 w-3.5" />
                    Sorted by {sortBy === "date" ? "Post Date (Newest)" : "Finance Match"}
                  </span>
                </div>

                {/* Square Cards Grid: ONLY Company Name, Role, Sector, Posted Date */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
                  {jobs.map((job) => (
                    <button
                      key={job.id}
                      onClick={() => {
                        setSelectedJob(job);
                        setCvResult(null);
                        setApplyResult(null);
                      }}
                      className="group flex aspect-square flex-col justify-between rounded-2xl border border-gray-200 bg-white p-5 text-left shadow-xs transition hover:-translate-y-0.5 hover:border-emerald-400 hover:shadow-md"
                    >
                      <div>
                        <div className="text-xs font-bold uppercase tracking-wide text-emerald-700">
                          {job.companyName}
                        </div>
                        <h3 className="mt-2 line-clamp-3 text-base font-bold leading-snug text-gray-900 group-hover:text-emerald-800">
                          {job.title}
                        </h3>
                      </div>

                      <div className="space-y-2.5 border-t border-gray-100 pt-3">
                        <span className="inline-block rounded-lg bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 ring-1 ring-emerald-200">
                          {SECTOR_LABELS[job.vertical] ?? job.vertical}
                        </span>
                        <div className="flex items-center gap-1.5 text-[11px] font-medium text-gray-500">
                          <Calendar className="h-3.5 w-3.5 text-gray-400" />
                          {formatPostedDate(job.postedAt, job.firstSeenAt)}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* PAGE 3: GENERATED CVs & APPLY TRACKER */}
        {activeTab === "tracker" && <ApplicationsTracker />}

        {/* PAGE 4: SELF-HOSTED TOOL ROUTER */}
        {activeTab === "tools" && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-gray-200 bg-white p-4 text-xs text-gray-600 shadow-xs">
              <strong className="text-gray-900">
                Self-Hosted Tool Router
              </strong>{" "}
              — All {tools.length} tools are self-hosted at $0.00/call. Discover
              via{" "}
              <code className="rounded bg-gray-100 px-1.5 py-0.5 font-semibold text-emerald-700">
                GET /api/tools
              </code>{" "}
              or invoke via{" "}
              <code className="rounded bg-gray-100 px-1.5 py-0.5 font-semibold text-emerald-700">
                POST /api/tools/:id
              </code>
              .
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {tools.map((tool) => (
                <div
                  key={tool.id}
                  className="rounded-2xl border border-gray-200 bg-white p-4 shadow-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <code className="text-xs font-bold text-emerald-700">
                        {tool.id}
                      </code>
                      <h3 className="mt-0.5 text-sm font-bold text-gray-900">
                        {tool.name}
                      </h3>
                    </div>
                    <span className="rounded-lg bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200">
                      $0.00 / call
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-gray-600">
                    {tool.description}
                  </p>
                  <div className="mt-3 flex items-center justify-between border-t border-gray-100 pt-2.5 text-[11px] text-gray-500">
                    <span>Rate limit: {tool.rateLimitMs}ms</span>
                    <span>
                      Calls: {tool.stats.calls} · Avg:{" "}
                      {tool.stats.avgDurationMs}ms
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* PAGE 5: FIRMS & DAILY SYNC SCHEDULER */}
        {activeTab === "companies" && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-gray-200 bg-white p-5 shadow-xs">
              <div className="flex items-center gap-3">
                <CalendarClock className="h-5 w-5 text-emerald-600" />
                <div>
                  <h2 className="text-sm font-bold text-gray-900">
                    Automated Milan Job Sync Scheduler
                  </h2>
                  <p className="text-xs text-gray-600">
                    {scheduler.enabled
                      ? `Active: scraping every ${scheduler.intervalHours}h`
                      : "Paused — enable for automatic background scraping."}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                <select
                  value={scheduler.intervalHours}
                  onChange={(e) =>
                    handleSchedulerUpdate(
                      scheduler.enabled,
                      Number(e.target.value)
                    )
                  }
                  className="rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-xs text-gray-800"
                >
                  <option value={6}>Every 6 hours</option>
                  <option value={12}>Every 12 hours</option>
                  <option value={24}>Every 24 hours (Daily)</option>
                </select>
                <button
                  onClick={() =>
                    handleSchedulerUpdate(
                      !scheduler.enabled,
                      scheduler.intervalHours
                    )
                  }
                  className={`rounded-xl px-4 py-2 text-xs font-bold transition ${
                    scheduler.enabled
                      ? "bg-gray-100 text-gray-700 hover:bg-gray-200"
                      : "bg-emerald-600 text-white hover:bg-emerald-700"
                  }`}
                >
                  {scheduler.enabled ? "Disable Schedule" : "Enable Schedule"}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {companies.map((c) => (
                <div
                  key={c.id}
                  className="rounded-2xl border border-gray-200 bg-white p-4 shadow-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-gray-900">
                        {c.name}
                      </h3>
                      <div className="mt-0.5 text-[11px] text-gray-500">
                        {FIRM_LABELS[c.firmType] ?? c.firmType}
                      </div>
                    </div>
                    <span className="rounded-lg bg-emerald-50 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-700 ring-1 ring-emerald-200">
                      {c.ats}
                    </span>
                  </div>
                  {c.notes && (
                    <p className="mt-2 text-xs text-gray-600">{c.notes}</p>
                  )}
                  <div className="mt-3 flex items-center justify-between border-t border-gray-100 pt-2.5 text-[11px]">
                    <span className="text-gray-500">
                      {c.hqInMilan ? "Milan HQ" : "Milan Office"}
                    </span>
                    <a
                      href={c.careersUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline"
                    >
                      Careers <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>

      {/* Job Detail Modal (opens when clicking any square job card) */}
      {selectedJob && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/40 p-4 backdrop-blur-xs"
          onClick={() => setSelectedJob(null)}
        >
          <div
            className="max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-gray-200 bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-gray-100 pb-4">
              <div>
                <div className="text-xs font-bold uppercase tracking-wide text-emerald-700">
                  {selectedJob.companyName} ·{" "}
                  {SECTOR_LABELS[selectedJob.vertical] ?? selectedJob.vertical}
                </div>
                <h2 className="mt-1 text-lg font-bold text-gray-900">
                  {selectedJob.title}
                </h2>
                <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-gray-500">
                  <span>{selectedJob.location}</span>
                  <span>·</span>
                  <span>
                    Posted {formatPostedDate(selectedJob.postedAt, selectedJob.firstSeenAt)}
                  </span>
                </div>
              </div>
              <button
                onClick={() => setSelectedJob(null)}
                className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* CV & Auto-Apply Buttons */}
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button
                onClick={() => void handleGenerateCv(selectedJob.id)}
                disabled={generatingCv}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-60"
              >
                {generatingCv ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FileText className="h-3.5 w-3.5" />
                )}
                Generate 1-Page ATS CV (Gemini)
              </button>

              {isSelectedTier1 ? (
                <>
                  <button
                    onClick={() => void handleAutoApply(selectedJob.id, "dry_run")}
                    disabled={applying}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-60"
                  >
                    {applying ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Send className="h-3.5 w-3.5" />
                    )}
                    Auto-Apply (Dry Run)
                  </button>
                  <button
                    onClick={() => void handleAutoApply(selectedJob.id, "submit")}
                    disabled={applying}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-gray-100 px-3.5 py-2 text-xs font-bold text-gray-800 hover:bg-gray-200 disabled:opacity-60"
                  >
                    Approve & Submit
                  </button>
                </>
              ) : (
                <button
                  onClick={() => void handleAutoApply(selectedJob.id, "copilot")}
                  disabled={applying}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-60"
                >
                  <Send className="h-3.5 w-3.5" />
                  Prepare Bank/Workday Copilot Pack
                </button>
              )}

              <a
                href={selectedJob.applyUrl || selectedJob.url}
                target="_blank"
                rel="noreferrer"
                className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline"
              >
                Open Posting <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>

            {cvResult && (
              <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-bold text-emerald-900">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    1-Page ATS CV Ready · Score {cvResult.atsScore}% ({cvResult.tailoringEngine})
                  </span>
                  <a
                    href={cvResult.pdfUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-bold text-emerald-700 hover:underline"
                  >
                    Preview / Download PDF <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {cvResult.matchedKeywords.map((kw) => (
                    <span
                      key={kw}
                      className="rounded bg-white px-2 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-200"
                    >
                      ✓ {kw}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {applyResult && (
              <div className="mt-3 rounded-xl border border-gray-200 bg-gray-50 p-3.5 text-xs">
                <div className="font-bold text-gray-900">
                  Auto-Apply Status: {applyResult.status}
                </div>
                <p className="mt-1 text-gray-600">{applyResult.notes}</p>
              </div>
            )}

            <div className="mt-5 border-t border-gray-100 pt-4 text-xs leading-relaxed text-gray-700">
              {selectedJob.descriptionText ||
                "Open the posting link above to view the full job description."}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
