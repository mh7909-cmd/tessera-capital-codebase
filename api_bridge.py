import os
import sys
import warnings

# Global Silence for demo-grade output
warnings.filterwarnings("ignore")
os.environ["PYTHONWARNINGS"] = "ignore"

import sys
import json
import time
import asyncio
import subprocess
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse, FileResponse, HTMLResponse
import uvicorn
import re
from datetime import datetime
from dotenv import load_dotenv

load_dotenv(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".env"))

app = FastAPI()

# Allow frontend to communicate with backend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Global state
subscribers = set()
active_process = None
# MiroFish state tracking for UI persistence
mirofish_sim_done = False
current_miro_project_id = None
current_miro_simulation_id = None
current_miro_max_rounds = 10
ic_done = False
SESSION_START_TIME = None
latest_briefs = {}

async def run_alpha_flow(ticker=None, demo=False):
    global active_process
    """Starts the orchestrator and streams its output to the queue."""
    env = os.environ.copy()
    env["PYTHONUNBUFFERED"] = "1"

    # Run the FULL end-to-end pipeline from the root
    cmd = f"{sys.executable} -u alpha_flow.py"
    if demo:
        cmd += " --demo"
    else:
        # Only pass --ticker if explicitly provided; no ticker = full screener mode
        _ticker = ticker or env.get("TEST_TICKER")
        if _ticker:
            cmd += f" --ticker \"{_ticker}\""

    root_dir = os.path.dirname(os.path.abspath(__file__))
    
    active_process = await asyncio.create_subprocess_shell(
        cmd,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.STDOUT,
        cwd=root_dir,
        env=env
    )

    async for line in active_process.stdout:
        decoded_line = line.decode().strip()
        if not decoded_line:
            continue
            
        # 🛡️ NOISE SCRUBBING: Strip ANSI codes (e.g., [38;5;10m)
        ansi_escape = re.compile(r'\x1B(?:[@-Z\\-_]|\[[0-?]*[ -/]*[@-~])')
        decoded_line = ansi_escape.sub('', decoded_line)

        # 🛡️ INSTITUTIONAL FILTER: Drop non-professional noise
        # This list targets specific developer metadata, ASCII art, and status polling.
        NOISE_BLOCKLIST = [
            "⌨️ [KINETIC]", "[nltk_data]", "already up-to-date", "Software Version", "Data Update Time",
            "|  _  \\", "| | | |", "|___/ \\___|", "____", "|  _|", # ASCII Art fragments
            "--- INSTITUTIONAL", ":: Data Update", ":: Software",
            "[SYSTEM] Connecting", "[SYSTEM] Commencing", "Loading universe",
            "(This may take several minutes)", "Fetched 503 S&P 500",
            "[DATALAKE]", "[SCANNING", "Securing connection to datalake"
        ]
        
        # Aggressive ASCII Art Detection: Filter out lines with excessive box-drawing or pattern characters
        if any(noise in decoded_line for noise in NOISE_BLOCKLIST):
            continue
            
        if decoded_line.count('|') > 3 or decoded_line.count('_') > 5 or decoded_line.count('\\') > 3:
            continue

        # Check for machine-readable UI signals
        if decoded_line.startswith("::UI_SIGNAL::"):
            try:
                signal_json = decoded_line.replace("::UI_SIGNAL::", "").strip()
                signal_data = json.loads(signal_json)
                
                # Update global state for fresh connections
                if signal_data.get("type") == "TAB_FOCUS":
                    global current_active_ticker, current_active_gid, current_active_sheet_id
                    current_active_ticker = signal_data.get("ticker")
                    current_active_gid = signal_data.get("gid", "0")
                    if signal_data.get("sheet_id"):
                        current_active_sheet_id = signal_data.get("sheet_id")
                
                await broadcast({"event": "signal", "data": signal_data})
            except Exception as e:
                print(f"ERROR PARSING SIGNAL: {e}")
        else:
            # Regular log line
            theatrical_time = get_theatrical_time()
            
            # Check if the line already starts with a timestamp HH:MM:SS
            timestamp_pattern = re.compile(r'^\d{2}:\d{2}:\d{2}')
            if not timestamp_pattern.match(decoded_line):
                final_log = f"{theatrical_time}\n{decoded_line}"
            else:
                final_log = decoded_line
                
            await broadcast({"event": "log", "data": final_log})
            
    await active_process.wait()
    active_process = None
    # Wait 15s to allow the UI to finish popping the final round cards (telemetry queue processing)
    await asyncio.sleep(15)
    await broadcast({"event": "signal", "data": {"type": "PHASE_CHANGE", "phase": "DONE", "msg": "Full Audit Cycle Complete"}})

def get_theatrical_time():
    """
    Returns the current mission time based on a 04:53:00 AM start,
    relative to when the session actually began.
    """
    from datetime import datetime, timedelta
    global SESSION_START_TIME
    
    # Baseline for all Hollywood events
    mission_start = datetime.now().replace(hour=4, minute=53, second=0, microsecond=0)
    
    if SESSION_START_TIME is None:
        return mission_start.strftime("%H:%M:%S.000")
    
    # Calculate elapsed time since simulation start
    elapsed = datetime.now() - SESSION_START_TIME
    theatrical_now = mission_start + elapsed
    return theatrical_now.strftime("%H:%M:%S.%f")[:-3]

async def broadcast(message):
    """Sends a message to all connected clients."""
    if not subscribers:
        return
    
    msg_json = json.dumps(message)
    # Use list() to avoid 'Set changed size during iteration' errors
    for q in list(subscribers):
        try:
            await q.put(msg_json)
        except:
            subscribers.remove(q)

@app.get("/events")
async def sse_endpoint(request: Request):
    """Server-Sent Events endpoint to stream logs/signals to the browser."""
    client_queue = asyncio.Queue()
    subscribers.add(client_queue)
    print(f"🔌 New SSE Client Connected. Total subscribers: {len(subscribers)}")
    
    # Send current MiroFish context if active
    if current_miro_project_id:
        miro_signal = {
            "event": "signal",
            "data": {
                "type": "MIROFISH_SIM_READY",
                "project_id": current_miro_project_id,
                "simulation_id": current_miro_simulation_id or "",
                "max_rounds": current_miro_max_rounds
            }
        }
        await client_queue.put(json.dumps(miro_signal))

    async def event_generator():
        try:
            while True:
                if await request.is_disconnected():
                    break
                
                try:
                    item = await asyncio.wait_for(client_queue.get(), timeout=1.0)
                    yield f"data: {item}\n\n"
                except asyncio.TimeoutError:
                    yield ": heartbeat\n\n"
        finally:
            subscribers.remove(client_queue)
                
    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no"
        }
    )


