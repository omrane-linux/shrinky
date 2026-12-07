'use client';

import React from 'react';
import JSZip from 'jszip';
import { Download, Play, ShieldCheck, Clock } from 'lucide-react';
import { runBrowserImageTool, type BrowserProcessResult } from '@shrinkto/core/browser';
import {
  MB,
  MOBILE_WASM_MEMORY_WARN_MB,
  SERVER_DELETION_SHORT,
  detectFileKind,
  formatLimitSummary,
  formatMB,
  getAllTools,
  getMaxPerFileMB,
  getToolById,
  getToolsForFileKind,
  validateFilesAgainstLimits,
} from '@shrinkto/tools';
import type { FileKind, ToolDef, ToolPreset } from '@shrinkto/types';
import {
  Dropzone,
  ErrorState,
  FileCard,
  PresetChips,
  ProgressBar,
  ResultPanel,
} from '@shrinkto/ui';
import { MergePdfPanel } from './MergePdfPanel';
import { SplitPdfPanel } from './SplitPdfPanel';
import { RotatePdfPanel } from './RotatePdfPanel';
import { OrganizePdfPanel } from './OrganizePdfPanel';
import { ScanToPdfPanel } from './ScanToPdfPanel';
import { CropPdfPanel } from './CropPdfPanel';
import { CompressPdfPanel } from './CompressPdfPanel';
import { RepairPdfPanel } from './RepairPdfPanel';
import { OcrPdfPanel } from './OcrPdfPanel';
import { CompressDocxPanel } from './CompressDocxPanel';
import { UpscaleImagePanel } from './UpscaleImagePanel';
import { WatermarkImagePanel } from './WatermarkImagePanel';
import { RemoveBgPanel } from './RemoveBgPanel';
import { BlurImagePanel } from './BlurImagePanel';
import { CropImagePanel } from './CropImagePanel';
import { ResizeImagePanel } from './ResizeImagePanel';
import { RotateImagePanel } from './RotateImagePanel';
import { renderPdfFrontPagePreview } from '@/lib/pdf-preview';

interface QueueItem {
  id: string;
  file: File;
  kind: FileKind;
  previewUrl?: string;
  status: 'queued' | 'processing' | 'done' | 'error';
  progress: number;
  stageLabel: string;
  result?: BrowserProcessResult;
  error?: string;
}

export interface ToolWorkbenchProps {
  initialToolId?: string;
  initialTargetKB?: number;
  initialMaxWidth?: number;
  initialMaxHeight?: number;
  showQuickChips?: boolean;
}

const HOMEPAGE_QUICK_TOOL_IDS = [
  'compress-pdf',
  'compress-image',
  'split-pdf',
  'image-to-pdf',
  'merge-pdf',
];

