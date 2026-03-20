"use client";
import Link from "next/link";

export function Header() {
  return (
    <header className="h-12 flex items-center justify-between px-4" style={{ background: 'var(--surface-1)', borderBottom: '1px solid var(--surface-3)' }}>
      <div className="flex items-center gap-3">
        <Link href="/" className="font-bold text-lg" style={{ color: 'var(--accent)' }}>AI Teams</Link>
      </div>
      <div className="flex gap-2">
        <Link href="/docs" className="text-xs px-3 py-1 rounded" style={{ background: 'var(--surface-2)', color: 'var(--text-secondary)' }}>使用文档</Link>
        <button className="text-xs px-3 py-1 rounded" style={{ background: 'var(--surface-2)', color: 'var(--text-secondary)' }}>Settings</button>
        <button className="text-xs px-3 py-1 rounded" style={{ background: 'var(--surface-2)', color: 'var(--text-secondary)' }}>API Keys</button>
      </div>
    </header>
  );
}