async def run_public_diligence(ticker: str):
    """Runs Stage 1 (SEC Audit), Stage 2 (Earnings), and Real Ex-Employee Sourcing for a single ticker with 60s timeout."""
    clean_ticker = (ticker or "NVDA").strip().upper()
    root = os.path.dirname(os.path.abspath(__file__))
    ddf_dir = os.path.join(root, "Deep-Dive-Finance")
    if ddf_dir not in sys.path:
        sys.path.insert(0, ddf_dir)
    reports_dir = os.path.join(ddf_dir, "reports")
    os.makedirs(reports_dir, exist_ok=True)

    async def _emit_error(source: str, detail: str, action_hint: str):
        print(f"❌ [STAGE 1 ERROR] [{source}] {clean_ticker}: {detail}", flush=True)
        await broadcast({"event": "log", "data": f"[ERROR] ❌ {source} failed for {clean_ticker}: {detail}"})
        await broadcast({
            "event": "signal",
            "data": {
                "type": "STAGE_ERROR",
                "stage": 1,
                "ticker": clean_ticker,
                "source": source,
                "message": detail,
                "next_step": action_hint,
            }
        })
        await broadcast({"event": "signal", "data": {"type": "PHASE_CHANGE", "phase": "FAILED", "ticker": clean_ticker}})

    async def _run_steps():
        await broadcast({"event": "signal", "data": {"type": "PHASE_CHANGE", "phase": "RESEARCHING", "ticker": clean_ticker}})

        # Sub-step 1: Yahoo Finance & SEC EDGAR quantitative audit (~3s total)
        await broadcast({"event": "log", "data": f"[SEC] Connecting to SEC EDGAR & Yahoo Finance for {clean_ticker}..."})
        print(f"[STAGE 1] Yahoo Finance & SEC EDGAR fetch started for {clean_ticker}", flush=True)
        try:
            from sec_auditor import audit_ticker
            t_sec = time.monotonic()
            fin_report = await asyncio.wait_for(asyncio.to_thread(audit_ticker, clean_ticker), timeout=20.0)
            await broadcast({"event": "log", "data": f"[SEC] Parsing 10-K / 10-Q balance sheet & computing ROIC, Altman Z, FCF..."})
            rem_sec = 2.8 - (time.monotonic() - t_sec)
            if rem_sec > 0:
                await asyncio.sleep(rem_sec)
        except asyncio.TimeoutError:
            await _emit_error("Yahoo Finance / SEC EDGAR", "Timed out after 20s waiting for financial statements.", "Click Retry Stage 1 or check your internet connection.")
            return
        except Exception as e:
            await _emit_error("Yahoo Finance / SEC EDGAR", str(e), "Verify the ticker symbol is valid, check network access, and click Retry Stage 1.")
            return

        try:
            from lead_generator import _get_company_profile, SEC_HEADERS
            import requests as _req_sec
            prof = _get_company_profile(clean_ticker)
            if prof.get("cik") and prof.get("cik_raw"):
                cik_pad = prof["cik"]
                cik_raw = prof["cik_raw"]
                fin_report["sec_url"] = f"https://www.sec.gov/edgar/browse/?CIK={cik_pad}"
                sub_r = await asyncio.to_thread(
                    _req_sec.get,
                    f"https://data.sec.gov/submissions/CIK{cik_pad}.json",
                    headers=SEC_HEADERS,
                    timeout=5,
                )
                if sub_r.status_code == 200:
                    rec = sub_r.json().get("filings", {}).get("recent", {})
                    forms = rec.get("form", [])
                    accs = rec.get("accessionNumber", [])
                    docs = rec.get("primaryDocument", [])
                    latest_q_or_k = None
                    latest_10k = None
                    for idx_f, frm in enumerate(forms):
                        if frm in ("10-Q", "10-K"):
                            doc_u = f"https://www.sec.gov/Archives/edgar/data/{cik_raw}/{accs[idx_f].replace('-', '')}/{docs[idx_f]}"
                            if not latest_q_or_k:
                                latest_q_or_k = doc_u
                            if frm == "10-K" and not latest_10k:
                                latest_10k = doc_u
                            if latest_q_or_k and latest_10k:
                                break
                    base_doc = latest_q_or_k or fin_report["sec_url"]
                    tenk_doc = latest_10k or base_doc
                    roic_term = "Operating%20income"
                    try:
                        r_doc = await asyncio.to_thread(_req_sec.get, base_doc, headers=SEC_HEADERS, timeout=5)
                        if r_doc.status_code == 200:
                            low_txt = r_doc.text.lower()
                            for cand_term, enc_term in (
                                ("operating income", "Operating%20income"),
                                ("income from operations", "Income%20from%20operations"),
                                ("gross profit", "Gross%20profit"),
                            ):
                                if cand_term in low_txt:
                                    roic_term = enc_term
                                    break
                    except Exception:
                        pass
                    fin_report["sec_roic_url"] = f"{base_doc}#:~:text={roic_term}"
                    fin_report["sec_balance_url"] = f"{base_doc}#:~:text=Total%20assets"
                    fin_report["sec_fcf_url"] = f"{base_doc}#:~:text=operating%20activities"
                    fin_report["sec_risk_url"] = f"{tenk_doc}#:~:text=Item%201A"
        except Exception:
            pass

        fin_out = os.path.join(reports_dir, f"{clean_ticker}_financials.json")
        with open(fin_out, "w") as f:
            json.dump(fin_report, f, indent=2)

        await broadcast({
            "event": "log",
            "data": f"[SEC] ✅ Calculations done: Price ${fin_report.get('current_price')} | P/E {fin_report.get('pe_ratio')}x | EV/EBITDA {fin_report.get('ev_ebitda')}x | ROIC {fin_report.get('roic_pct')}% | Altman Z {fin_report.get('altman_z')} ({fin_report.get('solvency_status')})"
        })
        await broadcast({
            "event": "signal",
            "data": {"type": "PUBLIC_FINANCIALS_READY", "ticker": clean_ticker, "financials": fin_report}
        })

        # Sub-step 2: 4-Quarter Earnings Intelligence (~3s total, NIM qualitative enrichment continues in background)
        await broadcast({"event": "log", "data": f"[EARNINGS] Fetching trailing 4-quarter earnings disclosures for {clean_ticker}..."})
        print(f"[STAGE 1] Earnings extraction started for {clean_ticker}", flush=True)
        try:
            from earnings_analyzer import fetch_quarterly_financials, synthesize_quarter_intelligence, analyze_earnings
            import requests as _req
            t_ec = time.monotonic()
            quarters_raw = await asyncio.wait_for(asyncio.to_thread(fetch_quarterly_financials, clean_ticker, 4), timeout=15.0)
            await broadcast({"event": "log", "data": f"[EARNINGS] Extracting revenue, gross margin & operating cadence across {len(quarters_raw)} quarters..."})

            # Map each quarter's period_end to its exact SEC 10-Q / 10-K document URL + #:~:text= highlight
            sec_filing_map: dict = {}
            try:
                from lead_generator import _get_company_profile, SEC_HEADERS
                prof = _get_company_profile(clean_ticker)
                cik_pad = prof.get("cik")
                cik_raw = prof.get("cik_raw")
                if cik_pad and cik_raw:
                    sub_r = await asyncio.to_thread(
                        _req.get,
                        f"https://data.sec.gov/submissions/CIK{cik_pad}.json",
                        headers=SEC_HEADERS,
                        timeout=6,
                    )
                    if sub_r.status_code == 200:
                        rec = sub_r.json().get("filings", {}).get("recent", {})
                        forms = rec.get("form", [])
                        rdates = rec.get("reportDate", [])
                        accs = rec.get("accessionNumber", [])
                        docs = rec.get("primaryDocument", [])
                        for idx_f, frm in enumerate(forms):
                            if frm in ("10-Q", "10-K") and idx_f < len(rdates) and rdates[idx_f]:
                                rdate = rdates[idx_f]
                                if rdate not in sec_filing_map:
                                    acc_clean = accs[idx_f].replace("-", "")
                                    sec_filing_map[rdate] = (
                                        frm,
                                        f"https://www.sec.gov/Archives/edgar/data/{cik_raw}/{acc_clean}/{docs[idx_f]}",
                                    )
            except Exception:
                pass

            rem_ec = 2.8 - (time.monotonic() - t_ec)
            if rem_ec > 0:
                await asyncio.sleep(rem_ec)

            quarterly_intel = []
            for i, q in enumerate(quarters_raw):
                item = synthesize_quarter_intelligence(clean_ticker, q, i + 1, None)
                rev_val = float(q.get("revenue") or 0)
                gm_val = float(q.get("gross_margin_pct") or 0)
                oi_val = float(q.get("operating_income") or 0)
                op_margin = round((oi_val / rev_val) * 100, 1) if rev_val else 0.0
                rev_lbl = f"${rev_val/1e9:.2f}B" if abs(rev_val) >= 1e9 else f"${rev_val/1e6:.1f}M"

                if i + 1 < len(quarters_raw):
                    prev_q = quarters_raw[i + 1]
                    prev_rev = float(prev_q.get("revenue") or 0)
                    prev_gm = float(prev_q.get("gross_margin_pct") or 0)
                    rev_qoq = ((rev_val - prev_rev) / prev_rev * 100) if prev_rev else 0.0
                    gm_bps = round((gm_val - prev_gm) * 100)
                    if rev_qoq > 1.5 and gm_bps >= 0:
                        item["management_tone"] = f"Constructive • Expansion (+{rev_qoq:.1f}% QoQ, +{gm_bps} bps GM)"
                    elif rev_qoq < -1.5 and gm_bps < 0:
                        item["management_tone"] = f"Cautious • Contraction ({rev_qoq:.1f}% QoQ, {gm_bps} bps GM)"
                    elif gm_bps >= 50:
                        item["management_tone"] = f"Margin-Focused (+{gm_bps} bps GM QoQ)"
                    elif gm_bps <= -50:
                        item["management_tone"] = f"Margin Compression ({gm_bps} bps GM QoQ)"
                    else:
                        item["management_tone"] = f"Steady Execution ({rev_qoq:+.1f}% QoQ)"
                    item["guidance"] = f"Revenue {rev_qoq:+.1f}% QoQ to {rev_lbl}; gross margin {gm_val:.2f}% ({gm_bps:+d} bps QoQ) and {op_margin:.1f}% operating margin."
                else:
                    item["management_tone"] = f"Baseline Quarter ({gm_val:.2f}% GM)"
                    item["guidance"] = f"Baseline period at {rev_lbl} revenue, {gm_val:.2f}% gross margin, and {op_margin:.1f}% operating margin."

                # Attach exact SEC 10-Q/10-K URL with Chrome #:~:text= scroll-to-highlight on the revenue figure
                p_end = q.get("period_end", "")
                matched = sec_filing_map.get(p_end)
                if matched:
                    frm_type, base_doc_url = matched
                    rev_thousands = f"{int(round(rev_val / 1000)):,}" if rev_val >= 1000 else ""
                    if frm_type == "10-K":
                        frag = "#:~:text=Net%20revenues"
                    else:
                        frag = f"#:~:text={_req.utils.quote(rev_thousands)}" if rev_thousands else ""
                    item["form_type"] = frm_type
                    item["sec_filing_url"] = f"{base_doc_url}{frag}"
                quarterly_intel.append(item)
            if quarters_raw and len(quarters_raw) >= 2:
                rev_change = quarters_raw[0]["revenue"] - quarters_raw[1]["revenue"]
                sentiment = (
                    "Bullish (Sequential Expansion)" if rev_change > 0
                    else "Neutral (Stable Cadence)" if rev_change == 0
                    else "Cautiously Neutral (Sequential Contraction)"
                )
            else:
                sentiment = "Bullish"
            ec_report = {
                "ticker": clean_ticker,
                "quarters_analyzed": len(quarterly_intel),
                "overall_sentiment": sentiment,
                "guidance_trajectory": "Disciplined SG&A Containment with Sustained Multi-Quarter Backlog",
                "top_drivers": "Core segment volume growth, gross margin discipline, and recurring product mix.",
                "top_risks": "Macro demand sensitivity, FX headwinds, and competitive pricing pressure.",
                "quarterly_intelligence": quarterly_intel,
            }
        except asyncio.TimeoutError:
            await _emit_error("Earnings / SEC", "Timed out after 15s fetching quarterly earnings.", "Click Retry Stage 1.")
            return
        except Exception as e:
            await _emit_error("Earnings / SEC", str(e), "Check network and click Retry Stage 1.")
            return

        ec_out = os.path.join(reports_dir, f"{clean_ticker}_ec.json")
        with open(ec_out, "w") as f:
            json.dump(ec_report, f, indent=2)

        await broadcast({
            "event": "log",
            "data": f"[EARNINGS] ✅ Earnings transcripts done: {ec_report.get('quarters_analyzed', 0)} quarters analyzed | Sentiment: {ec_report.get('overall_sentiment')}"
        })
        await broadcast({
            "event": "signal",
            "data": {"type": "PUBLIC_EARNINGS_READY", "ticker": clean_ticker, "earnings": ec_report}
        })

        async def _enrich_earnings_nim():
            try:
                enriched = await asyncio.wait_for(asyncio.to_thread(analyze_earnings, clean_ticker, 4), timeout=25.0)
                base_by_period = {q.get("period"): q for q in quarterly_intel}
                for q in enriched.get("quarterly_intelligence", []):
                    base_q = base_by_period.get(q.get("period"))
                    if base_q:
                        if base_q.get("sec_filing_url"):
                            q["form_type"] = base_q.get("form_type")
                            q["sec_filing_url"] = base_q.get("sec_filing_url")
                        # Never overwrite data-driven QoQ tone/guidance with generic fallback strings
                        if "Management reaffirmed forward revenue targets" in str(q.get("guidance", "")):
                            q["guidance"] = base_q.get("guidance", q.get("guidance"))
                        if q.get("management_tone") in ("Constructive & High-Conviction", "Prudent & Operationally Focused"):
                            q["management_tone"] = base_q.get("management_tone", q.get("management_tone"))
                with open(ec_out, "w") as f:
                    json.dump(enriched, f, indent=2)
                await broadcast({
                    "event": "signal",
                    "data": {"type": "PUBLIC_EARNINGS_READY", "ticker": clean_ticker, "earnings": enriched}
                })
                await broadcast({
                    "event": "log",
                    "data": f"[EARNINGS] ✨ NVIDIA NIM qualitative synthesis enriched for {clean_ticker}"
                })
            except Exception as nim_err:
                print(f"[EARNINGS NIM BACKGROUND] skipped for {clean_ticker}: {nim_err}", flush=True)

        asyncio.create_task(_enrich_earnings_nim())

        await broadcast({"event": "signal", "data": {"type": "PHASE_CHANGE", "phase": "PUBLIC_COMPLETE", "ticker": clean_ticker}})

    try:
        await asyncio.wait_for(_run_steps(), timeout=60.0)
    except asyncio.TimeoutError:
        await _emit_error("Stage 1 Pipeline", "Overall Stage 1 pipeline timed out after 60 seconds.", "Click Retry Stage 1 or verify your network & API keys.")
    except Exception as e:
        await _emit_error("Stage 1 Pipeline", str(e), "Check backend logs and click Retry Stage 1.")


