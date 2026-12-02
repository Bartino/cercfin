# FIN — apply without wasting time

A self-hosted, open-source Milan Pure Finance job scraper, strict 1-page ATS CV generator, and human-in-the-loop auto-apply platform.

## Features

- **93 Milan Finance Firms:** Investment banks, Italian commercial & private banks, PE/VC funds, asset managers, insurers, Big 4/FS consulting, rating agencies, and fintechs.
- **Self-Hosted Tool Router (`/api/tools`):** 11 local tools (Greenhouse, Lever, Ashby, SmartRecruiters, Workday, Italian bank portal scraper, web extractor, 1-page CV generator, ATS keyword scorer, Tier-1 auto-apply, and bank/Workday copilot) at `$0.00/call`.
- **AI-Tailored Strict 1-Page ATS CV:** Upload your old CV (PDF/TXT) or fill in your profile once. Automatically rewords experience bullets to match each job description, omits irrelevant non-finance roles, and compiles a guaranteed 1-page A4 Wall Street / Bocconi PDF (EN/IT).
- **Local-First & Zero Auth:** Runs locally with SQLite (`./data/`), no accounts required.

## Quick Start

```bash
npm install
npx playwright install chromium
cp .env.example .env.local
# Add your own GEMINI_API_KEY (or OPENAI_API_KEY / ANTHROPIC_API_KEY / OLLAMA_BASE_URL) in .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Privacy & Git Safety

`.gitignore` excludes all local personal data and secrets by default:
- `.env*` (your API keys)
- `/data/` and `*.db` (local SQLite DB & saved profile)
- `/generated-cvs/` (generated PDFs)
- `/browser-state/` (saved browser sessions)
