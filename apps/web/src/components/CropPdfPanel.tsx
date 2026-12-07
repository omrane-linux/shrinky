'use client';

import React from 'react';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  FileText,
  Info,
  RotateCcw,
} from 'lucide-react';
import { runBrowserCropPdf, type BrowserProcessResult } from '@shrinkto/core/browser';
import { ErrorState, ProgressBar, ResultPanel, formatBytesLabel } from '@shrinkto/ui';
import { renderPdfPagePreview } from '@/lib/pdf-preview';

export interface CropPdfPanelProps {
  file: File;
  onClearAll: () => void;
}

interface CropBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

type HandleKey = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

type DragSession =
  | { mode: 'draw'; anchorX: number; anchorY: number }
  | { mode: 'move'; anchorX: number; anchorY: number; startBox: CropBox }
  | { mode: 'resize'; handle: HandleKey; startBox: CropBox };

const FULL_BOX: CropBox = { x: 0, y: 0, width: 100, height: 100 };
const MIN_BOX_PCT = 10;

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
  {
    key: 'ne',
    posClass: '-right-1.5 -top-1.5 cursor-nesw-resize',
    label: 'Resize top-right corner',
  },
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

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

export function CropPdfPanel({ file, onClearAll }: CropPdfPanelProps) {
  const [previewUrl, setPreviewUrl] = React.useState<string | null>(null);
  const [pageCount, setPageCount] = React.useState<number | null>(null);
  const [currentPage, setCurrentPage] = React.useState(1);
  const [cropBox, setCropBox] = React.useState<CropBox>(FULL_BOX);
  const [scope, setScope] = React.useState<'all' | 'current'>('all');
  const [status, setStatus] = React.useState<'idle' | 'processing' | 'done' | 'error'>('idle');
  const [progress, setProgress] = React.useState(0);
  const [stageLabel, setStageLabel] = React.useState('');
  const [result, setResult] = React.useState<BrowserProcessResult | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [isDragging, setIsDragging] = React.useState(false);

  const stageRef = React.useRef<HTMLDivElement | null>(null);
  const dragRef = React.useRef<DragSession | null>(null);
  const urlsToRevoke = React.useRef<string[]>([]);

  React.useEffect(() => {
    setCurrentPage(1);
    setCropBox(FULL_BOX);
    setStatus('idle');
    setResult(null);
    setError(null);
  }, [file]);

  React.useEffect(() => {
    let active = true;
    void renderPdfPagePreview(file, currentPage, 520).then((res) => {
      if (!active) return;
      setPreviewUrl(res.previewUrl);
      setPageCount(res.pageCount);
    });
    return () => {
      active = false;
    };
  }, [file, currentPage]);

  React.useEffect(() => {
    const tracked = urlsToRevoke.current;
    return () => {
      for (const u of tracked) URL.revokeObjectURL(u);
    };
  }, []);

  const margins = React.useMemo(
    () => ({
      top: round1(cropBox.y),
      right: round1(100 - (cropBox.x + cropBox.width)),
      bottom: round1(100 - (cropBox.y + cropBox.height)),
      left: round1(cropBox.x),
    }),
    [cropBox],
  );

  const hasTrim =
    margins.top >= 0.5 ||
    margins.right >= 0.5 ||
    margins.bottom >= 0.5 ||
    margins.left >= 0.5;

  const isFullPage = !hasTrim;

  const toStagePercent = React.useCallback((clientX: number, clientY: number) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return null;
    return {
      px: clamp(((clientX - rect.left) / rect.width) * 100, 0, 100),
      py: clamp(((clientY - rect.top) / rect.height) * 100, 0, 100),
    };
  }, []);

  const resetCrop = () => {
    setCropBox(FULL_BOX);
    setStatus('idle');
    setResult(null);
    setError(null);
  };

  React.useEffect(() => {
    if (!isDragging) return;

    const handleMove = (ev: PointerEvent) => {
      const session = dragRef.current;
      if (!session) return;
      const pt = toStagePercent(ev.clientX, ev.clientY);
      if (!pt) return;

      if (session.mode === 'draw') {
        const dx = Math.abs(pt.px - session.anchorX);
        const dy = Math.abs(pt.py - session.anchorY);
        if (dx < 1.5 && dy < 1.5) return;

        let x = Math.min(session.anchorX, pt.px);
        let y = Math.min(session.anchorY, pt.py);
        const width = clamp(dx, MIN_BOX_PCT, 100);
        const height = clamp(dy, MIN_BOX_PCT, 100);
        if (x + width > 100) x = 100 - width;
        if (y + height > 100) y = 100 - height;
        setCropBox({ x, y, width, height });
        return;
      }

      if (session.mode === 'move') {
        const dx = pt.px - session.anchorX;
        const dy = pt.py - session.anchorY;
        const x = clamp(session.startBox.x + dx, 0, 100 - session.startBox.width);
        const y = clamp(session.startBox.y + dy, 0, 100 - session.startBox.height);
        setCropBox({ ...session.startBox, x, y });
        return;
      }

      const { handle, startBox } = session;
      let left = startBox.x;
      let top = startBox.y;
      let right = startBox.x + startBox.width;
      let bottom = startBox.y + startBox.height;

      if (handle.includes('w')) left = clamp(pt.px, 0, right - MIN_BOX_PCT);
      if (handle.includes('e')) right = clamp(pt.px, left + MIN_BOX_PCT, 100);
      if (handle.includes('n')) top = clamp(pt.py, 0, bottom - MIN_BOX_PCT);
      if (handle.includes('s')) bottom = clamp(pt.py, top + MIN_BOX_PCT, 100);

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
  }, [isDragging, toStagePercent]);

  const startStageDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const pt = toStagePercent(e.clientX, e.clientY);
    if (!pt) return;

    e.preventDefault();
    setStatus('idle');
    setResult(null);
    setError(null);

    const insideBox =
      !isFullPage &&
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
    if (e.button !== 0) return;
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

  const handleCrop = async () => {
    if (!hasTrim) {
      setError('Click and drag on the page or pull any corner/edge handle to select a crop area.');
      return;
    }

    setError(null);
    setStatus('processing');
    setProgress(15);
    setStageLabel('Applying crop box...');
    try {
      const res = await runBrowserCropPdf({
        file,
        margins,
        pageIndices: scope === 'current' ? [currentPage - 1] : undefined,
        onProgress: (pct, stage) => {
          setProgress(pct);
          setStageLabel(stage);
        },
      });
      urlsToRevoke.current.push(res.url);
      setResult(res);
      setStatus('done');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to crop PDF');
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
        {/* Interactive click-and-drag page canvas */}
        <div className="flex flex-col items-center justify-center rounded-[12px] border border-[var(--border-ink)] bg-[#EAE6DC] p-6 md:col-span-7">
          {previewUrl ? (
            <div
              ref={stageRef}
              onPointerDown={startStageDrag}
              data-testid="crop-stage"
              className="relative inline-block touch-none select-none bg-white shadow-sm"
            >
              <img
                src={previewUrl}
                alt={`Crop preview of ${file.name} page ${currentPage}`}
                draggable={false}
                className="pointer-events-none block max-h-[420px] w-auto max-w-full"
              />

              {/* Darkened trimmed strips strictly clipped inside page edges */}
              <div className="pointer-events-none absolute inset-0 overflow-hidden">
                <div
                  style={{ top: 0, left: 0, right: 0, height: `${cropBox.y}%` }}
                  className="absolute bg-[#16130F]/35"
                />
                <div
                  style={{
                    bottom: 0,
                    left: 0,
                    right: 0,
                    height: `${Math.max(0, 100 - (cropBox.y + cropBox.height))}%`,
                  }}
                  className="absolute bg-[#16130F]/35"
                />
                <div
                  style={{
                    top: `${cropBox.y}%`,
                    left: 0,
                    width: `${cropBox.x}%`,
                    height: `${cropBox.height}%`,
                  }}
                  className="absolute bg-[#16130F]/35"
                />
                <div
                  style={{
                    top: `${cropBox.y}%`,
                    right: 0,
                    width: `${Math.max(0, 100 - (cropBox.x + cropBox.width))}%`,
                    height: `${cropBox.height}%`,
                  }}
                  className="absolute bg-[#16130F]/35"
                />
              </div>

              {/* Active crop selection border & 8 corner/edge drag handles */}
              <div
                data-testid="crop-box"
                style={{
                  left: `${cropBox.x}%`,
                  top: `${cropBox.y}%`,
                  width: `${cropBox.width}%`,
                  height: `${cropBox.height}%`,
                }}
                className={[
                  'absolute border-2 border-[var(--accent)]',
                  isFullPage ? 'cursor-crosshair' : 'cursor-move',
                ].join(' ')}
              >
                {HANDLES.map((h) => (
                  <button
                    key={h.key}
                    type="button"
                    aria-label={h.label}
                    data-handle={h.key}
                    onPointerDown={(e) => startHandleDrag(h.key, e)}
                    className={[
                      'absolute z-10 h-3.5 w-3.5 rounded-full border-2 border-white bg-[var(--accent)] shadow transition-transform hover:scale-125',
                      h.posClass,
                    ].join(' ')}
                  />
                ))}
              </div>
            </div>
          ) : (
            <div className="flex h-72 flex-col items-center justify-center gap-2 text-[var(--text-muted)]">
              <FileText className="h-8 w-8" aria-hidden="true" />
              <span className="text-xs">Loading page {currentPage} preview...</span>
            </div>
          )}

          {pageCount !== null && pageCount > 1 && (
            <div className="mt-4 inline-flex items-center gap-2 rounded-[10px] border border-[var(--border-ink)] bg-[var(--bg-surface)] px-2.5 py-1.5">
              <button
                type="button"
                aria-label="Previous page"
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="rounded p-1 text-[var(--text-ink)] hover:bg-[var(--bg-paper)] disabled:opacity-35"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <span className="font-mono-num px-1.5 text-xs font-medium text-[var(--text-ink)]">
                {currentPage} / {pageCount}
              </span>
              <button
                type="button"
                aria-label="Next page"
                disabled={currentPage >= pageCount}
                onClick={() => setCurrentPage((p) => Math.min(pageCount, p + 1))}
                className="rounded p-1 text-[var(--text-ink)] hover:bg-[var(--bg-paper)] disabled:opacity-35"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>

        {/* Minimal editorial sidebar controls */}
        <div className="flex flex-col justify-between space-y-5 md:col-span-5">
          <div className="space-y-5">
            <div className="flex items-start gap-2.5 rounded-[12px] border border-[var(--border-ink)] bg-[var(--bg-surface)] p-3.5 text-xs leading-relaxed text-[var(--text-muted)]">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" aria-hidden="true" />
              <p>
                Click and drag on the page to select the area you want to keep. Drag any corner or
                edge handle to resize.
              </p>
            </div>

            <div className="flex items-center justify-between gap-3 border-b border-[var(--border-ink)] pb-3">
              <span className="font-mono-num text-xs text-[var(--text-muted)]">
                {isFullPage
                  ? 'Full page (no trim yet)'
                  : `Kept ${Math.round(cropBox.width)}% × ${Math.round(cropBox.height)}%`}
              </span>
              <button
                type="button"
                onClick={resetCrop}
                disabled={isFullPage}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent)] underline underline-offset-2 disabled:opacity-40"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Reset all
              </button>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Pages
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setScope('all')}
                  className={[
                    'min-h-[40px] rounded-[10px] border px-3.5 text-xs font-medium',
                    scope === 'all'
                      ? 'border-[var(--text-ink)] bg-[var(--text-ink)] text-[var(--bg-paper)]'
                      : 'border-[var(--border-ink-strong)] bg-[var(--bg-surface)] text-[var(--text-ink)]',
                  ].join(' ')}
                >
                  All pages
                </button>
                <button
                  type="button"
                  onClick={() => setScope('current')}
                  className={[
                    'min-h-[40px] rounded-[10px] border px-3.5 text-xs font-medium',
                    scope === 'current'
                      ? 'border-[var(--text-ink)] bg-[var(--text-ink)] text-[var(--bg-paper)]'
                      : 'border-[var(--border-ink-strong)] bg-[var(--bg-surface)] text-[var(--text-ink)]',
                  ].join(' ')}
                >
                  Current page (p.{currentPage})
                </button>
              </div>
            </div>
          </div>

          {status !== 'processing' && status !== 'done' && (
            <button
              type="button"
              onClick={() => void handleCrop()}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-[var(--accent)] px-6 text-sm font-semibold text-white hover:opacity-90"
            >
              Crop PDF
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
          resetLabel="Crop another PDF"
          onReset={onClearAll}
        />
      )}

      {error && (
        <ErrorState
          title="Crop PDF"
          message={error}
          actionLabel="Dismiss"
          onAction={() => setError(null)}
        />
      )}
    </div>
  );
}
