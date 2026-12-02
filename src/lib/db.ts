import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import type {
  AtsProvider,
  FinanceFirmType,
  FinanceVertical,
  NormalizedJob,
  StoredJob,
} from "./types";

const DEFAULT_DB_PATH = path.join(process.cwd(), "data", "cercfin.db");

function getDbPath(): string {
  return process.env.CERCFIN_DB_PATH
    ? path.resolve(process.cwd(), process.env.CERCFIN_DB_PATH)
    : DEFAULT_DB_PATH;
}

function initDatabase(): Database.Database {
  const dbPath = getDbPath();
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new Database(dbPath);
  db.pragma("journal_mode = WAL");

  db.exec(`
    CREATE TABLE IF NOT EXISTS jobs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      dedupe_hash TEXT NOT NULL UNIQUE,
      external_id TEXT NOT NULL,
      company_id TEXT NOT NULL,
      company_name TEXT NOT NULL,
      firm_type TEXT NOT NULL,
      ats TEXT NOT NULL,
      title TEXT NOT NULL,
      location TEXT NOT NULL,
      department TEXT,
      employment_type TEXT,
      url TEXT NOT NULL,
      apply_url TEXT NOT NULL,
      description_text TEXT NOT NULL,
      posted_at TEXT,
      language TEXT NOT NULL DEFAULT 'unknown',
      vertical TEXT NOT NULL DEFAULT 'other_finance',
      is_milan INTEGER NOT NULL DEFAULT 0,
      is_pure_finance INTEGER NOT NULL DEFAULT 0,
      finance_score INTEGER NOT NULL DEFAULT 0,
      raw_source TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'new',
      first_seen_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_jobs_milan_finance
      ON jobs (is_milan, is_pure_finance, finance_score DESC);

    CREATE INDEX IF NOT EXISTS idx_jobs_company
      ON jobs (company_id);

    CREATE TABLE IF NOT EXISTS sync_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      started_at TEXT NOT NULL,
      finished_at TEXT,
      companies_checked INTEGER NOT NULL DEFAULT 0,
      total_fetched INTEGER NOT NULL DEFAULT 0,
      milan_finance_matched INTEGER NOT NULL DEFAULT 0,
      new_jobs_inserted INTEGER NOT NULL DEFAULT 0,
      errors_json TEXT NOT NULL DEFAULT '[]'
    );

    CREATE TABLE IF NOT EXISTS generated_cvs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      job_id INTEGER NOT NULL,
      file_name TEXT NOT NULL,
      pdf_path TEXT NOT NULL,
      language TEXT NOT NULL DEFAULT 'en',
      ats_score INTEGER NOT NULL DEFAULT 0,
      matched_keywords_json TEXT NOT NULL DEFAULT '[]',
      missing_keywords_json TEXT NOT NULL DEFAULT '[]',
      tailoring_engine TEXT NOT NULL DEFAULT 'deterministic',
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_cvs_job ON generated_cvs (job_id, id DESC);

    CREATE TABLE IF NOT EXISTS applications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      job_id INTEGER NOT NULL,
      cv_id INTEGER,
      ats TEXT NOT NULL,
      mode TEXT NOT NULL,
      status TEXT NOT NULL,
      filled_fields_json TEXT NOT NULL DEFAULT '[]',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_apps_job ON applications (job_id, id DESC);

    CREATE TABLE IF NOT EXISTS scheduler_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      enabled INTEGER NOT NULL DEFAULT 0,
      interval_hours INTEGER NOT NULL DEFAULT 12,
      last_run_at TEXT,
      next_run_at TEXT
    );

    INSERT OR IGNORE INTO scheduler_state (id, enabled, interval_hours)
    VALUES (1, 0, 12);
  `);

  return db;
}

const globalForDb = globalThis as unknown as {
  __cercfinDb?: Database.Database;
};

export function getDb(): Database.Database {
  if (!globalForDb.__cercfinDb) {
    globalForDb.__cercfinDb = initDatabase();
  }
  return globalForDb.__cercfinDb;
}

export function computeDedupeHash(job: NormalizedJob): string {
  const key = [
    job.companyId.toLowerCase(),
    job.externalId.toLowerCase().trim(),
  ].join("::");
  return crypto.createHash("sha256").update(key).digest("hex").slice(0, 24);
}

