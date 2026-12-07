'use client';

import React from 'react';
import { ArrowRight, FileWarning, Wrench } from 'lucide-react';
import type { BrowserProcessResult } from '@shrinkto/core/browser';
import { ErrorState, ProgressBar, ResultPanel, formatBytesLabel } from '@shrinkto/ui';
import { renderPdfFrontPagePreview } from '@/lib/pdf-preview';
import { repairPdfInBrowser } from '@/lib/pdf-browser-ops';

export interface RepairPdfPanelProps {
  file: File;
  onClearAll: () => void;
}

export function RepairPdfPanel({ file, onClearAll }: RepairPdfPanelProps) {
  const [previewUrl, setPreviewUrl] = React.useState<string | null>(null);
  const [pageCount, setPageCount] = React.useState<number | null>(null);
  const [previewChecked, setPreviewChecked] = React.useState(false);
  const [status, setStatus] = React.useState<'idle' | 'processing' | 'done' | 'error'>('idle');
  const [progress, setProgress] = React.useState(0);
  const [stageLabel, setStageLabel] = React.useState('');
  const [result, setResult] = React.useState<BrowserProcessResult | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const urlsToRevoke = React.useRef<string[]>([]);

  React.useEffect(() => {
    let active = true;
    setPreviewChecked(false);
    void renderPdfFrontPagePreview(file, 240).then((res) => {
      if (!active) return;
      setPreviewUrl(res.previewUrl);
      setPageCount(res.pageCount);
      setPreviewChecked(true);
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

  const handleRepair = async () => {
    setError(null);
    setStatus('processing');
    setProgress(12);
    setStageLabel('Inspecting PDF header and structure...');
    try {
      const res = await repairPdfInBrowser({
        file,
        onProgress: (pct, stage) => {
          setProgress(pct);
          setStageLabel(stage);
        },
      });
      urlsToRevoke.current.push(res.url);
      setResult(res);
      setStatus('done');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to repair PDF');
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
            {pageCount !== null
              ? ` · ${pageCount} ${pageCount === 1 ? 'page detected' : 'pages detected'}`
              : previewChecked
                ? ' · Damaged header or xref table'
                : ''}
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
              className="max-h-56 w-auto rounded-[6px] border border-[var(--border-ink)] bg-white shadow-sm"
            />
          ) : (
            <div className="flex h-44 flex-col items-center justify-center gap-2 text-center text-[var(--text-muted)]">
              <FileWarning className="h-8 w-8 text-[var(--accent)]" aria-hidden="true" />
              <span className="max-w-[180px] text-xs">
                {previewChecked
                  ? 'Standard preview failed — ready for structural recovery'
                  : 'Inspecting document...'}
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-col justify-between space-y-4 md:col-span-8">
          <div className="space-y-2 rounded-[12px] border border-[var(--border-ink)] bg-[var(--bg-surface)] p-4">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-ink)]">
              <Wrench className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
              Recovery pipeline
            </div>
            <ul className="space-y-1.5 text-xs leading-relaxed text-[var(--text-muted)]">
              <li>1. Strips corrupt leading bytes before the `%PDF-` signature.</li>
              <li>2. Rebuilds cross-reference (xref) tables and trailers cleanly.</li>
              <li>3. Recovers readable pages individually if parts are damaged.</li>
            </ul>
          </div>

          {status !== 'processing' && status !== 'done' && (
            <button
              type="button"
              onClick={() => void handleRepair()}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-[var(--accent)] px-6 text-sm font-semibold text-white hover:opacity-90"
            >
              Repair PDF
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
          resetLabel="Repair another PDF"
          onReset={onClearAll}
        />
      )}

      {error && (
        <ErrorState
          title="Repair PDF"
          message={error}
          actionLabel="Dismiss"
          onAction={() => setError(null)}
        />
      )}
    </div>
  );
}
