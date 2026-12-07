import React from 'react';
import { AlertCircle, RotateCcw } from 'lucide-react';

export interface ErrorStateProps {
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryHref?: string;
  secondaryLabel?: string;
}

export function ErrorState({
  title,
  message,
  actionLabel = 'Try again',
  onAction,
  secondaryHref,
  secondaryLabel,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className="rounded-[12px] border border-[var(--error)]/40 bg-[var(--error-bg)] p-4 sm:p-5"
    >
      <div className="flex items-start gap-3">
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[var(--error)]" aria-hidden="true" />
        <div className="space-y-2">
          <p className="font-heading text-base font-semibold text-[var(--text-ink)]">{title}</p>
          <p className="text-sm text-[var(--text-muted)]">{message}</p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            {onAction && (
              <button
                type="button"
                onClick={onAction}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-[10px] border border-[var(--border-ink-strong)] bg-[var(--bg-surface)] px-4 text-sm font-medium text-[var(--text-ink)] hover:bg-[var(--bg-subtle)]"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                {actionLabel}
              </button>
            )}
            {secondaryHref && secondaryLabel && (
              <a
                href={secondaryHref}
                className="inline-flex min-h-[44px] items-center rounded-[10px] bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--accent-ink)]"
              >
                {secondaryLabel}
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
