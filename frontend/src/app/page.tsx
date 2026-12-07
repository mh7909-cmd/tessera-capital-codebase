"use client";

import { useState, useEffect, useRef } from "react";
import TopBar from "@/components/TopBar";
import KpiCards from "@/components/KpiCards";
import QuoteWidget from "@/components/widgets/QuoteWidget";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow
} from "@/components/ui/table";
import {
  Phone, Sparkles, ChevronRight, ChevronLeft, X,
  Loader2, CheckCircle2, XCircle, Play, RefreshCw, RotateCcw,
  Search, Activity, Circle,
  FileText, TrendingUp, Calendar, ExternalLink, PhoneCall,
  ArrowRight, Lock, User, Building2, Mic, UserPlus, SkipForward,
  Swords, Lightbulb, Users, Scale, Info, Download,
  FileDown, Copy, Check, AlertTriangle, Inbox, PhoneOff, Calculator, Database, Printer
} from "lucide-react";

const API_BASE = "http://127.0.0.1:8000";

type StageStatus = "Not started" | "Running" | "Done" | "Failed";
type StageScreen = "STAGE_1" | "STAGE_2" | "STAGE_3" | "STAGE_4";
type PublicSubTab = "FUNDAMENTALS" | "QUARTERLY" | "CALENDAR";

interface LogEntry {
  id: string;
  time: string;
  data: string;
  isError?: boolean;
}

interface Citation {
  id: number;
  source: string;
  type: string;
}

interface Lead {
  name: string;
  company: string;
  role: string;
  email: string;
  phone: string;
  source?: string;
  source_type?: "SEC_8K" | "NEWS" | "DEMO" | "LINKEDIN" | "PARTNER";
  accession_number?: string;
  source_url?: string;
  secondary_url?: string;
  topic: string;
  status: string;
  is_primary_target?: boolean;
  questions?: string[];
}

interface AnalystPerspective {
  analyst_id: string;
  analyst_name: string;
  signal: string;
  conviction: number;
  thesis: string;
  key_metric: string;
}

interface DiligenceBrief {
  ticker: string;
  company_name: string;
  date: string;
  organization: string;
  recommendation: string;
  conviction_score: string;
  current_price: string;
  target_price: string;
  implied_upside: string;
  financial_snapshot: Record<string, string>;
  executive_summary: string;
  bull_points: string[];
  bear_points: string[];
  primary_diligence_takeaways: string;
  devils_advocate_stop_out: string;
  upcoming_catalysts: string[];
  citations: Citation[];
  md_path?: string;
  docx_path?: string;
}

function nowTimeStr() {
  const d = new Date();
  return d.toTimeString().slice(0, 8);
}

function stripEmoji(text: string): string {
  return text
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE00}-\u{FE0F}]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

