import React from 'react';

export interface AdSlotProps {
  label?: string;
}

/**
 * Fixed-height reserved slot below the main tool interaction to prevent layout shift.
 */
export function AdSlot({ label = 'Sponsor slot (reserved 90px)' }: AdSlotProps) {
  return (
    <aside
      aria-label="Advertisement slot"
      className="flex h-[90px] w-full items-center justify-center rounded-[12px] border border-dashed border-[var(--border-ink)] bg-[var(--bg-subtle)]/50 text-xs text-[var(--text-muted)]"
    >
      {label}
    </aside>
  );
}