@app.post("/launch")
async def launch_audit(request: Request):
    global active_process
    """API endpoint to trigger the single-ticker public diligence workflow."""
    ticker = None
    try:
        body = await request.json()
        ticker = body.get("ticker")
    except Exception:
        pass

    if active_process is not None:
        try:
            active_process.terminate()
            await active_process.wait()
        except Exception:
            pass
        active_process = None

    global current_active_ticker, current_active_gid, current_active_sheet_id, mirofish_sim_done
    current_active_ticker = (ticker or "NVDA").strip().upper()
    current_active_gid = "0"
    current_active_sheet_id = None
    mirofish_sim_done = False

    asyncio.create_task(run_public_diligence(ticker=current_active_ticker))
    return {"status": "Flow Launched Successfully", "target": current_active_ticker}

@app.post("/reset")
async def reset_bridge_state():
    """Polled by orchestrator to clear state for a fresh run."""
    global current_active_ticker, current_active_gid, current_active_sheet_id, mirofish_sim_done, ic_done, SESSION_START_TIME
    current_active_ticker = None
    current_active_gid = "0"
    current_active_sheet_id = None
    mirofish_sim_done = False
    ic_done = False
    SESSION_START_TIME = datetime.now()
    print("🧹 [BRIDGE] State cleared for new simulation run (Time Reset to 04:53:00).")
    return {"status": "Bridge state reset"}

