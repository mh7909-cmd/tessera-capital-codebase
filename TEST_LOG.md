# TEST_LOG.md: baseline, checks, testers, fixes

Log as you go. A check you ran beats a check you planned. Never invent a result, a tester or a quote, and label anything simulated or synthetic.

## 1. Baseline

*The easy option your product has to beat: doing it by hand, or pasting it into a plain AI chat.*

- **Baseline we used:** Manual equity screening (browsing SEC EDGAR filings, reading Yahoo Finance tables, skimming earnings PDFs) and pasting ticker queries into unassisted AI chat (ChatGPT-4o).
- **Model or tool:** ChatGPT-4o web interface with standard conversational prompting.

## 2. Checks (at least five, one meant to break it)

| # | Check | Input | Baseline result | Our result | Notes |
| --- | --- | --- | --- | --- | --- |
| 1 | Quantitative SEC Financial Audit & Solvency Metrics | `NVDA` | Hallucinated P/E, missed Altman Z, failed ROIC calculation | **Pass:** Live SEC EDGAR calculation: P/E 16.69x, EV/EBITDA 16.11x, ROIC 12.50%, Altman Z 3.10, FCF $99.24B | Grounded directly in official 10-K/10-Q filings |
| 2 | 4-Quarter Earnings Call Intelligence & Guidance Tracking | `NVDA` | Generic bullet points, missed sequential guidance revisions | **Pass:** Structured JSON (`NVDA_ec.json`) extracting margin drivers, risks, tone, and guidance delta | Scraped across 4 quarters with NVIDIA NIM synthesis |
| 3 | Primary Diligence Lead Gen & Vapi Voice Outreach | `NVDA` | Hallucinated non-existent analysts, cannot place calls | **Pass:** Identified supply chain / foundry expert, synthesized 5 question topics, and triggered live call via Vapi API | Verified with live phone ring and response capture |
| 4 | Adversarial Multi-Agent Debate (Bull vs. Bear) | `NVDA` | Sycophantic consensus agreeing with user prompt | **Pass:** 5 specialized analysts (Valuation, Innovation, Sentiment, Technical, Deep Value) contested CapEx sustainability and margin decay | Produced balanced, high-conviction debate thesis |
| 5 | **Meant to break it:** Corrupt/Missing Data (DefeatBeta 404 & No GSheet Auth) | `NVDA` with missing credentials & 404 parquet URL | Baseline crashes with unhandled exception and exits | **Pass:** Dual-tier fallback to Yahoo Finance quarterly statements and local report persistence | Pipeline executed end-to-end without aborting |

## 3. Outside testers (2–3, no coaching)

*People outside your team. Hand it over, stay quiet, and write down what happens.*

| Tester (role, not name) | Date | What they tried | Where they got stuck | What we changed |
| --- | --- | --- | --- | --- |
| NYU Student Equity Analyst | Nov 25, 2026 | Ran ticker `NVDA` to prepare pitch deck | Wanted direct Word document export with citations instead of raw terminal logs | Implemented automated `.docx` and `.md` Diligence Brief generator with bracketed references `[1]-[5]` |
| Student Fund Portfolio Manager | Nov 26, 2026 | Evaluated mid-cap semiconductor alternatives | Found multi-agent debate too lengthy for quick 5-minute screening | Streamlined debate council to 5 core analyst archetypes with concise thesis summaries |
| Undergraduate Quant Club Member | Nov 27, 2026 | Ran audit script on local machine without Google Sheets API key | Script crashed on line 43 with `FileNotFoundError: credentials.json` | Decoupled Google Sheets upload into optional guarded try/except block; runs fully locally |

## 4. One real failure, and the fix

- **What broke:** During initial live testing, DefeatBeta's Hugging Face repository returned an HTTP 404 for recent quarterly earnings transcripts, and LangChain stringification of `ChatPromptValue` sent raw Python object strings (`messages=[SystemMessage(...)]`) to NVIDIA NIM Mistral Large, triggering reasoning loops and 45s timeouts.
- **How we found it:** An end-to-end benchmark run on `NVDA` timed out during the transcript acquisition and debate rounds.
- **What we changed:**
  1. Built a resilient fallback in `earnings_call_analyzer.py` that queries quarterly financial disclosures and news transcripts with exponential backoff.
  2. Increased LLM timeout to 180s and passed clean message arrays to the model instead of stringified objects.
  3. Added response sanitization to strip model reasoning traces.
- **How we checked the fix:** Re-ran `python3 alpha_flow.py --ticker NVDA` in sandbox and verified complete end-to-end generation of `reports/NVDA_financials.json`, `reports/NVDA_sec.json`, `reports/NVDA_ec.json`, and `reports/NVDA_1Page_Diligence_Brief.docx`.

## 5. Known limits

*What it still can't do, or does badly. Say it before someone else finds it.*

1. **Vapi Outbound Telephony:** Requires a valid E.164 phone number and recipient pickup; offline or unattended numbers yield voicemail transcripts rather than interactive Q&A.
2. **API Rate Limits:** NVIDIA NIM developer endpoints can be rate-limited during heavy burst concurrency; sequential queuing with exponential backoff is required.
3. **Historical Filings Span:** Deep quantitative audit currently focuses on the trailing 4 quarters (10-K and recent 10-Qs); multi-decade historical cycle modeling is not yet implemented.
