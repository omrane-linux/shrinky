'use client';

import React from 'react';
import { ArrowRight, Eraser, RotateCcw } from 'lucide-react';
import { removeEdgeBackgroundRgba } from '@shrinkto/core';
import {
  runBrowserRemoveBackground,
  type BgReplacementMode,
  type BrowserProcessResult,
} from '@shrinkto/core/browser';
import { ErrorState, ProgressBar, ResultPanel, formatBytesLabel } from '@shrinkto/ui';

export interface RemoveBgPanelProps {
  file: File;
  onClearAll: () => void;
}

const BACKDROPS: Array<{ id: BgReplacementMode; label: string; rgb: [number, number, number] | null }> = [
  { id: 'transparent', label: 'Transparent PNG', rgb: null },
  { id: 'white', label: 'Passport White', rgb: [255, 255, 255] },
  { id: 'lightgray', label: 'Soft Gray', rgb: [243, 244, 246] },
  { id: 'lightblue', label: 'Light Blue', rgb: [224, 242, 254] },
];

export function RemoveBgPanel({ file, onClearAll }: RemoveBgPanelProps) {
  const [livePreviewUrl, setLivePreviewUrl] = React.useState<string | null>(null);
  const [tolerance, setTolerance] = React.useState(38);
  const [replacement, setReplacement] = React.useState<BgReplacementMode>('white');
  const [seedPoints, setSeedPoints] = React.useState<Array<{ x: number; y: number }>>([]);
  const [status, setStatus] = React.useState<'idle' | 'processing' | 'done' | 'error'>('idle');
  const [progress, setProgress] = React.useState(0);
  const [stageLabel, setStageLabel] = React.useState('');
  const [result, setResult] = React.useState<BrowserProcessResult | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const urlsToRevoke = React.useRef<string[]>([]);

  // Generate lightweight live preview cutout whenever tolerance / seeds / backdrop change
  React.useEffect(() => {
    let active = true;
    const rawUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      if (!active) {
        URL.revokeObjectURL(rawUrl);
        return;
      }
      const scale = Math.min(1, 420 / Math.max(1, img.naturalWidth, img.naturalHeight));
      const w = Math.max(1, Math.round(img.naturalWidth * scale));
      const h = Math.max(1, Math.round(img.naturalHeight * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, w, h);
        const data = ctx.getImageData(0, 0, w, h);
        const bgRgb = BACKDROPS.find((b) => b.id === replacement)?.rgb ?? null;
        const cutout = removeEdgeBackgroundRgba(data.data, w, h, {
          tolerance,
          seedPoints: seedPoints.length > 0 ? seedPoints : undefined,
          replacementRgb: bgRgb,
        });
        ctx.putImageData(new ImageData(new Uint8ClampedArray(cutout), w, h), 0, 0);
        setLivePreviewUrl(canvas.toDataURL('image/png'));
      }
      URL.revokeObjectURL(rawUrl);
    };
    img.onerror = () => URL.revokeObjectURL(rawUrl);
    img.src = rawUrl;
    return () => {
      active = false;
    };
  }, [file, tolerance, replacement, seedPoints]);

  React.useEffect(() => {
    const tracked = urlsToRevoke.current;
    return () => {
      for (const u of tracked) URL.revokeObjectURL(u);
    };
  }, []);

  const handlePreviewClick = (e: React.MouseEvent<HTMLImageElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    setSeedPoints((prev) => [...prev, { x, y }]);
    setStatus('idle');
    setResult(null);
  };

  const handleExport = async () => {
    setError(null);
    setStatus('processing');
    setProgress(15);
    setStageLabel('Processing full-resolution cutout...');
    try {
      const res = await runBrowserRemoveBackground({
        file,
        tolerance,
        seedPoints: seedPoints.length > 0 ? seedPoints : undefined,
        replacement,
        onProgress: (pct, stage) => {
          setProgress(pct);
          setStageLabel(stage);
        },
      });
      urlsToRevoke.current.push(res.url);
      setResult(res);
      setStatus('done');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove background');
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
            {formatBytesLabel(file.size)} · Click anywhere on the background to sample extra areas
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
        <div
          style={{
            backgroundImage:
              'linear-gradient(45deg, #e5e0d5 25%, transparent 25%), linear-gradient(-45deg, #e5e0d5 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e5e0d5 75%), linear-gradient(-45deg, transparent 75%, #e5e0d5 75%)',
            backgroundSize: '16px 16px',
            backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0',
          }}
          className="flex flex-col items-center justify-center rounded-[12px] border border-[var(--border-ink)] bg-[#F5F2EB] p-4 md:col-span-6"
        >
          {livePreviewUrl && (
            <img
              src={livePreviewUrl}
              alt={`Background cutout preview of ${file.name}`}
              onClick={handlePreviewClick}
              className="max-h-72 w-auto cursor-crosshair rounded-[6px] border border-[var(--border-ink)] shadow-sm"
            />
          )}
        </div>

        <div className="space-y-4 md:col-span-6">
          <div className="space-y-2">
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              <Eraser className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
              New backdrop
            </p>
            <div className="flex flex-wrap gap-2">
              {BACKDROPS.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => {
                    setReplacement(b.id);
                    setStatus('idle');
                    setResult(null);
                  }}
                  className={[
                    'min-h-[38px] rounded-[10px] border px-3 text-xs font-medium',
                    replacement === b.id
                      ? 'border-[var(--text-ink)] bg-[var(--text-ink)] text-[var(--bg-paper)]'
                      : 'border-[var(--border-ink-strong)] bg-[var(--bg-surface)] text-[var(--text-ink)]',
                  ].join(' ')}
                >
                  {b.label}
                </button>
              ))}
            </div>
          </div>

          <label className="block space-y-1.5 rounded-[10px] border border-[var(--border-ink)] bg-[var(--bg-surface)] p-3">
            <span className="flex items-center justify-between text-xs font-medium text-[var(--text-ink)]">
              <span>Edge tolerance</span>
              <span className="font-mono-num font-bold">{tolerance}</span>
            </span>
            <input
              type="range"
              min={10}
              max={95}
              value={tolerance}
              onChange={(e) => {
                setTolerance(Number(e.target.value));
                setStatus('idle');
                setResult(null);
              }}
              className="w-full accent-[var(--accent)]"
            />
          </label>

          {seedPoints.length > 0 && (
            <button
              type="button"
              onClick={() => setSeedPoints([])}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent)] underline underline-offset-2"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Reset custom background points ({seedPoints.length})
            </button>
          )}

          {status !== 'processing' && status !== 'done' && (
            <button
              type="button"
              onClick={() => void handleExport()}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-[var(--accent)] px-6 text-sm font-semibold text-white hover:opacity-90"
            >
              Remove Background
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
          resetLabel="Edit another photo"
          onReset={onClearAll}
        />
      )}

      {error && (
        <ErrorState
          title="Remove Background"
          message={error}
          actionLabel="Dismiss"
          onAction={() => setError(null)}
        />
      )}
    </div>
  );
}
