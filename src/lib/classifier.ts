import * as cheerio from "cheerio";
import type { FinanceVertical } from "./types";

export function stripHtml(html: string): string {
  if (!html) return "";
  const $ = cheerio.load(html);
  $("script, style, noscript").remove();
  return $.text().replace(/\s+/g, " ").trim();
}

const MILAN_PATTERNS = [
  /\bmilan\b/i,
  /\bmilano\b/i,
  /\blombard[iy]a?\b/i,
  /\bmonza\b/i,
  /\bsegrate\b/i,
  /\bassago\b/i,
  /\bsan donato milanese\b/i,
  /\bremote[\s,-]+italy\b/i,
  /\bitaly[\s,-]+remote\b/i,
  /\bitalia[\s,-]+remoto\b/i,
];

export function isMilanLocation(location: string, title = ""): boolean {
  const combined = `${location} ${title}`;
  return MILAN_PATTERNS.some((re) => re.test(combined));
}

const ITALIAN_MARKERS = [
  /\bricerchiamo\b/i,
  /\brendicontazione\b/i,
  /\bcontabilit[àa]\b/i,
  /\bbilancio\b/i,
  /\bcontrollo di gestione\b/i,
  /\bgestione del rischio\b/i,
  /\bfinanza aziendale\b/i,
  /\bstage\b/i,
  /\btirocinio\b/i,
  /\bsede di lavoro\b/i,
  /\brequisiti\b/i,
  /\besperienza pregressa\b/i,
  /\banalista finanziario\b/i,
];

const ENGLISH_MARKERS = [
  /\bresponsibilities\b/i,
  /\bqualifications\b/i,
  /\brequirements\b/i,
  /\babout the role\b/i,
  /\bwhat you'll do\b/i,
  /\bexperience in\b/i,
  /\bfinancial modeling\b/i,
  /\binvestment banking\b/i,
];

export function detectLanguage(
  title: string,
  description: string
): "en" | "it" | "unknown" {
  const text = `${title} ${description.slice(0, 1500)}`;
  let itHits = 0;
  let enHits = 0;
  for (const re of ITALIAN_MARKERS) if (re.test(text)) itHits++;
  for (const re of ENGLISH_MARKERS) if (re.test(text)) enHits++;
  if (itHits > enHits) return "it";
  if (enHits > itHits) return "en";
  return "unknown";
}

// Non-finance roles we want to exclude for a Pure Finance search
const NON_FINANCE_TITLE_EXCLUSIONS = [
  /\bsoftware engineer\b/i,
  /\bbackend engineer\b/i,
  /\bfrontend engineer\b/i,
  /\bfull[\s-]?stack\b/i,
  /\bdevops\b/i,
  /\bsite reliability\b/i,
  /\bsre\b/i,
  /\bcloud engineer\b/i,
  /\bdata engineer\b/i,
  /\bqa engineer\b/i,
  /\bsecurity engineer\b/i,
  /\bproduct designer\b/i,
  /\bux[\s/]?ui\b/i,
  /\bgraphic designer\b/i,
  /\bcustomer support\b/i,
  /\bcustomer service\b/i,
  /\bhelp\s?desk\b/i,
  /\btechnical support\b/i,
  /\brecruiter\b/i,
  /\btalent acquisition\b/i,
  /\bpeople partner\b/i,
  /\bhr business partner\b/i,
  /\boffice manager\b/i,
  /\breceptionist\b/i,
  /\bfacilities\b/i,
  /\bmarketing manager\b/i,
  /\bsocial media\b/i,
  /\bbrand manager\b/i,
  /\bcopywriter\b/i,
  /\baccount executive\b/i,
  /\bsales development representative\b/i,
  /\bsdr\b/i,
  /\bbdr\b/i,
  /\bandroid\b/i,
  /\bios developer\b/i,
  /\bmobile engineer\b/i,
  /\bplatform engineer\b/i,
];

interface VerticalRule {
  vertical: FinanceVertical;
  patterns: RegExp[];
  weight: number;
}