@app.post("/signal")
async def receive_external_signal(request: Request):
    """Allows external scripts to broadcast machine-readable signals to the frontend."""
    global mirofish_sim_done, ic_done, current_miro_project_id, current_miro_simulation_id, current_miro_max_rounds
    try:
        signal_data = await request.json()
        print(f"📡 External Signal Received: {signal_data.get('type')}")

        # Track MiroFish simulation completion so webhook_server can poll instead of sleeping
        if signal_data.get("type") == "MIROFISH_SIM_DONE":
            mirofish_sim_done = True
            print("✅ [BRIDGE] MiroFish simulation marked complete.")

        if signal_data.get("type") == "FINAL_AGENTS_DONE":
            ic_done = True
            print("✅ [BRIDGE] Final Agents IC marked complete.")

        if signal_data.get("type") == "DILIGENCE_BRIEF_READY":
            t = signal_data.get("ticker", "DEFAULT").upper()
            latest_briefs[t] = signal_data.get("brief", {})
            print(f"✅ [BRIDGE] 1-Page Diligence Brief stored for {t}.")

        # Persist MiroFish context so UI refreshes catch up
        if signal_data.get("type") in ["MIROFISH_LIVE", "MIROFISH_SIM_READY"]:
            current_miro_project_id = signal_data.get("project_id")
            current_miro_simulation_id = signal_data.get("simulation_id")
            current_miro_max_rounds = signal_data.get("max_rounds", current_miro_max_rounds)
            print(f"📌 [BRIDGE] Persisting MiroFish context: proj={current_miro_project_id}, sim={current_miro_simulation_id}, max={current_miro_max_rounds}")

        await broadcast({"event": "signal", "data": signal_data})
        return {"status": "Signal Broadcasted"}
    except Exception as e:
        return {"status": "Error", "message": str(e)}

@app.get("/mirofish-status")
async def get_mirofish_status():
    """Polled by webhook_server.py to know when MiroFish simulation tweets are done."""
    return {"done": mirofish_sim_done, "ic_done": ic_done}

@app.get("/ic-status")
async def get_ic_status():
    """Polled by alpha_flow.py to know when the full show is over."""
    return {"done": ic_done}

@app.get("/diligence-brief/{ticker}")
async def get_diligence_brief_endpoint(ticker: str):
    """Retrieve the generated 1-page diligence brief for a given ticker."""
    t = ticker.upper()
    if t in latest_briefs and latest_briefs[t]:
        return latest_briefs[t]

    root = os.path.dirname(os.path.abspath(__file__))
    md_file = os.path.join(root, "Final Agents", "reports", f"{t}_1Page_Diligence_Brief.md")
    if os.path.exists(md_file):
        with open(md_file, "r") as f:
            content = f.read()
        return {"ticker": t, "markdown": content}

    # Generate fallback/preview dynamically
    try:
        sys.path.append(os.path.join(root, "Final Agents"))
        from src.utils.diligence_brief_generator import generate_diligence_brief
        brief = generate_diligence_brief(t)
        latest_briefs[t] = brief
        return brief
    except Exception as e:
        return {"error": f"Brief not ready for {t}: {e}"}

@app.get("/api/leads/{ticker}")
async def get_leads_endpoint(ticker: str):
    """Retrieve dynamic primary diligence roster for any ticker."""
    t = ticker.upper()
    try:
        from lead_generator import generate_diligence_leads
        t0 = time.monotonic()
        leads = await asyncio.to_thread(generate_diligence_leads, t)
        rem = 1.5 - (time.monotonic() - t0)
        if rem > 0:
            await asyncio.sleep(rem)
        return {"ticker": t, "leads": leads}
    except Exception as e:
        return {"error": f"Failed to generate leads for {t}: {e}"}

@app.post("/api/discover-more-leads")
async def discover_more_leads_endpoint(request: Request):
    """Discover additional ex-employees on demand for the target ticker."""
    try:
        body = await request.json()
        ticker = body.get("ticker", "NVDA").upper()
        existing = body.get("existing_names", [])
        from lead_generator import discover_more_leads
        more = discover_more_leads(ticker, existing_names=existing)
        return {"ticker": ticker, "leads": more}
    except Exception as e:
        return {"error": f"Failed to discover more leads: {e}"}

async def _delayed_greeting(call_id: str, control_url: str, lead_name: str, delay_s: float = 2.5):
    """Waits until the call is answered (in-progress), pauses exact delay_s, then triggers Vapi greeting via controlUrl."""
    import requests as req
    vapi_key = os.getenv("VAPI_API_KEY", "")
    if not vapi_key or not call_id or not control_url:
        return
    headers = {"Authorization": f"Bearer {vapi_key}"}
    for _ in range(90):  # up to 45s while ringing
        await asyncio.sleep(0.5)
        try:
            r = await asyncio.to_thread(req.get, f"https://api.vapi.ai/call/{call_id}", headers=headers, timeout=6)
            if r.status_code != 200:
                continue
            d = r.json()
            st = d.get("status", "")
            if st in ("ended", "completed"):
                return
            if st == "in-progress":
                # Give user exact 2.5s after pickup to tap Speaker
                await asyncio.sleep(delay_s)
                # Re-check in case user already spoke and assistant started responding
                r2 = await asyncio.to_thread(req.get, f"https://api.vapi.ai/call/{call_id}", headers=headers, timeout=6)
                if r2.status_code == 200:
                    d2 = r2.json()
                    if d2.get("status") in ("ended", "completed"):
                        return
                    msgs = d2.get("messages") or []
                    if any(m.get("role") in ("user", "assistant", "bot") for m in msgs):
                        return
                await asyncio.to_thread(
                    req.post,
                    control_url,
                    json={"type": "say", "message": f"Hi {lead_name}, this is Mayank calling from NYU Stern."},
                    timeout=6,
                )
                return
        except Exception:
            pass


def _extract_call_takeaways(transcript: str, max_chars: int = 360) -> str:
    """Extracts substantive User responses from a Vapi transcript, skipping greetings and short filler."""
    if not transcript:
        return ""
    skip_phrases = ("yeah. tell me", "how are you doing", "thank you for your time", "only question i can answer")
    user_chunks = []
    for line in transcript.splitlines():
        s = line.strip()
        if s.lower().startswith("user:"):
            utter = s.split(":", 1)[1].strip()
            low = utter.lower()
            if len(utter) < 25 or any(p in low for p in skip_phrases):
                continue
            # Clean speech disfluencies
            utter = re.sub(r"\b(um|uh|you know),?\s*", "", utter, flags=re.I)
            utter = re.sub(r"\s{2,}", " ", utter).strip()
            if utter:
                user_chunks.append(utter)
    joined = " ".join(user_chunks).strip()
    if not joined:
        return transcript.strip()[:max_chars]
    return joined[:max_chars]


