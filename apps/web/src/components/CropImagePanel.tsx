'use client';

import React from 'react';
import { ArrowRight, Crop, RotateCcw } from 'lucide-react';
import { runBrowserImageTool, type BrowserProcessResult } from '@shrinkto/core/browser';
import { formatMB, getMaxPerFileMB } from '@shrinkto/tools';
import { ErrorState, ProgressBar, ResultPanel, formatBytesLabel } from '@shrinkto/ui';

export interface CropImagePanelProps {
  file: File;
  onClearAll: () => void;
}

interface PixelCropBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

type HandleKey = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

type DragSession =
  | { mode: 'draw'; anchorX: number; anchorY: number }
  | { mode: 'move'; anchorX: number; anchorY: number; startBox: PixelCropBox }
  | { mode: 'resize'; handle: HandleKey; startBox: PixelCropBox };

const MIN_CROP_PX = 16;

const HANDLES: Array<{
  key: HandleKey;
  posClass: string;
  label: string;
}> = [
  { key: 'nw', posClass: '-left-1.5 -top-1.5 cursor-nwse-resize', label: 'Resize top-left corner' },
  {
    key: 'n',
    posClass: 'left-1/2 -top-1.5 -translate-x-1/2 cursor-ns-resize',
    label: 'Resize top edge',
  },
  { key: 'ne', posClass: '-right-1.5 -top-1.5 cursor-nesw-resize', label: 'Resize top-right corner' },
  {
    key: 'e',
    posClass: '-right-1.5 top-1/2 -translate-y-1/2 cursor-ew-resize',
    label: 'Resize right edge',
  },
  {
    key: 'se',
    posClass: '-bottom-1.5 -right-1.5 cursor-nwse-resize',
    label: 'Resize bottom-right corner',
  },
  {
    key: 's',
    posClass: '-bottom-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize',
    label: 'Resize bottom edge',
  },
  {
    key: 'sw',
    posClass: '-bottom-1.5 -left-1.5 cursor-nesw-resize',
    label: 'Resize bottom-left corner',
  },
  {
    key: 'w',
    posClass: '-left-1.5 top-1/2 -translate-y-1/2 cursor-ew-resize',
    label: 'Resize left edge',
  },
];

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function defaultInsetBox(naturalW: number, naturalH: number): PixelCropBox {
  const padX = Math.round(naturalW * 0.1);
  const padY = Math.round(naturalH * 0.1);
  const width = Math.max(Math.min(naturalW, MIN_CROP_PX), naturalW - padX * 2);
  const height = Math.max(Math.min(naturalH, MIN_CROP_PX), naturalH - padY * 2);
  return {
    x: Math.max(0, Math.round((naturalW - width) / 2)),
    y: Math.max(0, Math.round((naturalH - height) / 2)),
    width,
    height,
  };
}

