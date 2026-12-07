'use client';

import React from 'react';
import {
  ArrowRight,
  Camera,
  GripVertical,
  Plus,
  RotateCw,
  Trash2,
} from 'lucide-react';
import { runBrowserScanToPdf, type BrowserProcessResult } from '@shrinkto/core/browser';
import { detectFileKind, getToolLimit, validateFilesAgainstLimits } from '@shrinkto/tools';
import { ErrorState, ProgressBar, ResultPanel, formatBytesLabel } from '@shrinkto/ui';

export interface ScanItem {
  id: string;
  file: File;
  previewUrl: string;
  rotateDeg: number;
}

export interface ScanToPdfPanelProps {
  initialFiles: File[];
  onClearAll: () => void;
}

const MAX_SCANS = getToolLimit('scan-to-pdf', 'free').maxFiles;

export function ScanToPdfPanel({ initialFiles, onClearAll }: ScanToPdfPanelProps) {
  const [scans, setScans] = React.useState<ScanItem[]>([]);
  const [draggedId, setDraggedId] = React.useState<string | null>(null);
  const [status, setStatus] = React.useState<'idle' | 'processing' | 'done' | 'error'>('idle');
  const [progress, setProgress] = React.useState(0);
  const [stageLabel, setStageLabel] = React.useState('');
  const [result, setResult] = React.useState<BrowserProcessResult | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const addInputRef = React.useRef<HTMLInputElement>(null);
  const cameraInputRef = React.useRef<HTMLInputElement>(null);
  const urlsToRevoke = React.useRef<string[]>([]);

  const appendImages = React.useCallback((files: File[], replace = false) => {
    setError(null);
    const valid: File[] = [];
    for (const f of files) {
      if (detectFileKind(f) === 'image') {
        valid.push(f);
      }
    }
    if (valid.length === 0) {
      setError('Add JPG, PNG, or WebP document photos.');
      return;
    }
    const limitCheck = validateFilesAgainstLimits('scan-to-pdf', valid, 'free');
    if (!limitCheck.ok) {
      setError(limitCheck.message ?? limitCheck.title ?? 'File limit exceeded.');
      return;
    }

    const built: ScanItem[] = valid.map((file) => {
      const previewUrl = URL.createObjectURL(file);
      urlsToRevoke.current.push(previewUrl);
      return {
        id: `${file.name}-${file.size}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        previewUrl,
        rotateDeg: 0,
      };
    });

    setScans((prev) => (replace ? built : [...prev, ...built]).slice(0, MAX_SCANS));
    setStatus('idle');
    setResult(null);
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

  const reorderById = React.useCallback((sourceId: string, targetId: string) => {
    if (sourceId === targetId) return;
    setScans((prev) => {
      const from = prev.findIndex((s) => s.id === sourceId);
      const to = prev.findIndex((s) => s.id === targetId);
      if (from === -1 || to === -1 || from === to) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(from, 1);
      if (moved) copy.splice(to, 0, moved);
      return copy;
    });
    setStatus('idle');
    setResult(null);
  }, []);

  const handleCreatePdf = async () => {
    setError(null);
    setStatus('processing');
    setProgress(10);
    setStageLabel('Building scanned PDF...');
    try {
      const res = await runBrowserScanToPdf({
        scans: scans.map((s) => ({ file: s.file, rotateDeg: s.rotateDeg })),
        onProgress: (pct, stage) => {
          setProgress(pct);
          setStageLabel(stage);
        },
      });
      urlsToRevoke.current.push(res.url);
      setResult(res);
      setStatus('done');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create PDF');
      setStatus('error');
    }
  };

  return (
    <div className="space-y-5 rounded-[16px] border border-[var(--border-ink)] bg-[var(--bg-paper)] p-4 sm:p-6">
      <input
        ref={addInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        aria-label="Add document photos"
        className="hidden"
        onChange={(e) => {
          if (e.target.files) appendImages(Array.from(e.target.files));
          e.target.value = '';
        }}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        aria-label="Take document photo"
        className="hidden"
        onChange={(e) => {
          if (e.target.files) appendImages(Array.from(e.target.files));
          e.target.value = '';
        }}
      />

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-ink)] pb-3">
        <div>
          <p className="font-heading text-base font-semibold text-[var(--text-ink)]">
            Scanned pages ({scans.length} {scans.length === 1 ? 'photo' : 'photos'})
          </p>
          <p className="text-xs text-[var(--text-muted)]">
            Drag cards to arrange page order, rotate sideways photos, or add more scans.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => addInputRef.current?.click()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[10px] border border-[var(--border-ink-strong)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-ink)]"
          >
            <Plus className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
            Add scan
          </button>
          <button
            type="button"
            onClick={() => cameraInputRef.current?.click()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[10px] border border-[var(--border-ink-strong)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-ink)] sm:hidden"
          >
            <Camera className="h-4 w-4" aria-hidden="true" />
            Camera
          </button>
          <button
            type="button"
            onClick={onClearAll}
            className="px-2 text-xs font-medium text-[var(--text-muted)] underline underline-offset-2 hover:text-[var(--text-ink)]"
          >
            Clear all
          </button>
        </div>
      </div>

      <div role="list" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {scans.map((scan, idx) => {
          const isDragging = draggedId === scan.id;
          return (
            <div
              key={scan.id}
              role="listitem"
              draggable={status !== 'processing'}
              onDragStart={(e) => {
                setDraggedId(scan.id);
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', scan.id);
              }}
              onDragEnter={(e) => {
                e.preventDefault();
                if (draggedId && draggedId !== scan.id) {
                  reorderById(draggedId, scan.id);
                }
              }}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
              }}
              onDrop={(e) => {
                e.preventDefault();
                setDraggedId(null);
              }}
              onDragEnd={() => setDraggedId(null)}
              className={[
                'flex select-none flex-col justify-between rounded-[12px] border bg-[var(--bg-surface)] p-3 transition-all',
                isDragging
                  ? 'scale-[0.98] border-[var(--accent)] opacity-60 ring-2 ring-[var(--accent)]/20'
                  : 'border-[var(--border-ink)] hover:border-[var(--text-ink)]',
                'cursor-grab active:cursor-grabbing',
              ].join(' ')}
            >
              <div className="mb-2 flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <span className="font-mono-num rounded bg-[var(--text-ink)] px-1.5 py-0.5 text-[11px] font-bold text-[var(--bg-paper)]">
                    #{idx + 1}
                  </span>
                  <GripVertical className="h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    draggable={false}
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      setScans((prev) =>
                        prev.map((s) =>
                          s.id === scan.id ? { ...s, rotateDeg: (s.rotateDeg + 90) % 360 } : s,
                        ),
                      );
                      setStatus('idle');
                      setResult(null);
                    }}
                    aria-label={`Rotate ${scan.file.name}`}
                    title="Rotate 90°"
                    className="flex h-7 w-7 items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-ink)]"
                  >
                    <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    draggable={false}
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      setScans((prev) => {
                        const next = prev.filter((s) => s.id !== scan.id);
                        if (next.length === 0) onClearAll();
                        return next;
                      });
                    }}
                    aria-label={`Delete ${scan.file.name}`}
                    className="flex h-7 w-7 items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--error-bg)] hover:text-[var(--error)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="flex h-44 w-full items-center justify-center overflow-hidden rounded-[8px] border border-[var(--border-ink)] bg-[#F5F2EB] p-2">
                <img
                  src={scan.previewUrl}
                  alt={scan.file.name}
                  draggable={false}
                  style={{ transform: `rotate(${scan.rotateDeg}deg)` }}
                  className="max-h-36 max-w-full rounded-[4px] bg-white object-contain transition-transform duration-150"
                />
              </div>

              <div className="mt-2.5 min-w-0">
                <p className="truncate text-sm font-semibold text-[var(--text-ink)]">
                  {scan.file.name}
                </p>
                <p className="font-mono-num text-xs text-[var(--text-muted)]">
                  {formatBytesLabel(scan.file.size)}
                </p>
              </div>
            </div>
          );
        })}
      </div>

      {status !== 'processing' && status !== 'done' && (
        <div className="flex justify-end">
          <button
            type="button"
            disabled={scans.length === 0}
            onClick={() => void handleCreatePdf()}
            className="inline-flex min-h-[48px] items-center gap-2 rounded-[12px] bg-[var(--accent)] px-6 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-45"
          >
            Create scanned PDF
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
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
          resetLabel="Scan more photos"
          onReset={onClearAll}
        />
      )}

      {error && (
        <ErrorState
          title="Scan to PDF"
          message={error}
          actionLabel="Dismiss"
          onAction={() => setError(null)}
        />
      )}
    </div>
  );
}
