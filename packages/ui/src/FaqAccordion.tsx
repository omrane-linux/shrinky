import React from 'react';
import { ChevronDown } from 'lucide-react';
import type { ToolFaq } from '@shrinkto/types';

export interface FaqAccordionProps {
  items: ToolFaq[];
}

export function FaqAccordion({ items }: FaqAccordionProps) {
  if (items.length === 0) return null;

  return (
    <div className="divide-y divide-[var(--border-ink)] rounded-[12px] border border-[var(--border-ink)] bg-[var(--bg-surface)]">
      {items.map((item, idx) => (
        <details key={idx} className="group px-4 py-3 sm:px-6 sm:py-4">
          <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-4 font-heading text-base font-semibold text-[var(--text-ink)]">
            <span>{item.q}</span>
            <ChevronDown
              className="h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform duration-150 group-open:rotate-180"
              aria-hidden="true"
            />
          </summary>
          <p className="pt-2 pb-1 text-sm leading-relaxed text-[var(--text-muted)]">{item.a}</p>
        </details>
      ))}
    </div>
  );
}
