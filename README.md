# NYU Student Investor Diligence Desk 🏛️📈

An autonomous primary diligence and equity research platform designed for **NYU student investment clubs and individual student investors**.

Given a single stock ticker, the tool automatically gathers multi-modal evidence from SEC EDGAR filings and earnings call transcripts, places outbound voice phone calls (via Vapi AI) to interview suppliers and employees for primary diligence, conducts a multi-agent bull vs. bear adversarial debate, and generates a structured **1-Page Diligence Brief with source citations**.

---

## 4-Pillar Pipeline Architecture

```
[ Stock Ticker Input ] (e.g. NVDA, AAPL, LMT)
          │
          ├── 1. SEC & Earnings Calls Extraction
          │      ├── 10-K / 10-Q Financial Health (DuPont, Altman Z, ROIC)
          │      └── 4-Quarter Earnings Transcripts (Guidance & Risks)
          │
          ├── 2. Primary Diligence Channel Checks
          │      ├── Dynamic Lead Generation (Tier-1 Suppliers, Customers, Ex-Ops)
          │      └── Outbound Phone Interviews (Vapi AI: NYU Stern Researcher Persona)
          │
          ├── 3. Multi-Agent Bull vs. Bear Debate
          │      ├── Bullish Growth vs. Deep Value vs. Devil's Advocate
          │      └── Multi-Round Rebuttals & Risk Management Arbiter
          │
          └── 4. 1-Page Diligence Brief (Markdown & Word .docx)
                 ├── Committee Recommendation Badge & Conviction Score
                 ├── Key Financial Multiples Snapshot
                 ├── Bull & Bear Synthesis
                 ├── Primary Diligence Voice Findings
                 ├── Devil's Advocate Invalidation / Stop-Out Criterion
                 └── Numbered Source Citations ([1], [2], [3], [4])
```

---

## Quickstart

### 1. Configure Environment
Copy `.env.example` to `.env` and add your API keys:
```bash
cp .env.example .env
```
*(At least one LLM key like `OPENAI_API_KEY` or `ANTHROPIC_API_KEY` is recommended. If no key is set, the system uses built-in domain heuristic engines and offline previews).*

### 2. Install Frontend Dependencies
```bash
cd frontend
npm install
cd ..
```

### 3. Launch Services
Start the full stack (API bridge, voice webhook server, and web dashboard):
```bash
bash launcher.sh
```
- **Web Dashboard:** [http://localhost:3000](http://localhost:3000)
- **API Bridge:** [http://localhost:8000](http://localhost:8000)
- **Voice Webhook:** [http://localhost:8765](http://localhost:8765)

---

## Standalone CLI Testing

You can also run individual components directly from your terminal:

- **Generate Primary Diligence Leads:**
  ```bash
  python3 lead_generator.py NVDA
  ```
- **Generate 1-Page Diligence Brief Preview:**
  ```bash
  python3 "Final Agents/src/utils/diligence_brief_generator.py" NVDA
  ```
- **Run Full Pipeline End-to-End:**
  ```bash
  python3 alpha_flow.py --ticker NVDA
  ```
- **Simulate Manual Webhook Handoff:**
  ```bash
  python3 trigger_demo.py NVDA
  ```

---

## Generated Artifacts
All generated briefs are saved automatically in:
- `Final Agents/reports/{TICKER}_1Page_Diligence_Brief.md`
- `Final Agents/reports/{TICKER}_1Page_Diligence_Brief.docx`
- Rendered live in the browser dashboard at [http://localhost:3000](http://localhost:3000).