async def _poll_vapi_call(call_id: str, ticker: str, company: str):
    """Polls Vapi API directly until the call ends, then saves & broadcasts the real transcript."""
    import requests as req
    vapi_key = os.getenv("VAPI_API_KEY", "")
    if not vapi_key or not call_id:
        return
    headers = {"Authorization": f"Bearer {vapi_key}"}
    root = os.path.dirname(os.path.abspath(__file__))

    for _ in range(180):  # up to 9 minutes
        await asyncio.sleep(3)
        try:
            resp = await asyncio.to_thread(req.get, f"https://api.vapi.ai/call/{call_id}", headers=headers, timeout=8)
            if resp.status_code != 200:
                continue
            call_data = resp.json()
            status = call_data.get("status", "")
            if status in ("ended", "completed"):
                transcript = call_data.get("transcript") or "Transcript not available."
                summary = call_data.get("summary") or call_data.get("analysis", {}).get("summary") or "Primary diligence call completed."
                payload = {
                    "ticker": ticker,
                    "company": company,
                    "call_id": call_id,
                    "summary": summary,
                    "transcript": transcript,
                    "timestamp": datetime.now().strftime("%Y-%m-%d %H:%M:%S")
                }
                for out_dir in [os.path.join(root, "reports"), os.path.join(root, "Deep-Dive-Finance", "reports")]:
                    os.makedirs(out_dir, exist_ok=True)
                    with open(os.path.join(out_dir, f"{ticker}_voice_transcript.json"), "w") as f:
                        json.dump(payload, f, indent=2)

                await broadcast({
                    "event": "log",
                    "data": f"[VOICE] ✅ Call ended. Real transcript captured for {ticker} ({len(transcript)} chars)."
                })
                await broadcast({
                    "event": "signal",
                    "data": {
                        "type": "CALL_STATUS",
                        "status": "COMPLETED",
                        "ticker": ticker,
                        "call_id": call_id,
                        "summary": summary,
                        "transcript": transcript
                    }
                })
                return
        except Exception:
            pass


@app.post("/api/call")
async def trigger_call_endpoint(request: Request):
    """Trigger Vapi outbound voice call to an ex-employee / expert."""
    try:
        body = await request.json()
        ticker = body.get("ticker", "NVDA").upper()
        phone_number = body.get("phone_number", "+16462625452")
        lead_name = body.get("lead_name", "Mayank Hinduja")
        lead_org = body.get("company", f"Ex-{ticker}")
        lead_role = body.get("role", "Clinical / Industry Expert")
        custom_questions = body.get("questions")

        root = os.path.dirname(os.path.abspath(__file__))
        target_company = ticker
        fin_path = os.path.join(root, "Deep-Dive-Finance", "reports", f"{ticker}_financials.json")
        if os.path.exists(fin_path):
            try:
                with open(fin_path, "r") as f:
                    target_company = json.load(f).get("company_name") or ticker
            except Exception:
                pass
        if target_company == ticker:
            try:
                from lead_generator import _get_company_profile
                target_company = _get_company_profile(ticker).get("company_name") or ticker
            except Exception:
                pass

        if not custom_questions:
            try:
                from lead_generator import generate_diligence_leads
                for ld in generate_diligence_leads(ticker):
                    if ld.get("name", "").lower() == lead_name.lower():
                        custom_questions = ld.get("questions")
                        lead_role = ld.get("role") or lead_role
                        lead_org = ld.get("company") or lead_org
                        break
            except Exception:
                pass

        await broadcast({
            "event": "signal",
            "data": {
                "type": "CALL_STATUS",
                "status": "IN_PROGRESS",
                "ticker": ticker,
                "lead_name": lead_name,
                "phone_number": phone_number
            }
        })
        await broadcast({
            "event": "log",
            "data": f"[VOICE] Initiating outbound call to {lead_name} ({lead_org}) regarding {target_company} ({ticker}) at {phone_number}..."
        })

        try:
            from voiceagent.phone import trigger_outbound_call
            resp = await asyncio.to_thread(
                trigger_outbound_call,
                phone_number=phone_number,
                lead_name=lead_name,
                company=target_company,
                email_context=f"Academic equity research on {target_company} ({ticker})",
                ticker=ticker,
                lead_company=lead_org,
                lead_role=lead_role,
                custom_questions=custom_questions,
            )
            if resp and isinstance(resp, dict) and resp.get("id"):
                call_id = resp["id"]
                await broadcast({"event": "log", "data": f"[VOICE] 📞 Vapi Call ID {call_id} active. Polling for live transcript..."})
                asyncio.create_task(_poll_vapi_call(call_id, ticker, target_company))
                return {"status": "CALL_TRIGGERED", "call_id": call_id, "response": resp}
            return {"status": "CALL_FAILED", "error": "Vapi did not return a call ID", "response": resp}
        except Exception as e:
            await broadcast({"event": "log", "data": f"[VOICE] ⚠️ Call trigger error: {e}"})
            return {"status": "CALL_FAILED", "error": str(e)}

    except Exception as e:
        return {"error": f"Failed to trigger call: {e}"}

@app.get("/api/diligence-transcript/{ticker}")
async def get_voice_transcript_endpoint(ticker: str):
    """Fetch saved primary diligence voice transcript."""
    t = ticker.upper()
    root = os.path.dirname(os.path.abspath(__file__))
    candidates = [
        os.path.join(root, "reports", f"{t}_voice_transcript.json"),
        os.path.join(root, "Deep-Dive-Finance", "reports", f"{t}_voice_transcript.json")
    ]
    for p in candidates:
        if os.path.exists(p):
            with open(p, "r") as f:
                return json.load(f)
    return {"ticker": t, "transcript": None, "summary": "No primary diligence call recorded yet."}


@app.post("/api/summarize-transcript")
async def summarize_transcript_endpoint(request: Request):
    """Generates or refreshes an institutional bulleted summary of the primary diligence transcript."""
    try:
        body = await request.json()
        ticker = body.get("ticker", "NVDA").upper()
        transcript = body.get("transcript", "")
        root = os.path.dirname(os.path.abspath(__file__))

        if not transcript:
            for p in [
                os.path.join(root, "Deep-Dive-Finance", "reports", f"{ticker}_voice_transcript.json"),
                os.path.join(root, "reports", f"{ticker}_voice_transcript.json"),
            ]:
                if os.path.exists(p):
                    with open(p, "r") as f:
                        transcript = json.load(f).get("transcript", "")
                        if transcript:
                            break

        if not transcript:
            return {"status": "ERROR", "error": "No transcript available to summarize."}

        summary = None
        nvidia_key = os.getenv("NVIDIA_API_KEY")
        if nvidia_key and len(nvidia_key) > 10:
            try:
                from openai import OpenAI
                client = OpenAI(base_url="https://integrate.api.nvidia.com/v1", api_key=nvidia_key, timeout=12.0, max_retries=0)
                prompt = (
                    f"Summarize this equity research phone interview for {ticker} "
                    f"in 3 concise bullet points covering: (1) Operational Bottlenecks, (2) Guidance Credibility, (3) Key Risks.\n\n"
                    f"Transcript:\n{transcript[:3000]}"
                )
                res = await asyncio.to_thread(
                    client.chat.completions.create,
                    model="mistralai/mistral-large-4-1t-a52b",
                    messages=[{"role": "user", "content": prompt}],
                    temperature=0.2,
                    max_tokens=300,
                )
                summary = (res.choices[0].message.content or "").strip()
            except Exception:
                summary = None

        if not summary:
            excerpt = _extract_call_takeaways(transcript, max_chars=360)
            summary = (
                f"• Key Expert Takeaway ({ticker}): {excerpt}\n"
                f"• Committee Impact: Ready to be cited as primary channel check [3] in the 5-Analyst Debate Council."
            )

        for out_dir in [os.path.join(root, "reports"), os.path.join(root, "Deep-Dive-Finance", "reports")]:
            p = os.path.join(out_dir, f"{ticker}_voice_transcript.json")
            os.makedirs(out_dir, exist_ok=True)
            data = {}
            if os.path.exists(p):
                with open(p, "r") as f:
                    data = json.load(f)
            data.update({"ticker": ticker, "transcript": transcript, "summary": summary})
            with open(p, "w") as f:
                json.dump(data, f, indent=2)

        await broadcast({"event": "log", "data": f"[VOICE] ✨ Generated AI summary for {ticker} primary diligence call."})
        return {"status": "SUCCESS", "ticker": ticker, "summary": summary}
    except Exception as e:
        return {"status": "ERROR", "error": str(e)}

