'use client';

import React from 'react';
import {
  ArrowDownUp,
  ArrowRight,
  FileText,
  GripVertical,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { runBrowserOrganizePdf, type BrowserProcessResult } from '@shrinkto/core/browser';
import { ErrorState, ProgressBar, ResultPanel, formatBytesLabel } from '@shrinkto/ui';
import { renderPdfAllPagesPreviews, type PdfPageThumb } from '@/lib/pdf-preview';

export interface OrganizePdfPanelProps {
  file: File;
  onClearAll: () => void;
}

interface OrganizePageCard extends PdfPageThumb {
  uid: string;
  origIndex: number;
}

export function OrganizePdfPanel({ file, onClearAll }: OrganizePdfPanelProps) {
  const [cards, setCards] = React.useState<OrganizePageCard[]>([]);
  const [initialCards, setInitialCards] = React.useState<OrganizePageCard[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [draggedUid, setDraggedUid] = React.useState<string | null>(null);
  const [status, setStatus] = React.useState<'idle' | 'processing' | 'done' | 'error'>('idle');
  const [progress, setProgress] = React.useState(0);
  const [stageLabel, setStageLabel] = React.useState('');
  const [result, setResult] = React.useState<BrowserProcessResult | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const urlsToRevoke = React.useRef<string[]>([]);

  React.useEffect(() => {
    let active = true;
    setLoading(true);
    void renderPdfAllPagesPreviews(file, 180, 48).then((res) => {
      if (!active) return;
      const built: OrganizePageCard[] = res.pages.map((p, idx) => ({
        ...p,
        uid: `orig-${idx}`,
        origIndex: idx,
      }));
      setCards(built);
      setInitialCards(built);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [file]);

  React.useEffect(() => {
    const tracked = urlsToRevoke.current;
    return () => {
      for (const u of tracked) URL.revokeObjectURL(u);
    };
  }, []);

  const reorderByUid = React.useCallback((sourceUid: string, targetUid: string) => {
    if (sourceUid === targetUid) return;
    setCards((prev) => {
      const from = prev.findIndex((c) => c.uid === sourceUid);
      const to = prev.findIndex((c) => c.uid === targetUid);
      if (from === -1 || to === -1 || from === to) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(from, 1);
      if (moved) copy.splice(to, 0, moved);
      return copy;
    });
    setStatus('idle');
    setResult(null);
  }, []);

  const deletePage = (uid: string) => {
    setCards((prev) => {
      if (prev.length <= 1) {
        setError('A PDF must keep at least 1 page.');
        return prev;
      }
      return prev.filter((c) => c.uid !== uid);
    });
    setStatus('idle');
    setResult(null);
  };

  const handleSave = async () => {
    setError(null);
    setStatus('processing');
    setProgress(10);
    setStageLabel('Building organized PDF...');
    try {
      const res = await runBrowserOrganizePdf({
        file,
        pageOrder: cards.map((c) => c.origIndex),
        onProgress: (pct, stage) => {
          setProgress(pct);
          setStageLabel(stage);
        },
      });
      urlsToRevoke.current.push(res.url);
      setResult(res);
      setStatus('done');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to organize PDF');
      setStatus('error');
    }
  };

  return (
    <div className="space-y-5 rounded-[16px] border border-[var(--border-ink)] bg-[var(--bg-paper)] p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-ink)] pb-3">
        <div>
          <p className="font-heading text-base font-semibold text-[var(--text-ink)]">
            {file.name} ({cards.length} {cards.length === 1 ? 'page' : 'pages'})
          </p>
          <p className="text-xs text-[var(--text-muted)]">
            {formatBytesLabel(file.size)} · Drag pages to reorder or click trash to delete pages.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setCards((prev) => [...prev].reverse());
              setStatus('idle');
              setResult(null);
            }}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[10px] border border-[var(--border-ink-strong)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-ink)]"
          >
            <ArrowDownUp className="h-3.5 w-3.5" aria-hidden="true" />
            Reverse order
          </button>
          <button
            type="button"
            onClick={() => {
              setCards(initialCards);
              setStatus('idle');
              setResult(null);
              setError(null);
            }}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[10px] border border-[var(--border-ink-strong)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-ink)]"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Reset
          </button>
          <button
            type="button"
            onClick={onClearAll}
            className="px-2 text-xs font-medium text-[var(--text-muted)] underline underline-offset-2 hover:text-[var(--text-ink)]"
          >
            Change PDF
          </button>
        </div>
      </div>

      {loading ? (
        <p className="text-xs text-[var(--text-muted)]">Rendering page thumbnails...</p>
      ) : (
        <div role="list" className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {cards.map((card, idx) => {
            const isDragging = draggedUid === card.uid;
            return (
              <div
                key={card.uid}
                role="listitem"
                draggable={status !== 'processing'}
                onDragStart={(e) => {
                  setDraggedUid(card.uid);
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', card.uid);
                }}
                onDragEnter={(e) => {
                  e.preventDefault();
                  if (draggedUid && draggedUid !== card.uid) {
                    reorderByUid(draggedUid, card.uid);
                  }
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setDraggedUid(null);
                }}
                onDragEnd={() => setDraggedUid(null)}
                className={[
                  'flex select-none flex-col justify-between rounded-[10px] border bg-[var(--bg-surface)] p-2.5 transition-all',
                  isDragging
                    ? 'scale-[0.98] border-[var(--accent)] opacity-60 ring-2 ring-[var(--accent)]/20'
                    : 'border-[var(--border-ink)] hover:border-[var(--text-ink)]',
                  'cursor-grab active:cursor-grabbing',
                ].join(' ')}
              >
                <div className="mb-2 flex items-center justify-between">
                  <div className="flex items-center gap-1">
                    <span className="font-mono-num rounded bg-[var(--text-ink)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--bg-paper)]">
                      #{idx + 1}
                    </span>
                    <GripVertical className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
                  </div>

                  <button
                    type="button"
                    draggable={false}
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      deletePage(card.uid);
                    }}
                    aria-label={`Delete page ${card.pageNumber}`}
                    className="flex h-7 w-7 items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--error-bg)] hover:text-[var(--error)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>

                <div className="flex h-36 w-full items-center justify-center overflow-hidden rounded-[6px] bg-[#F5F2EB] p-1.5">
                  {card.previewUrl ? (
                    <img
                      src={card.previewUrl}
                      alt={`Page ${card.pageNumber}`}
                      draggable={false}
                      className="h-full w-auto max-w-full rounded-[3px] border border-[var(--border-ink)]/60 bg-white object-contain"
                    />
                  ) : (
                    <FileText className="h-7 w-7 text-[var(--text-muted)]" aria-hidden="true" />
                  )}
                </div>

                <p className="font-mono-num mt-1.5 text-center text-[11px] text-[var(--text-muted)]">
                  Original p.{card.pageNumber}
                </p>
              </div>
            );
          })}
        </div>
      )}

      {status !== 'processing' && status !== 'done' && (
        <div className="flex justify-end">
          <button
            type="button"
            disabled={loading || cards.length === 0}
            onClick={() => void handleSave()}
            className="inline-flex min-h-[48px] items-center gap-2 rounded-[12px] bg-[var(--accent)] px-6 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-45"
          >
            Save organized PDF
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {status === 'processing' && <ProgressBar percent={progress} label={stageLabel} />}

      {status === 'done' && result && (
        <ResultPanel
          filename={result.filename}
          originalKB={result.originalKB}
          finalKB={result.finalKB}
          targetMet={result.targetMet}
          downloadUrl={result.url}
          mimeType={result.mimeType}
          notes={result.notes}
          resetLabel="Organize another PDF"
          onReset={onClearAll}
        />
      )}

      {error && (
        <ErrorState
          title="Organize PDF"
          message={error}
          actionLabel="Dismiss"
          onAction={() => setError(null)}
        />
      )}
    </div>
  );
}
