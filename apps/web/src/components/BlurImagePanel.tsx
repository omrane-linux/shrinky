'use client';

import React from 'react';
import { ArrowRight, EyeOff, Plus, Trash2, X } from 'lucide-react';
import type { BlurRegionNorm } from '@shrinkto/core';
import { runBrowserBlurImage, type BrowserProcessResult } from '@shrinkto/core/browser';
import { ErrorState, ProgressBar, ResultPanel, formatBytesLabel } from '@shrinkto/ui';

export interface BlurImagePanelProps {
  file: File;
  onClearAll: () => void;
}

interface RegionItem extends BlurRegionNorm {
  id: string;
}

export function BlurImagePanel({ file, onClearAll }: BlurImagePanelProps) {
  const [previewUrl, setPreviewUrl] = React.useState<string | null>(null);
  const [regions, setRegions] = React.useState<RegionItem[]>([]);
  const [draftBox, setDraftBox] = React.useState<BlurRegionNorm | null>(null);
  const [effect, setEffect] = React.useState<'pixelate' | 'blur' | 'solid'>('pixelate');
  const [intensity, setIntensity] = React.useState<number>(18);
  const [status, setStatus] = React.useState<'idle' | 'processing' | 'done' | 'error'>('idle');
  const [progress, setProgress] = React.useState(0);
  const [stageLabel, setStageLabel] = React.useState('');
  const [result, setResult] = React.useState<BrowserProcessResult | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const stageRef = React.useRef<HTMLDivElement | null>(null);
  const anchorRef = React.useRef<{ x: number; y: number } | null>(null);
  const draftRef = React.useRef<BlurRegionNorm | null>(null);
  const urlsToRevoke = React.useRef<string[]>([]);

  React.useEffect(() => {
    const url = URL.createObjectURL(file);
    urlsToRevoke.current.push(url);
    setPreviewUrl(url);
    setRegions([]);
    setResult(null);
    setStatus('idle');
  }, [file]);

  React.useEffect(() => {
    const tracked = urlsToRevoke.current;
    return () => {
      for (const u of tracked) URL.revokeObjectURL(u);
    };
  }, []);

  const toFrac = React.useCallback((clientX: number, clientY: number) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (clientY - rect.top) / rect.height)),
    };
  }, []);

  const isDrawing = draftBox !== null;

  React.useEffect(() => {
    if (!isDrawing) return;

    const onMove = (ev: PointerEvent) => {
      const anchor = anchorRef.current;
      const pt = toFrac(ev.clientX, ev.clientY);
      if (!anchor || !pt) return;
      const x = Math.min(anchor.x, pt.x);
      const y = Math.min(anchor.y, pt.y);
      const width = Math.abs(pt.x - anchor.x);
      const height = Math.abs(pt.y - anchor.y);
      const next = { x, y, width, height };
      draftRef.current = next;
      setDraftBox(next);
    };

    const onUp = () => {
      const cur = draftRef.current;
      draftRef.current = null;
      anchorRef.current = null;
      setDraftBox(null);
      if (cur && cur.width >= 0.03 && cur.height >= 0.03) {
        setRegions((prev) => [
          ...prev,
          { ...cur, id: `reg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}` },
        ]);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [isDrawing, toFrac]);

  const startDraw = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const pt = toFrac(e.clientX, e.clientY);
    if (!pt) return;
    e.preventDefault();
    setStatus('idle');
    setResult(null);
    setError(null);
    anchorRef.current = pt;
    const initial = { x: pt.x, y: pt.y, width: 0, height: 0 };
    draftRef.current = initial;
    setDraftBox(initial);
  };

  const addCenterSampleBox = () => {
    setRegions((prev) => [
      ...prev,
      {
        id: `reg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        x: 0.25,
        y: 0.35,
        width: 0.5,
        height: 0.2,
      },
    ]);
    setStatus('idle');
    setResult(null);
    setError(null);
  };

  const handleApply = async () => {
    if (regions.length === 0) {
      setError('Click and drag over sensitive numbers, plates, or faces on the image first.');
      return;
    }

    setError(null);
    setStatus('processing');
    setProgress(20);
    setStageLabel('Flattening redacted regions...');
    try {
      const res = await runBrowserBlurImage({
        file,
        regions,
        effect,
        intensity,
        onProgress: (pct, stage) => {
          setProgress(pct);
          setStageLabel(stage);
        },
      });
      urlsToRevoke.current.push(res.url);
      setResult(res);
      setStatus('done');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to blur image');
      setStatus('error');
    }
  };

  const allBoxes = draftBox ? [...regions, { ...draftBox, id: 'draft' }] : regions;

  return (
    <div className="space-y-5 rounded-[16px] border border-[var(--border-ink)] bg-[var(--bg-paper)] p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-ink)] pb-3">
        <div>
          <p className="font-heading text-base font-semibold text-[var(--text-ink)]">
            {file.name}
          </p>
          <p className="font-mono-num text-xs text-[var(--text-muted)]">
            {formatBytesLabel(file.size)} · Click and drag rectangles over sensitive areas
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
        <div className="flex flex-col items-center justify-center rounded-[12px] border border-[var(--border-ink)] bg-[#EAE6DC] p-4 md:col-span-7">
          {previewUrl && (
            <div
              ref={stageRef}
              onPointerDown={startDraw}
              data-testid="blur-stage"
              className="relative inline-block cursor-crosshair touch-none select-none overflow-hidden rounded-[6px] border border-[var(--border-ink)] bg-white shadow-sm"
            >
              <img
                src={previewUrl}
                alt={`Redaction preview of ${file.name}`}
                draggable={false}
                className="pointer-events-none block max-h-80 w-auto max-w-full"
              />
              {allBoxes.map((box) => (
                <div
                  key={box.id}
                  style={{
                    left: `${box.x * 100}%`,
                    top: `${box.y * 100}%`,
                    width: `${box.width * 100}%`,
                    height: `${box.height * 100}%`,
                  }}
                  className={[
                    'absolute border-2 border-[var(--accent)]',
                    effect === 'solid' ? 'bg-[#16130F]' : 'bg-white/25 backdrop-blur-md',
                  ].join(' ')}
                >
                  {box.id !== 'draft' && (
                    <button
                      type="button"
                      aria-label="Remove redaction box"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        setRegions((prev) => prev.filter((r) => r.id !== box.id));
                      }}
                      className="absolute -right-2 -top-2 flex h-5 w-5 items-center justify-center rounded-full bg-[var(--text-ink)] text-white shadow hover:bg-[var(--accent)]"
                    >
                      <X className="h-3 w-3" aria-hidden="true" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={addCenterSampleBox}
              className="inline-flex items-center gap-1 rounded-[8px] border border-[var(--border-ink-strong)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-ink)] hover:border-[var(--text-ink)]"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add redaction box
            </button>
            {regions.length > 0 && (
              <button
                type="button"
                onClick={() => setRegions([])}
                className="inline-flex items-center gap-1 rounded-[8px] border border-[var(--border-ink)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--accent)]"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Clear all ({regions.length})
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-col justify-between space-y-4 md:col-span-5">
          <div className="space-y-4">
            <div className="space-y-2">
              <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                <EyeOff className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
                Redaction style
              </p>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { id: 'pixelate', label: 'Pixelate' },
                    { id: 'blur', label: 'Blur' },
                    { id: 'solid', label: 'Solid Black' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setEffect(opt.id);
                      setStatus('idle');
                      setResult(null);
                    }}
                    className={[
                      'min-h-[38px] rounded-[10px] border px-3 text-xs font-medium',
                      effect === opt.id
                        ? 'border-[var(--text-ink)] bg-[var(--text-ink)] text-[var(--bg-paper)]'
                        : 'border-[var(--border-ink-strong)] bg-[var(--bg-surface)] text-[var(--text-ink)]',
                    ].join(' ')}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {effect !== 'solid' && (
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Strength
                </p>
                <div className="flex flex-wrap gap-2">
                  {[
                    { label: 'Light', val: 10 },
                    { label: 'Medium', val: 18 },
                    { label: 'Strong', val: 30 },
                  ].map((s) => (
                    <button
                      key={s.label}
                      type="button"
                      onClick={() => {
                        setIntensity(s.val);
                        setStatus('idle');
                        setResult(null);
                      }}
                      className={[
                        'min-h-[36px] rounded-[10px] border px-3 text-xs font-medium',
                        intensity === s.val
                          ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                          : 'border-[var(--border-ink-strong)] bg-[var(--bg-surface)] text-[var(--text-ink)]',
                      ].join(' ')}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <p className="text-xs text-[var(--text-muted)]">
              Redacted regions are flattened permanently into the exported image pixels so hidden
              details cannot be reversed.
            </p>
          </div>

          {status !== 'processing' && status !== 'done' && (
            <button
              type="button"
              onClick={() => void handleApply()}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-[var(--accent)] px-6 text-sm font-semibold text-white hover:opacity-90"
            >
              Blur &amp; Save Image ({regions.length})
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
          resetLabel="Redact another image"
          onReset={onClearAll}
        />
      )}

      {error && (
        <ErrorState
          title="Blur & Redact Image"
          message={error}
          actionLabel="Dismiss"
          onAction={() => setError(null)}
        />
      )}
    </div>
  );
}
