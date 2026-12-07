import React from 'react';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

export interface ToastProps {
  tone?: 'success' | 'warning' | 'error' | 'info';
  message: string;
  onDismiss?: () => void;
}

export function Toast({ tone = 'info', message, onDismiss }: ToastProps) {
  const Icon =
    tone === 'success' ? CheckCircle2 : tone === 'warning' || tone === 'error' ? AlertTriangle : Info;

  const toneClass =
    tone === 'success'
      ? 'border-[var(--success)]/40 bg-[var(--success-bg)] text-[var(--text-ink)]'
      : tone === 'warning'
        ? 'border-[var(--warning)]/40 bg-[var(--warning-bg)] text-[var(--text-ink)]'
        : tone === 'error'
          ? 'border-[var(--error)]/40 bg-[var(--error-bg)] text-[var(--text-ink)]'
          : 'border-[var(--border-ink-strong)] bg-[var(--bg-surface)] text-[var(--text-ink)]';

  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex items-center justify-between gap-3 rounded-[12px] border px-4 py-3 text-sm ${toneClass}`}
    >
      <div className="flex items-center gap-2.5">
        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{message}</span>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] hover:bg-[var(--bg-subtle)]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
