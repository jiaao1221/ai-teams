import type { Metadata } from "next";
import "./globals.css";
import { Header } from "@/components/common/header";

export const metadata: Metadata = {
  title: "AI Teams",
  description: "Visual AI team platform for end-to-end software development",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="bg-slate-950 text-slate-200 min-h-screen flex flex-col">
        <Header />
        <main className="flex-1 flex">{children}</main>
      </body>
    </html>
  );
}
