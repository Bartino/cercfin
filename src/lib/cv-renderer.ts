import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import type { TailoredCvData } from "./cv-tailor";

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Classic Wall Street / Bocconi 1-Page ATS-Friendly Finance CV HTML.
 * - Single column, zero tables/icons/images (100% Workday/Taleo/Greenhouse parseable)
 * - Vector selectable text via Chromium Skia PDF engine
 */
export function renderWallStreetCvHtml(
  cv: TailoredCvData,
  opts: { fontSizePt: number; marginMm: number; lineHeight: number }
): string {
  const isIt = cv.language === "it";
  const labels = isIt
    ? {
        education: "ISTRUZIONE",
        experience: "ESPERIENZA PROFESSIONALE",
        skills: "COMPETENZE, LINGUE E CERTIFICAZIONI",
        financial: "Finanza:",
        technical: "Strumenti & Tech:",
        certifications: "Certificazioni:",
        languages: "Lingue:",
      }
    : {
        education: "EDUCATION",
        experience: "PROFESSIONAL EXPERIENCE",
        skills: "SKILLS, LANGUAGES & CERTIFICATIONS",
        financial: "Financial:",
        technical: "Technical:",
        certifications: "Certifications:",
        languages: "Languages:",
      };

  const contactItems = [
    cv.personal.location,
    cv.personal.phone,
    cv.personal.email,
    cv.personal.linkedinUrl
      ? cv.personal.linkedinUrl.replace(/^https?:\/\/(www\.)?/, "")
      : "",
  ]
    .filter(Boolean)
    .map(escapeHtml)
    .join("  |  ");

  const educationHtml = cv.education
    .map(
      (ed) => `
      <div class="entry">
        <div class="row-top">
          <span class="bold">${escapeHtml(ed.institution)}</span>
          <span class="meta">${escapeHtml(ed.location)}</span>
        </div>
        <div class="row-sub">
          <span class="italic">${escapeHtml(ed.degree)}${
            ed.grade ? ` — ${escapeHtml(ed.grade)}` : ""
          }</span>
          <span class="meta">${escapeHtml(ed.startDate)}${
            ed.endDate ? ` – ${escapeHtml(ed.endDate)}` : ""
          }</span>
        </div>
        ${
          ed.highlights.length > 0
            ? `<ul>${ed.highlights
                .map((h) => `<li>${escapeHtml(h)}</li>`)
                .join("")}</ul>`
            : ""
        }
      </div>`
    )
    .join("");

  const experienceHtml = cv.experience
    .map(
      (ex) => `
      <div class="entry">
        <div class="row-top">
          <span class="bold">${escapeHtml(ex.company)}</span>
          <span class="meta">${escapeHtml(ex.location)}</span>
        </div>
        <div class="row-sub">
          <span class="italic">${escapeHtml(ex.role)}</span>
          <span class="meta">${escapeHtml(ex.startDate)}${
            ex.endDate ? ` – ${escapeHtml(ex.endDate)}` : ""
          }</span>
        </div>
        <ul>
          ${ex.bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join("")}
        </ul>
      </div>`
    )
    .join("");

  const langText = cv.languages
    .map((l) => `${l.name} (${l.level})`)
    .join(", ");

  return `<!DOCTYPE html>
<html lang="${cv.language}">
<head>
<meta charset="utf-8" />
<style>
  @page {
    size: A4;
    margin: ${opts.marginMm}mm;
  }
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    color: #111111;
    font-family: "Times New Roman", Georgia, "Liberation Serif", serif;
    font-size: ${opts.fontSizePt}pt;
    line-height: ${opts.lineHeight};
    -webkit-print-color-adjust: exact;
  }
  .header {
    text-align: center;
    margin-bottom: 8pt;
  }
  .name {
    font-size: ${opts.fontSizePt + 7}pt;
    font-weight: 700;
    letter-spacing: 0.4pt;
    text-transform: uppercase;
    margin: 0 0 2pt 0;
  }
  .contact {
    font-size: ${Math.max(8, opts.fontSizePt - 0.8)}pt;
    color: #222222;
  }
  .section {
    margin-top: 7pt;
  }
  .section-title {
    font-size: ${opts.fontSizePt + 0.5}pt;
    font-weight: 700;
    letter-spacing: 0.6pt;
    border-bottom: 1pt solid #111111;
    padding-bottom: 1.5pt;
    margin: 0 0 5pt 0;
  }
  .entry {
    margin-bottom: 5.5pt;
  }
  .row-top, .row-sub {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 8pt;
  }
  .bold { font-weight: 700; }
  .italic { font-style: italic; }
  .meta { white-space: nowrap; }
  ul {
    margin: 2pt 0 0 0;
    padding-left: 14pt;
  }
  li {
    margin-bottom: 1.5pt;
    text-align: left;
  }
  .skills-line {
    margin-bottom: 2pt;
  }
</style>
</head>
<body>
  <div class="header">
    <div class="name">${escapeHtml(cv.personal.fullName)}</div>
    <div class="contact">${contactItems}</div>
  </div>

  <div class="section">
    <div class="section-title">${labels.experience}</div>
    ${experienceHtml}
  </div>

  <div class="section">
    <div class="section-title">${labels.education}</div>
    ${educationHtml}
  </div>

  <div class="section">
    <div class="section-title">${labels.skills}</div>
    ${
      cv.skills.financial.length > 0
        ? `<div class="skills-line"><span class="bold">${labels.financial}</span> ${escapeHtml(
            cv.skills.financial.join(", ")
          )}</div>`
        : ""
    }
    ${
      cv.skills.technical.length > 0
        ? `<div class="skills-line"><span class="bold">${labels.technical}</span> ${escapeHtml(
            cv.skills.technical.join(", ")
          )}</div>`
        : ""
    }
    ${
      cv.skills.certifications.length > 0
        ? `<div class="skills-line"><span class="bold">${labels.certifications}</span> ${escapeHtml(
            cv.skills.certifications.join(", ")
          )}</div>`
        : ""
    }
    ${
      langText
        ? `<div class="skills-line"><span class="bold">${labels.languages}</span> ${escapeHtml(
            langText
          )}</div>`
        : ""
    }
  </div>
</body>
</html>`;
}

