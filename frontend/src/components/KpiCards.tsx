"use client";

import {
  DollarSign, Calculator, BarChart3, Percent,
  ShieldCheck, ShieldAlert, ShieldX, Banknote
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

interface KpiCardsProps {
  financials: any;
  fetchDate: string;
}

export default function KpiCards({ financials, fetchDate }: KpiCardsProps) {
  const zVal = financials?.altman_z;
  const zZone: "Safe" | "Grey" | "Distress" | null =
    zVal !== undefined && zVal !== null
      ? zVal > 2.99
        ? "Safe"
        : zVal >= 1.81
        ? "Grey"
        : "Distress"
      : null;

  const cards = [
    {
      label: "PRICE",
      icon: <DollarSign size={16} className="text-[#37F712]" />,
      value: financials ? `$${Number(financials.current_price ?? 0).toFixed(2)}` : null,
      valColor: "text-[#E8E8E8]",
    },
    {
      label: "P/E",
      icon: <Calculator size={16} className="text-[#37F712]" />,
      value: financials
        ? financials.pe_ratio !== null && financials.pe_ratio !== undefined
          ? `${financials.pe_ratio}x`
          : "N/A"
        : null,
      valColor: "text-[#E8E8E8]",
    },
    {
      label: "EV/EBITDA",
      icon: <BarChart3 size={16} className="text-[#37F712]" />,
      value: financials
        ? financials.ev_ebitda !== null && financials.ev_ebitda !== undefined
          ? `${financials.ev_ebitda}x`
          : "N/A"
        : null,
      valColor: "text-[#E8E8E8]",
    },
    {
      label: "ROIC",
      icon: <Percent size={16} className="text-[#37F712]" />,
      value: financials
        ? financials.roic_pct !== null && financials.roic_pct !== undefined
          ? `${financials.roic_pct}%`
          : "N/A"
        : null,
      valColor: (financials?.roic_pct ?? 0) >= 0 ? "text-[#00E676]" : "text-[#FF3333]",
    },
    {
      label: "ALTMAN Z",
      icon:
        zZone === "Grey" ? (
          <ShieldAlert size={16} className="text-[#FBBF24]" />
        ) : zZone === "Distress" ? (
          <ShieldX size={16} className="text-[#FF3333]" />
        ) : (
          <ShieldCheck size={16} className="text-[#37F712]" />
        ),
      value: financials ? `${zVal ?? "N/A"}` : null,
      valColor: "text-[#E8E8E8]",
      badge: zZone,
    },
    {
      label: "FCF",
      icon: <Banknote size={16} className="text-[#37F712]" />,
      value: financials
        ? financials.free_cash_flow !== null && financials.free_cash_flow !== undefined
          ? financials.free_cash_flow < 0
            ? `-$${(Math.abs(financials.free_cash_flow) / 1e9).toFixed(2)}B`
            : `$${(financials.free_cash_flow / 1e9).toFixed(2)}B`
          : "N/A"
        : null,
      valColor: (financials?.free_cash_flow ?? 0) >= 0 ? "text-[#E8E8E8]" : "text-[#FF3333]",
    },
  ];

  return (
    <div className="grid grid-cols-6 gap-3">
      {cards.map((c) => (
        <Card
          key={c.label}
          className="bg-[#0B0F0B] border border-[#1E2A1E] ring-0 p-4 flex flex-col justify-between gap-2 shadow-none"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold tracking-[1px] text-[#A8A29E] uppercase">
              {c.label}
            </span>
            {c.icon}
          </div>

          {c.value !== null ? (
            <div className="flex items-center gap-2">
              <span className={`font-mono text-[28px] font-bold leading-none tabular-nums ${c.valColor}`}>
                {c.value}
              </span>
              {c.badge && (
                <Badge
                  className={`px-1.5 py-0.5 text-[11px] font-bold border-0 ${
                    c.badge === "Safe"
                      ? "bg-[#00E676] text-[#000000]"
                      : c.badge === "Grey"
                      ? "bg-[#FBBF24] text-[#000000]"
                      : "bg-[#FF3333] text-[#FFFFFF]"
                  }`}
                >
                  {c.badge}
                </Badge>
              )}
            </div>
          ) : (
            <div className="space-y-0.5">
              <div className="font-mono text-[28px] font-bold text-[#555555] leading-none">—</div>
              <div className="text-[12px] text-[#A8A29E]">Run Stage 1 to load</div>
            </div>
          )}

          <div className="font-mono text-[11px] text-[#A8A29E]">
            {financials ? `SEC EDGAR • Yahoo Finance • ${fetchDate}` : "SEC EDGAR • Yahoo Finance"}
          </div>
        </Card>
      ))}
    </div>
  );
}
