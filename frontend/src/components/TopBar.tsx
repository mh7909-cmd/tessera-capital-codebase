"use client";

import { useEffect, useState } from "react";
import { Terminal, Clock, Database } from "lucide-react";

interface TopBarProps {
  activeTicker: string;
  companyName: string;
}

export default function TopBar({ activeTicker, companyName }: TopBarProps) {
  const [liveClock, setLiveClock] = useState<string>("--:--:--");

  useEffect(() => {
    const update = () => setLiveClock(new Date().toTimeString().slice(0, 8));
    update();
    const t = setInterval(update, 1000);
    return () => clearInterval(t);
  }, []);

  return (
    <header className="h-[48px] bg-[#000000] border-b border-[#1E2A1E] px-4 flex items-center justify-between shrink-0">
      <div className="flex items-center gap-2.5">
        <Terminal size={18} className="text-[#37F712]" />
        <span className="text-[14px] font-bold tracking-[1px] text-[#E8E8E8] uppercase">
          NYU STUDENT INVESTOR DILIGENCE DESK
        </span>
      </div>

      <div className="font-mono text-[14px] text-[#E8E8E8] tabular-nums">
        {activeTicker ? `${activeTicker}${companyName && companyName !== activeTicker ? ` — ${companyName}` : ""}` : "NO TARGET SELECTED"}
      </div>

      <div className="flex items-center gap-5">
        <div className="flex items-center gap-1.5 text-[#A8A29E]">
          <Clock size={16} />
          <span className="font-mono text-[13px] tabular-nums">{liveClock}</span>
        </div>
        <div className="flex items-center gap-1.5 text-[#A8A29E]">
          <Database size={16} />
          <span className="text-[12px]">SEC EDGAR • Yahoo Finance</span>
        </div>
      </div>
    </header>
  );
}