export interface RenderedCvResult {
  pdfPath: string;
  fileName: string;
  pageCount: 1;
  fontSizePt: number;
  marginMm: number;
}

/**
 * Guarantees a strict 1-page A4 ATS-parseable PDF by measuring content height
 * in headless Chromium and tightening typography/margins if needed.
 */
export async function renderStrictOnePageCvPdf(
  cv: TailoredCvData,
  fileSlug: string
): Promise<RenderedCvResult> {
  const outDir = path.join(process.cwd(), "generated-cvs");
  fs.mkdirSync(outDir, { recursive: true });

  const safeSlug = fileSlug.replace(/[^a-z0-9-_]/gi, "_").slice(0, 60);
  const fileName = `CV_${safeSlug}_${Date.now()}.pdf`;
  const pdfPath = path.join(outDir, fileName);

  // A4 at 96dpi is 794 x 1123 px
  const presets = [
    { fontSizePt: 10.2, marginMm: 12, lineHeight: 1.28 },
    { fontSizePt: 9.6, marginMm: 10.5, lineHeight: 1.22 },
    { fontSizePt: 9.0, marginMm: 9.5, lineHeight: 1.18 },
    { fontSizePt: 8.5, marginMm: 8.5, lineHeight: 1.14 },
  ];

  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({
      viewport: { width: 794, height: 1123 },
    });

    let chosen = presets[presets.length - 1];
    for (const preset of presets) {
      const html = renderWallStreetCvHtml(cv, preset);
      await page.setContent(html, { waitUntil: "load" });
      // Printable height in px at 96dpi: 1122.5 - (2 * marginMm * 3.7795)
      const maxHeightPx = Math.floor(1122 - 2 * preset.marginMm * 3.78);
      const scrollHeight = await page.evaluate(
        () => document.body.scrollHeight
      );
      chosen = preset;
      if (scrollHeight <= maxHeightPx) {
        break;
      }
    }

    await page.pdf({
      path: pdfPath,
      format: "A4",
      printBackground: true,
      pageRanges: "1",
      margin: {
        top: `${chosen.marginMm}mm`,
        right: `${chosen.marginMm}mm`,
        bottom: `${chosen.marginMm}mm`,
        left: `${chosen.marginMm}mm`,
      },
    });

    return {
      pdfPath,
      fileName,
      pageCount: 1,
      fontSizePt: chosen.fontSizePt,
      marginMm: chosen.marginMm,
    };
  } finally {
    await browser.close();
  }
}
