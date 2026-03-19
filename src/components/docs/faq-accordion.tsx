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
        <div key={i} className="border border-slate-700 rounded-lg">
          <button
            onClick={() => setOpenIndex(openIndex === i ? null : i)}
            className="w-full text-left px-4 py-3 flex justify-between items-center hover:bg-slate-800 rounded-lg"
            aria-expanded={openIndex === i}
          >
            <span className="font-medium">{item.question}</span>
            <span className="text-slate-400 text-sm">{openIndex === i ? "▲" : "▼"}</span>
          </button>
          {openIndex === i && (
            <div className="px-4 pb-3 text-sm text-slate-400">{item.answer}</div>
          )}
        </div>
      ))}
    </div>
  );
}