export function upsertJobs(jobs: NormalizedJob[]): {
  inserted: number;
  updated: number;
} {
  const db = getDb();
  const now = new Date().toISOString();

  const checkStmt = db.prepare("SELECT id FROM jobs WHERE dedupe_hash = ?");
  const insertStmt = db.prepare(`
    INSERT INTO jobs (
      dedupe_hash, external_id, company_id, company_name, firm_type, ats,
      title, location, department, employment_type, url, apply_url,
      description_text, posted_at, language, vertical, is_milan,
      is_pure_finance, finance_score, raw_source, status,
      first_seen_at, last_seen_at
    ) VALUES (
      @dedupe_hash, @external_id, @company_id, @company_name, @firm_type, @ats,
      @title, @location, @department, @employment_type, @url, @apply_url,
      @description_text, @posted_at, @language, @vertical, @is_milan,
      @is_pure_finance, @finance_score, @raw_source, 'new',
      @now, @now
    )
  `);

  const updateStmt = db.prepare(`
    UPDATE jobs SET
      title = @title,
      location = @location,
      department = @department,
      employment_type = @employment_type,
      url = @url,
      apply_url = @apply_url,
      description_text = @description_text,
      posted_at = COALESCE(@posted_at, posted_at),
      language = @language,
      vertical = @vertical,
      is_milan = @is_milan,
      is_pure_finance = @is_pure_finance,
      finance_score = @finance_score,
      last_seen_at = @now
    WHERE dedupe_hash = @dedupe_hash
  `);

  let inserted = 0;
  let updated = 0;

  const tx = db.transaction((items: NormalizedJob[]) => {
    for (const job of items) {
      const dedupe_hash = computeDedupeHash(job);
      const exists = checkStmt.get(dedupe_hash);
      const params = {
        dedupe_hash,
        external_id: job.externalId,
        company_id: job.companyId,
        company_name: job.companyName,
        firm_type: job.firmType,
        ats: job.ats,
        title: job.title,
        location: job.location,
        department: job.department,
        employment_type: job.employmentType,
        url: job.url,
        apply_url: job.applyUrl,
        description_text: job.descriptionText,
        posted_at: job.postedAt,
        language: job.language,
        vertical: job.vertical,
        is_milan: job.isMilan ? 1 : 0,
        is_pure_finance: job.isPureFinance ? 1 : 0,
        finance_score: job.financeScore,
        raw_source: job.rawSource,
        now,
      };

      if (exists) {
        updateStmt.run(params);
        updated++;
      } else {
        insertStmt.run(params);
        inserted++;
      }
    }
  });

  tx(jobs);
  return { inserted, updated };
}

interface JobRow {
  id: number;
  dedupe_hash: string;
  external_id: string;
  company_id: string;
  company_name: string;
  firm_type: string;
  ats: string;
  title: string;
  location: string;
  department: string | null;
  employment_type: string | null;
  url: string;
  apply_url: string;
  description_text: string;
  posted_at: string | null;
  language: string;
  vertical: string;
  is_milan: number;
  is_pure_finance: number;
  finance_score: number;
  raw_source: string;
  status: string;
  first_seen_at: string;
  last_seen_at: string;
}

function rowToStoredJob(r: JobRow): StoredJob {
  return {
    id: r.id,
    dedupeHash: r.dedupe_hash,
    externalId: r.external_id,
    companyId: r.company_id,
    companyName: r.company_name,
    firmType: r.firm_type as FinanceFirmType,
    ats: r.ats as AtsProvider,
    title: r.title,
    location: r.location,
    department: r.department,
    employmentType: r.employment_type,
    url: r.url,
    applyUrl: r.apply_url,
    descriptionText: r.description_text,
    postedAt: r.posted_at,
    language: r.language as "en" | "it" | "unknown",
    vertical: r.vertical as FinanceVertical,
    isMilan: Boolean(r.is_milan),
    isPureFinance: Boolean(r.is_pure_finance),
    financeScore: r.finance_score,
    rawSource: r.raw_source,
    status: r.status as StoredJob["status"],
    firstSeenAt: r.first_seen_at,
    lastSeenAt: r.last_seen_at,
  };
}

