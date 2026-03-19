"use client";
import Link from "next/link";

export function Header() {
  return (
    <header className="h-12 bg-slate-950 border-b border-slate-800 flex items-center justify-between px-4">
      <div className="flex items-center gap-3">
        <Link href="/" className="text-blue-400 font-bold text-lg">AI Teams</Link>
      </div>
      <div className="flex gap-2">
        <Link href="/docs" className="text-xs bg-slate-800 text-slate-400 px-3 py-1 rounded hover:text-blue-400">使用文档</Link>
        <button className="text-xs bg-slate-800 text-slate-400 px-3 py-1 rounded">Settings</button>
        <button className="text-xs bg-slate-800 text-slate-400 px-3 py-1 rounded">API Keys</button>
      </div>
    </header>
  );
}