export default function DiligenceTerminal() {
  const [liveClock, setLiveClock] = useState<string>("--:--:--");
  const [activeScreen, setActiveScreen] = useState<StageScreen>("STAGE_1");
  const [publicSubTab, setPublicSubTab] = useState<PublicSubTab>("FUNDAMENTALS");

  const [tickerInput, setTickerInput] = useState<string>("");
  const [activeTicker, setActiveTicker] = useState<string>("");
  const [companyName, setCompanyName] = useState<string>("");

  // Stage statuses
  const [stage1Status, setStage1Status] = useState<StageStatus>("Not started");
  const [stage2Status, setStage2Status] = useState<StageStatus>("Not started");
  const [stage3Status, setStage3Status] = useState<StageStatus>("Not started");
  const [stage4Status, setStage4Status] = useState<StageStatus>("Not started");

  const [stage1Elapsed, setStage1Elapsed] = useState<number>(0);
  const [stage3Elapsed, setStage3Elapsed] = useState<number>(0);
  const [stageError, setStageError] = useState<{ source: string; message: string; next_step: string } | null>(null);

  // Stage 1 data
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [publicFinancials, setPublicFinancials] = useState<any>(null);
  const [publicEarnings, setPublicEarnings] = useState<any>(null);

  // Stage 2 data
  const [demoPhone, setDemoPhone] = useState<string>("+16462625452");
  const [leads, setLeads] = useState<Lead[]>([]);
  const [activeCallLead, setActiveCallLead] = useState<Lead | null>(null);
  const [callStatus, setCallStatus] = useState<"IDLE" | "DIALING" | "TALKING" | "COMPLETED">("IDLE");
  const [callDuration, setCallDuration] = useState<number>(0);
  const [voiceTranscript, setVoiceTranscript] = useState<{ summary: string; transcript: string } | null>(null);
  const [isSummarizing, setIsSummarizing] = useState<boolean>(false);
  const [isDiscoveringMore, setIsDiscoveringMore] = useState<boolean>(false);
  const [isLoadingLeads, setIsLoadingLeads] = useState<boolean>(false);
  const [stage2Skipped, setStage2Skipped] = useState<boolean>(false);

  // Stage 3 & 4 data
  const [debateResult, setDebateResult] = useState<any>(null);
  const [debateAgents, setDebateAgents] = useState<{
    analyst_id: string;
    analyst_name: string;
    signal: string;
    conviction: number;
    thesis: string;
    key_metric?: string;
  }[]>([]);
  const [debateSummary, setDebateSummary] = useState<{
    action?: string;
    overall_conviction?: number;
    bull_votes?: number;
    bear_votes?: number;
    neutral_votes?: number;
    adversarial_rebuttal?: string;
    executive_verdict?: string;
    council_perspectives?: any[];
  } | null>(null);
  const [debateFeed, setDebateFeed] = useState<{
    id: string;
    round: string;
    analyst_id: string;
    analyst_name: string;
    signal: string;
    conviction: number;
    thesis: string;
    key_metric?: string;
    reply_to?: string;
    running_conviction?: number;
    conviction_delta?: number;
  }[]>([]);
  const [liveConvictionProb, setLiveConvictionProb] = useState<number>(50);
  const [liveConvictionDelta, setLiveConvictionDelta] = useState<number | null>(null);
  const [brief, setBrief] = useState<DiligenceBrief | null>(null);
  const [copied, setCopied] = useState<boolean>(false);

  const terminalRef = useRef<HTMLDivElement>(null);
  const debateFloorRef = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [evidenceViewer, setEvidenceViewer] = useState<{
    title: string;
    secUrl: string;
    terms: string[];
    activeIndex: number;
    total: number;
    activeTerm: string;
  } | null>(null);

  const openSecEvidence = (title: string, secUrl: string, terms: string[]) => {
    const base = secUrl.split("#")[0];
    if (base.includes("sec.gov/Archives/edgar/data/")) {
      setEvidenceViewer({
        title,
        secUrl,
        terms,
        activeIndex: 0,
        total: 0,
        activeTerm: "",
      });
    } else {
      window.open(secUrl, "_blank", "noopener,noreferrer");
    }
  };

  useEffect(() => {
    const onMsg = (ev: MessageEvent) => {
      if (ev.data?.type === "SEC_HL_STATE") {
        setEvidenceViewer((prev) =>
          prev
            ? {
                ...prev,
                activeIndex: Number(ev.data.index ?? 0),
                total: Number(ev.data.total ?? 0),
                activeTerm: String(ev.data.term ?? ""),
              }
            : null
        );
      }
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, []);

  // Live clock in TopBar
  useEffect(() => {
    setLiveClock(nowTimeStr());
    const id = setInterval(() => setLiveClock(nowTimeStr()), 1000);
    return () => clearInterval(id);
  }, []);

  // Stage 1 elapsed timer
  useEffect(() => {
    if (stage1Status !== "Running") return;
    const id = setInterval(() => setStage1Elapsed((p) => p + 1), 1000);
    return () => clearInterval(id);
  }, [stage1Status]);

  // Stage 3 elapsed timer
  useEffect(() => {
    if (stage3Status !== "Running") return;
    const id = setInterval(() => setStage3Elapsed((p) => p + 1), 1000);
    return () => clearInterval(id);
  }, [stage3Status]);

  // Call duration timer
  useEffect(() => {
    if (callStatus !== "TALKING") return;
    const id = setInterval(() => setCallDuration((p) => p + 1), 1000);
    return () => clearInterval(id);
  }, [callStatus]);

  // Auto-scroll telemetry
  useEffect(() => {
    if (terminalRef.current) {
      terminalRef.current.scrollTop = terminalRef.current.scrollHeight;
    }
  }, [logs]);

  // Auto-scroll live debate floor
  useEffect(() => {
    if (debateFloorRef.current) {
      debateFloorRef.current.scrollTop = debateFloorRef.current.scrollHeight;
    }
  }, [debateFeed]);

  const appendLog = (msg: string, isError = false) => {
    const clean = stripEmoji(msg);
    if (!clean) return;
    setLogs((prev) => [...prev.slice(-150), { id: crypto.randomUUID(), time: nowTimeStr(), data: clean, isError }]);
  };

  // SSE Listener
  useEffect(() => {
    const eventSource = new EventSource(`${API_BASE}/events`);

    eventSource.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data);
        if (payload.event === "log") {
          const text = String(payload.data || "");
          appendLog(text, text.includes("[ERROR]") || text.includes("ERROR:"));
        } else if (payload.event === "signal") {
          const sig = payload.data;
          if (sig.type === "PHASE_CHANGE") {
            if (sig.phase === "RESEARCHING") setStage1Status("Running");
            if (sig.phase === "PUBLIC_COMPLETE") setStage1Status("Done");
            if (sig.phase === "FAILED") setStage1Status("Failed");
            if (sig.phase === "DEBATING") setStage3Status("Running");
            if (sig.phase === "DONE") {
              setStage3Status("Done");
              setStage4Status("Done");
            }
          }
          if (sig.type === "STAGE_ERROR") {
            setStage1Status("Failed");
            setStageError({
              source: sig.source || "Backend Pipeline",
              message: sig.message || "Stage 1 failed.",
              next_step: sig.next_step || "Click Retry Stage 1."
            });
          }
          if (sig.type === "PUBLIC_FINANCIALS_READY" && sig.financials) {
            setPublicFinancials(sig.financials);
            if (sig.financials.company_name) setCompanyName(sig.financials.company_name);
          }
          if (sig.type === "PUBLIC_EARNINGS_READY" && sig.earnings) {
            setPublicEarnings(sig.earnings);
          }
          if (sig.type === "LEADS_READY" && sig.leads) {
            setLeads(sig.leads);
          }
          if (sig.type === "CALL_STATUS") {
            if (sig.status === "IN_PROGRESS") {
              setCallStatus("TALKING");
              setStage2Status("Running");
            } else if (sig.status === "COMPLETED") {
              setCallStatus("COMPLETED");
              setStage2Status("Done");
              if (sig.transcript) {
                setVoiceTranscript({
                  summary: sig.summary || "Primary diligence call completed.",
                  transcript: sig.transcript
                });
              }
            }
          }
          if (sig.type === "DEBATE_AGENT_READY" && sig.agent) {
            setDebateAgents((prev) => {
              const filtered = prev.filter((a) => a.analyst_id !== sig.agent.analyst_id);
              return [...filtered, sig.agent];
            });
            if (typeof sig.running_conviction === "number") {
              setLiveConvictionProb(sig.running_conviction);
              setLiveConvictionDelta(typeof sig.conviction_delta === "number" ? sig.conviction_delta : null);
            }
            setDebateFeed((prev) => [
              ...prev,
              {
                id: `${sig.round || "R1"}-${sig.agent.analyst_id}-${prev.length}`,
                round: sig.round || "R1",
                ...sig.agent,
                running_conviction: sig.running_conviction,
                conviction_delta: sig.conviction_delta,
              },
            ]);
          }
          if (sig.type === "DEBATE_MESSAGE" && sig.message) {
            if (typeof sig.running_conviction === "number") {
              setLiveConvictionProb(sig.running_conviction);
              setLiveConvictionDelta(typeof sig.conviction_delta === "number" ? sig.conviction_delta : null);
            }
            setDebateFeed((prev) => [
              ...prev,
              {
                id: `${sig.round || "R2"}-${sig.message.analyst_id}-${prev.length}`,
                round: sig.round || "R2",
                ...sig.message,
                running_conviction: sig.running_conviction,
                conviction_delta: sig.conviction_delta,
              },
            ]);
          }
          if (sig.type === "DEBATE_REBUTTAL_READY" && sig.debate) {
            setDebateSummary(sig.debate);
            if (typeof sig.debate.overall_conviction === "number") {
              setLiveConvictionProb(sig.debate.overall_conviction);
            }
            if (Array.isArray(sig.debate.council_perspectives)) {
              setDebateAgents(sig.debate.council_perspectives);
            }
          }
          if (sig.type === "DILIGENCE_BRIEF_READY" && sig.brief) {
            setBrief(sig.brief);
            setStage3Status("Done");
            setStage4Status("Done");
          }
        }
      } catch {
        // ignore parse errors
      }
    };

    return () => eventSource.close();
  }, []);

  // Launch Stage 1
  const handleStartDiligence = async () => {
    const sym = tickerInput.trim().toUpperCase();
    if (!sym) {
      appendLog("Enter a ticker symbol before clicking Start Diligence.", true);
      return;
    }
    setTickerInput(sym);
    setActiveTicker(sym);
    setCompanyName(sym);
    setActiveScreen("STAGE_1");
    setStage1Status("Running");
    setStage2Status("Not started");
    setStage3Status("Not started");
    setStage4Status("Not started");
    setStage1Elapsed(0);
    setStageError(null);
    setPublicFinancials(null);
    setPublicEarnings(null);
    setLeads([]);
    setVoiceTranscript(null);
    setCallStatus("IDLE");
    setStage2Skipped(false);
    setDebateResult(null);
    setDebateAgents([]);
    setDebateSummary(null);
    setDebateFeed([]);
    setLiveConvictionProb(50);
    setLiveConvictionDelta(null);
    setBrief(null);
    setLogs([]);

    appendLog(`Stage 1 started for ${sym} — connecting to ${API_BASE}/launch`);
    try {
      const res = await fetch(`${API_BASE}/launch`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ticker: sym }),
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} from ${API_BASE}/launch`);
      }
    } catch (err: any) {
      const msg = err?.message || "Could not reach backend API Bridge at 127.0.0.1:8000";
      setStage1Status("Failed");
      setStageError({
        source: "Backend API Bridge (127.0.0.1:8000)",
        message: msg,
        next_step: "Verify api_bridge.py is running on port 8000 and click Retry Stage 1."
      });
      appendLog(`ERROR: ${msg}`, true);
    }
  };

  const handleReset = () => {
    setTickerInput("");
    setActiveTicker("");
    setCompanyName("");
    setActiveScreen("STAGE_1");
    setStage1Status("Not started");
    setStage2Status("Not started");
    setStage3Status("Not started");
    setStage4Status("Not started");
    setStage1Elapsed(0);
    setStage3Elapsed(0);
    setStageError(null);
    setPublicFinancials(null);
    setPublicEarnings(null);
    setLeads([]);
    setVoiceTranscript(null);
    setCallStatus("IDLE");
    setStage2Skipped(false);
    setDebateResult(null);
    setDebateAgents([]);
    setDebateSummary(null);
    setDebateFeed([]);
    setLiveConvictionProb(50);
    setLiveConvictionDelta(null);
    setBrief(null);
    setLogs([]);
  };

  // Stage 2 handlers
  const handleProceedToPrimary = async () => {
    setActiveScreen("STAGE_2");
    if (leads.length === 0 && activeTicker) {
      setIsLoadingLeads(true);
      try {
        const res = await fetch(`${API_BASE}/api/leads/${activeTicker}`);
        if (res.ok) {
          const data = await res.json();
          if (data.leads) setLeads(data.leads);
        }
      } catch {
        // ignore
      } finally {
        setIsLoadingLeads(false);
      }
    }
  };

  const handleCallExpert = async (lead: Lead) => {
    const targetNumber = demoPhone.trim() || "+16462625452";
    setActiveCallLead({ ...lead, phone: targetNumber });
    setCallStatus("DIALING");
    setStage2Status("Running");
    setCallDuration(0);
    appendLog(`Dialing NYU demo speakerphone (${targetNumber}) for ${lead.name}...`);

    try {
      const res = await fetch(`${API_BASE}/api/call`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ticker: activeTicker,
          phone_number: targetNumber,
          lead_name: lead.name,
          company: lead.company
        })
      });
      const data = await res.json();
      if (res.ok && data.status === "CALL_TRIGGERED") {
        setCallStatus("TALKING");
        appendLog(`Vapi Call ID ${data.call_id || "active"} connected to ${lead.name}.`);
      } else {
        setCallStatus("IDLE");
        setStage2Status("Failed");
        appendLog(`ERROR: Call failed — ${data.error || "Check VAPI_API_KEY"}`, true);
      }
    } catch (err: any) {
      setCallStatus("IDLE");
      setStage2Status("Failed");
      appendLog(`ERROR: Call request failed — ${err?.message || err}`, true);
    }
  };

  const handleSyncTranscript = async () => {
    setCallStatus("COMPLETED");
    setStage2Status("Done");
    try {
      const res = await fetch(`${API_BASE}/api/diligence-transcript/${activeTicker}`);
      if (res.ok) {
        const data = await res.json();
        if (data && data.transcript && data.transcript !== "Transcript not available.") {
          setVoiceTranscript({
            summary: data.summary || "Primary diligence call completed.",
            transcript: data.transcript
          });
        }
      }
    } catch {
      // ignore
    }
  };

  const handleSummarizeTranscript = async () => {
    if (!voiceTranscript?.transcript) return;
    setIsSummarizing(true);
    try {
      const res = await fetch(`${API_BASE}/api/summarize-transcript`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ticker: activeTicker, transcript: voiceTranscript.transcript })
      });
      if (res.ok) {
        const data = await res.json();
        if (data.summary) {
          setVoiceTranscript((prev) => (prev ? { ...prev, summary: data.summary } : null));
        }
      }
    } catch {
      // ignore
    }
    setIsSummarizing(false);
  };

  const handleDiscoverMore = async () => {
    setIsDiscoveringMore(true);
    try {
      const res = await fetch(`${API_BASE}/api/discover-more-leads`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ticker: activeTicker, existing_names: leads.map((l) => l.name) })
      });
      if (res.ok) {
        const data = await res.json();
        if (data.leads && data.leads.length > 0) {
          setLeads((prev) => [...prev, ...data.leads]);
          appendLog(`Discovered ${data.leads.length} additional real leads for ${activeTicker}.`);
        }
      }
    } catch {
      // ignore
    }
    setIsDiscoveringMore(false);
  };

  const handleSkipCallProceed = () => {
    setStage2Skipped(true);
    setStage2Status("Done");
    setActiveScreen("STAGE_3");
  };

  // Stage 3: Run Debate
  const handleRunDebate = async () => {
    setStage3Status("Running");
    setStage3Elapsed(0);
    setDebateAgents([]);
    setDebateSummary(null);
    setDebateFeed([]);
    setLiveConvictionProb(50);
    setLiveConvictionDelta(null);
    appendLog(`Stage 3 started: 5-Agent Adversarial Debate Council for ${activeTicker}...`);
    try {
      const res = await fetch(`${API_BASE}/api/proceed-debate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ticker: activeTicker })
      });
      const data = await res.json();
      if (res.ok && data.brief) {
        setBrief(data.brief);
        setDebateResult(data.brief);
        setStage3Status("Done");
        setStage4Status("Done");
        appendLog(`Stage 3 & 4 Done: ${data.brief.recommendation} (${data.brief.conviction_score})`);
      } else {
        setStage3Status("Failed");
        appendLog(`ERROR: Debate failed — ${data.error || "Unknown error"}`, true);
      }
    } catch (err: any) {
      setStage3Status("Failed");
      appendLog(`ERROR: Debate request failed — ${err?.message || err}`, true);
    }
  };

  // Stage 4: Export helpers
  const buildMarkdownText = () => {
    if (!brief) return "";
    return [
      `# ${brief.company_name} (${brief.ticker}) — 1-Page Diligence Brief`,
      `Date: ${brief.date} | Organization: ${brief.organization}`,
      `Verdict: ${brief.recommendation} | Conviction: ${brief.conviction_score} | Target: ${brief.target_price} (${brief.implied_upside})`,
      ``,
      `## Executive Summary`,
      brief.executive_summary,
      ``,
      `## Bull Case`,
      ...(brief.bull_points || []).map((p) => `- ${p}`),
      ``,
      `## Bear Case`,
      ...(brief.bear_points || []).map((p) => `- ${p}`),
      ``,
      `## Primary Diligence`,
      brief.primary_diligence_takeaways,
      ``,
      `## Stop-Out Criterion`,
      brief.devils_advocate_stop_out,
      ``,
      `## Citations`,
      ...(brief.citations || []).map((c) => `[${c.id}] (${c.type}) ${c.source}`),
    ].join("\n");
  };

  const handleDownloadMd = () => {
    if (!brief) return;
    const blob = new Blob([buildMarkdownText()], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${brief.ticker}_1Page_Diligence_Brief.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadDocx = () => {
    if (!brief) return;
    const blob = new Blob([buildMarkdownText()], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${brief.ticker}_1Page_Diligence_Brief.docx`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyBrief = () => {
    if (!brief) return;
    navigator.clipboard.writeText(buildMarkdownText());
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60).toString().padStart(2, "0");
    const s = (sec % 60).toString().padStart(2, "0");
    return `${m}:${s}`;
  };

  const zVal = publicFinancials?.altman_z;
  const zZone: "Safe" | "Grey" | "Distress" | null =
    zVal !== undefined && zVal !== null
      ? zVal > 2.99
        ? "Safe"
        : zVal >= 1.81
        ? "Grey"
        : "Distress"
      : null;

  const yahooUrl = publicFinancials?.yahoo_url || `https://finance.yahoo.com/quote/${activeTicker}`;
  const secUrl = publicFinancials?.sec_url || `https://www.sec.gov/edgar/searchedgar/companysearch`;
  const fetchDate = publicFinancials?.fetched_at || "Dec 1, 2026";

  const convictionPct = (brief?.conviction_score || "82/100").split("/")[0].replace("%", "");

  // Stepper config
  const steps: { id: StageScreen; num: number; name: string; status: StageStatus; elapsed?: number; locked: boolean }[] = [
    { id: "STAGE_1", num: 1, name: "Public Intelligence", status: stage1Status, elapsed: stage1Elapsed, locked: false },
    { id: "STAGE_2", num: 2, name: "Primary Diligence Call", status: stage2Status, elapsed: callDuration, locked: stage1Status !== "Done" },
    { id: "STAGE_3", num: 3, name: "Adversarial Debate", status: stage3Status, elapsed: stage3Elapsed, locked: stage1Status !== "Done" || (stage2Status !== "Done" && !stage2Skipped) },
    { id: "STAGE_4", num: 4, name: "1-Page Brief Ready", status: stage4Status, locked: stage3Status !== "Done" },
  ];

  // Analyst cards fallback display structure
  const analystCards: {
    name: string;
    icon: "Calculator" | "Lightbulb" | "Users" | "TrendingUp" | "Scale";
    stance: "BULL" | "BEAR" | "NEUTRAL";
    conviction: number;
    argument: string;
  }[] = brief
    ? [
        {
          name: "Valuation & Capital Structure Lead",
          icon: "Calculator",
          stance: brief.recommendation.includes("BUY") ? "BULL" : "BEAR",
          conviction: 84,
          argument: `P/E ${publicFinancials?.pe_ratio ?? "N/A"}x and EV/EBITDA ${publicFinancials?.ev_ebitda ?? "N/A"}x evaluated against ROIC ${publicFinancials?.roic_pct ?? "N/A"}% and Altman Z ${publicFinancials?.altman_z ?? "N/A"}.`
        },
        {
          name: "Disruptive Innovation & Architecture Lead",
          icon: "Lightbulb",
          stance: "BULL",
          conviction: 92,
          argument: brief.bull_points?.[0] || "Architecture moat and multi-quarter backlog support durable revenue expansion."
        },
        {
          name: "Institutional Positioning & Sentiment Lead",
          icon: "Users",
          stance: "BULL",
          conviction: 80,
          argument: brief.bull_points?.[1] || `Multi-quarter earnings trajectory indicates ${publicEarnings?.overall_sentiment || "constructive"} institutional momentum.`
        },
        {
          name: "Technical Momentum & Market Structure Lead",
          icon: "TrendingUp",
          stance: "BULL",
          conviction: 76,
          argument: brief.bull_points?.[2] || "Balance sheet liquidity and free cash flow generation underpin institutional accumulation."
        },
        {
          name: "Deep Value & Devil's Advocate",
          icon: "Scale",
          stance: "BEAR",
          conviction: 78,
          argument: brief.bear_points?.[1] || brief.devils_advocate_stop_out || "Concentration and execution risks challenge consensus margin assumptions."
        }
      ]
    : [];

  return (
    <div className="min-h-screen w-full bg-[#000000] text-[#E8E8E8] flex flex-col justify-between overflow-x-hidden">
      {/* OpenTerminal TopBar */}
      <TopBar activeTicker={activeTicker} companyName={companyName} />

      {/* STAGE STEPPER (56px, #0B0F0B, border-bottom 1px #1E2A1E) */}
      <nav className="h-[56px] bg-[#0B0F0B] border-b border-[#1E2A1E] px-4 flex items-center justify-between shrink-0">
        {steps.map((st, idx) => {
          const isSelected = activeScreen === st.id;
          const squareCls =
            st.status === "Running"
              ? "bg-[#37F712] text-[#000000] border-[#37F712]"
              : st.status === "Done"
              ? "bg-[#00E676] text-[#000000] border-[#00E676]"
              : st.status === "Failed"
              ? "bg-[#FF3333] text-[#000000] border-[#FF3333]"
              : "bg-transparent text-[#A8A29E] border-[#1E2A1E]";

          return (
            <div key={st.id} className="flex items-center flex-1">
              <button
                onClick={() => !st.locked && setActiveScreen(st.id)}
                disabled={st.locked}
                className={`flex items-center gap-3 px-3 py-1.5 w-full text-left transition-colors ${
                  st.locked ? "cursor-not-allowed opacity-60" : "cursor-pointer hover:bg-[#141211]"
                } ${isSelected ? "border-b-2 border-[#37F712]" : ""}`}
              >
                <div className={`w-[24px] h-[24px] border flex items-center justify-center font-mono text-[13px] font-bold shrink-0 ${squareCls}`}>
                  {st.num}
                </div>
                <div className="flex flex-col min-w-0">
                  <div className="flex items-center gap-2">
                    <span className={`text-[13px] font-semibold ${isSelected ? "text-[#E8E8E8]" : "text-[#A8A29E]"}`}>
                      {st.name}
                    </span>
                    {st.status === "Running" && (
                      <>
                        <Loader2 size={16} className="text-[#37F712] animate-spin shrink-0" />
                        <span className="font-mono text-[12px] text-[#37F712] tabular-nums">
                          {formatTimer(st.elapsed || 0)}
                        </span>
                      </>
                    )}
                    {st.status === "Done" && <CheckCircle2 size={16} className="text-[#00E676] shrink-0" />}
                    {st.status === "Failed" && <XCircle size={16} className="text-[#FF3333] shrink-0" />}
                  </div>
                  <span className={`text-[11px] leading-tight ${
                    st.status === "Running"
                      ? "text-[#37F712]"
                      : st.status === "Done"
                      ? "text-[#00E676]"
                      : st.status === "Failed"
                      ? "text-[#FF3333]"
                      : "text-[#A8A29E]"
                  }`}>
                    {st.status}
                  </span>
                </div>
              </button>
              {idx < steps.length - 1 && (
                <ChevronRight size={16} className="text-[#A8A29E] mx-2 shrink-0" />
              )}
            </div>
          );
        })}
      </nav>

      {/* MAIN WORKSPACE */}
      <main className="flex-1 w-full max-w-[1440px] mx-auto p-4 space-y-4">
        {/* ================= STAGE 1: PUBLIC INTELLIGENCE ================= */}
        {activeScreen === "STAGE_1" && (
          <div className="space-y-4">
            {/* Ticker Input Row */}
            <div className="bg-[#0B0F0B] border border-[#1E2A1E] p-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-2">
                  <label className="text-[11px] font-bold tracking-[1px] text-[#A8A29E] uppercase">
                    TICKER
                  </label>
                  <input
                    type="text"
                    value={tickerInput}
                    onChange={(e) => setTickerInput(e.target.value.toUpperCase())}
                    onKeyDown={(e) => e.key === "Enter" && stage1Status !== "Running" && handleStartDiligence()}
                    placeholder="SYMBOL"
                    disabled={stage1Status === "Running"}
                    className="w-[160px] h-[44px] bg-[#0B0F0B] border border-[#1E2A1E] px-3 font-mono text-[18px] font-bold text-[#E8E8E8] uppercase placeholder:text-[#555555] focus:outline-none focus:border-[#37F712]"
                  />
                </div>

                {stage1Status === "Running" ? (
                  <button
                    disabled
                    className="h-[44px] px-5 bg-[#1A1A1A] text-[#555555] text-[14px] font-bold flex items-center gap-2 cursor-not-allowed"
                  >
                    <Loader2 size={18} className="animate-spin" />
                    <span>Running…</span>
                  </button>
                ) : stage1Status === "Done" ? (
                  <button
                    onClick={handleStartDiligence}
                    className="h-[44px] px-5 bg-transparent border border-[#1E2A1E] text-[#E8E8E8] hover:border-[#37F712] text-[14px] font-bold flex items-center gap-2"
                  >
                    <RefreshCw size={16} />
                    <span>Re-run Diligence</span>
                  </button>
                ) : (
                  <button
                    onClick={handleStartDiligence}
                    className="h-[44px] px-5 bg-[#37F712] text-[#000000] text-[14px] font-bold flex items-center gap-2 hover:opacity-90"
                  >
                    <Play size={18} className="text-[#000000]" />
                    <span>Start Diligence</span>
                  </button>
                )}

                <button
                  onClick={handleReset}
                  className="h-[44px] px-4 bg-transparent border border-[#1E2A1E] text-[#E8E8E8] hover:border-[#37F712] text-[14px] font-medium flex items-center gap-2"
                >
                  <RotateCcw size={16} />
                  <span>Reset</span>
                </button>
              </div>

              <div className="flex items-center gap-4">
                <div className="flex items-center gap-2 text-[#A8A29E] text-[13px]">
                  <Search size={16} />
                  <span>Enter any US equity ticker</span>
                </div>

                <button
                  onClick={handleProceedToPrimary}
                  disabled={stage1Status !== "Done" || !publicFinancials}
                  className={`h-[44px] px-5 text-[14px] font-bold flex items-center gap-2 ${
                    stage1Status === "Done" && publicFinancials
                      ? "bg-[#37F712] text-[#000000] cursor-pointer hover:opacity-90"
                      : "bg-[#1A1A1A] text-[#555555] cursor-not-allowed"
                  }`}
                >
                  {stage1Status === "Done" && publicFinancials ? (
                    <ArrowRight size={18} className="text-[#000000]" />
                  ) : (
                    <Lock size={16} className="text-[#555555]" />
                  )}
                  <span>Proceed to Primary Diligence</span>
                </button>
              </div>
            </div>

            {/* Error Banner */}
            {stageError && (
              <div className="bg-[#141211] border border-[#FF3333] p-3 flex items-center justify-between gap-4">
                <div className="flex items-start gap-2.5">
                  <XCircle size={16} className="text-[#FF3333] mt-0.5 shrink-0" />
                  <div className="space-y-0.5 text-[13px]">
                    <div className="text-[#FF3333] font-semibold">
                      {stageError.source} failed: {stageError.message}
                    </div>
                    <div className="text-[#A8A29E]">{stageError.next_step}</div>
                  </div>
                </div>
                <button
                  onClick={handleStartDiligence}
                  className="h-[36px] px-4 bg-transparent border border-[#FF3333] text-[#FF3333] hover:bg-[#FF3333] hover:text-[#000000] text-[13px] font-bold flex items-center gap-2 shrink-0"
                >
                  <RefreshCw size={16} />
                  <span>Retry Stage 1</span>
                </button>
              </div>
            )}

            {/* Telemetry Panel */}
            <div className="bg-[#0B0F0B] border border-[#1E2A1E]">
              <div className="h-[36px] px-3 border-b border-[#1E2A1E] flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Activity size={16} className="text-[#37F712]" />
                  <span className="text-[12px] font-bold tracking-[1px] text-[#E8E8E8] uppercase">
                    LIVE AGENT TELEMETRY
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Circle size={8} className="text-[#37F712] fill-[#37F712] animate-pulse" />
                  <span className="font-mono text-[11px] text-[#37F712]">ACTIVE UPLINK</span>
                </div>
              </div>
              <div
                ref={terminalRef}
                className="bg-[#000000] p-3 font-mono text-[13px] leading-[20px] h-[160px] overflow-y-auto space-y-1"
              >
                {logs.length === 0 ? (
                  <div className="flex items-center gap-2 text-[#A8A29E]">
                    <Inbox size={16} className="text-[#555555]" />
                    <span>No telemetry yet — enter a ticker and click Start Diligence.</span>
                  </div>
                ) : (
                  logs.map((l) => (
                    <div key={l.id} className={l.isError ? "text-[#FF3333]" : "text-[#E8E8E8]"}>
                      <span className="text-[#A8A29E]">[{l.time}]</span> {l.data}
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Stage 1 Live Sub-step Loading Indicators (Public Intelligence only) */}
            {stage1Status === "Running" && (
              <div className="bg-[#0B0F0B] border border-[#1E2A1E] px-4 py-2.5 grid grid-cols-2 gap-3">
                <div className="flex items-center gap-2 text-[12px]">
                  {publicFinancials ? (
                    <CheckCircle2 size={14} className="text-[#00E676] shrink-0" />
                  ) : (
                    <Loader2 size={14} className="text-[#37F712] animate-spin shrink-0" />
                  )}
                  <span className={publicFinancials ? "text-[#00E676] font-semibold" : "text-[#E8E8E8]"}>
                    1/2 SEC EDGAR &amp; Yahoo Finance
                  </span>
                </div>
                <div className="flex items-center gap-2 text-[12px]">
                  {publicEarnings ? (
                    <CheckCircle2 size={14} className="text-[#00E676] shrink-0" />
                  ) : publicFinancials ? (
                    <Loader2 size={14} className="text-[#37F712] animate-spin shrink-0" />
                  ) : (
                    <Circle size={12} className="text-[#555555] shrink-0" />
                  )}
                  <span className={publicEarnings ? "text-[#00E676] font-semibold" : publicFinancials ? "text-[#E8E8E8]" : "text-[#A8A29E]"}>
                    2/2 4-Quarter Earnings Disclosures
                  </span>
                </div>
              </div>
            )}

            {/* Codex Finance KPI Cards (6 in a row) */}
            <KpiCards financials={publicFinancials} fetchDate={fetchDate} />

            {/* OpenTerminal Quote Widget */}
            <QuoteWidget ticker={activeTicker} financials={publicFinancials} />

            {/* Public Data Tabs */}
            <div className="bg-[#0B0F0B] border border-[#1E2A1E]">
              <div className="h-[40px] border-b border-[#1E2A1E] px-3 flex items-center gap-6">
                <button
                  onClick={() => setPublicSubTab("FUNDAMENTALS")}
                  className={`h-full flex items-center gap-2 text-[13px] font-semibold border-b-2 transition-colors ${
                    publicSubTab === "FUNDAMENTALS"
                      ? "text-[#37F712] border-[#37F712]"
                      : "text-[#A8A29E] border-transparent hover:text-[#E8E8E8]"
                  }`}
                >
                  <FileText size={16} />
                  <span>Fundamental Extraction</span>
                </button>
                <button
                  onClick={() => setPublicSubTab("QUARTERLY")}
                  className={`h-full flex items-center gap-2 text-[13px] font-semibold border-b-2 transition-colors ${
                    publicSubTab === "QUARTERLY"
                      ? "text-[#37F712] border-[#37F712]"
                      : "text-[#A8A29E] border-transparent hover:text-[#E8E8E8]"
                  }`}
                >
                  <TrendingUp size={16} />
                  <span>Quarterly Trend</span>
                </button>
                <button
                  onClick={() => setPublicSubTab("CALENDAR")}
                  className={`h-full flex items-center gap-2 text-[13px] font-semibold border-b-2 transition-colors ${
                    publicSubTab === "CALENDAR"
                      ? "text-[#37F712] border-[#37F712]"
                      : "text-[#A8A29E] border-transparent hover:text-[#E8E8E8]"
                  }`}
                >
                  <Calendar size={16} />
                  <span>Earnings Calendar & Event Monitor</span>
                </button>
              </div>

              <div className="p-3">
                {stage1Status === "Running" && !publicFinancials ? (
                  <div className="py-8 flex items-center justify-center gap-2 text-[13px] text-[#A8A29E]">
                    <Loader2 size={16} className="text-[#37F712] animate-spin" />
                    <span>Loading… ({formatTimer(stage1Elapsed)})</span>
                  </div>
                ) : !publicFinancials && !publicEarnings ? (
                  <div className="py-8 flex items-center justify-center gap-2 text-[13px] text-[#A8A29E]">
                    <Inbox size={20} className="text-[#555555]" />
                    <span>No data yet — run Stage 1</span>
                  </div>
                ) : (
                  <>
                    {publicSubTab === "FUNDAMENTALS" && publicFinancials && (
                      <Table>
                        <TableHeader>
                          <TableRow className="h-[36px] border-b border-[#1E2A1E] hover:bg-transparent">
                            <TableHead className="px-3 text-[11px] font-bold tracking-[1px] text-[#A8A29E] uppercase">Metric</TableHead>
                            <TableHead className="px-3 text-[11px] font-bold tracking-[1px] text-[#A8A29E] uppercase">Value</TableHead>
                            <TableHead className="px-3 text-[11px] font-bold tracking-[1px] text-[#A8A29E] uppercase">Status / Benchmark</TableHead>
                            <TableHead className="px-3 text-[11px] font-bold tracking-[1px] text-[#A8A29E] uppercase">Fetched</TableHead>
                            <TableHead className="px-3 text-right text-[11px] font-bold tracking-[1px] text-[#A8A29E] uppercase">Citation</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody className="font-mono text-[13px]">
                          {[
                            { label: "Current Price", val: `$${Number(publicFinancials.current_price ?? 0).toFixed(2)}`, note: "Spot Market Quote", url: `${yahooUrl}#:~:text=${encodeURIComponent(Number(publicFinancials.current_price ?? 0).toFixed(2))}`, secTerms: null as string[] | null },
                            { label: "Market Cap", val: publicFinancials.market_cap ? `$${(publicFinancials.market_cap / 1e9).toFixed(2)}B` : "N/A", note: "Equity Capitalization", url: `https://finance.yahoo.com/quote/${activeTicker}/key-statistics#:~:text=Market%20Cap`, secTerms: null as string[] | null },
                            { label: "Trailing / Forward P/E", val: publicFinancials.pe_ratio ? `${publicFinancials.pe_ratio}x` : "N/A", note: "Earnings Multiple", url: `https://finance.yahoo.com/quote/${activeTicker}/key-statistics#:~:text=Trailing%20P%2FE`, secTerms: null as string[] | null },
                            { label: "EV / EBITDA", val: publicFinancials.ev_ebitda ? `${publicFinancials.ev_ebitda}x` : "N/A", note: "Enterprise Multiple", url: `https://finance.yahoo.com/quote/${activeTicker}/key-statistics#:~:text=Enterprise%20Value%2FEBITDA`, secTerms: null as string[] | null },
                            { label: "Return on Invested Capital (ROIC)", val: publicFinancials.roic_pct !== null ? `${publicFinancials.roic_pct}%` : "N/A", note: "NOPAT / Invested Capital", url: publicFinancials.sec_roic_url || secUrl, secTerms: ["Income from operations", "Operating income", "Provision for income taxes", "Cash and cash equivalents", "Total stockholders", "Total debt"] },
                            { label: "Altman Z-Score", val: `${publicFinancials.altman_z ?? "N/A"}`, note: publicFinancials.solvency_status, url: publicFinancials.sec_balance_url || secUrl, secTerms: ["Total assets", "Total current assets", "Total current liabilities", "Retained earnings", "Total liabilities", "Income from operations"] },
                            {
                              label: "Free Cash Flow",
                              val: publicFinancials.free_cash_flow !== null && publicFinancials.free_cash_flow !== undefined
                                ? publicFinancials.free_cash_flow < 0
                                  ? `-$${(Math.abs(publicFinancials.free_cash_flow) / 1e9).toFixed(2)}B`
                                  : `$${(publicFinancials.free_cash_flow / 1e9).toFixed(2)}B`
                                : "N/A",
                              note: "Trailing 12M FCF",
                              url: publicFinancials.sec_fcf_url || secUrl,
                              secTerms: ["operating activities", "Net cash provided by operating activities", "Additions to property", "capital expenditures"]
                            },
                          ].map((row, idx) => (
                            <TableRow key={idx} className="h-[36px] border-b border-[#1E2A1E] hover:bg-[#141211]">
                              <TableCell className="px-3 text-[#E8E8E8] font-sans font-medium">{row.label}</TableCell>
                              <TableCell className="px-3 text-[#E8E8E8] font-bold tabular-nums">{row.val}</TableCell>
                              <TableCell className="px-3 text-[#A8A29E] font-sans text-[12px]">{row.note}</TableCell>
                              <TableCell className="px-3 text-[#A8A29E] text-[12px] tabular-nums">{fetchDate}</TableCell>
                              <TableCell className="px-3 text-right">
                                {row.secTerms ? (
                                  <button
                                    onClick={() => openSecEvidence(`${activeTicker} — ${row.label} (SEC Filing)`, row.url, row.secTerms!)}
                                    className="inline-flex items-center gap-1 text-[12px] text-[#37F712] hover:underline font-sans cursor-pointer"
                                  >
                                    <span>Inspect Filing</span>
                                    <ExternalLink size={14} className="text-[#37F712]" />
                                  </button>
                                ) : (
                                  <a
                                    href={row.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 text-[12px] text-[#37F712] hover:underline font-sans"
                                  >
                                    <span>Yahoo Source</span>
                                    <ExternalLink size={14} className="text-[#37F712]" />
                                  </a>
                                )}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    )}

                    {publicSubTab === "QUARTERLY" && (
                      publicEarnings?.quarterly_intelligence?.length ? (
                        <Table>
                          <TableHeader>
                            <TableRow className="h-[36px] border-b border-[#1E2A1E] hover:bg-transparent">
                              <TableHead className="px-3 text-[11px] font-bold tracking-[1px] text-[#A8A29E] uppercase">Period</TableHead>
                              <TableHead className="px-3 text-[11px] font-bold tracking-[1px] text-[#A8A29E] uppercase">Reported Metrics</TableHead>
                              <TableHead className="px-3 text-[11px] font-bold tracking-[1px] text-[#A8A29E] uppercase">Tone</TableHead>
                              <TableHead className="px-3 text-[11px] font-bold tracking-[1px] text-[#A8A29E] uppercase">Guidance</TableHead>
                              <TableHead className="px-3 text-right text-[11px] font-bold tracking-[1px] text-[#A8A29E] uppercase">Citation</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody className="font-mono text-[13px]">
                            {publicEarnings.quarterly_intelligence.map((q: any, idx: number) => (
                              <TableRow key={idx} className="h-[36px] border-b border-[#1E2A1E] hover:bg-[#141211]">
                                <TableCell className="px-3 text-[#E8E8E8] font-bold tabular-nums whitespace-nowrap">{q.period}</TableCell>
                                <TableCell className="px-3 text-[#00E676] tabular-nums">{q.metrics}</TableCell>
                                <TableCell className="px-3 text-[#E8E8E8] font-sans text-[12px]">{q.management_tone}</TableCell>
                                <TableCell className="px-3 text-[#A8A29E] font-sans text-[12px]">{q.guidance}</TableCell>
                                <TableCell className="px-3 text-right">
                                  <button
                                    onClick={() => {
                                      const rawUrl = q.sec_filing_url || secUrl;
                                      const revTerm = rawUrl.includes("#:~:text=")
                                        ? decodeURIComponent(rawUrl.split("#:~:text=")[1])
                                        : "Net revenues";
                                      openSecEvidence(
                                        `${activeTicker} — Form ${q.form_type || "10-Q/10-K"} (${q.period})`,
                                        rawUrl,
                                        [revTerm, "Gross profit", "Income from operations", "Operating income", "Net income"]
                                      );
                                    }}
                                    className="inline-flex items-center gap-1 text-[12px] text-[#37F712] hover:underline font-sans cursor-pointer"
                                  >
                                    <span>{q.form_type ? `Inspect ${q.form_type}` : "Inspect Filing"}</span>
                                    <ExternalLink size={14} className="text-[#37F712]" />
                                  </button>
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      ) : (
                        <div className="py-8 flex items-center justify-center gap-2 text-[13px] text-[#A8A29E]">
                          <Loader2 size={16} className="text-[#37F712] animate-spin" />
                          <span>Loading quarterly trend…</span>
                        </div>
                      )
                    )}

                    {publicSubTab === "CALENDAR" && (
                      <Table>
                        <TableHeader>
                          <TableRow className="h-[36px] border-b border-[#1E2A1E] hover:bg-transparent">
                            <TableHead className="px-3 text-[11px] font-bold tracking-[1px] text-[#A8A29E] uppercase">Event / Catalyst</TableHead>
                            <TableHead className="px-3 text-[11px] font-bold tracking-[1px] text-[#A8A29E] uppercase">Status / Trajectory</TableHead>
                            <TableHead className="px-3 text-[11px] font-bold tracking-[1px] text-[#A8A29E] uppercase">Details</TableHead>
                            <TableHead className="px-3 text-right text-[11px] font-bold tracking-[1px] text-[#A8A29E] uppercase">Source</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody className="font-mono text-[13px]">
                          <TableRow className="h-[36px] border-b border-[#1E2A1E] hover:bg-[#141211]">
                            <TableCell className="px-3 text-[#E8E8E8] font-sans font-medium">Multi-Quarter Earnings Trajectory</TableCell>
                            <TableCell className="px-3 text-[#00E676] font-sans">{publicEarnings?.overall_sentiment || "Analyzing 4Q cadence"}</TableCell>
                            <TableCell className="px-3 text-[#A8A29E] font-sans text-[12px]">{publicEarnings?.guidance_trajectory || "Monitoring trailing 4-quarter filings"}</TableCell>
                            <TableCell className="px-3 text-right">
                              <a href={`https://finance.yahoo.com/quote/${activeTicker}/analysis#:~:text=Earnings%20Estimate`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[12px] text-[#37F712] hover:underline font-sans">
                                <span>Yahoo Estimates</span>
                                <ExternalLink size={14} className="text-[#37F712]" />
                              </a>
                            </TableCell>
                          </TableRow>
                          <TableRow className="h-[36px] border-b border-[#1E2A1E] hover:bg-[#141211]">
                            <TableCell className="px-3 text-[#E8E8E8] font-sans font-medium">SEC EDGAR Filings &amp; 8-K Monitor</TableCell>
                            <TableCell className="px-3 text-[#37F712] tabular-nums">
                              {publicEarnings?.quarterly_intelligence?.length
                                ? `${publicEarnings.quarterly_intelligence.length} 10-Q/10-K filings indexed`
                                : "SEC EDGAR Connected"}
                            </TableCell>
                            <TableCell className="px-3 text-[#A8A29E] font-sans text-[12px]">10-K, 10-Q, and Item 5.02 leadership disclosures</TableCell>
                            <TableCell className="px-3 text-right">
                              <button
                                onClick={() =>
                                  openSecEvidence(
                                    `${activeTicker} — SEC EDGAR Filing`,
                                    publicFinancials?.sec_balance_url || secUrl,
                                    ["Total assets", "Income from operations", "operating activities", "Net revenues"]
                                  )
                                }
                                className="inline-flex items-center gap-1 text-[12px] text-[#37F712] hover:underline font-sans cursor-pointer"
                              >
                                <span>Inspect Filing</span>
                                <ExternalLink size={14} className="text-[#37F712]" />
                              </button>
                            </TableCell>
                          </TableRow>
                          <TableRow className="h-[36px] border-b border-[#1E2A1E] hover:bg-[#141211]">
                            <TableCell className="px-3 text-[#E8E8E8] font-sans font-medium">Upcoming Earnings Calendar</TableCell>
                            <TableCell className="px-3 text-[#E8E8E8] tabular-nums">{activeTicker}</TableCell>
                            <TableCell className="px-3 text-[#A8A29E] font-sans text-[12px]">Live earnings release date &amp; consensus EPS schedule</TableCell>
                            <TableCell className="px-3 text-right">
                              <a href={`${yahooUrl}#:~:text=Earnings%20Date`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[12px] text-[#37F712] hover:underline font-sans">
                                <span>Yahoo Quote</span>
                                <ExternalLink size={14} className="text-[#37F712]" />
                              </a>
                            </TableCell>
                          </TableRow>
                        </TableBody>
                      </Table>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ================= STAGE 2: PRIMARY DILIGENCE CALL ================= */}
        {activeScreen === "STAGE_2" && (
          <div className="space-y-4">
            {/* Header & Action Controls */}
            <div className="bg-[#0B0F0B] border border-[#1E2A1E] p-4 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <PhoneCall size={18} className="text-[#37F712]" />
                  <h2 className="text-[14px] font-bold text-[#E8E8E8] uppercase tracking-[1px]">
                    PRIMARY DILIGENCE
                  </h2>
                </div>
                <p className="text-[13px] text-[#A8A29E]">
                  Verified industry contacts, former employees &amp; channel partners
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  onClick={handleDiscoverMore}
                  disabled={isDiscoveringMore}
                  className="h-[40px] px-4 bg-transparent border border-[#1E2A1E] hover:border-[#37F712] text-[#E8E8E8] text-[13px] font-semibold flex items-center gap-2"
                >
                  <UserPlus size={16} />
                  <span>{isDiscoveringMore ? "Searching…" : "+ Discover More Ex-Employees"}</span>
                </button>

                <button
                  onClick={handleSkipCallProceed}
                  className="h-[40px] px-4 bg-transparent border border-[#1E2A1E] hover:border-[#37F712] text-[#E8E8E8] text-[13px] font-semibold flex items-center gap-2"
                >
                  <SkipForward size={16} />
                  <span>Skip Call — Proceed to Debate</span>
                </button>

                <button
                  onClick={() => setActiveScreen("STAGE_3")}
                  disabled={stage2Status !== "Done" && !stage2Skipped}
                  className={`h-[44px] px-5 text-[14px] font-bold flex items-center gap-2 ${
                    stage2Status === "Done" || stage2Skipped
                      ? "bg-[#37F712] text-[#000000] cursor-pointer hover:opacity-90"
                      : "bg-[#1A1A1A] text-[#555555] cursor-not-allowed"
                  }`}
                >
                  {stage2Status === "Done" || stage2Skipped ? (
                    <ArrowRight size={18} className="text-[#000000]" />
                  ) : (
                    <Lock size={16} className="text-[#555555]" />
                  )}
                  <span>Proceed to Debate Council</span>
                </button>
              </div>
            </div>

            {/* Active Call Banner */}
            {callStatus === "TALKING" && (
              <div className="bg-[#0B0F0B] border border-[#37F712] p-4 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <Phone size={18} className="text-[#37F712] animate-pulse" />
                  <div>
                    <div className="font-mono text-[13px] text-[#37F712] font-bold tabular-nums">
                      LIVE CALL IN PROGRESS — {formatTimer(callDuration)}
                    </div>
                    <div className="text-[13px] text-[#E8E8E8]">
                      Calling {activeCallLead?.name} ({demoPhone})
                    </div>
                  </div>
                </div>
                <button
                  onClick={handleSyncTranscript}
                  className="h-[36px] px-4 bg-[#FF3333] text-[#FFFFFF] text-[13px] font-bold flex items-center gap-2"
                >
                  <PhoneOff size={16} />
                  <span>Sync Transcript</span>
                </button>
              </div>
            )}

            {/* Expert Cards (3 in a row) */}
            {leads.length === 0 ? (
              <div className="bg-[#0B0F0B] border border-[#1E2A1E] p-8 flex items-center justify-center gap-2 text-[13px] text-[#A8A29E]">
                {isLoadingLeads ? (
                  <>
                    <Loader2 size={18} className="text-[#37F712] animate-spin" />
                    <span>Discovering ex-employees, SEC 8-K filings &amp; channel partners…</span>
                  </>
                ) : (
                  <>
                    <Inbox size={20} className="text-[#555555]" />
                    <span>No contacts loaded yet — click Proceed from Stage 1.</span>
                  </>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-3">
                {leads.map((lead, idx) => {
                  const badgeType = lead.source_type || (lead.is_primary_target ? "DEMO" : "NEWS");
                  const badgeLabel =
                    badgeType === "DEMO"
                      ? "CLINIC / EXPERT"
                      : badgeType === "LINKEDIN"
                      ? "EX-EMPLOYEE"
                      : badgeType === "PARTNER"
                      ? "CLINIC / PARTNER"
                      : badgeType === "SEC_8K"
                      ? "SEC 8-K"
                      : "NEWS";
                  const badgeClass =
                    badgeType === "SEC_8K"
                      ? "bg-[#37F712] text-[#000000]"
                      : badgeType === "LINKEDIN"
                      ? "bg-[#00E676] text-[#000000]"
                      : badgeType === "DEMO" || badgeType === "PARTNER"
                      ? "bg-[#141211] text-[#37F712] border border-[#37F712]/40"
                      : "bg-[#FFFFFF] text-[#000000]";
                  return (
                    <div key={idx} className="bg-[#0B0F0B] border border-[#1E2A1E] p-4 flex flex-col justify-between space-y-4">
                      <div className="space-y-3">
                        {/* Top row */}
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-3">
                            <div className="w-[40px] h-[40px] border border-[#1E2A1E] bg-[#000000] flex items-center justify-center shrink-0">
                              {badgeType === "PARTNER" ? (
                                <Building2 size={20} className="text-[#37F712]" />
                              ) : (
                                <User size={20} className="text-[#37F712]" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="text-[15px] font-bold text-[#E8E8E8]">{lead.name}</div>
                              {lead.company && (
                                <div className="font-mono text-[11px] text-[#00E676]">{lead.company}</div>
                              )}
                              <div className="text-[12px] text-[#A8A29E] leading-snug mt-0.5">{lead.role}</div>
                            </div>
                          </div>

                          <span className={`px-2 py-0.5 text-[10px] font-bold shrink-0 uppercase tracking-[0.5px] ${badgeClass}`}>
                            {badgeLabel}
                          </span>
                        </div>

                        {/* Focus (no truncation) */}
                        <div className="space-y-1">
                          <div className="text-[11px] font-bold tracking-[1px] text-[#A8A29E] uppercase">BACKGROUND / FOCUS</div>
                          <p className="text-[13px] text-[#E8E8E8] leading-snug whitespace-normal break-words">
                            {lead.topic}
                          </p>
                        </div>

                        {/* Source + Verify Link */}
                        <div className="space-y-1">
                          <div className="text-[11px] font-bold tracking-[1px] text-[#A8A29E] uppercase">SOURCE</div>
                          <div className="text-[12px] text-[#A8A29E] whitespace-normal break-words">
                            {lead.source || "NYU Stern Demo Speakerphone"}
                          </div>
                          <div className="flex items-center gap-3 flex-wrap">
                            {lead.source_url && (
                              <a
                                href={lead.source_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[12px] text-[#37F712] hover:underline font-medium"
                              >
                                <ExternalLink size={14} className="text-[#37F712]" />
                                <span>
                                  {badgeType === "LINKEDIN"
                                    ? "LinkedIn Profile"
                                    : badgeType === "PARTNER"
                                    ? "Clinic / Website"
                                    : "Verify Filing / Article"}
                                </span>
                              </a>
                            )}
                            {lead.secondary_url && (
                              <a
                                href={lead.secondary_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[12px] text-[#00E676] hover:underline font-medium"
                              >
                                <ExternalLink size={14} className="text-[#00E676]" />
                                <span>LinkedIn Page</span>
                              </a>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Demo Line (only visible for primary target; masked *** for all others) + Call Expert */}
                      <div className="pt-3 border-t border-[#1E2A1E] space-y-2">
                        <label className="text-[11px] font-bold tracking-[1px] text-[#A8A29E] uppercase block">
                          DIRECT LINE
                        </label>
                        {lead.is_primary_target ? (
                          <div className="relative flex items-center">
                            <Phone size={16} className="text-[#A8A29E] absolute left-3 pointer-events-none" />
                            <input
                              type="text"
                              value={demoPhone}
                              onChange={(e) => setDemoPhone(e.target.value)}
                              className="w-full h-[38px] bg-[#000000] border border-[#1E2A1E] pl-9 pr-3 font-mono text-[14px] text-[#E8E8E8] focus:outline-none focus:border-[#37F712] tabular-nums"
                            />
                          </div>
                        ) : (
                          <div className="w-full h-[38px] bg-[#000000] border border-[#1E2A1E] px-3 flex items-center gap-2 font-mono text-[14px] text-[#555555] select-none">
                            <Phone size={16} className="text-[#555555]" />
                            <span className="blur-[2.5px]">+1 (***) ***-****</span>
                            <span className="ml-auto text-[11px] font-mono text-[#555555] not-italic">***</span>
                          </div>
                        )}
                        <button
                          onClick={() => handleCallExpert(lead)}
                          disabled={callStatus === "TALKING" || !lead.is_primary_target}
                          className={`w-full h-[40px] text-[13px] font-bold flex items-center justify-center gap-2 ${
                            callStatus === "TALKING" || !lead.is_primary_target
                              ? "bg-[#1A1A1A] text-[#555555] cursor-not-allowed"
                              : "bg-[#37F712] text-[#000000] hover:opacity-90 cursor-pointer"
                          }`}
                        >
                          <Phone size={16} className={callStatus === "TALKING" || !lead.is_primary_target ? "text-[#555555]" : "text-[#000000]"} />
                          <span>{lead.is_primary_target ? "Call Expert" : "Verified Profile Only"}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Transcript Area (shown after call) */}
            {voiceTranscript && (
              <div className="bg-[#0B0F0B] border border-[#1E2A1E] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Mic size={16} className="text-[#37F712]" />
                    <span className="text-[13px] font-bold text-[#E8E8E8] uppercase">Transcript</span>
                  </div>
                  <button
                    onClick={handleSummarizeTranscript}
                    disabled={isSummarizing}
                    className="h-[34px] px-3 bg-transparent border border-[#1E2A1E] hover:border-[#37F712] text-[#E8E8E8] text-[12px] font-semibold flex items-center gap-2"
                  >
                    <Sparkles size={16} className="text-[#37F712]" />
                    <span>{isSummarizing ? "Summarizing…" : "Summarize Transcript"}</span>
                  </button>
                </div>

                <div className="bg-[#000000] border border-[#1E2A1E] p-3 font-mono text-[12px] text-[#E8E8E8] whitespace-pre-line max-h-[180px] overflow-y-auto">
                  {voiceTranscript.transcript}
                </div>

                <div className="bg-[#141211] border border-[#1E2A1E] p-3 space-y-1">
                  <div className="flex items-center gap-2 text-[11px] font-bold text-[#A8A29E] uppercase">
                    <FileText size={16} className="text-[#37F712]" />
                    <span>Summary</span>
                  </div>
                  <p className="text-[13px] text-[#E8E8E8] whitespace-pre-line">{voiceTranscript.summary}</p>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ================= STAGE 3: ADVERSARIAL DEBATE ================= */}
        {activeScreen === "STAGE_3" && (
          <div className="space-y-4">
            <div className="bg-[#0B0F0B] border border-[#1E2A1E] p-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <Swords size={18} className="text-[#37F712]" />
                <div>
                  <h2 className="text-[14px] font-bold text-[#E8E8E8] uppercase tracking-[1px]">
                    ADVERSARIAL DEBATE
                  </h2>
                  <span className="text-[13px] text-[#A8A29E]">5-Agent Debate Council</span>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <button
                  onClick={handleRunDebate}
                  disabled={stage3Status === "Running"}
                  className={`h-[44px] px-5 text-[14px] font-bold flex items-center gap-2 ${
                    stage3Status === "Running"
                      ? "bg-[#1A1A1A] text-[#555555] cursor-not-allowed"
                      : "bg-[#37F712] text-[#000000] hover:opacity-90"
                  }`}
                >
                  {stage3Status === "Running" ? (
                    <>
                      <Loader2 size={18} className="animate-spin" />
                      <span>Running… ({formatTimer(stage3Elapsed)})</span>
                    </>
                  ) : (
                    <>
                      <Play size={18} className="text-[#000000]" />
                      <span>Run Debate</span>
                    </>
                  )}
                </button>

                <button
                  onClick={() => setActiveScreen("STAGE_4")}
                  disabled={stage3Status !== "Done" || !brief}
                  className={`h-[44px] px-5 text-[14px] font-bold flex items-center gap-2 ${
                    stage3Status === "Done" && brief
                      ? "bg-[#37F712] text-[#000000] hover:opacity-90"
                      : "bg-[#1A1A1A] text-[#555555] cursor-not-allowed"
                  }`}
                >
                  <ArrowRight size={18} />
                  <span>Generate 1-Page Brief</span>
                </button>
              </div>
            </div>

            {stage3Status === "Not started" && debateAgents.length === 0 && !brief ? (
              <div className="bg-[#0B0F0B] border border-[#1E2A1E] p-10 flex items-center justify-center gap-2 text-[13px] text-[#A8A29E]">
                <Inbox size={20} className="text-[#555555]" />
                <span>No debate yet — click Run Debate to convene the 5-Agent Council.</span>
              </div>
            ) : (
              <>
                {/* Live Changing Conviction Probability Meter */}
                <div className="bg-[#0B0F0B] border border-[#1E2A1E] p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Activity size={16} className="text-[#37F712]" />
                      <span className="text-[11px] font-bold uppercase tracking-[1px] text-[#A8A29E]">
                        LIVE COUNCIL CONVICTION PROBABILITY
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      {liveConvictionDelta !== null && (
                        <span
                          className={`font-mono text-[12px] font-bold px-2 py-0.5 tabular-nums ${
                            liveConvictionDelta > 0
                              ? "bg-[#00E676] text-[#000000]"
                              : liveConvictionDelta < 0
                              ? "bg-[#FF3333] text-[#FFFFFF]"
                              : "bg-[#1E2A1E] text-[#A8A29E]"
                          }`}
                        >
                          {liveConvictionDelta > 0 ? `+${liveConvictionDelta}%` : `${liveConvictionDelta}%`}
                        </span>
                      )}
                      <span className="font-mono text-[26px] font-bold text-[#37F712] leading-none tabular-nums">
                        {liveConvictionProb}%
                      </span>
                    </div>
                  </div>
                  <div className="w-full h-[8px] bg-[#000000] border border-[#1E2A1E] overflow-hidden">
                    <div
                      className={`h-full transition-all duration-500 ${
                        liveConvictionProb >= 60
                          ? "bg-[#37F712]"
                          : liveConvictionProb >= 45
                          ? "bg-[#FBBF24]"
                          : "bg-[#FF3333]"
                      }`}
                      style={{ width: `${Math.max(0, Math.min(100, liveConvictionProb))}%` }}
                    />
                  </div>
                </div>

                {/* 5-Agent Council Roster (aostock/financial-agents personalities) */}
                <div className="grid grid-cols-5 gap-3">
                  {[
                    { id: "valuation_analyst", name: "Aswath Damodaran (NYU Stern Valuation)", role: "Intrinsic Value & ROIC", icon: "Calculator" },
                    { id: "disruptive_innovation_analyst", name: "Cathie Wood (Disruptive Innovation)", role: "Platform S-Curve & TAM", icon: "Lightbulb" },
                    { id: "market_sentiment_analyst", name: "Warren Buffett (Economic Moat & FCF)", role: "Pricing Power & Owner FCF", icon: "Users" },
                    { id: "technical_momentum_analyst", name: "Stanley Druckenmiller (Macro & Momentum)", role: "Earnings Inflection & Flows", icon: "TrendingUp" },
                    { id: "devil_advocate", name: "Michael Burry (Contrarian Devil's Advocate)", role: "Multiple & Margin Risk", icon: "Scale" },
                  ].map((roster) => {
                    const live = debateAgents.find((d) => d.analyst_id === roster.id);
                    const fallback = analystCards.find((a) => a.name === roster.name);
                    const stanceRaw = live?.signal || (fallback ? (fallback.stance === "BULL" ? "BULLISH" : fallback.stance === "BEAR" ? "BEARISH" : "NEUTRAL") : null);
                    const conv = live?.conviction ?? fallback?.conviction ?? null;
                    const IconComp =
                      roster.icon === "Calculator"
                        ? Calculator
                        : roster.icon === "Lightbulb"
                        ? Lightbulb
                        : roster.icon === "Users"
                        ? Users
                        : roster.icon === "TrendingUp"
                        ? TrendingUp
                        : Scale;

                    return (
                      <div
                        key={roster.id}
                        className={`bg-[#0B0F0B] border p-4 flex flex-col justify-between space-y-3 ${
                          live || fallback ? "border-[#1E2A1E]" : "border-[#1E2A1E]/60"
                        }`}
                      >
                        <div className="space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="w-8 h-8 bg-[#000000] border border-[#1E2A1E] flex items-center justify-center shrink-0">
                              <IconComp size={16} className="text-[#37F712]" />
                            </div>
                            {stanceRaw ? (
                              <span
                                className={`px-2 py-0.5 text-[10px] font-bold uppercase ${
                                  stanceRaw.includes("BULL")
                                    ? "bg-[#00E676] text-[#000000]"
                                    : stanceRaw.includes("BEAR")
                                    ? "bg-[#FF3333] text-[#FFFFFF]"
                                    : "bg-[#1E2A1E] text-[#A8A29E]"
                                }`}
                              >
                                {stanceRaw}
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 text-[10px] font-mono text-[#37F712] border border-[#1E2A1E] flex items-center gap-1">
                                <Loader2 size={10} className="animate-spin" />
                                <span>SPEAKING</span>
                              </span>
                            )}
                          </div>
                          <div className="text-[13px] font-bold text-[#E8E8E8] leading-snug">{roster.name}</div>
                          <div className="text-[11px] text-[#A8A29E]">{roster.role}</div>
                        </div>

                        <div className="pt-2 border-t border-[#1E2A1E] flex items-baseline justify-between">
                          <span className="text-[10px] uppercase tracking-[1px] text-[#A8A29E]">Conviction</span>
                          <span className="font-mono text-[18px] font-bold text-[#E8E8E8] tabular-nums">
                            {conv !== null ? `${conv}%` : "—"}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Live Sequential Debate Floor: Round 1 opening statements + Round 2 cross-examination */}
                <div className="bg-[#0B0F0B] border border-[#1E2A1E]">
                  <div className="px-4 py-2.5 border-b border-[#1E2A1E] flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Swords size={15} className="text-[#37F712]" />
                      <span className="text-[12px] font-bold uppercase tracking-[1px] text-[#E8E8E8]">
                        COUNCIL FLOOR — LIVE DEBATE TRANSCRIPT
                      </span>
                    </div>
                    <span className="font-mono text-[11px] text-[#A8A29E] tabular-nums">
                      {debateFeed.length > 0 ? debateFeed.length : analystCards.length} MESSAGES • {stage3Status === "Running" ? "LIVE" : "COMPLETE"}
                    </span>
                  </div>

                  <div ref={debateFloorRef} className="divide-y divide-[#1E2A1E] max-h-[480px] overflow-y-auto">
                    {(debateFeed.length > 0
                      ? debateFeed.map((a) => ({
                          id: a.id,
                          round: a.round || "R1",
                          name: a.analyst_name,
                          stance: a.signal,
                          conviction: a.conviction,
                          argument: a.thesis,
                          metric: a.key_metric,
                          replyTo: a.reply_to,
                          runningConv: a.running_conviction,
                          delta: a.conviction_delta,
                        }))
                      : analystCards.map((a, idx) => ({
                          id: String(idx),
                          round: "R1",
                          name: a.name,
                          stance: a.stance === "BULL" ? "BULLISH" : a.stance === "BEAR" ? "BEARISH" : "NEUTRAL",
                          conviction: a.conviction,
                          argument: a.argument,
                          metric: undefined,
                          replyTo: undefined,
                          runningConv: undefined,
                          delta: undefined,
                        }))
                    ).map((speaker, idx) => {
                      const IconComp =
                        speaker.name.includes("Damodaran") || speaker.name.includes("Valuation")
                          ? Calculator
                          : speaker.name.includes("Wood") || speaker.name.includes("Disruptive")
                          ? Lightbulb
                          : speaker.name.includes("Buffett") || speaker.name.includes("Sentiment")
                          ? Users
                          : speaker.name.includes("Druckenmiller") || speaker.name.includes("Technical")
                          ? TrendingUp
                          : Scale;
                      return (
                        <div key={speaker.id} className={`p-4 flex items-start gap-4 ${speaker.round === "R2" ? "bg-[#0B0F0B]" : "bg-[#000000]/40"}`}>
                          <div className="flex items-center gap-2.5 shrink-0 pt-0.5">
                            <span className={`font-mono text-[10px] font-bold px-1.5 py-0.5 border tabular-nums ${
                              speaker.round === "R2"
                                ? "border-[#37F712]/50 text-[#37F712]"
                                : "border-[#1E2A1E] text-[#A8A29E]"
                            }`}>
                              {speaker.round}·{String(idx + 1).padStart(2, "0")}
                            </span>
                            <div className="w-8 h-8 bg-[#0B0F0B] border border-[#1E2A1E] flex items-center justify-center">
                              <IconComp size={16} className="text-[#37F712]" />
                            </div>
                          </div>

                          <div className="flex-1 min-w-0 space-y-1.5">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-[13px] font-bold text-[#E8E8E8]">{speaker.name}</span>
                                {speaker.replyTo && (
                                  <span className="font-mono text-[11px] text-[#A8A29E]">
                                    → @{speaker.replyTo}
                                  </span>
                                )}
                                <span
                                  className={`px-2 py-0.5 text-[10px] font-bold uppercase ${
                                    speaker.stance.includes("BULL")
                                      ? "bg-[#00E676] text-[#000000]"
                                      : speaker.stance.includes("BEAR")
                                      ? "bg-[#FF3333] text-[#FFFFFF]"
                                      : "bg-[#1E2A1E] text-[#A8A29E]"
                                  }`}
                                >
                                  {speaker.stance}
                                </span>
                                <span className="font-mono text-[12px] font-bold text-[#37F712] tabular-nums">
                                  {speaker.conviction}%
                                </span>
                                {typeof speaker.runningConv === "number" && (
                                  <span className="font-mono text-[11px] text-[#A8A29E] tabular-nums">
                                    → Council {speaker.runningConv}%
                                    {typeof speaker.delta === "number" && speaker.delta !== 0
                                      ? ` (${speaker.delta > 0 ? `+${speaker.delta}` : speaker.delta}%)`
                                      : ""}
                                  </span>
                                )}
                              </div>
                              {speaker.metric && (
                                <span className="font-mono text-[11px] text-[#A8A29E] tabular-nums">
                                  {speaker.metric}
                                </span>
                              )}
                            </div>
                            <p className="text-[13px] text-[#E8E8E8] leading-relaxed whitespace-normal break-words">
                              &ldquo;{speaker.argument}&rdquo;
                            </p>
                          </div>
                        </div>
                      );
                    })}

                    {stage3Status === "Running" && !debateSummary && (
                      <div className="p-4 flex items-center gap-3 text-[12px] text-[#A8A29E]">
                        <Loader2 size={14} className="text-[#37F712] animate-spin" />
                        <span>
                          {debateFeed.length < 5
                            ? `Round 1 opening statements (${debateFeed.length}/5 speakers • ${formatTimer(stage3Elapsed)})…`
                            : `Round 2 live cross-examination & rebuttals (${debateFeed.length - 5}/5 exchanges • ${formatTimer(stage3Elapsed)})…`}
                        </span>
                      </div>
                    )}

                    {(debateSummary?.adversarial_rebuttal || brief?.devils_advocate_stop_out) && (
                      <div className="p-4 bg-[#141211] flex items-start gap-4">
                        <div className="flex items-center gap-2.5 shrink-0 pt-0.5">
                          <span className="font-mono text-[11px] text-[#FF3333] tabular-nums w-5">R2</span>
                          <div className="w-8 h-8 bg-[#000000] border border-[#FF3333]/50 flex items-center justify-center">
                            <Scale size={16} className="text-[#FF3333]" />
                          </div>
                        </div>
                        <div className="flex-1 min-w-0 space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="text-[12px] font-bold uppercase tracking-[1px] text-[#FF3333]">
                              ROUND 2 — DEVIL&apos;S ADVOCATE REBUTTAL &amp; SYNTHESIS
                            </span>
                          </div>
                          <p className="text-[13px] text-[#E8E8E8] leading-relaxed whitespace-normal break-words">
                            {debateSummary?.adversarial_rebuttal || brief?.devils_advocate_stop_out}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Result Bar */}
                {(debateSummary || brief) && (
                  <div className="bg-[#0B0F0B] border border-[#1E2A1E] p-4 flex items-center justify-between">
                    <div className="flex items-center gap-4">
                      <Scale size={18} className="text-[#37F712]" />
                      <span className="text-[16px] font-bold text-[#E8E8E8]">
                        Overall: {debateSummary?.action || brief?.recommendation}
                      </span>
                      <span className="font-mono text-[20px] font-bold text-[#37F712] tabular-nums">
                        Conviction {debateSummary?.overall_conviction !== undefined ? `${debateSummary.overall_conviction}%` : brief?.conviction_score}
                      </span>
                    </div>
                    <span className="text-[13px] text-[#A8A29E] font-mono tabular-nums">
                      Bull {debateSummary?.bull_votes ?? analystCards.filter((a) => a.stance === "BULL").length} / Bear {debateSummary?.bear_votes ?? analystCards.filter((a) => a.stance === "BEAR").length} / Neutral {debateSummary?.neutral_votes ?? analystCards.filter((a) => a.stance === "NEUTRAL").length}
                    </span>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* ================= STAGE 4: 1-PAGE BRIEF READY ================= */}
        {activeScreen === "STAGE_4" && (
          <div className="space-y-4">
            <div className="bg-[#0B0F0B] border border-[#1E2A1E] p-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileText size={18} className="text-[#37F712]" />
                <h2 className="text-[14px] font-bold text-[#E8E8E8] uppercase tracking-[1px]">
                  1-PAGE DILIGENCE BRIEF
                </h2>
              </div>

              {brief && (
                <div className="flex items-center gap-2">
                  <a
                    href={`${API_BASE}/api/download-pdf/${brief.ticker}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-[38px] px-4 bg-[#37F712] text-[#000000] text-[13px] font-bold flex items-center gap-2 hover:opacity-90"
                  >
                    <Download size={16} />
                    <span>Open / Download .pdf</span>
                  </a>
                  <button
                    onClick={() => window.print()}
                    className="h-[38px] px-4 bg-transparent border border-[#1E2A1E] hover:border-[#37F712] text-[#E8E8E8] text-[13px] font-semibold flex items-center gap-2"
                  >
                    <Printer size={16} />
                    <span>Print View</span>
                  </button>
                  <button
                    onClick={handleDownloadDocx}
                    className="h-[38px] px-4 bg-transparent border border-[#1E2A1E] hover:border-[#37F712] text-[#E8E8E8] text-[13px] font-semibold flex items-center gap-2"
                  >
                    <Download size={16} />
                    <span>Download .docx</span>
                  </button>
                  <button
                    onClick={handleDownloadMd}
                    className="h-[38px] px-4 bg-transparent border border-[#1E2A1E] hover:border-[#37F712] text-[#E8E8E8] text-[13px] font-semibold flex items-center gap-2"
                  >
                    <FileDown size={16} />
                    <span>Download .md</span>
                  </button>
                  <button
                    onClick={handleCopyBrief}
                    className="h-[38px] px-4 bg-transparent border border-[#1E2A1E] hover:border-[#37F712] text-[#E8E8E8] text-[13px] font-semibold flex items-center gap-2"
                  >
                    {copied ? <Check size={16} className="text-[#00E676]" /> : <Copy size={16} />}
                    <span>{copied ? "Copied" : "Copy Brief"}</span>
                  </button>
                </div>
              )}
            </div>

            {!brief ? (
              <div className="bg-[#0B0F0B] border border-[#1E2A1E] p-10 flex items-center justify-center gap-2 text-[13px] text-[#A8A29E]">
                <Inbox size={20} className="text-[#555555]" />
                <span>No brief yet — complete Stage 3 Debate first.</span>
              </div>
            ) : (
              <div className="bg-[#0B0F0B] border border-[#1E2A1E] p-6 space-y-5">
                {/* Verdict Row */}
                <div className="border-b border-[#1E2A1E] pb-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-4">
                      <span className={`px-3 py-1 text-[16px] font-bold ${
                        brief.recommendation.includes("BUY")
                          ? "bg-[#00E676] text-[#000000]"
                          : brief.recommendation.includes("SELL") || brief.recommendation.includes("SHORT")
                          ? "bg-[#FF3333] text-[#FFFFFF]"
                          : "bg-[#FBBF24] text-[#000000]"
                      }`}>
                        {brief.recommendation.includes("BUY") ? "BUY" : brief.recommendation.includes("SELL") || brief.recommendation.includes("SHORT") ? "SELL" : "HOLD"}
                      </span>
                      <span className="font-mono text-[24px] font-bold text-[#E8E8E8] tabular-nums">
                        {convictionPct}% conviction
                      </span>
                    </div>

                    <div className="font-mono text-[14px] text-[#E8E8E8] tabular-nums">
                      Target: {brief.target_price} ({brief.implied_upside}) • Current: {brief.current_price}
                    </div>
                  </div>

                  {/* Required plain-English conviction line */}
                  <div className="flex items-start gap-2 text-[13px] text-[#E8E8E8]">
                    <Info size={16} className="text-[#37F712] mt-0.5 shrink-0" />
                    <span>
                      {convictionPct}% conviction is the debate council&apos;s confidence in its thesis, not an {convictionPct}% chance of making money. This brief is research to read before deciding anything.
                    </span>
                  </div>
                </div>

                {/* Executive Summary */}
                <div className="space-y-1">
                  <div className="text-[11px] font-bold tracking-[1px] text-[#A8A29E] uppercase">EXECUTIVE SUMMARY</div>
                  <p className="text-[13px] text-[#E8E8E8] leading-relaxed">{brief.executive_summary}</p>
                </div>

                {/* Bull vs Bear */}
                <div className="grid grid-cols-2 gap-4">
                  <div className="bg-[#000000] border border-[#1E2A1E] p-4 space-y-2">
                    <div className="text-[11px] font-bold tracking-[1px] text-[#00E676] uppercase">BULL CASE</div>
                    <ul className="space-y-1.5 text-[13px] text-[#E8E8E8]">
                      {(brief.bull_points || []).map((pt, i) => (
                        <li key={i}>• {pt}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="bg-[#000000] border border-[#1E2A1E] p-4 space-y-2">
                    <div className="text-[11px] font-bold tracking-[1px] text-[#FF3333] uppercase">BEAR CASE</div>
                    <ul className="space-y-1.5 text-[13px] text-[#E8E8E8]">
                      {(brief.bear_points || []).map((pt, i) => (
                        <li key={i}>• {pt}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                {/* Primary Diligence */}
                <div className="bg-[#141211] border border-[#1E2A1E] p-4 space-y-1">
                  <div className="text-[11px] font-bold tracking-[1px] text-[#37F712] uppercase">PRIMARY DILIGENCE CHANNEL CHECKS</div>
                  <p className="text-[13px] text-[#E8E8E8]">{brief.primary_diligence_takeaways}</p>
                </div>

                {/* Stop-Out Criterion */}
                <div className="bg-[#000000] border border-[#1E2A1E] p-3 flex items-start gap-2 text-[13px] text-[#E8E8E8]">
                  <AlertTriangle size={16} className="text-[#FBBF24] mt-0.5 shrink-0" />
                  <span>{brief.devils_advocate_stop_out}</span>
                </div>

                {/* Citations [1]-[5] */}
                <div className="pt-3 border-t border-[#1E2A1E] space-y-2">
                  <div className="text-[11px] font-bold tracking-[1px] text-[#A8A29E] uppercase">CITATIONS</div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {(brief.citations || []).map((c) => {
                      const url =
                        c.id === 1
                          ? publicFinancials?.sec_balance_url || secUrl
                          : c.id === 2
                          ? publicEarnings?.quarterly_intelligence?.[0]?.sec_filing_url || publicFinancials?.sec_roic_url || secUrl
                          : c.id === 4
                          ? publicFinancials?.sec_risk_url || secUrl
                          : c.type === "Primary"
                          ? leads.find((l) => l.source_url)?.source_url || secUrl
                          : `https://finance.yahoo.com/quote/${activeTicker}/analysis#:~:text=Earnings%20Estimate`;
                      const isSecDoc = url.includes("sec.gov/Archives/edgar/data/");
                      const citTerms =
                        c.id === 1
                          ? ["Total assets", "Income from operations", "operating activities", "Total stockholders"]
                          : c.id === 2
                          ? ["Net revenues", "Gross profit", "Income from operations", "Net income"]
                          : ["Item 1A", "Risk Factors"];
                      return isSecDoc ? (
                        <button
                          key={c.id}
                          onClick={() => openSecEvidence(`[${c.id}] ${c.source}`, url, citTerms)}
                          className="p-2 bg-[#000000] border border-[#1E2A1E] hover:border-[#37F712] flex items-center justify-between gap-2 text-[12px] text-[#E8E8E8] text-left cursor-pointer"
                        >
                          <span className="font-mono">
                            [{c.id}] ({c.type}) {c.source}
                          </span>
                          <ExternalLink size={14} className="text-[#37F712] shrink-0" />
                        </button>
                      ) : (
                        <a
                          key={c.id}
                          href={url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-2 bg-[#000000] border border-[#1E2A1E] hover:border-[#37F712] flex items-center justify-between gap-2 text-[12px] text-[#E8E8E8]"
                        >
                          <span className="font-mono">
                            [{c.id}] ({c.type}) {c.source}
                          </span>
                          <ExternalLink size={14} className="text-[#37F712] shrink-0" />
                        </a>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      {/* SEC FILING EVIDENCE VIEWER MODAL (Multi-Highlight + Prev/Next Clicker) */}
      {evidenceViewer && (
        <div className="fixed inset-0 z-50 bg-[#000000]/90 flex flex-col p-4">
          <div className="bg-[#0B0F0B] border border-[#37F712] flex flex-col flex-1 min-h-0">
            {/* Top Bar with Prev / Next clicker */}
            <div className="px-4 py-2.5 border-b border-[#1E2A1E] flex flex-wrap items-center justify-between gap-3 bg-[#000000]">
              <div className="flex items-center gap-3 min-w-0">
                <FileText size={16} className="text-[#37F712] shrink-0" />
                <span className="text-[13px] font-bold text-[#E8E8E8] truncate">
                  {evidenceViewer.title}
                </span>
                <span className="font-mono text-[12px] px-2 py-0.5 bg-[#0B0F0B] border border-[#1E2A1E] text-[#37F712] tabular-nums shrink-0">
                  {evidenceViewer.total > 0
                    ? `Match ${evidenceViewer.activeIndex + 1} of ${evidenceViewer.total}`
                    : "Indexing highlights…"}
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={() => iframeRef.current?.contentWindow?.postMessage({ type: "SEC_HL_PREV" }, "*")}
                  disabled={evidenceViewer.total === 0}
                  className="h-[32px] px-3 bg-[#0B0F0B] border border-[#1E2A1E] hover:border-[#37F712] text-[#E8E8E8] text-[12px] font-bold flex items-center gap-1 disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft size={14} />
                  <span>Prev</span>
                </button>
                <button
                  onClick={() => iframeRef.current?.contentWindow?.postMessage({ type: "SEC_HL_NEXT" }, "*")}
                  disabled={evidenceViewer.total === 0}
                  className="h-[32px] px-3 bg-[#37F712] text-[#000000] text-[12px] font-bold flex items-center gap-1 hover:opacity-90 disabled:opacity-40 cursor-pointer"
                >
                  <span>Next</span>
                  <ChevronRight size={14} />
                </button>
                <a
                  href={evidenceViewer.secUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-[32px] px-3 bg-transparent border border-[#1E2A1E] hover:border-[#37F712] text-[#A8A29E] hover:text-[#E8E8E8] text-[12px] flex items-center gap-1"
                >
                  <span>Open SEC.gov</span>
                  <ExternalLink size={12} />
                </a>
                <button
                  onClick={() => setEvidenceViewer(null)}
                  className="h-[32px] w-[32px] bg-[#141211] border border-[#1E2A1E] hover:border-[#FF3333] text-[#E8E8E8] flex items-center justify-center cursor-pointer"
                  aria-label="Close"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            {/* Highlighted Term Chips */}
            <div className="px-4 py-2 border-b border-[#1E2A1E] bg-[#0B0F0B] flex items-center gap-2 flex-wrap">
              <span className="text-[10px] font-bold uppercase tracking-[1px] text-[#A8A29E] mr-1">
                HIGHLIGHTS:
              </span>
              {evidenceViewer.terms.map((t) => {
                const isActive = evidenceViewer.activeTerm.toLowerCase() === t.toLowerCase();
                return (
                  <button
                    key={t}
                    onClick={() =>
                      iframeRef.current?.contentWindow?.postMessage({ type: "SEC_HL_JUMP_TERM", term: t }, "*")
                    }
                    className={`px-2 py-0.5 text-[11px] font-mono border cursor-pointer ${
                      isActive
                        ? "bg-[#37F712] text-[#000000] border-[#37F712] font-bold"
                        : "bg-[#000000] text-[#E8E8E8] border-[#1E2A1E] hover:border-[#37F712]"
                    }`}
                  >
                    {t}
                  </button>
                );
              })}
            </div>

            {/* Highlighted SEC Filing Frame */}
            <iframe
              ref={iframeRef}
              src={`${API_BASE}/api/sec-document?url=${encodeURIComponent(evidenceViewer.secUrl.split("#")[0])}&terms=${encodeURIComponent(evidenceViewer.terms.join("|"))}`}
              className="flex-1 w-full bg-[#FFFFFF]"
              title={evidenceViewer.title}
            />
          </div>
        </div>
      )}

      {/* FOOTER (32px, #000000, top border 1px #1E2A1E) */}
      <footer className="h-[32px] bg-[#000000] border-t border-[#1E2A1E] px-4 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2 text-[12px] text-[#A8A29E]">
          <Phone size={14} className="text-[#A8A29E]" />
          <Sparkles size={14} className="text-[#A8A29E]" />
          <Database size={14} className="text-[#A8A29E]" />
          <span>Vapi • Mistral Large • SQLite</span>
        </div>
        <span className="font-mono text-[11px] text-[#A8A29E]">NYU Student Investor Diligence Desk</span>
      </footer>
    </div>
  );
}
