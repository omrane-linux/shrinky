'use client';

import React from 'react';
import { ArrowRight, FileText, RotateCcw, RotateCw } from 'lucide-react';
import { runBrowserRotatePdf, type BrowserProcessResult } from '@shrinkto/core/browser';
import { ErrorState, ProgressBar, ResultPanel, formatBytesLabel } from '@shrinkto/ui';
import { renderPdfAllPagesPreviews, type PdfPageThumb } from '@/lib/pdf-preview';

export interface RotatePdfPanelProps {
  file: File;
  onClearAll: () => void;
}

export function RotatePdfPanel({ file, onClearAll }: RotatePdfPanelProps) {
  const [pages, setPages] = React.useState<PdfPageThumb[]>([]);
  const [totalPages, setTotalPages] = React.useState(0);
  const [loading, setLoading] = React.useState(true);
  const [rotations, setRotations] = React.useState<Record<number, number>>({});
  const [status, setStatus] = React.useState<'idle' | 'processing' | 'done' | 'error'>('idle');
  const [progress, setProgress] = React.useState(0);
  const [stageLabel, setStageLabel] = React.useState('');
  const [result, setResult] = React.useState<BrowserProcessResult | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const urlsToRevoke = React.useRef<string[]>([]);

  React.useEffect(() => {
    let active = true;
    setLoading(true);
    void renderPdfAllPagesPreviews(file, 180, 36).then((res) => {
      if (!active) return;
      setTotalPages(res.pageCount ?? res.pages.length);
      setPages(res.pages);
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

  const rotateAll = (delta: number) => {
    setRotations((prev) => {
      const next: Record<number, number> = {};
      for (let i = 0; i < totalPages; i += 1) {
        next[i] = (((prev[i] ?? 0) + delta) % 360 + 360) % 360;
      }
      return next;
    });
    setStatus('idle');
    setResult(null);
    setError(null);
  };

  const rotateOne = (idx: number, delta = 90) => {
    setRotations((prev) => ({
      ...prev,
      [idx]: (((prev[idx] ?? 0) + delta) % 360 + 360) % 360,
    }));
    setStatus('idle');
    setResult(null);
    setError(null);
  };

  const handleSave = async () => {
    setError(null);
    setStatus('processing');
    setProgress(10);
    setStageLabel('Starting rotation...');
    try {
      const res = await runBrowserRotatePdf({
        file,
        pageRotations: rotations,
        onProgress: (pct, stage) => {
          setProgress(pct);
          setStageLabel(stage);
        },
      });
      urlsToRevoke.current.push(res.url);
      setResult(res);
      setStatus('done');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to rotate PDF');
      setStatus('error');
    }
  };

  const anyRotated = Object.values(rotations).some((deg) => deg % 360 !== 0);

  return (
    <div className="space-y-5 rounded-[16px] border border-[var(--border-ink)] bg-[var(--bg-paper)] p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-ink)] pb-3">
        <div>
          <p className="font-heading text-base font-semibold text-[var(--text-ink)]">
            {file.name}
          </p>
          <p className="font-mono-num text-xs text-[var(--text-muted)]">
            {formatBytesLabel(file.size)}
            {totalPages > 0 ? ` · ${totalPages} ${totalPages === 1 ? 'page' : 'pages'}` : ''}
          </p>
        </div>

        <button
          type="button"
          onClick={onClearAll}
          className="text-xs font-medium text-[var(--text-muted)] underline underline-offset-2 hover:text-[var(--text-ink)]"
        >
          Choose another PDF
        </button>
      </div>

      {/* Global rotate buttons */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => rotateAll(90)}
          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-[10px] border border-[var(--border-ink-strong)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--text-ink)] hover:border-[var(--text-ink)]"
        >
          <RotateCw className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
          Rotate all 90° CW
        </button>
        <button
          type="button"
          onClick={() => rotateAll(180)}
          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-[10px] border border-[var(--border-ink-strong)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--text-ink)] hover:border-[var(--text-ink)]"
        >
          Rotate all 180°
        </button>
        <button
          type="button"
          onClick={() => rotateAll(270)}
          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-[10px] border border-[var(--border-ink-strong)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--text-ink)] hover:border-[var(--text-ink)]"
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          Rotate all 90° CCW
        </button>
        {anyRotated && (
          <button
            type="button"
            onClick={() => setRotations({})}
            className="inline-flex min-h-[42px] items-center px-3 text-xs font-medium text-[var(--text-muted)] underline underline-offset-2 hover:text-[var(--text-ink)]"
          >
            Reset
          </button>
        )}
      </div>

      {/* Page thumbnails with live rotation preview */}
      {loading ? (
        <p className="text-xs text-[var(--text-muted)]">Rendering page previews...</p>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {pages.map((p, idx) => {
            const deg = rotations[idx] ?? 0;
            return (
              <div
                key={p.pageNumber}
                className="flex flex-col justify-between rounded-[10px] border border-[var(--border-ink)] bg-[var(--bg-surface)] p-2.5"
              >
                <div className="mb-2 flex items-center justify-between">
                  <span className="font-mono-num rounded bg-[var(--text-ink)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--bg-paper)]">
                    p.{p.pageNumber}
                  </span>
                  <span className="font-mono-num text-[11px] text-[var(--text-muted)]">
                    {deg}°
                  </span>
                </div>

                <div className="flex h-36 w-full items-center justify-center overflow-hidden rounded-[6px] bg-[#F5F2EB] p-2">
                  {p.previewUrl ? (
                    <img
                      src={p.previewUrl}
                      alt={`Page ${p.pageNumber} preview`}
                      style={{ transform: `rotate(${deg}deg)` }}
                      className="max-h-28 max-w-full rounded-[3px] border border-[var(--border-ink)]/60 bg-white object-contain transition-transform duration-150"
                    />
                  ) : (
                    <FileText className="h-7 w-7 text-[var(--text-muted)]" aria-hidden="true" />
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => rotateOne(idx, 90)}
                  className="mt-2 inline-flex min-h-[34px] w-full items-center justify-center gap-1 rounded-[8px] border border-[var(--border-ink-strong)] bg-[var(--bg-paper)] text-xs font-medium text-[var(--text-ink)] hover:bg-[var(--bg-subtle)]"
                >
                  <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                  +90°
                </button>
              </div>
            );
          })}
        </div>
      )}

      {status !== 'processing' && status !== 'done' && (
        <div className="flex justify-end">
          <button
            type="button"
            disabled={!anyRotated || loading}
            onClick={() => void handleSave()}
            className="inline-flex min-h-[48px] items-center gap-2 rounded-[12px] bg-[var(--accent)] px-6 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-45 disabled:cursor-not-allowed"
          >
            Rotate PDF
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
          resetLabel="Rotate another PDF"
          onReset={onClearAll}
        />
      )}

      {error && (
        <ErrorState
          title="Rotate PDF"
          message={error}
          actionLabel="Dismiss"
          onAction={() => setError(null)}
        />
      )}
    </div>
  );
}
