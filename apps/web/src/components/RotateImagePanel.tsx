'use client';

import React from 'react';
import JSZip from 'jszip';
import {
  ArrowRight,
  Download,
  FlipHorizontal2,
  Plus,
  RotateCcw,
  RotateCw,
  Trash2,
} from 'lucide-react';
import { runBrowserImageTool, type BrowserProcessResult } from '@shrinkto/core/browser';
import { detectFileKind, formatMB, getMaxPerFileMB, validateFilesAgainstLimits } from '@shrinkto/tools';
import { ErrorState, ProgressBar, ResultPanel, formatBytesLabel } from '@shrinkto/ui';

export interface RotateImagePanelProps {
  initialFiles: File[];
  onClearAll: () => void;
}

interface RotateQueueItem {
  id: string;
  file: File;
  previewUrl: string;
  origW: number | null;
  origH: number | null;
  result?: BrowserProcessResult;
}

type OrientationFilter = 'all' | 'landscape' | 'portrait';

export function RotateImagePanel({ initialFiles, onClearAll }: RotateImagePanelProps) {
  const [items, setItems] = React.useState<RotateQueueItem[]>([]);
  const [rotateDeg, setRotateDeg] = React.useState<number>(90);
  const [flipX, setFlipX] = React.useState<boolean>(false);
  const [orientationFilter, setOrientationFilter] = React.useState<OrientationFilter>('all');
  const [status, setStatus] = React.useState<'idle' | 'processing' | 'done' | 'error'>('idle');
  const [progress, setProgress] = React.useState(0);
  const [stageLabel, setStageLabel] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [isZipping, setIsZipping] = React.useState(false);

  const addInputRef = React.useRef<HTMLInputElement>(null);
  const urlsToRevoke = React.useRef<string[]>([]);

  const appendImages = React.useCallback((files: File[], replace = false) => {
    setError(null);
    const images = files.filter((f) => detectFileKind(f) === 'image');
    if (images.length === 0) {
      setError('Select JPG, PNG, or WebP images.');
      return;
    }

    const limitCheck = validateFilesAgainstLimits('rotate-image', images, 'free');
    if (!limitCheck.ok) {
      setError(limitCheck.message ?? limitCheck.title ?? 'File limit exceeded.');
      return;
    }

    const built: RotateQueueItem[] = images.map((file) => {
      const previewUrl = URL.createObjectURL(file);
      urlsToRevoke.current.push(previewUrl);
      return {
        id: `${file.name}-${file.size}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        previewUrl,
        origW: null,
        origH: null,
      };
    });

    setItems((prev) => (replace ? built : [...prev, ...built]));
    setStatus('idle');

    for (const item of built) {
      const img = new Image();
      img.onload = () => {
        const w = Math.max(1, img.naturalWidth);
        const h = Math.max(1, img.naturalHeight);
        setItems((prev) =>
          prev.map((q) => (q.id === item.id ? { ...q, origW: w, origH: h } : q)),
        );
      };
      img.src = item.previewUrl;
    }
  }, []);

  React.useEffect(() => {
    if (initialFiles.length > 0) {
      appendImages(initialFiles, true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  React.useEffect(() => {
    const tracked = urlsToRevoke.current;
    return () => {
      for (const u of tracked) URL.revokeObjectURL(u);
    };
  }, []);

  const shouldTransformItem = React.useCallback(
    (item: RotateQueueItem): boolean => {
      if (orientationFilter === 'all' || !item.origW || !item.origH) return true;
      if (orientationFilter === 'landscape') return item.origW >= item.origH;
      return item.origH > item.origW;
    },
    [orientationFilter],
  );

  const handleRotateAll = async () => {
    if (items.length === 0) return;
    setError(null);
    setStatus('processing');
    setProgress(10);
    setStageLabel('Applying rotation...');

    try {
      const updated: RotateQueueItem[] = [];
      for (let i = 0; i < items.length; i += 1) {
        const item = items[i]!;
        const applyTransform = shouldTransformItem(item);
        const res = await runBrowserImageTool({
          toolId: 'rotate-image',
          file: item.file,
          options: {
            rotateDeg: applyTransform ? rotateDeg : 0,
            flipX: applyTransform ? flipX : false,
          },
          onProgress: (pct, stage) => {
            setProgress(Math.round(((i + pct / 100) / items.length) * 100));
            setStageLabel(stage);
          },
        });
        urlsToRevoke.current.push(res.url);
        updated.push({ ...item, result: res });
      }
      setItems(updated);
      setProgress(100);
      setStatus('done');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to rotate images');
      setStatus('error');
    }
  };

  const handleDownloadAllZip = async () => {
    const doneItems = items.filter((it) => it.result);
    if (doneItems.length === 0) return;
    setIsZipping(true);
    try {
      const zip = new JSZip();
      for (const it of doneItems) {
        if (it.result) zip.file(it.result.filename, it.result.blob);
      }
      const blob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(blob);
      urlsToRevoke.current.push(url);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'shrinkto-rotated-images.zip';
      a.click();
    } finally {
      setIsZipping(false);
    }
  };

  const removeItem = (id: string) => {
    setItems((prev) => {
      const next = prev.filter((it) => it.id !== id);
      if (next.length === 0) onClearAll();
      return next;
    });
  };

  const primaryItem = items[0];
  const doneItems = items.filter((it) => it.result);

  return (
    <div className="space-y-5 rounded-[16px] border border-[var(--border-ink)] bg-[var(--bg-paper)] p-4 sm:p-6">
      <input
        ref={addInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            appendImages(Array.from(e.target.files));
          }
          e.target.value = '';
        }}
      />

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-ink)] pb-3">
        <div>
          <p className="font-heading text-base font-semibold text-[var(--text-ink)]">
            {items.length === 1 ? primaryItem?.file.name : `${items.length} images selected`}
          </p>
          <p className="font-mono-num text-xs text-[var(--text-muted)]">
            {items.length === 1 && primaryItem
              ? `${formatBytesLabel(primaryItem.file.size)}${primaryItem.origW && primaryItem.origH ? ` · ${primaryItem.origW} × ${primaryItem.origH} px` : ''}`
              : `${formatBytesLabel(items.reduce((s, it) => s + it.file.size, 0))} total`}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => addInputRef.current?.click()}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[8px] border border-[var(--border-ink-strong)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-ink)] hover:border-[var(--text-ink)]"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Add images
          </button>
          <button
            type="button"
            onClick={onClearAll}
            className="text-xs font-medium text-[var(--text-muted)] underline underline-offset-2 hover:text-[var(--text-ink)]"
          >
            Clear all
          </button>
        </div>
      </div>

      {/* Main 2-column Live Preview + Rotate Options */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Live rotated/flipped image preview */}
        <div className="rounded-[12px] border border-[var(--border-ink)] bg-[#F3EFE7] p-4 sm:p-5 lg:col-span-7">
          <div
            className={
              items.length === 1
                ? 'flex flex-col items-center justify-center'
                : 'grid grid-cols-1 gap-3 sm:grid-cols-2'
            }
          >
            {items.map((item) => {
              const activeTransform = shouldTransformItem(item);
              const appliedDeg = activeTransform ? rotateDeg : 0;
              const appliedFlip = activeTransform ? flipX : false;
              const swap = appliedDeg === 90 || appliedDeg === 270;
              const outW = item.origW && item.origH ? (swap ? item.origH : item.origW) : null;
              const outH = item.origW && item.origH ? (swap ? item.origW : item.origH) : null;
              const orientationLabel =
                item.origW && item.origH
                  ? item.origW >= item.origH
                    ? 'Landscape'
                    : 'Portrait'
                  : null;

              return (
                <div
                  key={item.id}
                  className={[
                    'relative flex flex-col items-center rounded-[10px] border border-[var(--border-ink)] bg-[var(--bg-surface)] p-4',
                    items.length === 1 ? 'w-full' : '',
                  ].join(' ')}
                >
                  {items.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeItem(item.id)}
                      aria-label={`Remove ${item.file.name}`}
                      className="absolute top-2 right-2 z-10 inline-flex h-7 w-7 items-center justify-center rounded-[6px] border border-[var(--border-ink)] bg-[var(--bg-paper)] text-[var(--text-muted)] hover:text-[var(--error)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}

                  <div
                    className={
                      items.length === 1
                        ? 'flex h-[320px] w-full items-center justify-center overflow-hidden'
                        : 'flex h-44 w-full items-center justify-center overflow-hidden'
                    }
                  >
                    <img
                      src={item.previewUrl}
                      alt={`Rotated preview of ${item.file.name}`}
                      style={{
                        transform: `rotate(${appliedDeg}deg) scaleX(${appliedFlip ? -1 : 1})`,
                      }}
                      className={[
                        'rounded-[6px] object-contain transition-transform duration-150',
                        items.length === 1 ? 'max-h-[240px] max-w-[85%]' : 'max-h-32 max-w-[80%]',
                        !activeTransform ? 'opacity-60' : '',
                      ].join(' ')}
                    />
                  </div>

                  <div className="mt-2 w-full space-y-0.5 text-center">
                    <p className="truncate text-xs font-medium text-[var(--text-ink)]">
                      {item.file.name}
                    </p>
                    <p className="font-mono-num text-[11px] text-[var(--text-muted)]">
                      {orientationLabel ? `${orientationLabel} · ` : ''}
                      {outW && outH ? `${outW}×${outH} px · ` : ''}
                      {activeTransform
                        ? `${appliedDeg}°${appliedFlip ? ' + Flip' : ''}`
                        : 'Skipped by filter'}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: Rotate options sidebar */}
        <aside className="flex flex-col justify-between rounded-[12px] border border-[var(--border-ink)] bg-[var(--bg-surface)] p-5 lg:col-span-5">
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--border-ink)] pb-3">
              <div className="flex items-center gap-2">
                <RotateCw className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                <h2 className="font-heading text-lg font-bold text-[var(--text-ink)]">
                  Rotate options
                </h2>
              </div>
              <span className="font-mono-num rounded-[6px] border border-[var(--border-ink)] bg-[var(--bg-paper)] px-2 py-0.5 text-xs font-semibold text-[var(--text-ink)]">
                {rotateDeg}°{flipX ? ' · Flipped' : ''}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setRotateDeg((d) => (d + 90) % 360);
                  setStatus('idle');
                }}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[10px] border border-[var(--border-ink-strong)] bg-[var(--bg-paper)] px-3 text-xs font-semibold text-[var(--text-ink)] hover:border-[var(--text-ink)]"
              >
                <RotateCw className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                Right (+90°)
              </button>

              <button
                type="button"
                onClick={() => {
                  setRotateDeg((d) => (d + 270) % 360);
                  setStatus('idle');
                }}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[10px] border border-[var(--border-ink-strong)] bg-[var(--bg-paper)] px-3 text-xs font-semibold text-[var(--text-ink)] hover:border-[var(--text-ink)]"
              >
                <RotateCcw className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                Left (−90°)
              </button>

              <button
                type="button"
                onClick={() => {
                  setRotateDeg((d) => (d + 180) % 360);
                  setStatus('idle');
                }}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[10px] border border-[var(--border-ink-strong)] bg-[var(--bg-paper)] px-3 text-xs font-semibold text-[var(--text-ink)] hover:border-[var(--text-ink)]"
              >
                180°
              </button>

              <button
                type="button"
                aria-pressed={flipX}
                onClick={() => {
                  setFlipX((f) => !f);
                  setStatus('idle');
                }}
                className={[
                  'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[10px] border px-3 text-xs font-semibold transition-colors',
                  flipX
                    ? 'border-[var(--text-ink)] bg-[var(--text-ink)] text-[var(--bg-paper)]'
                    : 'border-[var(--border-ink-strong)] bg-[var(--bg-paper)] text-[var(--text-ink)] hover:border-[var(--text-ink)]',
                ].join(' ')}
              >
                <FlipHorizontal2 className="h-4 w-4" aria-hidden="true" />
                Flip horizontal
              </button>
            </div>

            <div className="space-y-2 border-t border-[var(--border-ink)] pt-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Apply to orientation
              </p>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'all', label: 'All images' },
                    { id: 'landscape', label: 'Landscape' },
                    { id: 'portrait', label: 'Portrait' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setOrientationFilter(opt.id);
                      setStatus('idle');
                    }}
                    className={[
                      'min-h-[38px] rounded-[8px] border px-2 text-xs font-medium',
                      orientationFilter === opt.id
                        ? 'border-[var(--text-ink)] bg-[var(--text-ink)] text-[var(--bg-paper)]'
                        : 'border-[var(--border-ink-strong)] bg-[var(--bg-paper)] text-[var(--text-ink)]',
                    ].join(' ')}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="pt-5">
            <button
              type="button"
              disabled={items.length === 0 || status === 'processing'}
              onClick={() => void handleRotateAll()}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-[var(--accent)] px-6 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              Rotate {items.length === 1 ? 'Image' : `${items.length} Images`}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </aside>
      </div>

      {status === 'processing' && <ProgressBar percent={progress} label={stageLabel} />}

      {status === 'done' && doneItems.length > 0 && (
        <div className="space-y-3">
          {doneItems.map((item) =>
            item.result ? (
              <ResultPanel
                key={item.id}
                filename={item.result.filename}
                originalKB={item.result.originalKB}
                finalKB={item.result.finalKB}
                targetMet={item.result.targetMet}
                downloadUrl={item.result.url}
                previewUrl={item.result.url}
                mimeType={item.result.mimeType}
                width={item.result.width}
                height={item.result.height}
                notes={item.result.notes}
                proMaxFileLabel={formatMB(getMaxPerFileMB('pro'))}
                resetLabel="Rotate another image"
                onReset={onClearAll}
              />
            ) : null,
          )}

          {doneItems.length >= 2 && (
            <div className="flex justify-end">
              <button
                type="button"
                disabled={isZipping}
                onClick={() => void handleDownloadAllZip()}
                className="inline-flex min-h-[48px] items-center gap-2 rounded-[12px] border border-[var(--text-ink)] bg-[var(--text-ink)] px-5 text-sm font-semibold text-[var(--bg-paper)]"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                {isZipping ? 'Creating ZIP...' : `Download all (${doneItems.length} files .zip)`}
              </button>
            </div>
          )}
        </div>
      )}

      {error && (
        <ErrorState
          title="Rotate Image"
          message={error}
          actionLabel="Dismiss"
          onAction={() => setError(null)}
        />
      )}
    </div>
  );
}
