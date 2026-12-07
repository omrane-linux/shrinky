import React from 'react';
import { Download, RefreshCw, AlertTriangle, Mail, MessageCircle, CheckCircle2 } from 'lucide-react';
import { BeforeAfterSize } from './BeforeAfterSize';

export interface ResultPanelProps {
  filename: string;
  originalKB: number;
  finalKB: number;
  targetKB?: number;
  targetMet: boolean;
  downloadUrl: string;
  previewUrl?: string;
  mimeType?: string;
  width?: number;
  height?: number;
  notes?: string[];
  resetLabel?: string;
  isServerJob?: boolean;
  proMaxFileLabel?: string;
  onDownload?: () => void;
  onReset: () => void;
}

export function ResultPanel({
  filename,
  originalKB,
  finalKB,
  targetKB,
  targetMet,
  downloadUrl,
  previewUrl,
  mimeType,
  width,
  height,
  notes,
  resetLabel = 'Compress another',
  isServerJob = false,
  onDownload,
  onReset,
}: ResultPanelProps) {
  const [serverDeleted, setServerDeleted] = React.useState(false);
  const isImage = mimeType?.startsWith('image/');
  const summaryText = targetMet
    ? `Done! Your file is ${finalKB} KB (was ${originalKB} KB).`
    : `We couldn't reach ${targetKB ?? 'that'} KB, but got it down to ${finalKB} KB.`;

  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(
    `Compressed ${filename} from ${originalKB} KB to ${finalKB} KB with ShrinkTo`,
  )}`;
  const emailHref = `mailto:?subject=${encodeURIComponent(
    `Compressed file: ${filename}`,
  )}&body=${encodeURIComponent(
    `Compressed ${filename} from ${originalKB} KB to ${finalKB} KB.`,
  )}`;

  return (
    <div className="space-y-4 rounded-[12px] border border-[var(--border-ink)] bg-[var(--bg-surface)] p-4 sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          {previewUrl && isImage ? (
            <img
              src={previewUrl}
              alt={`Preview of ${filename}`}
              className="h-16 w-16 shrink-0 rounded-[8px] border border-[var(--border-ink)] object-cover"
            />
          ) : null}

          <div className="space-y-2">
            <div className="flex items-center gap-2">
              {targetMet ? (
                <CheckCircle2 className="h-5 w-5 shrink-0 text-[var(--success)]" aria-hidden="true" />
              ) : (
                <AlertTriangle className="h-5 w-5 shrink-0 text-[var(--warning)]" aria-hidden="true" />
              )}
              <p className="font-heading text-lg font-semibold text-[var(--text-ink)]">
                {summaryText}
              </p>
            </div>

            <p className="font-mono-num text-xs text-[var(--text-muted)]">
              {filename}
              {width && height ? ` · ${width}×${height} px` : ''}
            </p>

            <BeforeAfterSize originalKB={originalKB} finalKB={finalKB} />
          </div>
        </div>
      </div>

      {!targetMet && (
        <div className="rounded-[10px] border border-[var(--warning)]/40 bg-[var(--warning-bg)] px-3 py-2 text-sm text-[var(--text-ink)]">
          Smallest we could reach is <span className="font-mono-num font-semibold">{finalKB} KB</span> while keeping text and edges readable. Download this result or pick a larger target above.
        </div>
      )}

      {notes && notes.length > 0 && (
        <ul className="space-y-1 text-xs text-[var(--text-muted)]">
          {notes.map((n, i) => (
            <li key={i}>• {n}</li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-3 pt-1">
        <a
          href={downloadUrl}
          download={filename}
          onClick={() => {
            if (isServerJob) {
              setServerDeleted(true);
              onDownload?.();
            }
          }}
          className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-[12px] bg-[var(--success)] px-6 text-sm font-semibold text-white transition-opacity duration-150 hover:opacity-90"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          Download
        </a>

        <button
          type="button"
          onClick={onReset}
          className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-[12px] border border-[var(--border-ink-strong)] bg-[var(--bg-paper)] px-4 text-sm font-medium text-[var(--text-ink)] hover:bg-[var(--bg-subtle)]"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          {resetLabel}
        </button>

        <div className="ml-auto flex items-center gap-2 text-xs text-[var(--text-muted)]">
          <a
            href={emailHref}
            className="inline-flex min-h-[40px] items-center gap-1 rounded-[8px] px-2.5 hover:bg-[var(--bg-subtle)] hover:text-[var(--text-ink)]"
          >
            <Mail className="h-3.5 w-3.5" aria-hidden="true" />
            Email
          </a>
          <a
            href={whatsappHref}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-[40px] items-center gap-1 rounded-[8px] px-2.5 hover:bg-[var(--bg-subtle)] hover:text-[var(--text-ink)]"
          >
            <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
            WhatsApp
          </a>
        </div>
      </div>

      {isServerJob && serverDeleted && (
        <div className="rounded-[10px] border border-[var(--success)]/35 bg-[var(--success-bg)] px-3 py-2 text-xs font-medium text-[var(--text-ink)]">
          File deleted from our servers.
        </div>
      )}
    </div>
  );
}
