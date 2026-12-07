'use client';

import React from 'react';
import { ArrowRight, Check, Copy, Download, FileText, ScanText } from 'lucide-react';
import { ErrorState, ProgressBar, ResultPanel, formatBytesLabel } from '@shrinkto/ui';
import { renderPdfFrontPagePreview } from '@/lib/pdf-preview';
import { ocrPdfInBrowser, type OcrPdfBrowserResult } from '@/lib/pdf-browser-ops';

export interface OcrPdfPanelProps {
  file: File;
  onClearAll: () => void;
}

const OCR_LANGUAGES = [
  { code: 'eng', label: 'English' },
  { code: 'hin', label: 'Hindi' },
  { code: 'spa', label: 'Spanish' },
  { code: 'fra', label: 'French' },
  { code: 'deu', label: 'German' },
] as const;

export function OcrPdfPanel({ file, onClearAll }: OcrPdfPanelProps) {
  const [previewUrl, setPreviewUrl] = React.useState<string | null>(null);
  const [pageCount, setPageCount] = React.useState<number | null>(null);
  const [language, setLanguage] = React.useState<string>('eng');
  const [status, setStatus] = React.useState<'idle' | 'processing' | 'done' | 'error'>('idle');
  const [progress, setProgress] = React.useState(0);
  const [stageLabel, setStageLabel] = React.useState('');
  const [ocrResult, setOcrResult] = React.useState<OcrPdfBrowserResult | null>(null);
  const [copied, setCopied] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const urlsToRevoke = React.useRef<string[]>([]);

  React.useEffect(() => {
    let active = true;
    void renderPdfFrontPagePreview(file, 240).then((res) => {
      if (!active) return;
      setPreviewUrl(res.previewUrl);
      setPageCount(res.pageCount);
    });
    return () => {
      active = false;
    };
  }, [file]);

  React.useEffect(() => {
    const tracked = urlsToRevoke.current;
    return () => {
      for (const u of tracked) URL.revokeObjectURL(u);
    };
  }, []);

  const handleRunOcr = async () => {
    setError(null);
    setStatus('processing');
    setProgress(5);
    setStageLabel('Preparing PDF pages for OCR...');
    try {
      const res = await ocrPdfInBrowser({
        file,
        language,
        onProgress: (pct, stage) => {
          setProgress(pct);
          setStageLabel(stage);
        },
      });
      urlsToRevoke.current.push(res.pdfResult.url);
      setOcrResult(res);
      setStatus('done');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'OCR processing failed');
      setStatus('error');
    }
  };

  const handleCopyText = async () => {
    if (!ocrResult?.extractedText) return;
    try {
      await navigator.clipboard.writeText(ocrResult.extractedText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures in restricted contexts
    }
  };

  const handleDownloadTxt = () => {
    if (!ocrResult) return;
    const blob = new Blob([ocrResult.extractedText || ''], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    urlsToRevoke.current.push(url);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${file.name.replace(/\.pdf$/i, '')}-ocr.txt`;
    a.click();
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
        <div className="flex flex-col items-center justify-center rounded-[12px] border border-[var(--border-ink)] bg-[#F5F2EB] p-4 md:col-span-4">
          {previewUrl ? (
            <img
              src={previewUrl}
              alt={`Preview of ${file.name}`}
              className="max-h-56 w-auto rounded-[6px] border border-[var(--border-ink)] bg-white shadow-sm"
            />
          ) : (
            <div className="flex h-44 flex-col items-center justify-center gap-2 text-[var(--text-muted)]">
              <FileText className="h-8 w-8" aria-hidden="true" />
              <span className="text-xs">Loading preview...</span>
            </div>
          )}
        </div>

        <div className="flex flex-col justify-between space-y-4 md:col-span-8">
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              <ScanText className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
              Document language
            </div>
            <div className="flex flex-wrap gap-2">
              {OCR_LANGUAGES.map((lang) => {
                const active = language === lang.code;
                return (
                  <button
                    key={lang.code}
                    type="button"
                    disabled={status === 'processing'}
                    onClick={() => {
                      setLanguage(lang.code);
                      setStatus('idle');
                      setOcrResult(null);
                    }}
                    className={[
                      'min-h-[38px] rounded-[10px] border px-3.5 text-xs font-medium',
                      active
                        ? 'border-[var(--text-ink)] bg-[var(--text-ink)] text-[var(--bg-paper)]'
                        : 'border-[var(--border-ink-strong)] bg-[var(--bg-surface)] text-[var(--text-ink)]',
                    ].join(' ')}
                  >
                    {lang.label}
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-[var(--text-muted)]">
              Adds an invisible selectable text layer over every scanned page so you can search,
              highlight, and copy text while keeping original page visuals untouched.
            </p>
          </div>

          {status !== 'processing' && status !== 'done' && (
            <button
              type="button"
              onClick={() => void handleRunOcr()}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-[var(--accent)] px-6 text-sm font-semibold text-white hover:opacity-90"
            >
              Recognize Text &amp; Make Searchable
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {status === 'processing' && <ProgressBar percent={progress} label={stageLabel} />}

      {status === 'done' && ocrResult && (
        <div className="space-y-4">
          <ResultPanel
            filename={ocrResult.pdfResult.filename}
            originalKB={ocrResult.pdfResult.originalKB}
            finalKB={ocrResult.pdfResult.finalKB}
            targetMet={ocrResult.pdfResult.targetMet}
            downloadUrl={ocrResult.pdfResult.url}
            mimeType={ocrResult.pdfResult.mimeType}
            notes={ocrResult.pdfResult.notes}
            resetLabel="OCR another PDF"
            onReset={onClearAll}
          />

          <div className="space-y-2 rounded-[12px] border border-[var(--border-ink)] bg-[var(--bg-surface)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-mono-num text-xs font-semibold text-[var(--text-ink)]">
                Recognized text ({ocrResult.totalWords} words)
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyText()}
                  className="inline-flex items-center gap-1 rounded-[8px] border border-[var(--border-ink-strong)] bg-[var(--bg-paper)] px-2.5 py-1 text-xs font-medium text-[var(--text-ink)] hover:border-[var(--text-ink)]"
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? 'Copied' : 'Copy text'}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadTxt}
                  className="inline-flex items-center gap-1 rounded-[8px] border border-[var(--border-ink-strong)] bg-[var(--bg-paper)] px-2.5 py-1 text-xs font-medium text-[var(--text-ink)] hover:border-[var(--text-ink)]"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download .txt
                </button>
              </div>
            </div>
            <textarea
              readOnly
              rows={5}
              value={ocrResult.extractedText || 'No readable text detected on these pages.'}
              aria-label="Recognized OCR text"
              className="w-full rounded-[8px] border border-[var(--border-ink)] bg-[var(--bg-paper)] p-3 font-mono-num text-xs text-[var(--text-ink)] outline-none"
            />
          </div>
        </div>
      )}

      {error && (
        <ErrorState
          title="OCR PDF"
          message={error}
          actionLabel="Dismiss"
          onAction={() => setError(null)}
        />
      )}
    </div>
  );
}