export function CropImagePanel({ file, onClearAll }: CropImagePanelProps) {
  const [previewUrl, setPreviewUrl] = React.useState<string | null>(null);
  const [naturalSize, setNaturalSize] = React.useState<{ w: number; h: number } | null>(null);
  const [cropBox, setCropBox] = React.useState<PixelCropBox>({
    x: 0,
    y: 0,
    width: 100,
    height: 100,
  });
  const [isDragging, setIsDragging] = React.useState(false);
  const [status, setStatus] = React.useState<'idle' | 'processing' | 'done' | 'error'>('idle');
  const [progress, setProgress] = React.useState(0);
  const [stageLabel, setStageLabel] = React.useState('');
  const [result, setResult] = React.useState<BrowserProcessResult | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const stageRef = React.useRef<HTMLDivElement | null>(null);
  const dragRef = React.useRef<DragSession | null>(null);
  const urlsToRevoke = React.useRef<string[]>([]);

  React.useEffect(() => {
    const url = URL.createObjectURL(file);
    urlsToRevoke.current.push(url);
    setPreviewUrl(url);
    setStatus('idle');
    setResult(null);
    setError(null);

    const img = new Image();
    img.onload = () => {
      const w = Math.max(1, img.naturalWidth);
      const h = Math.max(1, img.naturalHeight);
      setNaturalSize({ w, h });
      setCropBox(defaultInsetBox(w, h));
    };
    img.src = url;
  }, [file]);

  React.useEffect(() => {
    const tracked = urlsToRevoke.current;
    return () => {
      for (const u of tracked) URL.revokeObjectURL(u);
    };
  }, []);

  const minW = naturalSize ? Math.min(naturalSize.w, MIN_CROP_PX) : 1;
  const minH = naturalSize ? Math.min(naturalSize.h, MIN_CROP_PX) : 1;

  const toNaturalPoint = React.useCallback(
    (clientX: number, clientY: number) => {
      const rect = stageRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0 || rect.height <= 0 || !naturalSize) return null;
      const nx = clamp(((clientX - rect.left) / rect.width) * naturalSize.w, 0, naturalSize.w);
      const ny = clamp(((clientY - rect.top) / rect.height) * naturalSize.h, 0, naturalSize.h);
      return { px: Math.round(nx), py: Math.round(ny) };
    },
    [naturalSize],
  );

  React.useEffect(() => {
    if (!isDragging || !naturalSize) return;

    const handleMove = (ev: PointerEvent) => {
      const session = dragRef.current;
      if (!session) return;
      const pt = toNaturalPoint(ev.clientX, ev.clientY);
      if (!pt) return;

      if (session.mode === 'draw') {
        const dx = Math.abs(pt.px - session.anchorX);
        const dy = Math.abs(pt.py - session.anchorY);
        if (dx < 4 && dy < 4) return;
        let x = Math.min(session.anchorX, pt.px);
        let y = Math.min(session.anchorY, pt.py);
        const width = clamp(dx, minW, naturalSize.w);
        const height = clamp(dy, minH, naturalSize.h);
        if (x + width > naturalSize.w) x = naturalSize.w - width;
        if (y + height > naturalSize.h) y = naturalSize.h - height;
        setCropBox({ x, y, width, height });
        return;
      }

      if (session.mode === 'move') {
        const dx = pt.px - session.anchorX;
        const dy = pt.py - session.anchorY;
        const x = clamp(session.startBox.x + dx, 0, naturalSize.w - session.startBox.width);
        const y = clamp(session.startBox.y + dy, 0, naturalSize.h - session.startBox.height);
        setCropBox({ ...session.startBox, x, y });
        return;
      }

      const { handle, startBox } = session;
      let left = startBox.x;
      let top = startBox.y;
      let right = startBox.x + startBox.width;
      let bottom = startBox.y + startBox.height;

      if (handle.includes('w')) left = clamp(pt.px, 0, right - minW);
      if (handle.includes('e')) right = clamp(pt.px, left + minW, naturalSize.w);
      if (handle.includes('n')) top = clamp(pt.py, 0, bottom - minH);
      if (handle.includes('s')) bottom = clamp(pt.py, top + minH, naturalSize.h);

      setCropBox({
        x: left,
        y: top,
        width: right - left,
        height: bottom - top,
      });
    };

    const handleUp = () => {
      dragRef.current = null;
      setIsDragging(false);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [isDragging, naturalSize, minW, minH, toNaturalPoint]);

  const startStageDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !naturalSize) return;
    const pt = toNaturalPoint(e.clientX, e.clientY);
    if (!pt) return;

    e.preventDefault();
    setStatus('idle');
    setResult(null);
    setError(null);

    const insideBox =
      pt.px >= cropBox.x &&
      pt.px <= cropBox.x + cropBox.width &&
      pt.py >= cropBox.y &&
      pt.py <= cropBox.y + cropBox.height;

    if (insideBox) {
      dragRef.current = {
        mode: 'move',
        anchorX: pt.px,
        anchorY: pt.py,
        startBox: cropBox,
      };
    } else {
      dragRef.current = {
        mode: 'draw',
        anchorX: pt.px,
        anchorY: pt.py,
      };
    }
    setIsDragging(true);
  };

  const startHandleDrag = (handle: HandleKey, e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.preventDefault();
    setStatus('idle');
    setResult(null);
    setError(null);
    dragRef.current = {
      mode: 'resize',
      handle,
      startBox: cropBox,
    };
    setIsDragging(true);
  };

  const updateNumericField = (field: keyof PixelCropBox, rawValue: string) => {
    if (!naturalSize) return;
    const parsed = Number(rawValue);
    if (!Number.isFinite(parsed)) return;
    const val = Math.round(parsed);

    setStatus('idle');
    setResult(null);
    setError(null);

    setCropBox((prev) => {
      if (field === 'width') {
        const width = clamp(val, 1, naturalSize.w);
        const x = clamp(prev.x, 0, naturalSize.w - width);
        return { ...prev, x, width };
      }
      if (field === 'height') {
        const height = clamp(val, 1, naturalSize.h);
        const y = clamp(prev.y, 0, naturalSize.h - height);
        return { ...prev, y, height };
      }
      if (field === 'x') {
        const x = clamp(val, 0, naturalSize.w - 1);
        const width = clamp(prev.width, 1, naturalSize.w - x);
        return { ...prev, x, width };
      }
      const y = clamp(val, 0, naturalSize.h - 1);
      const height = clamp(prev.height, 1, naturalSize.h - y);
      return { ...prev, y, height };
    });
  };

  const handleCrop = async () => {
    setError(null);
    setStatus('processing');
    setProgress(25);
    setStageLabel(`Cropping to ${cropBox.width}×${cropBox.height} px...`);
    try {
      const res = await runBrowserImageTool({
        toolId: 'crop-image',
        file,
        options: {
          x: cropBox.x,
          y: cropBox.y,
          width: cropBox.width,
          height: cropBox.height,
          quality: 92,
        },
        onProgress: (pct, stage) => {
          setProgress(pct);
          setStageLabel(stage);
        },
      });
      urlsToRevoke.current.push(res.url);
      setResult(res);
      setStatus('done');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to crop image');
      setStatus('error');
    }
  };

  const pctBox = React.useMemo(() => {
    if (!naturalSize) {
      return { x: 0, y: 0, width: 100, height: 100 };
    }
    return {
      x: (cropBox.x / naturalSize.w) * 100,
      y: (cropBox.y / naturalSize.h) * 100,
      width: (cropBox.width / naturalSize.w) * 100,
      height: (cropBox.height / naturalSize.h) * 100,
    };
  }, [cropBox, naturalSize]);

  return (
    <div className="space-y-5 rounded-[16px] border border-[var(--border-ink)] bg-[var(--bg-paper)] p-4 sm:p-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-ink)] pb-3">
        <div>
          <p className="font-heading text-base font-semibold text-[var(--text-ink)]">
            {file.name}
          </p>
          <p className="font-mono-num text-xs text-[var(--text-muted)]">
            {formatBytesLabel(file.size)}
            {naturalSize ? ` · Original ${naturalSize.w} × ${naturalSize.h} px` : ''}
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

      {/* Main 2-column Cropper + Crop Options sidebar */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Interactive image canvas */}
        <div className="flex flex-col items-center justify-center rounded-[12px] border border-[var(--border-ink)] bg-[#F3EFE7] p-4 sm:p-6 lg:col-span-8">
          {previewUrl && naturalSize ? (
            <div
              ref={stageRef}
              onPointerDown={startStageDrag}
              role="application"
              aria-label="Interactive image crop selection area"
              className="relative inline-block max-w-full select-none overflow-hidden border border-[var(--border-ink-strong)] bg-white shadow-sm touch-none cursor-crosshair"
            >
              <img
                src={previewUrl}
                alt={`Crop preview of ${file.name}`}
                draggable={false}
                className="block max-h-[460px] w-auto max-w-full object-contain pointer-events-none"
              />

              {/* Dimmed regions outside the crop box */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 bg-[#16130F]/55"
                style={{ height: `${pctBox.y}%` }}
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 bg-[#16130F]/55"
                style={{ top: `${pctBox.y + pctBox.height}%` }}
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute left-0 bg-[#16130F]/55"
                style={{
                  top: `${pctBox.y}%`,
                  height: `${pctBox.height}%`,
                  width: `${pctBox.x}%`,
                }}
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute right-0 bg-[#16130F]/55"
                style={{
                  top: `${pctBox.y}%`,
                  height: `${pctBox.height}%`,
                  left: `${pctBox.x + pctBox.width}%`,
                }}
              />

              {/* Active crop rectangle */}
              <div
                style={{
                  left: `${pctBox.x}%`,
                  top: `${pctBox.y}%`,
                  width: `${pctBox.width}%`,
                  height: `${pctBox.height}%`,
                }}
                className="absolute border-2 border-[var(--accent)] cursor-move"
              >
                {/* Rule-of-thirds dashed guides */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 left-1/3 border-l border-dashed border-white/75"
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 left-2/3 border-l border-dashed border-white/75"
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-1/3 border-t border-dashed border-white/75"
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-2/3 border-t border-dashed border-white/75"
                />

                {/* 8 drag handles */}
                {HANDLES.map((h) => (
                  <button
                    key={h.key}
                    type="button"
                    aria-label={h.label}
                    onPointerDown={(e) => startHandleDrag(h.key, e)}
                    className={`absolute h-3 w-3 rounded-[2px] border border-[var(--text-ink)] bg-white shadow-xs ${h.posClass}`}
                  />
                ))}
              </div>
            </div>
          ) : (
            <div className="flex h-64 items-center justify-center text-xs text-[var(--text-muted)]">
              Loading image...
            </div>
          )}

          {naturalSize && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 w-full text-xs text-[var(--text-muted)]">
              <span>Drag handles or drag inside the frame to reposition.</span>
              <span className="font-mono-num font-medium text-[var(--text-ink)]">
                Selection: {cropBox.width} × {cropBox.height} px
              </span>
            </div>
          )}
        </div>

        {/* Right: Crop options panel */}
        <aside className="flex flex-col justify-between rounded-[12px] border border-[var(--border-ink)] bg-[var(--bg-surface)] p-5 lg:col-span-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--border-ink)] pb-3">
              <div className="flex items-center gap-2">
                <Crop className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                <h2 className="font-heading text-lg font-bold text-[var(--text-ink)]">
                  Crop options
                </h2>
              </div>
              {naturalSize && (
                <button
                  type="button"
                  onClick={() => {
                    setCropBox({ x: 0, y: 0, width: naturalSize.w, height: naturalSize.h });
                    setStatus('idle');
                    setResult(null);
                  }}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-ink)]"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  Full image
                </button>
              )}
            </div>

            <div className="divide-y divide-[var(--border-ink)]">
              {(
                [
                  { id: 'crop-width', field: 'width', label: 'Width (px)', value: cropBox.width, min: 1, max: naturalSize?.w ?? 16000 },
                  { id: 'crop-height', field: 'height', label: 'Height (px)', value: cropBox.height, min: 1, max: naturalSize?.h ?? 16000 },
                  { id: 'crop-x', field: 'x', label: 'Position X (px)', value: cropBox.x, min: 0, max: Math.max(0, (naturalSize?.w ?? 16000) - 1) },
                  { id: 'crop-y', field: 'y', label: 'Position Y (px)', value: cropBox.y, min: 0, max: Math.max(0, (naturalSize?.h ?? 16000) - 1) },
                ] as const
              ).map((row) => (
                <div key={row.id} className="flex items-center justify-between gap-3 py-3">
                  <label
                    htmlFor={row.id}
                    className="text-sm font-medium text-[var(--text-ink)]"
                  >
                    {row.label}
                  </label>
                  <input
                    id={row.id}
                    type="number"
                    min={row.min}
                    max={row.max}
                    value={row.value}
                    disabled={!naturalSize || status === 'processing'}
                    onChange={(e) => updateNumericField(row.field, e.target.value)}
                    className="font-mono-num h-10 w-28 rounded-[8px] border border-[var(--border-ink-strong)] bg-[var(--bg-paper)] px-3 text-right text-sm font-medium text-[var(--text-ink)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="pt-5">
            <button
              type="button"
              disabled={!naturalSize || status === 'processing'}
              onClick={() => void handleCrop()}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-[var(--accent)] px-6 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              Crop Image
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </aside>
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
          resetLabel="Crop another image"
          onReset={onClearAll}
        />
      )}

      {error && (
        <ErrorState
          title="Crop Image"
          message={error}
          actionLabel="Dismiss"
          onAction={() => setError(null)}
        />
      )}
    </div>
  );
}
