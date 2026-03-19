"use client";

export function Header() {
  return (
    <header className="h-12 bg-slate-950 border-b border-slate-800 flex items-center justify-between px-4">
      <div className="flex items-center gap-3">
        <span className="text-blue-400 font-bold text-lg">AI Teams</span>
      </div>
      <div className="flex gap-2">
        <button className="text-xs bg-slate-800 text-slate-400 px-3 py-1 rounded">Settings</button>
        <button className="text-xs bg-slate-800 text-slate-400 px-3 py-1 rounded">API Keys</button>
      </div>
    </header>
  );
}
