"use client";
import { useState } from "react";

interface FaqItem {
  question: string;
  answer: string;
}

export function FaqAccordion({ items }: { items: FaqItem[] }) {
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  return (
    <div className="space-y-2">
      {items.map((item, i) => (
        <div key={i} className="rounded-lg" style={{ border: '1px solid var(--surface-3)' }}>
          <button
            onClick={() => setOpenIndex(openIndex === i ? null : i)}
            className="w-full text-left px-4 py-3 flex justify-between items-center rounded-lg"
            style={{ color: 'var(--text-primary)' }}
            onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.background = 'var(--surface-2)'; }}
            onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = 'transparent'; }}
            aria-expanded={openIndex === i}
          >
            <span className="font-medium">{item.question}</span>
            <span className="text-sm" style={{ color: 'var(--text-muted)' }}>{openIndex === i ? "▲" : "▼"}</span>
          </button>
          {openIndex === i && (
            <div className="px-4 pb-3 text-sm" style={{ color: 'var(--text-secondary)' }}>{item.answer}</div>
          )}
        </div>
      ))}
    </div>
  );
}