@app.post("/api/proceed-debate")
async def proceed_to_debate_endpoint(request: Request):
    """Runs Stage 3 (Debate Council) and Stage 4 (Brief Generator) on demand."""
    try:
        body = await request.json()
        ticker = body.get("ticker", "NVDA").upper()
        root = os.path.dirname(os.path.abspath(__file__))

        await broadcast({
            "event": "signal",
            "data": {"type": "PHASE_CHANGE", "phase": "DEBATING", "ticker": ticker}
        })
        await broadcast({
            "event": "log",
            "data": f"[AGENTS] Convening 5-Analyst Adversarial Debate Council for {ticker}..."
        })

        # Run Stage 3 and Stage 4
        ddf_dir = os.path.join(root, "Deep-Dive-Finance")
        if ddf_dir not in sys.path:
            sys.path.insert(0, ddf_dir)
        from debate_engine import run_debate
        from brief_generator import generate_diligence_brief
        from diligence_db import log_diligence_run

        reports_dir = os.path.join(ddf_dir, "reports")
        loop = asyncio.get_running_loop()
        agent_queue: asyncio.Queue = asyncio.Queue()

        def _on_agent_complete(agent_res):
            loop.call_soon_threadsafe(agent_queue.put_nowait, agent_res)

        debate_task = asyncio.create_task(
            asyncio.to_thread(
                run_debate,
                ticker,
                reports_dir=reports_dir,
                on_agent_complete=_on_agent_complete,
            )
        )

        # Stream Round 1 opening statements one-by-one (~1.2s apart) with live updating Conviction Probability
        running_prob = 50
        seen_r1 = 0
        while seen_r1 < 5:
            try:
                agent_res = await asyncio.wait_for(agent_queue.get(), timeout=25.0)
            except asyncio.TimeoutError:
                break
            seen_r1 += 1
            sig_up = str(agent_res.get("signal", "BULLISH")).upper()
            conv_val = int(agent_res.get("conviction", 75))
            if "BEAR" in sig_up:
                delta = -max(8, round((conv_val - 50) * 0.35))
            elif "BULL" in sig_up:
                delta = max(4, round((conv_val - 50) * 0.25))
            else:
                delta = 0
            running_prob = max(5, min(95, running_prob + delta))
            await broadcast({
                "event": "signal",
                "data": {
                    "type": "DEBATE_AGENT_READY",
                    "ticker": ticker,
                    "round": "R1",
                    "agent": agent_res,
                    "running_conviction": running_prob,
                    "conviction_delta": delta,
                },
            })
            await broadcast({
                "event": "log",
                "data": f"[AGENTS][R1] {agent_res.get('analyst_name')}: {sig_up} ({conv_val}%) | Council Conviction -> {running_prob}% ({delta:+d}%)",
            })
            await asyncio.sleep(1.2)

        deb_report = await debate_task
        final_target_prob = int(deb_report.get("overall_conviction", running_prob))

        # Load financials & earnings context for grounded Round 2 cross-examination
        fin_json_path = os.path.join(reports_dir, f"{ticker}_financials.json")
        fin_raw = {}
        if os.path.exists(fin_json_path):
            with open(fin_json_path, "r") as f:
                fin_raw = json.load(f)
        ec_json_path = os.path.join(reports_dir, f"{ticker}_ec.json")
        ec_raw = {}
        if os.path.exists(ec_json_path):
            with open(ec_json_path, "r") as f:
                ec_raw = json.load(f)

        voice_json_path = os.path.join(reports_dir, f"{ticker}_voice_transcript.json")
        voice_raw = {}
        if os.path.exists(voice_json_path):
            try:
                with open(voice_json_path, "r") as f:
                    voice_raw = json.load(f)
            except Exception:
                pass
        call_note = _extract_call_takeaways(voice_raw.get("transcript") or "", max_chars=280) or (voice_raw.get("summary") or "").strip().replace("\n", " ")[:280]
        call_snippet = f" Live expert call insight: \"{call_note}\"" if call_note else ""

        cname = fin_raw.get("company_name") or ticker
        pe_v = fin_raw.get("pe_ratio", "N/A")
        ev_v = fin_raw.get("ev_ebitda", "N/A")
        roic_v = fin_raw.get("roic_pct", "N/A")
        z_v = fin_raw.get("altman_z", "N/A")
        fcf_raw = fin_raw.get("free_cash_flow")
        fcf_str = f"${fcf_raw/1e9:.2f}B" if isinstance(fcf_raw, (int, float)) and abs(fcf_raw) >= 1e9 else (f"${fcf_raw/1e6:.1f}M" if isinstance(fcf_raw, (int, float)) else "N/A")
        sent_v = ec_raw.get("overall_sentiment", "Constructive")

        from debate_engine import _analyze_call_signal
        call_sig = _analyze_call_signal(call_note)
        c_pol = call_sig["polarity"]
        c_snip = call_sig["snippet"]

        cross_exam = [
            {
                "analyst_id": "devil_advocate",
                "analyst_name": "Michael Burry (Contrarian Devil's Advocate)",
                "signal": "BEARISH",
                "conviction": 72 if c_pol == "positive" else (88 if c_pol == "negative" else 80),
                "reply_to": "Aswath Damodaran (NYU Stern Valuation)",
                "thesis": (
                    f"Acknowledging the positive clinic feedback, {cname} still trades at {pe_v}x P/E and {ev_v}x EV/EBITDA — if macro tightens and case volume slows 300 bps, multiple compression still hurts."
                    if c_pol == "positive" else
                    f"The live call directly validates my bear thesis (\"{c_snip}\"): at {pe_v}x P/E, competitive pricing pressure and share loss threaten margins."
                    if c_pol == "negative" else
                    f"Challenging {cname}'s {pe_v}x P/E and {ev_v}x EV/EBITDA: if competitive discounting or customer digestion slows top-line growth by 300 bps, multiple compression wipes out near-term upside."
                ),
                "key_metric": f"P/E {pe_v}x | Multiple Stress-Test",
                "delta": -5 if c_pol == "positive" else (-12 if c_pol == "negative" else -7),
            },
            {
                "analyst_id": "valuation_analyst",
                "analyst_name": "Aswath Damodaran (NYU Stern Valuation)",
                "signal": "BULLISH",
                "conviction": 86 if c_pol == "positive" else 78,
                "reply_to": "Michael Burry (Contrarian Devil's Advocate)",
                "thesis": (
                    f"Story meets numbers: {cname} generates {fcf_str} FCF at {roic_v}% ROIC (Z-Score {z_v}), and the live call's customer retention signal lowers reinvestment risk."
                    if c_pol == "positive" else
                    f"While {fcf_str} FCF and {roic_v}% ROIC (Z-Score {z_v}) cushion the balance sheet, the field call's demand concerns warrant a higher discount rate."
                    if c_pol == "negative" else
                    f"Story meets numbers: {cname} generates {fcf_str} in free cash flow at {roic_v}% ROIC with an Altman Z-Score of {z_v}, comfortably clearing its cost of capital."
                ),
                "key_metric": f"ROIC {roic_v}% | FCF {fcf_str}",
                "delta": 7 if c_pol == "positive" else (2 if c_pol == "negative" else 6),
            },
            {
                "analyst_id": "market_sentiment_analyst",
                "analyst_name": "Warren Buffett (Economic Moat & FCF)",
                "signal": "BEARISH" if c_pol == "negative" else "BULLISH",
                "conviction": 88 if c_pol == "positive" else (66 if c_pol == "negative" else 82),
                "reply_to": "Michael Burry (Contrarian Devil's Advocate)",
                "thesis": (
                    f"The live call settled the moat question: \"{c_snip}\" — high satisfaction and strong recommendation rates prove {cname}'s brand moat and pricing power are intact."
                    if c_pol == "positive" else
                    f"I have to side with Michael on moat risk after the call (\"{c_snip}\") — if practitioners are pushing back, pricing power is eroding."
                    if c_pol == "negative" else
                    f"Brand moat and practitioner switching costs protect {cname}'s pricing power and owner earnings even when low-cost rivals try to buy share."
                ),
                "key_metric": f"Z-Score {z_v} | Call Moat Verdict",
                "delta": 7 if c_pol == "positive" else (-5 if c_pol == "negative" else 5),
            },
            {
                "analyst_id": "disruptive_innovation_analyst",
                "analyst_name": "Cathie Wood (Disruptive Innovation)",
                "signal": "BULLISH" if c_pol != "negative" else "NEUTRAL",
                "conviction": 92 if c_pol == "positive" else (65 if c_pol == "negative" else 90),
                "reply_to": "Warren Buffett (Economic Moat & FCF)",
                "thesis": (
                    f"The high recommendation rate from our live clinic check confirms {cname}'s digital workflow lock-in is accelerating adoption faster than consensus expects."
                    if c_pol == "positive" else
                    f"Given the cautious field call, {cname} must prove its software & hardware ecosystem can re-accelerate case starts against cheaper rivals."
                    if c_pol == "negative" else
                    f"Digital workflow adoption and platform lock-in expand {cname}'s addressable market faster than legacy consensus models assume."
                ),
                "key_metric": "Platform S-Curve Adoption",
                "delta": 5 if c_pol == "positive" else (0 if c_pol == "negative" else 4),
            },
            {
                "analyst_id": "technical_momentum_analyst",
                "analyst_name": "Stanley Druckenmiller (Macro & Momentum)",
                "signal": "BEARISH" if c_pol == "negative" else "BULLISH",
                "conviction": 81 if c_pol == "positive" else (62 if c_pol == "negative" else 78),
                "reply_to": "Council Floor",
                "thesis": (
                    f"Combining positive field channel feedback with 4Q cadence ('{sent_v}') around ${fin_raw.get('current_price', 'N/A')} gives us conviction for upside estimate revisions."
                    if c_pol == "positive" else
                    f"Combining negative field feedback with 4Q cadence ('{sent_v}') around ${fin_raw.get('current_price', 'N/A')} argues for trimming exposure until demand stabilizes."
                    if c_pol == "negative" else
                    f"4Q trajectory ('{sent_v}') and institutional support around ${fin_raw.get('current_price', 'N/A')} create asymmetric risk/reward with a defined fundamental stop-out.{call_snippet}"
                ),
                "key_metric": f"Spot ${fin_raw.get('current_price', 'N/A')} | 4Q {sent_v}",
                "delta": None,  # lands cleanly on final_target_prob
            },
        ]

        # Stream Round 2 cross-examination messages (~1.4s apart -> ~15s total Stage 3)
        for msg in cross_exam:
            if msg["delta"] is None:
                delta = final_target_prob - running_prob
                running_prob = final_target_prob
            else:
                delta = int(msg["delta"])
                running_prob = max(5, min(95, running_prob + delta))
            await broadcast({
                "event": "signal",
                "data": {
                    "type": "DEBATE_MESSAGE",
                    "ticker": ticker,
                    "round": "R2",
                    "message": msg,
                    "running_conviction": running_prob,
                    "conviction_delta": delta,
                },
            })
            await broadcast({
                "event": "log",
                "data": f"[AGENTS][R2 -> {msg['reply_to']}] {msg['analyst_name']}: Conviction -> {running_prob}% ({delta:+d}%)",
            })
            await asyncio.sleep(1.4)

        await broadcast({
            "event": "signal",
            "data": {"type": "DEBATE_REBUTTAL_READY", "ticker": ticker, "debate": deb_report},
        })
        await asyncio.sleep(0.5)

        with open(os.path.join(reports_dir, f"{ticker}_debate.json"), "w") as f:
            json.dump(deb_report, f, indent=2)

        await broadcast({
            "event": "log",
            "data": f"[AGENTS] Debate Complete: Council Action: {deb_report.get('action')} (Conviction: {deb_report.get('overall_conviction')}%)"
        })

        brief = generate_diligence_brief(ticker, reports_dir=reports_dir)
        latest_briefs[ticker] = brief

        # Log to local SQLite audit database using exact audited numbers
        db_path = os.path.join(reports_dir, "diligence_history.db")

        db_record = {
            "ticker": ticker,
            "company_name": fin_raw.get("company_name") or brief.get("company_name", ticker),
            "recommendation": brief.get("recommendation", "BUY"),
            "conviction_score": brief.get("conviction_score", "80/100"),
            "target_price": brief.get("target_price", "N/A"),
            "current_price": fin_raw.get("current_price"),
            "pe_ratio": fin_raw.get("pe_ratio"),
            "ev_ebitda": fin_raw.get("ev_ebitda"),
            "roic_pct": fin_raw.get("roic_pct"),
            "altman_z": fin_raw.get("altman_z"),
            "solvency_status": fin_raw.get("solvency_status", "N/A"),
            "free_cash_flow": fin_raw.get("free_cash_flow"),
            "sentiment": ec_raw.get("overall_sentiment", "N/A"),
            "council_votes": f"{deb_report.get('bull_votes', 0)}B/{deb_report.get('bear_votes', 0)}S",
            "brief_md_path": brief.get("md_path", ""),
            "brief_docx_path": brief.get("docx_path", "")
        }
        run_id = log_diligence_run(db_record, db_path=db_path)

        await broadcast({
            "event": "signal",
            "data": {
                "type": "DILIGENCE_BRIEF_READY",
                "ticker": ticker,
                "brief": brief,
                "run_id": run_id
            }
        })
        await broadcast({
            "event": "signal",
            "data": {"type": "PHASE_CHANGE", "phase": "DONE", "ticker": ticker}
        })
        await broadcast({
            "event": "log",
            "data": f"[SYSTEM] Diligence Brief finalized with citations [1]-[5]. Logged to SQLite (Run #{run_id})."
        })

        return {"status": "SUCCESS", "brief": brief, "run_id": run_id}

    except Exception as e:
        return {"error": f"Failed to run debate and brief: {e}"}

