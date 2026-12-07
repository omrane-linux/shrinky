'use client';

import React from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, Maximize2 } from 'lucide-react';
import { runBrowserUpscaleImage, type BrowserProcessResult } from '@shrinkto/core/browser';
import { formatMB, getMaxPerFileMB } from '@shrinkto/tools';
import { ErrorState, ProgressBar, ResultPanel, formatBytesLabel } from '@shrinkto/ui';

export interface UpscaleImagePanelProps {
  file: File;
  onClearAll: () => void;
}

export function UpscaleImagePanel({ file, onClearAll }: UpscaleImagePanelProps) {
  const [previewUrl, setPreviewUrl] = React.useState<string | null>(null);
  const [origDims, setOrigDims] = React.useState<{ w: number; h: number } | null>(null);
  const [scale, setScale] = React.useState<number>(2);
  const [sharpness, setSharpness] = React.useState<number>(0.75);
  const [format, setFormat] = React.useState<'auto' | 'jpeg' | 'png'>('auto');
  const [splitPct, setSplitPct] = React.useState<number>(50);
  const [isSliding, setIsSliding] = React.useState(false);
  const [status, setStatus] = React.useState<'idle' | 'processing' | 'done' | 'error'>('idle');
  const [progress, setProgress] = React.useState(0);
  const [stageLabel, setStageLabel] = React.useState('');
  const [result, setResult] = React.useState<BrowserProcessResult | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const compareRef = React.useRef<HTMLDivElement | null>(null);
  const urlsToRevoke = React.useRef<string[]>([]);

  React.useEffect(() => {
    const url = URL.createObjectURL(file);
    urlsToRevoke.current.push(url);
    setPreviewUrl(url);
    setStatus('idle');
    setResult(null);
    setError(null);
    setSplitPct(50);

    const img = new Image();
    img.onload = () => setOrigDims({ w: img.naturalWidth, h: img.naturalHeight });
    img.src = url;
  }, [file]);

  React.useEffect(() => {
    const tracked = urlsToRevoke.current;
    return () => {
      for (const u of tracked) URL.revokeObjectURL(u);
    };
  }, []);

  const updateSplitFromClientX = React.useCallback((clientX: number) => {
    const rect = compareRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const pct = Math.max(2, Math.min(98, ((clientX - rect.left) / rect.width) * 100));
    setSplitPct(Math.round(pct * 10) / 10);
  }, []);

  React.useEffect(() => {
    if (!isSliding) return;
    const onMove = (e: PointerEvent) => updateSplitFromClientX(e.clientX);
    const onUp = () => setIsSliding(false);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [isSliding, updateSplitFromClientX]);

  const targetDims = React.useMemo(() => {
    if (!origDims) return null;
    const longest = Math.max(origDims.w, origDims.h);
    const eff = longest * scale > 4800 ? 4800 / Math.max(1, longest) : scale;
    return {
      w: Math.round(origDims.w * eff),
      h: Math.round(origDims.h * eff),
    };
  }, [origDims, scale]);

  const handleUpscale = async () => {
    setError(null);
    setStatus('processing');
    setProgress(15);
    setStageLabel('Preparing image...');
    try {
      const res = await runBrowserUpscaleImage({
        file,
        scale,
        sharpenAmount: sharpness,
        format,
        onProgress: (pct, stage) => {
          setProgress(pct);
          setStageLabel(stage);
        },
      });
      urlsToRevoke.current.push(res.url);
      setResult(res);
      setSplitPct(50);
      setStatus('done');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upscale image');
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
            {origDims ? ` · ${origDims.w}×${origDims.h} px` : ''}
            {targetDims ? ` → ${targetDims.w}×${targetDims.h} px` : ''}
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

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Preview or Before/After Split Comparison */}
        <div className="flex flex-col items-center justify-center rounded-[12px] border border-[var(--border-ink)] bg-[#F3EFE7] p-4 lg:col-span-7">
          {status === 'done' && result && previewUrl ? (
            <div className="w-full space-y-2">
              <div
                ref={compareRef}
                onPointerDown={(e) => {
                  e.preventDefault();
                  updateSplitFromClientX(e.clientX);
                  setIsSliding(true);
                }}
                role="slider"
                aria-label="Before and after upscale comparison slider"
                aria-valuemin={2}
                aria-valuemax={98}
                aria-valuenow={Math.round(splitPct)}
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowLeft') setSplitPct((p) => Math.max(2, p - 4));
                  if (e.key === 'ArrowRight') setSplitPct((p) => Math.min(98, p + 4));
                }}
                className="relative mx-auto inline-block max-w-full cursor-ew-resize select-none overflow-hidden rounded-[8px] border border-[var(--border-ink-strong)] bg-white shadow-sm touch-none"
              >
                {/* Right layer: Upscaled HD output */}
                <img
                  src={result.url}
                  alt={`Upscaled ${file.name}`}
                  draggable={false}
                  className="block max-h-[420px] w-auto max-w-full object-contain pointer-events-none"
                />

                {/* Left layer: Original image clipped at splitPct */}
                <img
                  src={previewUrl}
                  alt={`Original ${file.name}`}
                  draggable={false}
                  style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
                  className="pointer-events-none absolute inset-0 h-full w-full object-contain"
                />

                {/* Vertical divider & handle */}
                <div
                  aria-hidden="true"
                  style={{ left: `${splitPct}%` }}
                  className="pointer-events-none absolute inset-y-0 -translate-x-1/2 border-l-2 border-white shadow-[0_0_0_1px_rgba(22,19,15,0.35)]"
                >
                  <div className="absolute top-1/2 left-0 flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-[var(--text-ink)] bg-white text-[var(--text-ink)] shadow-sm">
                    <ChevronLeft className="h-3.5 w-3.5 -mr-0.5" />
                    <ChevronRight className="h-3.5 w-3.5 -ml-0.5" />
                  </div>
                </div>

                <span className="pointer-events-none absolute top-2 left-2 rounded bg-[#16130F]/75 px-2 py-0.5 text-[11px] font-medium text-white">
                  Before
                </span>
                <span className="pointer-events-none absolute top-2 right-2 rounded bg-[var(--accent)] px-2 py-0.5 text-[11px] font-medium text-white">
                  After ({scale}× HD)
                </span>
              </div>
              <p className="text-center text-xs text-[var(--text-muted)]">
                Drag the divider left or right to compare original vs Lanczos-3 HD output.
              </p>
            </div>
          ) : (
            previewUrl && (
              <img
                src={previewUrl}
                alt={`Preview of ${file.name}`}
                className="max-h-72 w-auto rounded-[6px] border border-[var(--border-ink)] bg-white shadow-sm"
              />
            )
          )}
        </div>

        {/* Right: Controls */}
        <div className="space-y-4 lg:col-span-5">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              <Maximize2 className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
              Size multiplier
            </div>
            <div className="flex flex-wrap gap-2">
              {[2, 3, 4].map((factor) => {
                const active = scale === factor;
                return (
                  <button
                    key={factor}
                    type="button"
                    onClick={() => {
                      setScale(factor);
                      resetResult();
                    }}
                    className={[
                      'font-mono-num min-h-[42px] rounded-[10px] border px-4 text-xs font-semibold',
                      active
                        ? 'border-[var(--text-ink)] bg-[var(--text-ink)] text-[var(--bg-paper)]'
                        : 'border-[var(--border-ink-strong)] bg-[var(--bg-surface)] text-[var(--text-ink)]',
                    ].join(' ')}
                  >
                    {factor}×
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Detail &amp; edge crispness
            </p>
            <div className="flex flex-wrap gap-2">
              {[
                { label: 'Smooth (Photos)', value: 0.45 },
                { label: 'Balanced HD', value: 0.75 },
                { label: 'Crisp (Scans & Text)', value: 1.15 },
              ].map((opt) => {
                const active = sharpness === opt.value;
                return (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => {
                      setSharpness(opt.value);
                      resetResult();
                    }}
                    className={[
                      'min-h-[38px] rounded-[10px] border px-3 text-xs font-medium',
                      active
                        ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                        : 'border-[var(--border-ink-strong)] bg-[var(--bg-surface)] text-[var(--text-ink)]',
                    ].join(' ')}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Output format
            </p>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: 'auto', label: 'Original' },
                  { id: 'png', label: 'PNG (Lossless)' },
                  { id: 'jpeg', label: 'JPG' },
                ] as const
              ).map((fmt) => (
                <button
                  key={fmt.id}
                  type="button"
                  onClick={() => {
                    setFormat(fmt.id);
                    resetResult();
                  }}
                  className={[
                    'min-h-[36px] rounded-[10px] border px-3 text-xs font-medium',
                    format === fmt.id
                      ? 'border-[var(--text-ink)] bg-[var(--text-ink)] text-[var(--bg-paper)]'
                      : 'border-[var(--border-ink-strong)] bg-[var(--bg-surface)] text-[var(--text-ink)]',
                  ].join(' ')}
                >
                  {fmt.label}
                </button>
              ))}
            </div>
          </div>

          {status !== 'processing' && status !== 'done' && (
            <button
              type="button"
              onClick={() => void handleUpscale()}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-[var(--accent)] px-6 text-sm font-semibold text-white hover:opacity-90"
            >
              Upscale Image {scale}×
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
          previewUrl={result.url}
          mimeType={result.mimeType}
          width={result.width}
          height={result.height}
          notes={result.notes}
          proMaxFileLabel={formatMB(getMaxPerFileMB('pro'))}
          resetLabel="Upscale another image"
          onReset={onClearAll}
        />
      )}

      {error && (
        <ErrorState
          title="Upscale Image"
          message={error}
          actionLabel="Dismiss"
          onAction={() => setError(null)}
        />
      )}
    </div>
  );
}
