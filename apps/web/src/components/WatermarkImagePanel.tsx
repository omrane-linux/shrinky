'use client';

import React from 'react';
import { ArrowRight, Stamp } from 'lucide-react';
import { runBrowserWatermarkImage, type BrowserProcessResult } from '@shrinkto/core/browser';
import { ErrorState, ProgressBar, ResultPanel, formatBytesLabel } from '@shrinkto/ui';

export interface WatermarkImagePanelProps {
  file: File;
  onClearAll: () => void;
}

export function WatermarkImagePanel({ file, onClearAll }: WatermarkImagePanelProps) {
  const [previewUrl, setPreviewUrl] = React.useState<string | null>(null);
  const [text, setText] = React.useState('FOR VERIFICATION ONLY');
  const [layout, setLayout] = React.useState<'tiled' | 'center' | 'corner'>('tiled');
  const [color, setColor] = React.useState<string>('#16130F');
  const [opacity, setOpacity] = React.useState<number>(0.35);
  const [status, setStatus] = React.useState<'idle' | 'processing' | 'done' | 'error'>('idle');
  const [progress, setProgress] = React.useState(0);
  const [stageLabel, setStageLabel] = React.useState('');
  const [result, setResult] = React.useState<BrowserProcessResult | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const urlsToRevoke = React.useRef<string[]>([]);

  React.useEffect(() => {
    const url = URL.createObjectURL(file);
    urlsToRevoke.current.push(url);
    setPreviewUrl(url);
  }, [file]);

  React.useEffect(() => {
    const tracked = urlsToRevoke.current;
    return () => {
      for (const u of tracked) URL.revokeObjectURL(u);
    };
  }, []);

  const handleApply = async () => {
    setError(null);
    setStatus('processing');
    setProgress(20);
    setStageLabel('Stamping watermark...');
    try {
      const res = await runBrowserWatermarkImage({
        file,
        text,
        layout,
        color,
        opacity,
        onProgress: (pct, stage) => {
          setProgress(pct);
          setStageLabel(stage);
        },
      });
      urlsToRevoke.current.push(res.url);
      setResult(res);
      setStatus('done');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to watermark image');
      setStatus('error');
    }
  };

  const resetResult = () => {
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
          </p>
        </div>

        <button
          type="button"
          onClick={onClearAll}
          className="text-xs font-medium text-[var(--text-muted)] underline underline-offset-2 hover:text-[var(--text-ink)]"
        >
          Choose another image
        </button>
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-12">
        {/* Live visual watermark overlay preview */}
        <div className="flex flex-col items-center justify-center rounded-[12px] border border-[var(--border-ink)] bg-[#EAE6DC] p-4 md:col-span-6">
          {previewUrl && (
            <div className="relative inline-block overflow-hidden rounded-[6px] border border-[var(--border-ink)] bg-white">
              <img
                src={previewUrl}
                alt={`Watermark preview of ${file.name}`}
                className="block max-h-72 w-auto max-w-full"
              />
              <div
                aria-hidden="true"
                style={{ color, opacity }}
                className="pointer-events-none absolute inset-0 overflow-hidden select-none font-bold"
              >
                {layout === 'center' && (
                  <div className="flex h-full w-full items-center justify-center">
                    <span className="-rotate-24 text-center text-sm tracking-wide sm:text-base">
                      {text || 'WATERMARK'}
                    </span>
                  </div>
                )}
                {layout === 'corner' && (
                  <div className="flex h-full w-full items-end justify-end p-2.5">
                    <span className="text-xs tracking-wide">{text || 'WATERMARK'}</span>
                  </div>
                )}
                {layout === 'tiled' && (
                  <div className="grid -rotate-24 scale-125 grid-cols-2 gap-6 py-4 text-center text-[11px] tracking-wide">
                    {Array.from({ length: 8 }).map((_, i) => (
                      <span key={i}>{text || 'WATERMARK'}</span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Watermark controls */}
        <div className="space-y-4 md:col-span-6">
          <label className="block space-y-1.5">
            <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              <Stamp className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
              Watermark text
            </span>
            <input
              type="text"
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                resetResult();
              }}
              placeholder="FOR VERIFICATION ONLY"
              className="w-full rounded-[10px] border border-[var(--border-ink-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-ink)] outline-none focus:border-[var(--accent)]"
            />
          </label>

          <div className="space-y-1.5">
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Placement
            </p>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: 'tiled', label: 'Tiled diagonal' },
                  { id: 'center', label: 'Center stamp' },
                  { id: 'corner', label: 'Bottom-right' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setLayout(opt.id);
                    resetResult();
                  }}
                  className={[
                    'min-h-[38px] rounded-[10px] border px-3 text-xs font-medium',
                    layout === opt.id
                      ? 'border-[var(--text-ink)] bg-[var(--text-ink)] text-[var(--bg-paper)]'
                      : 'border-[var(--border-ink-strong)] bg-[var(--bg-surface)] text-[var(--text-ink)]',
                  ].join(' ')}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Ink color
              </p>
              <div className="flex gap-2">
                {[
                  { label: 'Dark', value: '#16130F' },
                  { label: 'White', value: '#FFFFFF' },
                  { label: 'Red', value: '#E8481C' },
                ].map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    onClick={() => {
                      setColor(c.value);
                      resetResult();
                    }}
                    className={[
                      'min-h-[36px] rounded-[8px] border px-2.5 text-xs font-medium',
                      color === c.value
                        ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                        : 'border-[var(--border-ink-strong)] bg-[var(--bg-surface)] text-[var(--text-ink)]',
                    ].join(' ')}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </div>

            <label className="space-y-1.5">
              <span className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                <span>Opacity</span>
                <span className="font-mono-num text-[var(--text-ink)]">
                  {Math.round(opacity * 100)}%
                </span>
              </span>
              <input
                type="range"
                min={15}
                max={75}
                value={Math.round(opacity * 100)}
                onChange={(e) => {
                  setOpacity(Number(e.target.value) / 100);
                  resetResult();
                }}
                className="w-full accent-[var(--accent)]"
              />
            </label>
          </div>

          {status !== 'processing' && status !== 'done' && (
            <button
              type="button"
              onClick={() => void handleApply()}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-[var(--accent)] px-6 text-sm font-semibold text-white hover:opacity-90"
            >
              Apply Watermark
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
          resetLabel="Watermark another image"
          onReset={onClearAll}
        />
      )}

      {error && (
        <ErrorState
          title="Watermark Image"
          message={error}
          actionLabel="Dismiss"
          onAction={() => setError(null)}
        />
      )}
    </div>
  );
}
