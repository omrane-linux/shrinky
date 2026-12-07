import React from 'react';

export interface ProgressBarProps {
  percent: number;
  label?: string;
}

export function ProgressBar({ percent, label = 'Shrinking your file...' }: ProgressBarProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));

  return (
    <div
      className="rounded-[12px] border border-[var(--border-ink)] bg-[var(--bg-surface)] p-4"
      role="status"
      aria-live="polite"
    >
      <div className="mb-2 flex items-center justify-between text-sm">
        <span className="font-medium text-[var(--text-ink)]">{label}</span>
        <span className="font-mono-num text-[var(--text-muted)]">{clamped}%</span>
      </div>
      <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
        <div
          className="h-full rounded-full bg-[var(--accent)] transition-[width] duration-150"
          style={{ width: `${clamped}%` }}
        />
      </div>
    </div>
  );
}
