"use client";

import { ExternalLink } from "lucide-react";

interface QuoteWidgetProps {
  ticker: string;
  financials: any;
}

export default function QuoteWidget({ ticker, financials }: QuoteWidgetProps) {
  if (!financials) {
    return (
      <div className="p-3 bg-[#0B0F0B] border border-[#1E2A1E] text-[12px] text-[#A8A29E]">
        {ticker ? `Run Stage 1 to load live ${ticker} quote & multiples.` : "Run Stage 1 to load live quote & multiples."}
      </div>
    );
  }

  const fmtVal = (v: any, suffix = "") =>
    v !== null && v !== undefined ? `${v}${suffix}` : "N/A";
  const fmtBillions = (v: any) =>
    v !== null && v !== undefined
      ? v < 0
        ? `-$${(Math.abs(v) / 1e9).toFixed(2)}B`
        : `$${(v / 1e9).toFixed(2)}B`
      : "N/A";

  const rows: Array<[string, string]> = [
    ["Last Price", `$${Number(financials.current_price ?? 0).toFixed(2)}`],
    ["Market Cap", fmtBillions(financials.market_cap)],
    ["P/E (ttm)", fmtVal(financials.pe_ratio, "x")],
    ["EV / EBITDA", fmtVal(financials.ev_ebitda, "x")],
    ["ROIC", fmtVal(financials.roic_pct, "%")],
    ["Altman Z", fmtVal(financials.altman_z)],
    ["Free Cash Flow", fmtBillions(financials.free_cash_flow)],
    ["Solvency", financials.solvency_status || "N/A"],
  ];

  return (
    <div className="bg-[#0B0F0B] border border-[#1E2A1E] p-3">
      <div className="flex items-baseline justify-between gap-3 mb-2 border-b border-[#1E2A1E] pb-2">
        <div className="flex items-baseline gap-3">
          <span className="font-mono text-[20px] font-bold text-[#E8E8E8] tabular-nums">
            ${Number(financials.current_price ?? 0).toFixed(2)}
          </span>
          <span className="text-[12px] text-[#37F712] font-mono">
            {ticker} — {financials.company_name || ticker}
          </span>
        </div>
        <a
          href={`${financials.yahoo_url || `https://finance.yahoo.com/quote/${ticker}`}#:~:text=${encodeURIComponent(Number(financials.current_price ?? 0).toFixed(2))}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-[11px] font-mono text-[#37F712] hover:underline"
        >
          <span>{financials.source || "SEC EDGAR • Yahoo Finance"}</span>
          <ExternalLink size={12} />
        </a>
      </div>

      <div className="grid grid-cols-4 gap-x-6 font-mono text-[12px]">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between border-b border-[#1E2A1E] py-1">
            <span className="text-[#A8A29E]">{label}</span>
            <span className="text-[#E8E8E8] font-semibold tabular-nums">{value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