export function ToolWorkbench({
  initialToolId,
  initialTargetKB,
  initialMaxWidth,
  initialMaxHeight,
  showQuickChips = false,
}: ToolWorkbenchProps) {
  const allTools = React.useMemo(() => getAllTools(), []);
  const quickTools = React.useMemo(
    () =>
      HOMEPAGE_QUICK_TOOL_IDS.map((id) => getToolById(id)).filter(
        (t): t is ToolDef => Boolean(t),
      ),
    [],
  );

  const [queue, setQueue] = React.useState<QueueItem[]>([]);
  const [selectedToolId, setSelectedToolId] = React.useState<string>(
    initialToolId ?? 'compress-image',
  );
  const [selectedPresetId, setSelectedPresetId] = React.useState<string | 'custom'>(() => {
    if (initialTargetKB) return 'custom';
    const tool = initialToolId ? getToolById(initialToolId) : getToolById('compress-image');
    return tool?.presets.find((p) => p.defaultSelected)?.id ?? tool?.presets[0]?.id ?? 'custom';
  });
  const [customTargetKB, setCustomTargetKB] = React.useState<string>(
    initialTargetKB ? String(initialTargetKB) : '150',
  );
  const [isDragActive, setIsDragActive] = React.useState(false);
  const [globalError, setGlobalError] = React.useState<{
    title: string;
    message: string;
    tooLarge?: boolean;
  } | null>(null);
  const [mobileMemoryNotice, setMobileMemoryNotice] = React.useState<string | null>(null);
  const [isZipping, setIsZipping] = React.useState(false);

  const activeTool = React.useMemo(
    () => getToolById(selectedToolId) ?? allTools[0]!,
    [selectedToolId, allTools],
  );

  const primaryKind = queue[0]?.kind ?? 'unknown';
  const relevantTools = React.useMemo(() => {
    if (primaryKind === 'unknown') return [];
    return getToolsForFileKind(primaryKind);
  }, [primaryKind]);

  // Cleanup blob URLs on unmount
  const urlsToRevoke = React.useRef<string[]>([]);
  React.useEffect(() => {
    const tracked = urlsToRevoke.current;
    return () => {
      for (const u of tracked) {
        URL.revokeObjectURL(u);
      }
    };
  }, []);

  const registerFiles = React.useCallback(
    (incoming: File[]) => {
      setGlobalError(null);
      setMobileMemoryNotice(null);

      if (incoming.length === 0) return;

      const firstKind = detectFileKind(incoming[0]!);
      if (firstKind === 'unknown') {
        setGlobalError({
          title: `Unsupported file type: ${incoming[0]!.name}`,
          message: 'Drop a JPG, PNG, WebP image, PDF, or Word (.docx) file.',
        });
        return;
      }

      const toolsForKind = getToolsForFileKind(firstKind);
      let nextTool = activeTool;
      if (!activeTool.fileKinds.includes(firstKind) && toolsForKind[0]) {
        nextTool = toolsForKind[0];
        setSelectedToolId(nextTool.id);
        const defPreset =
          nextTool.presets.find((p) => p.defaultSelected) ?? nextTool.presets[0];
        if (defPreset && !initialTargetKB) {
          setSelectedPresetId(defPreset.id);
        }
      }

      const limitCheck = validateFilesAgainstLimits(nextTool.id, incoming, 'free');
      if (!limitCheck.ok) {
        setGlobalError({
          title: limitCheck.title ?? 'File limit reached',
          message: limitCheck.message ?? 'Adjust your selection or upgrade for larger batches.',
          tooLarge: true,
        });
        return;
      }

      const accepted: QueueItem[] = [];
      for (const file of incoming) {
        const kind = detectFileKind(file);
        if (kind === 'unknown') {
          setGlobalError({
            title: `Unsupported file type: ${file.name}`,
            message: 'Drop a JPG, PNG, WebP image, PDF, or Word (.docx) file.',
          });
          return;
        }

        const previewUrl = kind === 'image' ? URL.createObjectURL(file) : undefined;
        if (previewUrl) urlsToRevoke.current.push(previewUrl);

        accepted.push({
          id: `${file.name}-${file.size}-${Math.random().toString(36).slice(2, 8)}`,
          file,
          kind,
          previewUrl,
          status: 'queued',
          progress: 0,
          stageLabel: 'Ready',
        });
      }

      if (accepted.length === 0) return;

      // Mobile WASM memory check (04-LIMITS-AND-QUOTAS.md)
      const isNarrowViewport =
        typeof window !== 'undefined' && window.innerWidth < 640;
      const hasLargeClientFile = accepted.some(
        (item) => item.file.size > MOBILE_WASM_MEMORY_WARN_MB * MB,
      );
      if (nextTool.clientSide && isNarrowViewport && hasLargeClientFile) {
        setMobileMemoryNotice(
          `Large file over ${MOBILE_WASM_MEMORY_WARN_MB} MB detected on a mobile screen. Browser memory may be tight for local processing.`,
        );
      }

      setQueue(accepted);

      // Render PDF page-1 thumbnails asynchronously for FileCard previews
      const dedicatedPdfPanels = new Set([
        'merge-pdf',
        'split-pdf',
        'rotate-pdf',
        'organize-pdf',
        'crop-pdf',
        'compress-pdf',
        'repair-pdf',
        'ocr-pdf',
      ]);
      for (const item of accepted) {
        if (item.kind === 'pdf' && !dedicatedPdfPanels.has(nextTool.id)) {
          void renderPdfFrontPagePreview(item.file, 160).then((res) => {
            if (!res.previewUrl) return;
            setQueue((prev) =>
              prev.map((q) => (q.id === item.id ? { ...q, previewUrl: res.previewUrl ?? undefined } : q)),
            );
          });
        }
      }

      // On pre-configured SEO/intent image pages, start immediately after drop
      if (
        initialTargetKB &&
        nextTool.status === 'live' &&
        nextTool.clientSide &&
        !dedicatedPdfPanels.has(nextTool.id) &&
        nextTool.id !== 'compress-docx'
      ) {
        void processQueue(accepted, nextTool, {
          targetKB: initialTargetKB,
          maxWidth: initialMaxWidth,
          maxHeight: initialMaxHeight,
          format: 'jpeg',
        });
      }
    },
    [activeTool, initialTargetKB, initialMaxWidth, initialMaxHeight],
  );

  // Support Ctrl+V paste anywhere on the page
  React.useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const files = e.clipboardData?.files;
      if (files && files.length > 0) {
        e.preventDefault();
        registerFiles(Array.from(files));
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [registerFiles]);

  const processQueue = async (
    itemsToRun: QueueItem[],
    tool: ToolDef,
    options: Record<string, unknown>,
  ) => {
    if (tool.status !== 'live' || !tool.clientSide) {
      setQueue((prev) =>
        prev.map((it) => ({
          ...it,
          status: 'error',
          error: `${tool.name} is coming soon in Phase 2. Pick one of the live browser tools above.`,
        })),
      );
      return;
    }

    for (const item of itemsToRun) {
      setQueue((prev) =>
        prev.map((q) =>
          q.id === item.id
            ? { ...q, status: 'processing', progress: 10, stageLabel: 'Starting...', error: undefined }
            : q,
        ),
      );

      try {
        const result = await runBrowserImageTool({
          toolId: tool.id,
          file: item.file,
          options,
          onProgress: (percent, stage) => {
            setQueue((prev) =>
              prev.map((q) =>
                q.id === item.id ? { ...q, progress: percent, stageLabel: stage } : q,
              ),
            );
          },
        });
        urlsToRevoke.current.push(result.url);

        setQueue((prev) =>
          prev.map((q) =>
            q.id === item.id
              ? { ...q, status: 'done', progress: 100, stageLabel: 'Done', result }
              : q,
          ),
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Processing failed';
        setQueue((prev) =>
          prev.map((q) => (q.id === item.id ? { ...q, status: 'error', error: msg } : q)),
        );
      }
    }
  };

  const resolveCurrentOptions = (presetOverride?: ToolPreset, customKbOverride?: string) => {
    if (customKbOverride !== undefined) {
      const kb = Number(customKbOverride);
      return {
        targetKB: Number.isFinite(kb) && kb > 0 ? kb : 150,
        maxWidth: initialMaxWidth,
        maxHeight: initialMaxHeight,
        format: 'jpeg',
      };
    }

    if (presetOverride) {
      return {
        maxWidth: initialMaxWidth,
        maxHeight: initialMaxHeight,
        ...presetOverride.options,
      };
    }

    if (selectedPresetId === 'custom') {
      const kb = Number(customTargetKB);
      return {
        targetKB: Number.isFinite(kb) && kb > 0 ? kb : 150,
        maxWidth: initialMaxWidth,
        maxHeight: initialMaxHeight,
        format: 'jpeg',
      };
    }

    const found =
      activeTool.presets.find((p) => p.id === selectedPresetId) ?? activeTool.presets[0];
    return {
      maxWidth: initialMaxWidth,
      maxHeight: initialMaxHeight,
      ...(found?.options ?? {}),
    };
  };

  const handleSelectPreset = (preset: ToolPreset) => {
    setSelectedPresetId(preset.id);
    if (queue.length > 0) {
      void processQueue(queue, activeTool, resolveCurrentOptions(preset));
    }
  };

  const handleSelectCustom = (kbValue: string) => {
    setSelectedPresetId('custom');
    setCustomTargetKB(kbValue);
    if (queue.length > 0) {
      void processQueue(queue, activeTool, resolveCurrentOptions(undefined, kbValue));
    }
  };

  const handleDownloadAllZip = async () => {
    const doneItems = queue.filter((q) => q.status === 'done' && q.result);
    if (doneItems.length === 0) return;

    setIsZipping(true);
    try {
      const zip = new JSZip();
      for (const item of doneItems) {
        if (item.result) {
          zip.file(item.result.filename, item.result.blob);
        }
      }
      const zipBlob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(zipBlob);
      urlsToRevoke.current.push(url);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'shrinkto-files.zip';
      anchor.click();
    } finally {
      setIsZipping(false);
    }
  };

  const resetAll = () => {
    setQueue([]);
    setGlobalError(null);
  };

  const doneCount = queue.filter((q) => q.status === 'done').length;
  const anyProcessing = queue.some((q) => q.status === 'processing');

  return (
    <div className="space-y-4">
      {queue.length === 0 ? (
        <>
          <Dropzone
            accept={initialToolId ? activeTool.accepts.join(',') : undefined}
            isDragActive={isDragActive}
            onDragStateChange={setIsDragActive}
            onFilesSelected={registerFiles}
            subtitle={
              initialToolId
                ? `${activeTool.acceptLabel}. ${formatLimitSummary(activeTool.id, 'free')}`
                : `PDF, JPG, PNG, Word. ${formatLimitSummary(activeTool.id, 'free')}`
            }
          />

          {showQuickChips && (
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              {quickTools.map((tool) => {
                const isSelected = selectedToolId === tool.id;
                return (
                  <button
                    key={tool.id}
                    type="button"
                    onClick={() => {
                      setSelectedToolId(tool.id);
                      const def =
                        tool.presets.find((p) => p.defaultSelected) ?? tool.presets[0];
                      if (def) setSelectedPresetId(def.id);
                    }}
                    className={[
                      'min-h-[40px] rounded-full border px-3.5 text-xs font-medium transition-colors duration-150',
                      isSelected
                        ? 'border-[var(--text-ink)] bg-[var(--text-ink)] text-[var(--bg-paper)]'
                        : 'border-[var(--border-ink)] bg-[var(--bg-surface)] text-[var(--text-ink)] hover:border-[var(--text-ink)]',
                    ].join(' ')}
                  >
                    {tool.name}
                  </button>
                );
              })}
            </div>
          )}
        </>
      ) : activeTool.id === 'merge-pdf' ? (
        <MergePdfPanel
          initialFiles={queue.map((q) => q.file)}
          onClearAll={resetAll}
        />
      ) : activeTool.id === 'split-pdf' && queue[0] ? (
        <SplitPdfPanel file={queue[0].file} onClearAll={resetAll} />
      ) : activeTool.id === 'rotate-pdf' && queue[0] ? (
        <RotatePdfPanel file={queue[0].file} onClearAll={resetAll} />
      ) : activeTool.id === 'organize-pdf' && queue[0] ? (
        <OrganizePdfPanel file={queue[0].file} onClearAll={resetAll} />
      ) : activeTool.id === 'scan-to-pdf' ? (
        <ScanToPdfPanel
          initialFiles={queue.map((q) => q.file)}
          onClearAll={resetAll}
        />
      ) : activeTool.id === 'crop-pdf' && queue[0] ? (
        <CropPdfPanel file={queue[0].file} onClearAll={resetAll} />
      ) : activeTool.id === 'compress-pdf' && queue[0] ? (
        <CompressPdfPanel
          file={queue[0].file}
          initialTargetKB={initialTargetKB}
          onClearAll={resetAll}
        />
      ) : activeTool.id === 'repair-pdf' && queue[0] ? (
        <RepairPdfPanel file={queue[0].file} onClearAll={resetAll} />
      ) : activeTool.id === 'ocr-pdf' && queue[0] ? (
        <OcrPdfPanel file={queue[0].file} onClearAll={resetAll} />
      ) : activeTool.id === 'compress-docx' && queue[0] ? (
        <CompressDocxPanel
          file={queue[0].file}
          initialTargetKB={initialTargetKB}
          onClearAll={resetAll}
        />
      ) : activeTool.id === 'upscale-image' && queue[0] ? (
        <UpscaleImagePanel file={queue[0].file} onClearAll={resetAll} />
      ) : activeTool.id === 'watermark-image' && queue[0] ? (
        <WatermarkImagePanel file={queue[0].file} onClearAll={resetAll} />
      ) : activeTool.id === 'remove-background' && queue[0] ? (
        <RemoveBgPanel file={queue[0].file} onClearAll={resetAll} />
      ) : activeTool.id === 'blur-face-image' && queue[0] ? (
        <BlurImagePanel file={queue[0].file} onClearAll={resetAll} />
      ) : activeTool.id === 'crop-image' && queue[0] ? (
        <CropImagePanel file={queue[0].file} onClearAll={resetAll} />
      ) : activeTool.id === 'resize-image' && queue.length > 0 ? (
        <ResizeImagePanel initialFiles={queue.map((q) => q.file)} onClearAll={resetAll} />
      ) : activeTool.id === 'rotate-image' && queue.length > 0 ? (
        <RotateImagePanel initialFiles={queue.map((q) => q.file)} onClearAll={resetAll} />
      ) : (
        <div className="space-y-4 rounded-[16px] border border-[var(--border-ink)] bg-[var(--bg-paper)] p-4 sm:p-6">
          {/* 1. Uploaded file list */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                {queue.length === 1 ? 'Selected file' : `Queue (${queue.length} files)`}
              </p>
              <button
                type="button"
                onClick={resetAll}
                className="text-xs font-medium text-[var(--text-muted)] underline underline-offset-2 hover:text-[var(--text-ink)]"
              >
                Clear all
              </button>
            </div>
            <div className="grid grid-cols-1 gap-2">
              {queue.map((item) => (
                <FileCard
                  key={item.id}
                  name={item.file.name}
                  sizeBytes={item.file.size}
                  kind={item.kind}
                  previewUrl={item.previewUrl}
                  onRemove={() =>
                    setQueue((prev) => prev.filter((q) => q.id !== item.id))
                  }
                />
              ))}
            </div>
          </div>

          {/* 2. Smart detected actions — only on universal homepage dropzone, never on dedicated tool pages */}
          {!initialToolId && relevantTools.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Action
              </p>
              <div className="flex flex-wrap gap-2">
                {relevantTools.map((tool) => {
                  const selected = tool.id === activeTool.id;
                  const isComingSoon = tool.status === 'coming-soon';
                  return (
                    <button
                      key={tool.id}
                      type="button"
                      disabled={anyProcessing || isComingSoon}
                      onClick={() => {
                        setSelectedToolId(tool.id);
                        const def =
                          tool.presets.find((p) => p.defaultSelected) ?? tool.presets[0];
                        if (def) setSelectedPresetId(def.id);
                      }}
                      className={[
                        'min-h-[44px] rounded-[10px] border px-3.5 text-sm font-medium transition-colors duration-150',
                        isComingSoon
                          ? 'cursor-not-allowed border-[var(--border-ink)] bg-[var(--bg-paper)] text-[var(--text-muted)] opacity-65'
                          : selected
                            ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                            : 'border-[var(--border-ink-strong)] bg-[var(--bg-surface)] text-[var(--text-ink)] hover:bg-[var(--bg-subtle)]',
                      ].join(' ')}
                    >
                      {tool.name}
                      {isComingSoon ? ' (Coming soon)' : ''}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* 3. Preset options — tapping a chip auto-processes */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Options (tap to run)
              </p>
              <span className="inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
                {activeTool.clientSide ? (
                  <>
                    <ShieldCheck className="h-3.5 w-3.5 text-[var(--success)]" aria-hidden="true" />
                    Runs in your browser
                  </>
                ) : (
                  <>
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    {SERVER_DELETION_SHORT}
                  </>
                )}
              </span>
            </div>

            <PresetChips
              presets={activeTool.presets}
              selectedPresetId={selectedPresetId}
              customTargetKB={customTargetKB}
              onSelectPreset={handleSelectPreset}
              onSelectCustom={handleSelectCustom}
              allowCustomKB={activeTool.category === 'compress' || activeTool.id === 'image-to-pdf'}
              disabled={anyProcessing}
            />

            {queue.every((q) => q.status === 'queued') && (
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => void processQueue(queue, activeTool, resolveCurrentOptions())}
                  className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-[12px] bg-[var(--accent)] px-6 text-sm font-semibold text-[var(--accent-ink)] hover:opacity-90"
                >
                  <Play className="h-4 w-4" aria-hidden="true" />
                  Run {activeTool.name}
                </button>
              </div>
            )}
          </div>

          {/* 4. Per-item progress / results / errors */}
          <div className="space-y-3">
            {queue.map((item) => {
              if (item.status === 'processing') {
                return (
                  <ProgressBar
                    key={item.id}
                    percent={item.progress}
                    label={`${item.file.name} — ${item.stageLabel}`}
                  />
                );
              }
              if (item.status === 'done' && item.result) {
                const targetKB =
                  selectedPresetId === 'custom'
                    ? Number(customTargetKB)
                    : (activeTool.presets.find((p) => p.id === selectedPresetId)?.options
                        .targetKB as number | undefined);
                return (
                  <ResultPanel
                    key={item.id}
                    filename={item.result.filename}
                    originalKB={item.result.originalKB}
                    finalKB={item.result.finalKB}
                    targetKB={targetKB}
                    targetMet={item.result.targetMet}
                    downloadUrl={item.result.url}
                    previewUrl={item.result.url}
                    mimeType={item.result.mimeType}
                    width={item.result.width}
                    height={item.result.height}
                    notes={item.result.notes}
                    proMaxFileLabel={formatMB(getMaxPerFileMB('pro'))}
                    onReset={resetAll}
                  />
                );
              }
              if (item.status === 'error' && item.error) {
                return (
                  <ErrorState
                    key={item.id}
                    title={`Could not process ${item.file.name}`}
                    message={item.error}
                    actionLabel="Retry"
                    onAction={() =>
                      void processQueue([item], activeTool, resolveCurrentOptions())
                    }
                  />
                );
              }
              return null;
            })}

            {doneCount >= 2 && (
              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  disabled={isZipping}
                  onClick={() => void handleDownloadAllZip()}
                  className="inline-flex min-h-[48px] items-center gap-2 rounded-[12px] border border-[var(--text-ink)] bg-[var(--text-ink)] px-5 text-sm font-semibold text-[var(--bg-paper)]"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  {isZipping ? 'Creating ZIP...' : `Download all (${doneCount} files .zip)`}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {mobileMemoryNotice && (
        <div className="rounded-[12px] border border-[var(--warning)]/40 bg-[var(--warning-bg)] px-4 py-3 text-xs text-[var(--text-ink)]">
          {mobileMemoryNotice}
        </div>
      )}

      {globalError && (
        <ErrorState
          title={globalError.title}
          message={globalError.message}
          actionLabel="Dismiss"
          onAction={() => setGlobalError(null)}
        />
      )}
    </div>
  );
}
