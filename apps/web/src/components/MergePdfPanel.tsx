'use client';

import React from 'react';
import {
  ArrowRight,
  ArrowDownAZ,
  FileText,
  GripVertical,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  readBrowserPdfPageCount,
  runBrowserMergePdf,
  type BrowserProcessResult,
} from '@shrinkto/core/browser';
import { getToolLimit, validateFilesAgainstLimits } from '@shrinkto/tools';
import { ErrorState, ProgressBar, ResultPanel, formatBytesLabel } from '@shrinkto/ui';
import { renderPdfFrontPagePreview } from '@/lib/pdf-preview';

export interface MergePdfItem {
  id: string;
  file: File;
  pageCount: number | null;
  previewUrl: string | null;
}

export interface MergePdfPanelProps {
  initialFiles: File[];
  onClearAll: () => void;
}

const MAX_MERGE_FILES = getToolLimit('merge-pdf', 'free').maxFiles;

export function MergePdfPanel({ initialFiles, onClearAll }: MergePdfPanelProps) {
  const [items, setItems] = React.useState<MergePdfItem[]>([]);
  const [draggedId, setDraggedId] = React.useState<string | null>(null);
  const [status, setStatus] = React.useState<'idle' | 'merging' | 'done' | 'error'>('idle');
  const [progress, setProgress] = React.useState(0);
  const [stageLabel, setStageLabel] = React.useState('');
  const [result, setResult] = React.useState<BrowserProcessResult | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const addInputRef = React.useRef<HTMLInputElement>(null);
  const urlsToRevoke = React.useRef<string[]>([]);

  const appendPdfFiles = React.useCallback(async (files: File[], replace = false) => {
    setError(null);
    const pdfs = files.filter(
      (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'),
    );
    if (pdfs.length === 0) {
      setError('Only PDF files can be added here.');
      return;
    }

    const limitCheck = validateFilesAgainstLimits('merge-pdf', pdfs, 'free');
    if (!limitCheck.ok) {
      setError(limitCheck.message ?? limitCheck.title ?? 'File limit exceeded.');
      return;
    }

    const added: MergePdfItem[] = await Promise.all(
      pdfs.map(async (file) => {
        const preview = await renderPdfFrontPagePreview(file);
        const pageCount =
          preview.pageCount ?? (await readBrowserPdfPageCount(file));
        return {
          id: `${file.name}-${file.size}-${Math.random().toString(36).slice(2, 8)}`,
          file,
          pageCount,
          previewUrl: preview.previewUrl,
        };
      }),
    );

    setItems((prev) => (replace ? added : [...prev, ...added]).slice(0, MAX_MERGE_FILES));
    setStatus('idle');
    setResult(null);
  }, []);

  React.useEffect(() => {
    if (initialFiles.length > 0) {
      void appendPdfFiles(initialFiles, true);
    }
    // Only seed from initialFiles on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  React.useEffect(() => {
    const tracked = urlsToRevoke.current;
    return () => {
      for (const u of tracked) URL.revokeObjectURL(u);
    };
  }, []);

  const reorderByIds = React.useCallback((sourceId: string, targetId: string) => {
    if (sourceId === targetId) return;
    setItems((prev) => {
      const fromIndex = prev.findIndex((it) => it.id === sourceId);
      const toIndex = prev.findIndex((it) => it.id === targetId);
      if (fromIndex === -1 || toIndex === -1 || fromIndex === toIndex) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(fromIndex, 1);
      if (moved) copy.splice(toIndex, 0, moved);
      return copy;
    });
    setResult(null);
    setStatus('idle');
  }, []);

  const moveByKey = (index: number, delta: -1 | 1) => {
    const target = items[index + delta];
    const current = items[index];
    if (current && target) {
      reorderByIds(current.id, target.id);
    }
  };

  const removeItem = (id: string) => {
    setItems((prev) => {
      const next = prev.filter((it) => it.id !== id);
      if (next.length === 0) {
        onClearAll();
      }
      return next;
    });
    setResult(null);
    setStatus('idle');
  };

  const sortAlphabetically = () => {
    setItems((prev) => [...prev].sort((a, b) => a.file.name.localeCompare(b.file.name)));
    setResult(null);
    setStatus('idle');
  };

  const handleMerge = async () => {
    if (items.length < 2) {
      setError('Add at least 2 PDF files to merge.');
      return;
    }
    setError(null);
    setStatus('merging');
    setProgress(5);
    setStageLabel('Starting merge...');

    try {
      const merged = await runBrowserMergePdf({
        files: items.map((it) => it.file),
        onProgress: (pct, stage) => {
          setProgress(pct);
          setStageLabel(stage);
        },
      });
      urlsToRevoke.current.push(merged.url);
      setResult(merged);
      setStatus('done');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to merge PDFs');
      setStatus('error');
    }
  };

  return (
    <div
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
        }
      }}
      onDrop={(e) => {
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          e.preventDefault();
          void appendPdfFiles(Array.from(e.dataTransfer.files));
        }
      }}
      className="space-y-5 rounded-[16px] border border-[var(--border-ink)] bg-[var(--bg-paper)] p-4 sm:p-6"
    >
      <input
        ref={addInputRef}
        type="file"
        accept="application/pdf,.pdf"
        multiple
        aria-label="Add more PDF files"
        className="hidden"
        onChange={(e) => {
          if (e.target.files) void appendPdfFiles(Array.from(e.target.files));
          e.target.value = '';
        }}
      />

      {/* Top toolbar: count + Add PDF + Sort A-Z + Clear */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-ink)] pb-3">
        <div className="space-y-0.5">
          <p className="font-heading text-base font-semibold text-[var(--text-ink)]">
            PDF order ({items.length} {items.length === 1 ? 'file' : 'files'})
          </p>
          <p className="text-xs text-[var(--text-muted)]">
            Drag and drop any PDF card to arrange its front-to-back merge order, or click trash to remove it.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={status === 'merging'}
            onClick={() => addInputRef.current?.click()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[10px] border border-[var(--border-ink-strong)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-ink)] hover:border-[var(--text-ink)]"
          >
            <Plus className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
            Add PDF
          </button>

          {items.length > 1 && (
            <button
              type="button"
              disabled={status === 'merging'}
              onClick={sortAlphabetically}
              title="Sort A–Z by filename"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[10px] border border-[var(--border-ink-strong)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-ink)] hover:border-[var(--text-ink)]"
            >
              <ArrowDownAZ className="h-4 w-4" aria-hidden="true" />
              Sort A–Z
            </button>
          )}

          <button
            type="button"
            disabled={status === 'merging'}
            onClick={onClearAll}
            className="inline-flex min-h-[40px] items-center px-2 text-xs font-medium text-[var(--text-muted)] underline underline-offset-2 hover:text-[var(--text-ink)]"
          >
            Clear all
          </button>
        </div>
      </div>

      {/* Draggable ordered PDF cards with Page 1 preview */}
      <div role="list" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((item, idx) => {
          const isDragging = draggedId === item.id;

          return (
            <div
              key={item.id}
              tabIndex={0}
              role="listitem"
              aria-label={`${item.file.name}, position ${idx + 1} of ${items.length}. Drag or use arrow keys to reorder.`}
              draggable={status !== 'merging'}
              onKeyDown={(e) => {
                if (status === 'merging') return;
                if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
                  e.preventDefault();
                  moveByKey(idx, -1);
                } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
                  e.preventDefault();
                  moveByKey(idx, 1);
                }
              }}
              onDragStart={(e) => {
                setDraggedId(item.id);
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', item.id);
              }}
              onDragEnter={(e) => {
                e.preventDefault();
                if (draggedId && draggedId !== item.id) {
                  reorderByIds(draggedId, item.id);
                }
              }}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (draggedId && draggedId !== item.id) {
                  reorderByIds(draggedId, item.id);
                }
                setDraggedId(null);
              }}
              onDragEnd={() => setDraggedId(null)}
              className={[
                'group flex select-none flex-col justify-between rounded-[12px] border bg-[var(--bg-surface)] p-3.5 transition-all duration-150',
                'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]',
                isDragging
                  ? 'scale-[0.98] border-[var(--accent)] bg-[var(--bg-subtle)] opacity-60 ring-2 ring-[var(--accent)]/20'
                  : 'border-[var(--border-ink)] hover:border-[var(--text-ink)]',
                status !== 'merging' ? 'cursor-grab active:cursor-grabbing' : '',
              ].join(' ')}
            >
              {/* Top bar: order badge + drag handle + delete */}
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono-num inline-flex h-6 min-w-6 items-center justify-center rounded-md bg-[var(--text-ink)] px-1.5 text-xs font-bold text-[var(--bg-paper)]">
                    #{idx + 1}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
                    <GripVertical className="h-4 w-4" aria-hidden="true" />
                    Drag
                  </span>
                </div>

                <button
                  type="button"
                  draggable={false}
                  disabled={status === 'merging'}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    removeItem(item.id);
                  }}
                  aria-label={`Delete ${item.file.name}`}
                  title="Delete this PDF"
                  className="flex h-8 w-8 items-center justify-center rounded-[8px] text-[var(--text-muted)] transition-colors hover:bg-[var(--error-bg)] hover:text-[var(--error)]"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              {/* Front page (page 1) thumbnail preview */}
              <div className="flex h-48 w-full items-center justify-center overflow-hidden rounded-[8px] border border-[var(--border-ink)] bg-[#F5F2EB] p-2.5">
                {item.previewUrl ? (
                  <img
                    src={item.previewUrl}
                    alt={`Front page preview of ${item.file.name}`}
                    draggable={false}
                    className="h-full w-auto max-w-full rounded-[4px] border border-[var(--border-ink)] bg-white object-contain"
                  />
                ) : (
                  <div className="flex flex-col items-center gap-2 text-[var(--text-muted)]">
                    <div className="flex h-12 w-12 items-center justify-center rounded-[10px] border border-[#E8481C]/20 bg-[#FDECE6] text-[#C83711]">
                      <FileText className="h-6 w-6" aria-hidden="true" />
                    </div>
                    <span className="font-mono-num text-[11px]">Page 1</span>
                  </div>
                )}
              </div>

              {/* Filename + size + page count */}
              <div className="mt-3 min-w-0">
                <p
                  className="truncate text-sm font-semibold text-[var(--text-ink)]"
                  title={item.file.name}
                >
                  {item.file.name}
                </p>
                <p className="font-mono-num text-xs text-[var(--text-muted)]">
                  {formatBytesLabel(item.file.size)}
                  {item.pageCount !== null
                    ? ` · ${item.pageCount} ${item.pageCount === 1 ? 'page' : 'pages'}`
                    : ''}
                </p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Primary Merge CTA */}
      {status !== 'merging' && status !== 'done' && (
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <p className="text-xs text-[var(--text-muted)]">
            {items.length < 2
              ? 'Add at least 1 more PDF to merge.'
              : `Ready to combine ${items.length} PDFs in order #1 → #${items.length}.`}
          </p>

          <button
            type="button"
            disabled={items.length < 2}
            onClick={() => void handleMerge()}
            className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-[12px] bg-[var(--accent)] px-6 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-45 disabled:cursor-not-allowed"
          >
            Merge PDF
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {status === 'merging' && <ProgressBar percent={progress} label={stageLabel} />}

      {status === 'done' && result && (
        <ResultPanel
          filename={result.filename}
          originalKB={result.originalKB}
          finalKB={result.finalKB}
          targetMet={result.targetMet}
          downloadUrl={result.url}
          mimeType={result.mimeType}
          notes={result.notes}
          resetLabel="Merge more PDFs"
          onReset={onClearAll}
        />
      )}

      {error && (
        <ErrorState
          title="Merge PDF"
          message={error}
          actionLabel="Dismiss"
          onAction={() => setError(null)}
        />
      )}
    </div>
  );
}
