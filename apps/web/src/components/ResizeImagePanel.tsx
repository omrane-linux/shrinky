'use client';

import React from 'react';
import JSZip from 'jszip';
import { ArrowRight, Download, Grid2x2, Percent, Plus, Scaling, Trash2 } from 'lucide-react';
import { runBrowserImageTool, type BrowserProcessResult } from '@shrinkto/core/browser';
import { detectFileKind, formatMB, getMaxPerFileMB, validateFilesAgainstLimits } from '@shrinkto/tools';
import { ErrorState, ProgressBar, ResultPanel, formatBytesLabel } from '@shrinkto/ui';

export interface ResizeImagePanelProps {
  initialFiles: File[];
  onClearAll: () => void;
}

interface ResizeQueueItem {
  id: string;
  file: File;
  previewUrl: string;
  origW: number | null;
  origH: number | null;
  result?: BrowserProcessResult;
}

export function ResizeImagePanel({ initialFiles, onClearAll }: ResizeImagePanelProps) {
  const [items, setItems] = React.useState<ResizeQueueItem[]>([]);
  const [mode, setMode] = React.useState<'pixels' | 'percentage'>('pixels');
  const [widthPx, setWidthPx] = React.useState<number>(800);
  const [heightPx, setHeightPx] = React.useState<number>(600);
  const [percent, setPercent] = React.useState<number>(50);
  const [maintainAspect, setMaintainAspect] = React.useState<boolean>(true);
  const [doNotEnlarge, setDoNotEnlarge] = React.useState<boolean>(false);
  const [status, setStatus] = React.useState<'idle' | 'processing' | 'done' | 'error'>('idle');
  const [progress, setProgress] = React.useState(0);
  const [stageLabel, setStageLabel] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [isZipping, setIsZipping] = React.useState(false);

  const addInputRef = React.useRef<HTMLInputElement>(null);
  const urlsToRevoke = React.useRef<string[]>([]);
  const seededDimsRef = React.useRef(false);

  const appendImages = React.useCallback((files: File[], replace = false) => {
    setError(null);
    const images = files.filter((f) => detectFileKind(f) === 'image');
    if (images.length === 0) {
      setError('Select JPG, PNG, or WebP images.');
      return;
    }

    const limitCheck = validateFilesAgainstLimits('resize-image', images, 'free');
    if (!limitCheck.ok) {
      setError(limitCheck.message ?? limitCheck.title ?? 'File limit exceeded.');
      return;
    }

    const built: ResizeQueueItem[] = images.map((file) => {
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
        if (!seededDimsRef.current) {
          seededDimsRef.current = true;
          setWidthPx(w);
          setHeightPx(h);
        }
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

  const primaryItem = items[0];

  const handleWidthChange = (val: number) => {
    const cleanW = Math.max(1, Math.min(16000, Math.round(val) || 1));
    setWidthPx(cleanW);
    setStatus('idle');
    if (maintainAspect && primaryItem?.origW && primaryItem?.origH) {
      const linkedH = Math.max(1, Math.round((cleanW * primaryItem.origH) / primaryItem.origW));
      setHeightPx(linkedH);
    }
  };

  const handleHeightChange = (val: number) => {
    const cleanH = Math.max(1, Math.min(16000, Math.round(val) || 1));
    setHeightPx(cleanH);
    setStatus('idle');
    if (maintainAspect && primaryItem?.origW && primaryItem?.origH) {
      const linkedW = Math.max(1, Math.round((cleanH * primaryItem.origW) / primaryItem.origH));
      setWidthPx(linkedW);
    }
  };

  const computePreviewDims = React.useCallback(
    (origW: number | null, origH: number | null) => {
      if (!origW || !origH) return null;
      let targetW = origW;
      let targetH = origH;

      if (mode === 'percentage') {
        const scale = Math.max(1, percent) / 100;
        targetW = Math.max(1, Math.round(origW * scale));
        targetH = Math.max(1, Math.round(origH * scale));
      } else if (maintainAspect) {
        const ratio = Math.min(widthPx / origW, heightPx / origH);
        targetW = Math.max(1, Math.round(origW * ratio));
        targetH = Math.max(1, Math.round(origH * ratio));
      } else {
        targetW = widthPx;
        targetH = heightPx;
      }

      if (doNotEnlarge && (targetW > origW || targetH > origH)) {
        const down = Math.min(origW / targetW, origH / targetH, 1);
        targetW = Math.max(1, Math.round(targetW * down));
        targetH = Math.max(1, Math.round(targetH * down));
      }

      return { w: targetW, h: targetH };
    },
    [mode, percent, maintainAspect, widthPx, heightPx, doNotEnlarge],
  );

  const handleResizeAll = async () => {
    if (items.length === 0) return;
    setError(null);
    setStatus('processing');
    setProgress(10);
    setStageLabel(`Resizing ${items.length} ${items.length === 1 ? 'image' : 'images'}...`);

    try {
      const updated: ResizeQueueItem[] = [];
      for (let i = 0; i < items.length; i += 1) {
        const item = items[i]!;
        const options =
          mode === 'percentage'
            ? {
                percent,
                maintainAspect: true,
                doNotEnlarge,
                format: 'auto',
              }
            : {
                width: widthPx,
                height: heightPx,
                maintainAspect,
                doNotEnlarge,
                format: 'auto',
              };

        const res = await runBrowserImageTool({
          toolId: 'resize-image',
          file: item.file,
          options,
          onProgress: (pct, stage) => {
            const overall = Math.round(((i + pct / 100) / items.length) * 100);
            setProgress(overall);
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
      setError(err instanceof Error ? err.message : 'Failed to resize images');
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
      a.download = 'shrinkto-resized-images.zip';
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

      {/* Main 2-column layout */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Live image previews */}
        <div className="rounded-[12px] border border-[var(--border-ink)] bg-[#F3EFE7] p-4 sm:p-5 lg:col-span-7">
          <div
            className={
              items.length === 1
                ? 'flex flex-col items-center justify-center'
                : 'grid grid-cols-1 gap-3 sm:grid-cols-2'
            }
          >
            {items.map((item) => {
              const target = computePreviewDims(item.origW, item.origH);
              return (
                <div
                  key={item.id}
                  className={[
                    'relative flex flex-col items-center rounded-[10px] border border-[var(--border-ink)] bg-[var(--bg-surface)] p-3',
                    items.length === 1 ? 'w-full' : '',
                  ].join(' ')}
                >
                  {items.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeItem(item.id)}
                      aria-label={`Remove ${item.file.name}`}
                      className="absolute top-2 right-2 inline-flex h-7 w-7 items-center justify-center rounded-[6px] border border-[var(--border-ink)] bg-[var(--bg-paper)] text-[var(--text-muted)] hover:text-[var(--error)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}

                  <img
                    src={item.previewUrl}
                    alt={`Preview of ${item.file.name}`}
                    className={
                      items.length === 1
                        ? 'max-h-[340px] w-auto rounded-[6px] object-contain'
                        : 'h-36 w-full rounded-[6px] object-contain'
                    }
                  />

                  <div className="mt-2.5 w-full space-y-0.5 text-center">
                    <p className="truncate text-xs font-medium text-[var(--text-ink)]">
                      {item.file.name}
                    </p>
                    {item.origW && item.origH && target && (
                      <p className="font-mono-num text-[11px] text-[var(--text-muted)]">
                        {item.origW}×{item.origH} →{' '}
                        <span className="font-semibold text-[var(--accent)]">
                          {target.w}×{target.h} px
                        </span>
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: Resize options sidebar */}
        <aside className="flex flex-col justify-between rounded-[12px] border border-[var(--border-ink)] bg-[var(--bg-surface)] p-5 lg:col-span-5">
          <div className="space-y-4">
            <div className="flex items-center gap-2 border-b border-[var(--border-ink)] pb-3">
              <Scaling className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
              <h2 className="font-heading text-lg font-bold text-[var(--text-ink)]">
                Resize options
              </h2>
            </div>

            {/* Mode tabs: By pixels | By percentage */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setMode('pixels');
                  setStatus('idle');
                }}
                className={[
                  'flex flex-col items-center justify-center gap-1.5 rounded-[10px] border p-3 text-xs font-semibold transition-colors',
                  mode === 'pixels'
                    ? 'border-[var(--text-ink)] bg-[var(--bg-paper)] text-[var(--text-ink)]'
                    : 'border-[var(--border-ink)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:border-[var(--border-ink-strong)]',
                ].join(' ')}
              >
                <Grid2x2 className="h-5 w-5" aria-hidden="true" />
                By pixels
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('percentage');
                  setStatus('idle');
                }}
                className={[
                  'flex flex-col items-center justify-center gap-1.5 rounded-[10px] border p-3 text-xs font-semibold transition-colors',
                  mode === 'percentage'
                    ? 'border-[var(--text-ink)] bg-[var(--bg-paper)] text-[var(--text-ink)]'
                    : 'border-[var(--border-ink)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:border-[var(--border-ink-strong)]',
                ].join(' ')}
              >
                <Percent className="h-5 w-5" aria-hidden="true" />
                By percentage
              </button>
            </div>

            {mode === 'pixels' ? (
              <div className="space-y-3">
                <p className="text-xs text-[var(--text-muted)]">
                  Resize {items.length === 1 ? 'image' : 'all images'} to an{' '}
                  <strong className="text-[var(--text-ink)]">exact size</strong> of:
                </p>

                <div className="divide-y divide-[var(--border-ink)] border-y border-[var(--border-ink)]">
                  <div className="flex items-center justify-between gap-3 py-3">
                    <label
                      htmlFor="resize-width-px"
                      className="text-sm font-medium text-[var(--text-ink)]"
                    >
                      Width (px):
                    </label>
                    <input
                      id="resize-width-px"
                      type="number"
                      min={1}
                      max={16000}
                      value={widthPx}
                      disabled={status === 'processing'}
                      onChange={(e) => handleWidthChange(Number(e.target.value))}
                      className="font-mono-num h-10 w-28 rounded-[8px] border border-[var(--border-ink-strong)] bg-[var(--bg-paper)] px-3 text-right text-sm font-medium text-[var(--text-ink)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3 py-3">
                    <label
                      htmlFor="resize-height-px"
                      className="text-sm font-medium text-[var(--text-ink)]"
                    >
                      Height (px):
                    </label>
                    <input
                      id="resize-height-px"
                      type="number"
                      min={1}
                      max={16000}
                      value={heightPx}
                      disabled={status === 'processing'}
                      onChange={(e) => handleHeightChange(Number(e.target.value))}
                      className="font-mono-num h-10 w-28 rounded-[8px] border border-[var(--border-ink-strong)] bg-[var(--bg-paper)] px-3 text-right text-sm font-medium text-[var(--text-ink)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>
                </div>

                <label className="flex cursor-pointer items-center gap-2.5 pt-1 text-sm text-[var(--text-ink)]">
                  <input
                    type="checkbox"
                    checked={maintainAspect}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setMaintainAspect(next);
                      if (next && primaryItem?.origW && primaryItem?.origH) {
                        setHeightPx(
                          Math.max(1, Math.round((widthPx * primaryItem.origH) / primaryItem.origW)),
                        );
                      }
                      setStatus('idle');
                    }}
                    className="h-4 w-4 accent-[var(--accent)]"
                  />
                  Maintain aspect ratio
                </label>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-xs text-[var(--text-muted)]">
                  Scale {items.length === 1 ? 'image' : 'all images'} by percentage:
                </p>
                <div className="flex flex-wrap gap-2">
                  {[25, 50, 75, 150, 200].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => {
                        setPercent(pct);
                        setStatus('idle');
                      }}
                      className={[
                        'font-mono-num min-h-[38px] rounded-[8px] border px-3 text-xs font-semibold',
                        percent === pct
                          ? 'border-[var(--text-ink)] bg-[var(--text-ink)] text-[var(--bg-paper)]'
                          : 'border-[var(--border-ink-strong)] bg-[var(--bg-paper)] text-[var(--text-ink)]',
                      ].join(' ')}
                    >
                      {pct}%
                    </button>
                  ))}
                </div>
                <div className="flex items-center justify-between gap-3 border-y border-[var(--border-ink)] py-3">
                  <label
                    htmlFor="resize-percent-input"
                    className="text-sm font-medium text-[var(--text-ink)]"
                  >
                    Custom scale (%):
                  </label>
                  <input
                    id="resize-percent-input"
                    type="number"
                    min={1}
                    max={500}
                    value={percent}
                    disabled={status === 'processing'}
                    onChange={(e) => {
                      const v = Math.max(1, Math.min(500, Math.round(Number(e.target.value) || 50)));
                      setPercent(v);
                      setStatus('idle');
                    }}
                    className="font-mono-num h-10 w-28 rounded-[8px] border border-[var(--border-ink-strong)] bg-[var(--bg-paper)] px-3 text-right text-sm font-medium text-[var(--text-ink)]"
                  />
                </div>
              </div>
            )}

            <label className="flex cursor-pointer items-center gap-2.5 text-sm text-[var(--text-ink)]">
              <input
                type="checkbox"
                checked={doNotEnlarge}
                onChange={(e) => {
                  setDoNotEnlarge(e.target.checked);
                  setStatus('idle');
                }}
                className="h-4 w-4 accent-[var(--accent)]"
              />
              Do not enlarge if smaller
            </label>
          </div>

          <div className="pt-5">
            <button
              type="button"
              disabled={items.length === 0 || status === 'processing'}
              onClick={() => void handleResizeAll()}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-[var(--accent)] px-6 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              Resize {items.length === 1 ? 'Image' : `${items.length} Images`}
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
                resetLabel="Resize another image"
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
          title="Resize Image"
          message={error}
          actionLabel="Dismiss"
          onAction={() => setError(null)}
        />
      )}
    </div>
  );
}