export interface JobQueryFilters {
  q?: string;
  vertical?: string;
  firmType?: string;
  language?: string;
  status?: string;
  milanOnly?: boolean;
  pureFinanceOnly?: boolean;
  sortBy?: "date" | "score";
  limit?: number;
}

export function queryJobs(filters: JobQueryFilters = {}): StoredJob[] {
  const db = getDb();
  const clauses: string[] = [];
  const params: Record<string, unknown> = {};

  if (filters.milanOnly !== false) {
    clauses.push("is_milan = 1");
  }
  if (filters.pureFinanceOnly !== false) {
    clauses.push("is_pure_finance = 1");
  }
  if (filters.vertical && filters.vertical !== "all") {
    clauses.push("vertical = @vertical");
    params.vertical = filters.vertical;
  }
  if (filters.firmType && filters.firmType !== "all") {
    clauses.push("firm_type = @firmType");
    params.firmType = filters.firmType;
  }
  if (filters.language && filters.language !== "all") {
    clauses.push("language = @language");
    params.language = filters.language;
  }
  if (filters.status && filters.status !== "all") {
    clauses.push("status = @status");
    params.status = filters.status;
  } else {
    clauses.push("status != 'archived'");
  }
  if (filters.q && filters.q.trim()) {
    clauses.push(
      "(title LIKE @q OR company_name LIKE @q OR location LIKE @q OR description_text LIKE @q)"
    );
    params.q = `%${filters.q.trim()}%`;
  }

  const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
  const limit = Math.min(filters.limit ?? 200, 500);
  const orderBy =
    filters.sortBy === "score"
      ? "finance_score DESC, COALESCE(posted_at, first_seen_at) DESC"
      : "COALESCE(posted_at, first_seen_at) DESC, finance_score DESC";

  const rows = db
    .prepare(`SELECT * FROM jobs ${where} ORDER BY ${orderBy} LIMIT ${limit}`)
    .all(params) as JobRow[];

  return rows.map(rowToStoredJob);
}

export function updateJobStatus(
  id: number,
  status: StoredJob["status"]
): boolean {
  const db = getDb();
  const info = db
    .prepare("UPDATE jobs SET status = ? WHERE id = ?")
    .run(status, id);
  return info.changes > 0;
}

export function getJobStats() {
  const db = getDb();
  const counts = db
    .prepare(
      `SELECT
        COUNT(*) AS totalStored,
        SUM(CASE WHEN is_milan = 1 THEN 1 ELSE 0 END) AS milanTotal,
        SUM(CASE WHEN is_milan = 1 AND is_pure_finance = 1 AND status != 'archived' THEN 1 ELSE 0 END) AS milanPureFinance,
        SUM(CASE WHEN status = 'saved' THEN 1 ELSE 0 END) AS saved,
        SUM(CASE WHEN status = 'queued' THEN 1 ELSE 0 END) AS queued,
        SUM(CASE WHEN status = 'applied' THEN 1 ELSE 0 END) AS applied
      FROM jobs`
    )
    .get() as {
    totalStored: number;
    milanTotal: number;
    milanPureFinance: number;
    saved: number;
    queued: number;
    applied: number;
  };

  return {
    totalStored: counts.totalStored ?? 0,
    milanTotal: counts.milanTotal ?? 0,
    milanPureFinance: counts.milanPureFinance ?? 0,
    saved: counts.saved ?? 0,
    queued: counts.queued ?? 0,
    applied: counts.applied ?? 0,
  };
}

export interface SyncRunRecord {
  id: number;
  startedAt: string;
  finishedAt: string | null;
  companiesChecked: number;
  totalFetched: number;
  milanFinanceMatched: number;
  newJobsInserted: number;
  errors: Array<{ companyId: string; error: string }>;
}

