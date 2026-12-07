'use client';

import React from 'react';
import { ArrowRight, FileText } from 'lucide-react';
import type { BrowserProcessResult } from '@shrinkto/core/browser';
import { ErrorState, ProgressBar, ResultPanel, formatBytesLabel } from '@shrinkto/ui';
import { renderPdfFrontPagePreview } from '@/lib/pdf-preview';
import {
  PdfPasswordRequiredError,
  compressPdfInBrowser,
  type PdfCompressMode,
} from '@/lib/pdf-browser-ops';

export interface CompressPdfPanelProps {
  file: File;
  initialTargetKB?: number;
  onClearAll: () => void;
}

const TARGET_PRESETS = [100, 200, 500, 1024] as const;

export function CompressPdfPanel({
  file,
  initialTargetKB,
  onClearAll,
}: CompressPdfPanelProps) {
  const [previewUrl, setPreviewUrl] = React.useState<string | null>(null);
  const [pageCount, setPageCount] = React.useState<number | null>(null);
  const [mode, setMode] = React.useState<PdfCompressMode>(
    initialTargetKB ? 'target' : 'recommended',
  );
  const [targetKB, setTargetKB] = React.useState<string>(
    initialTargetKB ? String(initialTargetKB) : '200',
  );
  const [status, setStatus] = React.useState<'idle' | 'processing' | 'done' | 'error'>('idle');
  const [progress, setProgress] = React.useState(0);
  const [stageLabel, setStageLabel] = React.useState('');
  const [result, setResult] = React.useState<BrowserProcessResult | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [needsPassword, setNeedsPassword] = React.useState(false);
  const [pdfPassword, setPdfPassword] = React.useState('');
  const urlsToRevoke = React.useRef<string[]>([]);

  React.useEffect(() => {
    let active = true;
    void renderPdfFrontPagePreview(file, 260).then((res) => {
      if (!active) return;
      setPreviewUrl(res.previewUrl);
      setPageCount(res.pageCount);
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

  const handleCompress = async () => {
    const parsedTarget = Number(targetKB);
    if (mode === 'target' && (!Number.isFinite(parsedTarget) || parsedTarget <= 0)) {
      setError('Enter a valid target size in KB (greater than 0).');
      return;
    }

    setError(null);
    setStatus('processing');
    setProgress(8);
    setStageLabel('Analyzing PDF...');
    try {
      const res = await compressPdfInBrowser({
        file,
        mode,
        targetKB: mode === 'target' ? parsedTarget : undefined,
        password: pdfPassword || undefined,
        onProgress: (pct, stage) => {
          setProgress(pct);
          setStageLabel(stage);
        },
      });
      urlsToRevoke.current.push(res.url);
      setNeedsPassword(false);
      setResult(res);
      setStatus('done');
    } catch (err) {
      if (err instanceof PdfPasswordRequiredError) {
        setNeedsPassword(true);
      }
      setError(err instanceof Error ? err.message : 'Failed to compress PDF');
      setStatus('error');
    }
  };

  const resetSelection = () => {
    setStatus('idle');
    setResult(null);
    setError(null);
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
            {pageCount !== null ? ` · ${pageCount} ${pageCount === 1 ? 'page' : 'pages'}` : ''}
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

      <div className="grid grid-cols-1 gap-6 md:grid-cols-12">
        <div className="flex flex-col items-center justify-center rounded-[12px] border border-[var(--border-ink)] bg-[#F5F2EB] p-4 md:col-span-4">
          {previewUrl ? (
            <img
              src={previewUrl}
              alt={`Preview of ${file.name}`}
              className="max-h-60 w-auto rounded-[6px] border border-[var(--border-ink)] bg-white shadow-sm"
            />
          ) : (
            <div className="flex h-48 flex-col items-center justify-center gap-2 text-[var(--text-muted)]">
              <FileText className="h-8 w-8" aria-hidden="true" />
              <span className="text-xs">Loading preview...</span>
            </div>
          )}
        </div>

        <div className="space-y-4 md:col-span-8">
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Compression level
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {(
                [
                  {
                    id: 'recommended',
                    title: 'Recommended',
                    desc: 'Balanced sharpness & size',
                  },
                  {
                    id: 'extreme',
                    title: 'Extreme',
                    desc: 'Maximum size reduction',
                  },
                  {
                    id: 'lossless',
                    title: 'Keep vector text',
                    desc: 'Lossless stream cleanup',
                  },
                ] as const
              ).map((opt) => {
                const active = mode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setMode(opt.id);
                      resetSelection();
                    }}
                    className={[
                      'rounded-[10px] border p-3 text-left transition-colors',
                      active
                        ? 'border-[var(--text-ink)] bg-[var(--text-ink)] text-[var(--bg-paper)]'
                        : 'border-[var(--border-ink-strong)] bg-[var(--bg-surface)] text-[var(--text-ink)] hover:border-[var(--text-ink)]',
                    ].join(' ')}
                  >
                    <p className="text-xs font-semibold">{opt.title}</p>
                    <p
                      className={[
                        'mt-0.5 text-[11px]',
                        active ? 'text-[var(--bg-paper)]/80' : 'text-[var(--text-muted)]',
                      ].join(' ')}
                    >
                      {opt.desc}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Or fit under exact KB limit
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {TARGET_PRESETS.map((kb) => {
                const active = mode === 'target' && Number(targetKB) === kb;
                return (
                  <button
                    key={kb}
                    type="button"
                    onClick={() => {
                      setMode('target');
                      setTargetKB(String(kb));
                      resetSelection();
                    }}
                    className={[
                      'font-mono-num min-h-[38px] rounded-[10px] border px-3 text-xs font-medium',
                      active
                        ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                        : 'border-[var(--border-ink-strong)] bg-[var(--bg-surface)] text-[var(--text-ink)] hover:border-[var(--text-ink)]',
                    ].join(' ')}
                  >
                    {kb >= 1024 ? 'Under 1 MB' : `Under ${kb} KB`}
                  </button>
                );
              })}

              <label className="inline-flex items-center gap-1.5 rounded-[10px] border border-[var(--border-ink-strong)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs">
                <span className="text-[var(--text-muted)]">Custom</span>
                <input
                  type="number"
                  min={20}
                  max={25000}
                  value={targetKB}
                  onFocus={() => setMode('target')}
                  onChange={(e) => {
                    setMode('target');
                    setTargetKB(e.target.value);
                    resetSelection();
                  }}
                  aria-label="Custom target size in KB"
                  className="font-mono-num w-16 bg-transparent font-semibold text-[var(--text-ink)] outline-none"
                />
                <span className="text-[var(--text-muted)]">KB</span>
              </label>
            </div>
          </div>

          {status !== 'processing' && status !== 'done' && (
            <button
              type="button"
              onClick={() => void handleCompress()}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-[var(--accent)] px-6 text-sm font-semibold text-white hover:opacity-90"
            >
              Compress PDF
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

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
          resetLabel="Compress another PDF"
          onReset={onClearAll}
        />
      )}

      {needsPassword && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleCompress();
          }}
          className="flex flex-wrap items-center gap-2 rounded-[12px] border border-[var(--border-ink-strong)] bg-[var(--bg-surface)] p-4"
        >
          <label htmlFor="pdf-password-input" className="text-sm font-medium text-[var(--text-ink)]">
            PDF password:
          </label>
          <input
            id="pdf-password-input"
            type="password"
            value={pdfPassword}
            onChange={(e) => setPdfPassword(e.target.value)}
            placeholder="Enter password to unlock"
            className="h-11 min-w-[200px] flex-1 rounded-[8px] border border-[var(--border-ink-strong)] bg-[var(--bg-paper)] px-3 text-sm text-[var(--text-ink)]"
          />
          <button
            type="submit"
            className="min-h-[44px] rounded-[10px] bg-[var(--accent)] px-4 text-sm font-semibold text-white"
          >
            Unlock &amp; compress
          </button>
        </form>
      )}

      {error && (
        <ErrorState
          title="Compress PDF"
          message={error}
          actionLabel="Dismiss"
          onAction={() => setError(null)}
        />
      )}
    </div>
  );
}
