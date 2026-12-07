'use client';

import React from 'react';
import JSZip from 'jszip';
import { ArrowRight, Check, Download, FileText, RefreshCw } from 'lucide-react';
import { parsePageRanges } from '@shrinkto/core';
import {
  runBrowserExtractPdfPages,
  runBrowserSplitPdfAll,
  type BrowserProcessResult,
} from '@shrinkto/core/browser';
import { ErrorState, ProgressBar, ResultPanel, formatBytesLabel } from '@shrinkto/ui';
import { renderPdfAllPagesPreviews, type PdfPageThumb } from '@/lib/pdf-preview';

export interface SplitPdfPanelProps {
  file: File;
  onClearAll: () => void;
}

export function SplitPdfPanel({ file, onClearAll }: SplitPdfPanelProps) {
  const [pages, setPages] = React.useState<PdfPageThumb[]>([]);
  const [totalPages, setTotalPages] = React.useState<number>(0);
  const [loading, setLoading] = React.useState(true);
  const [mode, setMode] = React.useState<'extract' | 'all'>('extract');
  const [selectedSet, setSelectedSet] = React.useState<Set<number>>(new Set([1]));
  const [rangeInput, setRangeInput] = React.useState('1');
  const [status, setStatus] = React.useState<'idle' | 'processing' | 'done' | 'error'>('idle');
  const [progress, setProgress] = React.useState(0);
  const [stageLabel, setStageLabel] = React.useState('');
  const [extractResult, setExtractResult] = React.useState<BrowserProcessResult | null>(null);
  const [zipResult, setZipResult] = React.useState<{
    url: string;
    filename: string;
    count: number;
  } | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const urlsToRevoke = React.useRef<string[]>([]);

  React.useEffect(() => {
    let active = true;
    setLoading(true);
    void renderPdfAllPagesPreviews(file, 180, 36).then((res) => {
      if (!active) return;
      const count = res.pageCount ?? res.pages.length;
      setTotalPages(count);
      setPages(res.pages);
      if (count > 0) {
        setSelectedSet(new Set([1]));
        setRangeInput('1');
      }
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

  const togglePage = (pageNum: number) => {
    setSelectedSet((prev) => {
      const next = new Set(prev);
      if (next.has(pageNum)) next.delete(pageNum);
      else next.add(pageNum);
      const sorted = Array.from(next).sort((a, b) => a - b);
      setRangeInput(sorted.join(', '));
      return next;
    });
    setStatus('idle');
    setExtractResult(null);
    setZipResult(null);
  };

  const handleRangeChange = (val: string) => {
    setRangeInput(val);
    setError(null);
    setStatus('idle');
    setExtractResult(null);
    setZipResult(null);
    if (totalPages > 0 && val.trim()) {
      try {
        const indices = parsePageRanges(val, totalPages);
        setSelectedSet(new Set(indices.map((i) => i + 1)));
      } catch {
        // Defer validation error until submit
      }
    }
  };

  const handleRun = async () => {
    setError(null);
    setStatus('processing');
    setProgress(10);
    setStageLabel('Starting split...');

    try {
      if (mode === 'all') {
        const split = await runBrowserSplitPdfAll({
          file,
          onProgress: (pct, stage) => {
            setProgress(Math.min(75, pct));
            setStageLabel(stage);
          },
        });
        setStageLabel('Packaging ZIP...');
        setProgress(85);
        const zip = new JSZip();
        for (const item of split.files) {
          zip.file(item.filename, item.buffer);
        }
        const blob = await zip.generateAsync({ type: 'blob' });
        const url = URL.createObjectURL(blob);
        urlsToRevoke.current.push(url);
        const base = file.name.replace(/\.pdf$/i, '') || 'document';
        setZipResult({
          url,
          filename: `${base}-split-pages.zip`,
          count: split.files.length,
        });
        setProgress(100);
        setStatus('done');
        return;
      }

      const indices = rangeInput.trim()
        ? parsePageRanges(rangeInput, totalPages)
        : Array.from(selectedSet)
            .sort((a, b) => a - b)
            .map((p) => p - 1);

      const res = await runBrowserExtractPdfPages({
        file,
        pageIndices: indices,
        onProgress: (pct, stage) => {
          setProgress(pct);
          setStageLabel(stage);
        },
      });
      urlsToRevoke.current.push(res.url);
      setExtractResult(res);
      setStatus('done');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to split PDF');
      setStatus('error');
    }
  };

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

      {/* Mode toggle */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => {
            setMode('extract');
            setStatus('idle');
            setExtractResult(null);
            setZipResult(null);
          }}
          className={[
            'min-h-[44px] rounded-[10px] border px-4 text-sm font-medium',
            mode === 'extract'
              ? 'border-[var(--text-ink)] bg-[var(--text-ink)] text-[var(--bg-paper)]'
              : 'border-[var(--border-ink-strong)] bg-[var(--bg-surface)] text-[var(--text-ink)]',
          ].join(' ')}
        >
          Extract selected pages
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('all');
            setStatus('idle');
            setExtractResult(null);
            setZipResult(null);
          }}
          className={[
            'min-h-[44px] rounded-[10px] border px-4 text-sm font-medium',
            mode === 'all'
              ? 'border-[var(--text-ink)] bg-[var(--text-ink)] text-[var(--bg-paper)]'
              : 'border-[var(--border-ink-strong)] bg-[var(--bg-surface)] text-[var(--text-ink)]',
          ].join(' ')}
        >
          Split every page (ZIP)
        </button>
      </div>

      {mode === 'extract' && (
        <div className="space-y-2">
          <label htmlFor="split-range-input" className="block text-xs font-semibold text-[var(--text-ink)]">
            Pages to extract (tap thumbnails below or enter ranges like <span className="font-mono-num">1-3, 5</span>):
          </label>
          <input
            id="split-range-input"
            type="text"
            value={rangeInput}
            onChange={(e) => handleRangeChange(e.target.value)}
            placeholder="e.g. 1-3, 5"
            className="font-mono-num h-11 w-full max-w-sm rounded-[8px] border border-[var(--border-ink-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-ink)]"
          />
        </div>
      )}

      {/* Page thumbnails */}
      {loading ? (
        <p className="text-xs text-[var(--text-muted)]">Rendering page previews...</p>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {pages.map((p) => {
            const selected = mode === 'all' || selectedSet.has(p.pageNumber);
            return (
              <button
                key={p.pageNumber}
                type="button"
                disabled={mode === 'all' || status === 'processing'}
                onClick={() => togglePage(p.pageNumber)}
                className={[
                  'relative flex flex-col items-center rounded-[10px] border p-2 text-left transition-all',
                  selected
                    ? 'border-[var(--accent)] bg-[var(--bg-surface)] ring-2 ring-[var(--accent)]/20'
                    : 'border-[var(--border-ink)] bg-[var(--bg-surface)] opacity-60 hover:opacity-100',
                ].join(' ')}
              >
                <span className="font-mono-num absolute top-2 left-2 rounded bg-[var(--text-ink)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--bg-paper)]">
                  p.{p.pageNumber}
                </span>
                {selected && (
                  <span className="absolute top-2 right-2 flex h-5 w-5 items-center justify-center rounded-full bg-[var(--accent)] text-white">
                    <Check className="h-3 w-3" aria-hidden="true" />
                  </span>
                )}
                <div className="flex h-36 w-full items-center justify-center overflow-hidden rounded-[6px] bg-[#F5F2EB] p-1.5">
                  {p.previewUrl ? (
                    <img
                      src={p.previewUrl}
                      alt={`Page ${p.pageNumber}`}
                      className="h-full w-auto max-w-full rounded-[3px] border border-[var(--border-ink)]/60 bg-white object-contain"
                    />
                  ) : (
                    <FileText className="h-7 w-7 text-[var(--text-muted)]" aria-hidden="true" />
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {status !== 'processing' && status !== 'done' && (
        <div className="flex justify-end">
          <button
            type="button"
            disabled={loading || totalPages === 0}
            onClick={() => void handleRun()}
            className="inline-flex min-h-[48px] items-center gap-2 rounded-[12px] bg-[var(--accent)] px-6 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-45"
          >
            {mode === 'all' ? `Split all ${totalPages} pages` : 'Extract selected pages'}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {status === 'processing' && <ProgressBar percent={progress} label={stageLabel} />}

      {status === 'done' && extractResult && (
        <ResultPanel
          filename={extractResult.filename}
          originalKB={extractResult.originalKB}
          finalKB={extractResult.finalKB}
          targetMet={extractResult.targetMet}
          downloadUrl={extractResult.url}
          mimeType={extractResult.mimeType}
          notes={extractResult.notes}
          resetLabel="Split another PDF"
          onReset={onClearAll}
        />
      )}

      {status === 'done' && zipResult && (
        <div className="space-y-4 rounded-[12px] border border-[var(--border-ink)] bg-[var(--bg-surface)] p-5">
          <p className="font-heading text-lg font-semibold text-[var(--text-ink)]">
            Done! Split into {zipResult.count} single-page PDFs.
          </p>
          <div className="flex flex-wrap gap-3">
            <a
              href={zipResult.url}
              download={zipResult.filename}
              className="inline-flex min-h-[48px] items-center gap-2 rounded-[12px] bg-[var(--success)] px-6 text-sm font-semibold text-white hover:opacity-90"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Download ZIP
            </a>
            <button
              type="button"
              onClick={onClearAll}
              className="inline-flex min-h-[48px] items-center gap-2 rounded-[12px] border border-[var(--border-ink-strong)] bg-[var(--bg-paper)] px-4 text-sm font-medium text-[var(--text-ink)]"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Split another PDF
            </button>
          </div>
        </div>
      )}

      {error && (
        <ErrorState
          title="Split PDF"
          message={error}
          actionLabel="Dismiss"
          onAction={() => setError(null)}
        />
      )}
    </div>
  );
}
