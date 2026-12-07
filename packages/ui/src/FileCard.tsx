import React from 'react';
import { FileText, Image as ImageIcon, FileSpreadsheet, X } from 'lucide-react';
import type { FileKind } from '@shrinkto/types';

export function formatBytesLabel(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) {
    return `${kb < 100 ? (Math.round(kb * 10) / 10).toFixed(1) : Math.round(kb)} KB`;
  }
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB`;
}

export interface FileCardProps {
  name: string;
  sizeBytes: number;
  kind: FileKind;
  previewUrl?: string;
  onRemove?: () => void;
}

export function FileCard({ name, sizeBytes, kind, previewUrl, onRemove }: FileCardProps) {
  const Icon = kind === 'image' ? ImageIcon : kind === 'docx' ? FileSpreadsheet : FileText;

  return (
    <div className="flex items-center justify-between gap-3 rounded-[12px] border border-[var(--border-ink)] bg-[var(--bg-surface)] p-3">
      <div className="flex min-w-0 items-center gap-3">
        {previewUrl ? (
          <img
            src={previewUrl}
            alt={name}
            className="h-12 w-12 shrink-0 rounded-[8px] border border-[var(--border-ink)] bg-white object-contain"
          />
        ) : (
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[8px] border border-[var(--border-ink)] bg-[var(--bg-paper)] text-[var(--text-ink)]">
            <Icon className="h-5 w-5" aria-hidden="true" />
          </div>
        )}

        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-[var(--text-ink)]" title={name}>
            {name}
          </p>
          <p className="font-mono-num text-xs text-[var(--text-muted)]">
            {formatBytesLabel(sizeBytes)}
          </p>
        </div>
      </div>

      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove ${name}`}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[8px] text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--bg-subtle)] hover:text-[var(--text-ink)]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
