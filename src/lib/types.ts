export type FinanceFirmType =
  | "investment_bank"
  | "commercial_bank"
  | "asset_management"
  | "private_equity_vc"
  | "fintech_payments"
  | "insurance"
  | "big4_consulting"
  | "market_infrastructure";

export type AtsProvider =
  | "greenhouse"
  | "lever"
  | "ashby"
  | "smartrecruiters"
  | "workday"
  | "teamtailor"
  | "custom";

export type FinanceVertical =
  | "investment_banking_ma"
  | "private_equity_vc"
  | "asset_wealth_management"
  | "markets_trading"
  | "risk_compliance"
  | "corporate_finance_fpa"
  | "audit_advisory"
  | "credit_lending"
  | "fintech_finance_ops"
  | "other_finance";

export interface TargetCompany {
  id: string;
  name: string;
  firmType: FinanceFirmType;
  ats: AtsProvider;
  /** Board token / slug / company identifier for the ATS */
  boardSlug: string;
  /** Optional extra config for Workday (host, tenant, site) or custom URLs */
  workday?: {
    host: string;
    tenant: string;
    site: string;
  };
  careersUrl: string;
  hqInMilan?: boolean;
  notes?: string;
}

export interface NormalizedJob {
  externalId: string;
  companyId: string;
  companyName: string;
  firmType: FinanceFirmType;
  ats: AtsProvider;
  title: string;
  location: string;
  department: string | null;
  employmentType: string | null;
  url: string;
  applyUrl: string;
  descriptionText: string;
  postedAt: string | null;
  language: "en" | "it" | "unknown";
  vertical: FinanceVertical;
  isMilan: boolean;
  isPureFinance: boolean;
  financeScore: number;
  rawSource: string;
}

export interface StoredJob extends NormalizedJob {
  id: number;
  dedupeHash: string;
  status: "new" | "saved" | "queued" | "applied" | "interview" | "rejected" | "archived";
  firstSeenAt: string;
  lastSeenAt: string;
}
