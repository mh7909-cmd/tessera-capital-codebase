import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "NYU Student Investor Diligence Desk",
  description: "OpenTerminal Equity Research & Primary Diligence Terminal",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased" suppressHydrationWarning>
      <body className="min-h-full bg-[#000000] text-[#E8E8E8] flex flex-col" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
