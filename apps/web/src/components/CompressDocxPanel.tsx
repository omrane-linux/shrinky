'use client';

import React from 'react';
import { ArrowRight, FileText } from 'lucide-react';
import { runBrowserCompressDocx, type BrowserProcessResult } from '@shrinkto/core/browser';
import { ErrorState, ProgressBar, ResultPanel, formatBytesLabel } from '@shrinkto/ui';

export interface CompressDocxPanelProps {
  file: File;
  initialTargetKB?: number;
  onClearAll: () => void;
}

type DocxPreset = 'best-quality' | 'balanced' | 'target';

export function CompressDocxPanel({
  file,
  initialTargetKB,
  onClearAll,
}: CompressDocxPanelProps) {
  const [mode, setMode] = React.useState<DocxPreset>(
    initialTargetKB ? 'target' : 'best-quality',
  );
  const [targetKB, setTargetKB] = React.useState<string>(
    initialTargetKB ? String(initialTargetKB) : '500',
  );
  const [status, setStatus] = React.useState<'idle' | 'processing' | 'done' | 'error'>('idle');
  const [progress, setProgress] = React.useState(0);
  const [stageLabel, setStageLabel] = React.useState('');
  const [result, setResult] = React.useState<BrowserProcessResult | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const urlsToRevoke = React.useRef<string[]>([]);

  React.useEffect(() => {
    const tracked = urlsToRevoke.current;
    return () => {
      for (const u of tracked) URL.revokeObjectURL(u);
    };
  }, []);

  const handleCompress = async () => {
    const parsedTarget = Number(targetKB);
    if (mode === 'target' && (!Number.isFinite(parsedTarget) || parsedTarget <= 0)) {
      setError('Enter a valid target size in KB.');
      return;
    }

    setError(null);
    setStatus('processing');
    setProgress(12);
    setStageLabel('Inspecting DOCX media...');
    try {
      const res = await runBrowserCompressDocx({
        file,
        quality: mode === 'balanced' ? 68 : 80,
        maxDimension: mode === 'balanced' ? 1200 : 1600,
        targetKB: mode === 'target' ? parsedTarget : undefined,
        onProgress: (pct, stage) => {
          setProgress(pct);
          setStageLabel(stage);
        },
      });
      urlsToRevoke.current.push(res.url);
      setResult(res);
      setStatus('done');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to compress DOCX');
      setStatus('error');
    }
  };

  const resetState = () => {
    setStatus('idle');
    setResult(null);
    setError(null);
  };

  return (
    <div className="space-y-5 rounded-[16px] border border-[var(--border-ink)] bg-[var(--bg-paper)] p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-ink)] pb-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-[10px] border border-[var(--border-ink)] bg-[var(--bg-surface)] text-[var(--accent)]">
            <FileText className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <p className="font-heading text-base font-semibold text-[var(--text-ink)]">
              {file.name}
            </p>
            <p className="font-mono-num text-xs text-[var(--text-muted)]">
              {formatBytesLabel(file.size)} · Microsoft Word (.docx)
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClearAll}
          className="text-xs font-medium text-[var(--text-muted)] underline underline-offset-2 hover:text-[var(--text-ink)]"
        >
          Choose another file
        </button>
      </div>

      <div className="space-y-3">
        <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          Optimization level
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setMode('best-quality');
              resetState();
            }}
            className={[
              'min-h-[40px] rounded-[10px] border px-3.5 text-xs font-medium',
              mode === 'best-quality'
                ? 'border-[var(--text-ink)] bg-[var(--text-ink)] text-[var(--bg-paper)]'
                : 'border-[var(--border-ink-strong)] bg-[var(--bg-surface)] text-[var(--text-ink)]',
            ].join(' ')}
          >
            Best quality (80%)
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('balanced');
              resetState();
            }}
            className={[
              'min-h-[40px] rounded-[10px] border px-3.5 text-xs font-medium',
              mode === 'balanced'
                ? 'border-[var(--text-ink)] bg-[var(--text-ink)] text-[var(--bg-paper)]'
                : 'border-[var(--border-ink-strong)] bg-[var(--bg-surface)] text-[var(--text-ink)]',
            ].join(' ')}
          >
            Smaller images (1200px)
          </button>
          {[500, 1024].map((kb) => {
            const active = mode === 'target' && Number(targetKB) === kb;
            return (
              <button
                key={kb}
                type="button"
                onClick={() => {
                  setMode('target');
                  setTargetKB(String(kb));
                  resetState();
                }}
                className={[
                  'font-mono-num min-h-[40px] rounded-[10px] border px-3.5 text-xs font-medium',
                  active
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                    : 'border-[var(--border-ink-strong)] bg-[var(--bg-surface)] text-[var(--text-ink)]',
                ].join(' ')}
              >
                {kb >= 1024 ? 'Under 1 MB' : `Under ${kb} KB`}
              </button>
            );
          })}
        </div>
        <p className="text-xs text-[var(--text-muted)]">
          Text, tables, fonts, and layout stay intact — only embedded photos in{' '}
          <code>word/media</code> are optimized.
        </p>
      </div>

      {status !== 'processing' && status !== 'done' && (
        <button
          type="button"
          onClick={() => void handleCompress()}
          className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-[var(--accent)] px-6 text-sm font-semibold text-white hover:opacity-90"
        >
          Compress Word (DOCX)
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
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
          resetLabel="Compress another DOCX"
          onReset={onClearAll}
        />
      )}

      {error && (
        <ErrorState
          title="Compress Word (DOCX)"
          message={error}
          actionLabel="Dismiss"
          onAction={() => setError(null)}
        />
      )}
    </div>
  );
}
