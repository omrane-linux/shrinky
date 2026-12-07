import React from 'react';
import { ArrowRight } from 'lucide-react';

export interface BeforeAfterSizeProps {
  originalKB: number;
  finalKB: number;
}

function formatKB(kb: number): string {
  if (kb >= 1024) {
    return `${(kb / 1024).toFixed(2)} MB`;
  }
  return `${kb} KB`;
}

export function BeforeAfterSize({ originalKB, finalKB }: BeforeAfterSizeProps) {
  const savedPct =
    originalKB > 0 ? Math.max(0, Math.round(((originalKB - finalKB) / originalKB) * 100)) : 0;

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-[10px] border border-[var(--border-ink)] bg-[var(--bg-paper)] px-3 py-2">
      <span className="font-mono-num text-sm text-[var(--text-muted)] line-through">
        {formatKB(originalKB)}
      </span>
      <ArrowRight className="h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />
      <span className="font-mono-num text-base font-bold text-[var(--text-ink)]">
        {formatKB(finalKB)}
      </span>
      {savedPct > 0 && (
        <span className="font-mono-num rounded-md bg-[var(--success-bg)] px-2 py-0.5 text-xs font-semibold text-[var(--success)]">
          -{savedPct}%
        </span>
      )}
    </div>
  );
}