const VERTICAL_RULES: VerticalRule[] = [
  {
    vertical: "investment_banking_ma",
    weight: 95,
    patterns: [
      /\binvestment banking\b/i,
      /\bm&a\b/i,
      /\bmergers?\s*(&|and)\s*acquisitions?\b/i,
      /\becm\b/i,
      /\bdcm\b/i,
      /\bcapital markets\b/i,
      /\bleveraged finance\b/i,
      /\blevfin\b/i,
      /\bstructured finance\b/i,
      /\bproject finance\b/i,
      /\bcorporate & investment\b/i,
      /\bdebt advisory\b/i,
      /\brestructuring\b/i,
      /\bcoverage analyst\b/i,
      /\bcoverage associate\b/i,
    ],
  },
  {
    vertical: "private_equity_vc",
    weight: 95,
    patterns: [
      /\bprivate equity\b/i,
      /\bventure capital\b/i,
      /\binvestment analyst\b/i,
      /\binvestment associate\b/i,
      /\binvestment manager\b/i,
      /\bprivate debt\b/i,
      /\bprivate credit\b/i,
      /\binfrastructure fund\b/i,
      /\bdeal team\b/i,
      /\bfund of funds\b/i,
      /\bsecondaries\b/i,
    ],
  },
  {
    vertical: "asset_wealth_management",
    weight: 90,
    patterns: [
      /\basset management\b/i,
      /\bwealth management\b/i,
      /\bprivate banking\b/i,
      /\bprivate banker\b/i,
      /\bportfolio manag/i,
      /\bfund manag/i,
      /\bequity research\b/i,
      /\bfund accounting\b/i,
      /\bclient portfolio\b/i,
      /\binstitutional sales\b/i,
      /\bmulti[\s-]?asset\b/i,
      /\bgestione patrimoniale\b/i,
      /\bfund operations\b/i,
    ],
  },
  {
    vertical: "markets_trading",
    weight: 90,
    patterns: [
      /\bsales\s*(&|and)\s*trading\b/i,
      /\bglobal markets\b/i,
      /\bfixed income\b/i,
      /\bderivatives?\b/i,
      /\bquant(itative)?\s*(analyst|researcher|strategist|trader)\b/i,
      /\btrader\b/i,
      /\btrading\b/i,
      /\bstructuring\b/i,
      /\bmacro research\b/i,
      /\bfx\s*(sales|trading)\b/i,
      /\brates\s*(sales|trading)\b/i,
      /\bcommodities\b/i,
    ],
  },
  {
    vertical: "risk_compliance",
    weight: 82,
    patterns: [
      /\brisk\s*(management|manager|analyst|officer|modelling|modeling|quant)\b/i,
      /\bcredit risk\b/i,
      /\bmarket risk\b/i,
      /\boperational risk\b/i,
      /\bliquidity risk\b/i,
      /\bcompliance\b/i,
      /\baml\b/i,
      /\banti[\s-]?money laundering\b/i,
      /\bkyc\b/i,
      /\bregulatory reporting\b/i,
      /\bactuar(y|ial)\b/i,
      /\battuario\b/i,
      /\bfinancial crime\b/i,
    ],
  },
  {
    vertical: "corporate_finance_fpa",
    weight: 85,
    patterns: [
      /\bcorporate finance\b/i,
      /\bfp&a\b/i,
      /\bfinancial planning\b/i,
      /\bcontrolling\b/i,
      /\bcontroller\b/i,
      /\bcontrollo di gestione\b/i,
      /\btreasury\b/i,
      /\btesoreria\b/i,
      /\bvaluation\b/i,
      /\bfinance manager\b/i,
      /\bfinance analyst\b/i,
      /\bfinancial analyst\b/i,
      /\banalista finanziario\b/i,
      /\bstrategic finance\b/i,
      /\binvestor relations\b/i,
      /\bcfo\b/i,
      /\baccounting\b/i,
      /\baccountant\b/i,
      /\bcontabilit[àa]\b/i,
      /\btax\b/i,
      /\bfinance business partner\b/i,
    ],
  },
  {
    vertical: "audit_advisory",
    weight: 80,
    patterns: [
      /\btransaction services\b/i,
      /\bfinancial due diligence\b/i,
      /\bdeal advisory\b/i,
      /\binternal audit\b/i,
      /\bexternal audit\b/i,
      /\bfinancial audit\b/i,
      /\bauditor\b/i,
      /\brevisore contabile\b/i,
      /\bfinancial advisory\b/i,
    ],
  },
  {
    vertical: "credit_lending",
    weight: 82,
    patterns: [
      /\bcredit analyst\b/i,
      /\bcredit officer\b/i,
      /\bunderwrit(er|ing)\b/i,
      /\blending\b/i,
      /\bloan\s*(officer|origination|structuring)\b/i,
      /\bcorporate banking\b/i,
      /\bcommercial banking\b/i,
      /\brelationship manager\b/i,
      /\bnpl\b/i,
    ],
  },
  {
    vertical: "fintech_finance_ops",
    weight: 75,
    patterns: [
      /\bfinance operations\b/i,
      /\bfinops\b/i,
      /\bpayment(s)?\s*(operations|strategy|risk)\b/i,
      /\bclearing\b/i,
      /\bsettlement\b/i,
      /\bcustody\b/i,
      /\bfund administration\b/i,
      /\bmiddle office\b/i,
      /\bback office\b/i,
      /\btrade support\b/i,
    ],
  },
];

export interface FinanceClassification {
  isPureFinance: boolean;
  vertical: FinanceVertical;
  financeScore: number;
}

export function classifyPureFinance(
  title: string,
  department: string | null,
  description: string
): FinanceClassification {
  // Hard exclude clear non-finance titles
  if (NON_FINANCE_TITLE_EXCLUSIONS.some((re) => re.test(title))) {
    return {
      isPureFinance: false,
      vertical: "other_finance",
      financeScore: 0,
    };
  }

  const titleDept = `${title} ${department ?? ""}`;
  const snippet = description.slice(0, 2000);

  let bestVertical: FinanceVertical = "other_finance";
  let bestScore = 0;

  for (const rule of VERTICAL_RULES) {
    let titleMatches = 0;
    let bodyMatches = 0;

    for (const re of rule.patterns) {
      if (re.test(titleDept)) titleMatches++;
      else if (re.test(snippet)) bodyMatches++;
    }

    if (titleMatches > 0) {
      const score = Math.min(100, rule.weight + (titleMatches - 1) * 4);
      if (score > bestScore) {
        bestScore = score;
        bestVertical = rule.vertical;
      }
    } else if (bodyMatches >= 2) {
      const score = Math.min(78, Math.round(rule.weight * 0.65) + bodyMatches * 4);
      if (score > bestScore) {
        bestScore = score;
        bestVertical = rule.vertical;
      }
    }
  }

  // Fallback for generic finance/banking analyst titles
  if (bestScore === 0) {
    if (
      /\b(finance|financial|banking|investment|capital|equity|debt|economist|pricing)\b/i.test(
        titleDept
      )
    ) {
      bestScore = 65;
      bestVertical = "other_finance";
    }
  }

  return {
    isPureFinance: bestScore >= 60,
    vertical: bestVertical,
    financeScore: bestScore,
  };
}
