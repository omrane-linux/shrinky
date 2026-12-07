'use client';

import React from 'react';
import { Copy, KeyRound, Plus, Trash2 } from 'lucide-react';
import type { ApiKeySummary } from '@shrinkto/types';

export interface ApiKeyManagerProps {
  keys: ApiKeySummary[];
  revealedSecret?: string | null;
  onCreateKey: (label: string) => void;
  onRevokeKey: (id: string) => void;
  disabled?: boolean;
}

export function ApiKeyManager({
  keys,
  revealedSecret,
  onCreateKey,
  onRevokeKey,
  disabled = false,
}: ApiKeyManagerProps) {
  const [label, setLabel] = React.useState('');
  const [copied, setCopied] = React.useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = label.trim() || 'Default key';
    onCreateKey(trimmed);
    setLabel('');
  };

  return (
    <section className="space-y-4 rounded-[12px] border border-[var(--border-ink)] bg-[var(--bg-surface)] p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-heading text-xl font-bold text-[var(--text-ink)]">API keys</h2>
          <p className="text-xs text-[var(--text-muted)]">
            Keys are hashed on creation and shown only once. Free keys use standard rate limits.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="flex flex-wrap gap-2">
        <label htmlFor="api-key-label" className="sr-only">
          Key label
        </label>
        <input
          id="api-key-label"
          type="text"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="Key label (e.g. Claude Desktop)"
          maxLength={64}
          disabled={disabled}
          className="h-12 min-w-[200px] flex-1 rounded-[10px] border border-[var(--border-ink-strong)] bg-[var(--bg-paper)] px-3 text-sm text-[var(--text-ink)]"
        />
        <button
          type="submit"
          disabled={disabled}
          className="inline-flex min-h-[48px] items-center gap-2 rounded-[12px] bg-[var(--accent)] px-5 text-sm font-semibold text-[var(--accent-ink)] hover:opacity-90 disabled:opacity-50"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Create API key
        </button>
      </form>

      {revealedSecret && (
        <div className="space-y-2 rounded-[10px] border border-[var(--success)]/40 bg-[var(--success-bg)] p-3">
          <p className="text-xs font-semibold text-[var(--text-ink)]">
            Copy this key now — it will not be shown again:
          </p>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <code className="font-mono-num break-all text-xs text-[var(--text-ink)]">
              {revealedSecret}
            </code>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(revealedSecret);
                setCopied(true);
                setTimeout(() => setCopied(false), 1800);
              }}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[8px] border border-[var(--border-ink-strong)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-ink)]"
            >
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
        </div>
      )}

      {keys.length === 0 ? (
        <p className="text-sm text-[var(--text-muted)]">No API keys created yet.</p>
      ) : (
        <div className="divide-y divide-[var(--border-ink)] rounded-[10px] border border-[var(--border-ink)] bg-[var(--bg-paper)]">
          {keys.map((item) => (
            <div
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
            >
              <div className="flex items-center gap-3">
                <KeyRound className="h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
                <div>
                  <p className="font-medium text-[var(--text-ink)]">{item.label}</p>
                  <p className="font-mono-num text-xs text-[var(--text-muted)]">
                    {item.prefix}•••••••• · Created {item.createdAt.slice(0, 10)}
                    {item.revokedAt ? ' · Revoked' : ''}
                  </p>
                </div>
              </div>
              {!item.revokedAt && (
                <button
                  type="button"
                  onClick={() => onRevokeKey(item.id)}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[8px] border border-[var(--border-ink-strong)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--error)] hover:bg-[var(--error-bg)]"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Revoke
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