export function recordSyncRun(run: Omit<SyncRunRecord, "id">): number {
  const db = getDb();
  const info = db
    .prepare(
      `INSERT INTO sync_runs (
        started_at, finished_at, companies_checked, total_fetched,
        milan_finance_matched, new_jobs_inserted, errors_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      run.startedAt,
      run.finishedAt,
      run.companiesChecked,
      run.totalFetched,
      run.milanFinanceMatched,
      run.newJobsInserted,
      JSON.stringify(run.errors)
    );
  return Number(info.lastInsertRowid);
}

export function getRecentSyncRuns(limit = 5): SyncRunRecord[] {
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM sync_runs ORDER BY id DESC LIMIT ?")
    .all(limit) as Array<{
    id: number;
    started_at: string;
    finished_at: string | null;
    companies_checked: number;
    total_fetched: number;
    milan_finance_matched: number;
    new_jobs_inserted: number;
    errors_json: string;
  }>;

  return rows.map((r) => ({
    id: r.id,
    startedAt: r.started_at,
    finishedAt: r.finished_at,
    companiesChecked: r.companies_checked,
    totalFetched: r.total_fetched,
    milanFinanceMatched: r.milan_finance_matched,
    newJobsInserted: r.new_jobs_inserted,
    errors: JSON.parse(r.errors_json || "[]"),
  }));
}

export function getJobById(id: number): StoredJob | null {
  const db = getDb();
  const row = db.prepare("SELECT * FROM jobs WHERE id = ?").get(id) as
    | JobRow
    | undefined;
  return row ? rowToStoredJob(row) : null;
}

export interface GeneratedCvRecord {
  id: number;
  jobId: number;
  fileName: string;
  pdfPath: string;
  language: "en" | "it";
  atsScore: number;
  matchedKeywords: string[];
  missingKeywords: string[];
  tailoringEngine: string;
  createdAt: string;
  jobTitle?: string;
  companyName?: string;
}

export function insertGeneratedCv(
  rec: Omit<GeneratedCvRecord, "id" | "createdAt" | "jobTitle" | "companyName">
): GeneratedCvRecord {
  const db = getDb();
  const createdAt = new Date().toISOString();
  const info = db
    .prepare(
      `INSERT INTO generated_cvs (
        job_id, file_name, pdf_path, language, ats_score,
        matched_keywords_json, missing_keywords_json, tailoring_engine, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      rec.jobId,
      rec.fileName,
      rec.pdfPath,
      rec.language,
      rec.atsScore,
      JSON.stringify(rec.matchedKeywords),
      JSON.stringify(rec.missingKeywords),
      rec.tailoringEngine,
      createdAt
    );

  return {
    id: Number(info.lastInsertRowid),
    ...rec,
    createdAt,
  };
}

export function getGeneratedCvById(id: number): GeneratedCvRecord | null {
  const db = getDb();
  const r = db.prepare("SELECT * FROM generated_cvs WHERE id = ?").get(id) as
    | {
        id: number;
        job_id: number;
        file_name: string;
        pdf_path: string;
        language: string;
        ats_score: number;
        matched_keywords_json: string;
        missing_keywords_json: string;
        tailoring_engine: string;
        created_at: string;
      }
    | undefined;
  if (!r) return null;
  return {
    id: r.id,
    jobId: r.job_id,
    fileName: r.file_name,
    pdfPath: r.pdf_path,
    language: (r.language === "it" ? "it" : "en"),
    atsScore: r.ats_score,
    matchedKeywords: JSON.parse(r.matched_keywords_json || "[]"),
    missingKeywords: JSON.parse(r.missing_keywords_json || "[]"),
    tailoringEngine: r.tailoring_engine,
    createdAt: r.created_at,
  };
}

export function listGeneratedCvs(jobId?: number): GeneratedCvRecord[] {
  const db = getDb();
  const sql = jobId
    ? `SELECT c.*, j.title AS job_title, j.company_name AS company_name
       FROM generated_cvs c LEFT JOIN jobs j ON j.id = c.job_id
       WHERE c.job_id = ? ORDER BY c.id DESC LIMIT 50`
    : `SELECT c.*, j.title AS job_title, j.company_name AS company_name
       FROM generated_cvs c LEFT JOIN jobs j ON j.id = c.job_id
       ORDER BY c.id DESC LIMIT 50`;
  const rows = (jobId ? db.prepare(sql).all(jobId) : db.prepare(sql).all()) as Array<{
    id: number;
    job_id: number;
    file_name: string;
    pdf_path: string;
    language: string;
    ats_score: number;
    matched_keywords_json: string;
    missing_keywords_json: string;
    tailoring_engine: string;
    created_at: string;
    job_title: string | null;
    company_name: string | null;
  }>;

  return rows.map((r) => ({
    id: r.id,
    jobId: r.job_id,
    fileName: r.file_name,
    pdfPath: r.pdf_path,
    language: r.language === "it" ? "it" : "en",
    atsScore: r.ats_score,
    matchedKeywords: JSON.parse(r.matched_keywords_json || "[]"),
    missingKeywords: JSON.parse(r.missing_keywords_json || "[]"),
    tailoringEngine: r.tailoring_engine,
    createdAt: r.created_at,
    jobTitle: r.job_title ?? undefined,
    companyName: r.company_name ?? undefined,
  }));
}

export interface ApplicationRecord {
  id: number;
  jobId: number;
  cvId: number | null;
  ats: string;
  mode: "dry_run" | "submit" | "copilot";
  status: "dry_run_ready" | "submitted" | "needs_action" | "failed";
  filledFields: string[];
  notes: string;
  createdAt: string;
  jobTitle?: string;
  companyName?: string;
  applyUrl?: string;
}

export function insertApplication(
  rec: Omit<
    ApplicationRecord,
    "id" | "createdAt" | "jobTitle" | "companyName" | "applyUrl"
  >
): ApplicationRecord {
  const db = getDb();
  const createdAt = new Date().toISOString();
  const info = db
    .prepare(
      `INSERT INTO applications (
        job_id, cv_id, ats, mode, status, filled_fields_json, notes, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      rec.jobId,
      rec.cvId,
      rec.ats,
      rec.mode,
      rec.status,
      JSON.stringify(rec.filledFields),
      rec.notes,
      createdAt
    );

  return {
    id: Number(info.lastInsertRowid),
    ...rec,
    createdAt,
  };
}

export function listApplications(limit = 50): ApplicationRecord[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT a.*, j.title AS job_title, j.company_name AS company_name, j.apply_url AS apply_url
       FROM applications a LEFT JOIN jobs j ON j.id = a.job_id
       ORDER BY a.id DESC LIMIT ?`
    )
    .all(limit) as Array<{
    id: number;
    job_id: number;
    cv_id: number | null;
    ats: string;
    mode: string;
    status: string;
    filled_fields_json: string;
    notes: string;
    created_at: string;
    job_title: string | null;
    company_name: string | null;
    apply_url: string | null;
  }>;

  return rows.map((r) => ({
    id: r.id,
    jobId: r.job_id,
    cvId: r.cv_id,
    ats: r.ats,
    mode: r.mode as ApplicationRecord["mode"],
    status: r.status as ApplicationRecord["status"],
    filledFields: JSON.parse(r.filled_fields_json || "[]"),
    notes: r.notes,
    createdAt: r.created_at,
    jobTitle: r.job_title ?? undefined,
    companyName: r.company_name ?? undefined,
    applyUrl: r.apply_url ?? undefined,
  }));
}

export interface SchedulerConfig {
  enabled: boolean;
  intervalHours: number;
  lastRunAt: string | null;
  nextRunAt: string | null;
}

export function getSchedulerConfig(): SchedulerConfig {
  const db = getDb();
  const r = db
    .prepare("SELECT * FROM scheduler_state WHERE id = 1")
    .get() as {
    enabled: number;
    interval_hours: number;
    last_run_at: string | null;
    next_run_at: string | null;
  };
  return {
    enabled: Boolean(r.enabled),
    intervalHours: r.interval_hours,
    lastRunAt: r.last_run_at,
    nextRunAt: r.next_run_at,
  };
}

export function saveSchedulerConfig(cfg: Partial<SchedulerConfig>): SchedulerConfig {
  const db = getDb();
  const current = getSchedulerConfig();
  const next: SchedulerConfig = {
    enabled: cfg.enabled ?? current.enabled,
    intervalHours: cfg.intervalHours ?? current.intervalHours,
    lastRunAt: cfg.lastRunAt !== undefined ? cfg.lastRunAt : current.lastRunAt,
    nextRunAt: cfg.nextRunAt !== undefined ? cfg.nextRunAt : current.nextRunAt,
  };
  db.prepare(
    `UPDATE scheduler_state
     SET enabled = ?, interval_hours = ?, last_run_at = ?, next_run_at = ?
     WHERE id = 1`
  ).run(
    next.enabled ? 1 : 0,
    next.intervalHours,
    next.lastRunAt,
    next.nextRunAt
  );
  return next;
}