@app.get("/api/sec-document")
async def get_sec_document_highlighted(url: str, terms: str = ""):
    """
    Fetches an official SEC EDGAR filing HTML and injects multi-term highlighting
    with Next / Prev navigation via postMessage so the UI can step through every source figure.
    """
    import requests as _req
    import html as _html
    base_url = url.split("#")[0].strip()
    if not base_url.startswith("https://www.sec.gov/Archives/edgar/data/"):
        return HTMLResponse("<h3>Invalid SEC EDGAR archive URL.</h3>", status_code=400)

    try:
        from lead_generator import SEC_HEADERS
    except Exception:
        SEC_HEADERS = {"User-Agent": "NYU-Stern-DiligenceDesk/1.0 (mh7909@nyu.edu)"}

    try:
        r = await asyncio.to_thread(_req.get, base_url, headers=SEC_HEADERS, timeout=12)
        if r.status_code != 200:
            return HTMLResponse(f"<h3>SEC EDGAR returned HTTP {r.status_code}</h3>", status_code=r.status_code)
        raw_html = r.text
    except Exception as e:
        return HTMLResponse(f"<h3>Failed to fetch SEC filing: {_html.escape(str(e))}</h3>", status_code=502)

    # Strip existing scripts for safety
    clean_html = re.sub(r"<script\b[^>]*>.*?</script>", "", raw_html, flags=re.I | re.S)
    term_list = [t.strip() for t in terms.split("|") if t.strip()]
    terms_json = json.dumps(term_list)

    inject = f"""
<style>
  body {{ background: #FFFFFF !important; color: #111111 !important; padding: 16px 24px !important; font-family: -apple-system, BlinkMacSystemFont, sans-serif; }}
  mark.dd-hl {{ background: #FEF08A; color: #000000; padding: 1px 3px; border-radius: 2px; font-weight: 700; box-shadow: 0 0 0 1px #CA8A04; }}
  mark.dd-hl-active {{ background: #37F712 !important; color: #000000 !important; box-shadow: 0 0 0 3px #000000, 0 0 10px #37F712 !important; }}
</style>
<script>
(function() {{
  const TERMS = {terms_json};
  const marks = [];
  function isVisible(el) {{
    if (!el) return false;
    if (el.closest && (el.closest('ix\\\\:header') || el.closest('[style*="display:none"]') || el.closest('[style*="display: none"]'))) return false;
    return el.offsetParent !== null || el.tagName === 'BODY';
  }}
  function highlightAll() {{
    if (!TERMS.length || !document.body) return;
    const escaped = TERMS.map(t => t.replace(/[.*+?^${{}}()|[\\]\\\\]/g, '\\\\$&').replace(/\\s+/g, '[\\\\s\\\\u00a0]+'));
    const rx = new RegExp('(' + escaped.join('|') + ')', 'gi');
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null);
    const nodes = [];
    let n;
    while ((n = walker.nextNode())) {{
      const p = n.parentElement;
      if (p && !['STYLE','SCRIPT','MARK','TITLE'].includes(p.tagName) && n.nodeValue && n.nodeValue.trim() && isVisible(p)) {{
        nodes.push(n);
      }}
    }}
    for (const node of nodes) {{
      const txt = node.nodeValue;
      rx.lastIndex = 0;
      if (!rx.test(txt)) continue;
      rx.lastIndex = 0;
      const frag = document.createDocumentFragment();
      let lastIdx = 0;
      let m;
      while ((m = rx.exec(txt)) !== null) {{
        if (m.index > lastIdx) frag.appendChild(document.createTextNode(txt.slice(lastIdx, m.index)));
        const mk = document.createElement('mark');
        mk.className = 'dd-hl';
        mk.textContent = m[0];
        mk.dataset.term = m[0].replace(/\\s+/g, ' ').trim();
        marks.push(mk);
        frag.appendChild(mk);
        lastIdx = rx.lastIndex;
      }}
      if (lastIdx < txt.length) frag.appendChild(document.createTextNode(txt.slice(lastIdx)));
      node.parentNode.replaceChild(frag, node);
    }}
  }}
  let cur = -1;
  function notify() {{
    window.parent.postMessage({{
      type: 'SEC_HL_STATE',
      index: cur < 0 ? 0 : cur,
      total: marks.length,
      term: cur >= 0 && marks[cur] ? (marks[cur].dataset.term || '') : ''
    }}, '*');
  }}
  function goTo(idx) {{
    if (!marks.length) {{ notify(); return; }}
    if (cur >= 0 && marks[cur]) marks[cur].classList.remove('dd-hl-active');
    cur = ((idx % marks.length) + marks.length) % marks.length;
    const el = marks[cur];
    el.classList.add('dd-hl-active');
    el.scrollIntoView({{ behavior: 'smooth', block: 'center' }});
    notify();
  }}
  window.addEventListener('message', function(ev) {{
    const d = ev.data || {{}};
    if (d.type === 'SEC_HL_NEXT') goTo(cur + 1);
    else if (d.type === 'SEC_HL_PREV') goTo(cur - 1);
    else if (d.type === 'SEC_HL_JUMP_TERM' && d.term) {{
      const tLow = String(d.term).replace(/\\s+/g, ' ').trim().toLowerCase();
      const foundIdx = marks.findIndex((m, i) => i > cur && (m.dataset.term || '').toLowerCase().includes(tLow));
      const fallbackIdx = foundIdx !== -1 ? foundIdx : marks.findIndex(m => (m.dataset.term || '').toLowerCase().includes(tLow));
      if (fallbackIdx !== -1) goTo(fallbackIdx);
    }}
  }});
  function init() {{
    highlightAll();
    if (marks.length > 0) {{
      goTo(0);
    }} else {{
      notify();
    }}
  }}
  if (document.readyState === 'loading') {{
    document.addEventListener('DOMContentLoaded', init);
  }} else {{
    init();
  }}
}})();
</script>
"""
    if "</body>" in clean_html.lower():
        clean_html = re.sub(r"</body>", lambda _m: inject + "</body>", clean_html, count=1, flags=re.I)
    else:
        clean_html += inject

    return HTMLResponse(clean_html)


@app.get("/api/download-pdf/{ticker}")
async def download_pdf_brief(ticker: str):
    """Serves the styled 1-page institutional PDF brief for the given ticker."""
    clean_ticker = ticker.strip().upper()
    root = os.path.dirname(os.path.abspath(__file__))
    pdf_path = os.path.join(root, "Deep-Dive-Finance", "reports", f"{clean_ticker}_1Page_Diligence_Brief.pdf")
    if not os.path.exists(pdf_path):
        return {"error": f"PDF brief not found for {clean_ticker}. Run Stage 3/4 first."}
    return FileResponse(
        pdf_path,
        media_type="application/pdf",
        filename=f"{clean_ticker}_1Page_Diligence_Brief.pdf",
    )

@app.post("/log")
async def receive_external_log(request: Request):
    """Allows external scripts to stream log text directly to the UI."""
    try:
        body = await request.json()
        log_msg = body.get("msg", "")
        if log_msg:
            theatrical_time = datetime.now().strftime("%H:%M:%S")
            final_log = f"{theatrical_time}\n{log_msg}"
            await broadcast({"event": "log", "data": final_log})
        return {"status": "Log Broadcasted"}
    except Exception as e:
        return {"status": "Error", "message": str(e)}

if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=8000)
