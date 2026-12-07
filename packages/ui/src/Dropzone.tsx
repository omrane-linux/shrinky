import React from 'react';
import { FileUp, Camera } from 'lucide-react';

export interface DropzoneProps {
  onFilesSelected: (files: File[]) => void;
  accept?: string;
  multiple?: boolean;
  isDragActive?: boolean;
  onDragStateChange?: (active: boolean) => void;
  title?: string;
  subtitle?: string;
  disabled?: boolean;
}

export function Dropzone({
  onFilesSelected,
  accept = 'image/jpeg,image/png,image/webp,application/pdf,.docx',
  multiple = true,
  isDragActive = false,
  onDragStateChange,
  title = 'Drop your file here, or tap to choose',
  subtitle = 'PDF, JPG, PNG, Word. Up to 120 MB per file, up to 100 files.',
  disabled = false,
}: DropzoneProps) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const cameraRef = React.useRef<HTMLInputElement>(null);

  const handleFiles = (list: FileList | null) => {
    if (!list || list.length === 0) return;
    onFilesSelected(Array.from(list));
  };

  return (
    <div
      role="region"
      aria-label="File upload dropzone"
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) onDragStateChange?.(true);
      }}
      onDragLeave={(e) => {
        e.preventDefault();
        onDragStateChange?.(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        onDragStateChange?.(false);
        if (!disabled) handleFiles(e.dataTransfer.files);
      }}
      className={[
        'relative flex min-h-[260px] sm:min-h-[320px] w-full flex-col items-center justify-center',
        'rounded-[16px] border-2 border-dashed px-4 py-10 text-center transition-colors duration-150',
        isDragActive
          ? 'dropzone-active border-[var(--accent)] bg-[var(--bg-subtle)]'
          : 'border-[var(--border-ink-strong)] bg-[var(--bg-surface)] hover:border-[var(--text-ink)]',
        disabled ? 'opacity-60 pointer-events-none' : 'cursor-pointer',
      ].join(' ')}
      onClick={() => inputRef.current?.click()}
    >
      {/* Subtle architectural corner registration marks for character */}
      <span aria-hidden="true" className="pointer-events-none absolute top-3 left-3 h-3 w-3 border-t-2 border-l-2 border-[var(--text-ink)] opacity-30" />
      <span aria-hidden="true" className="pointer-events-none absolute top-3 right-3 h-3 w-3 border-t-2 border-r-2 border-[var(--text-ink)] opacity-30" />
      <span aria-hidden="true" className="pointer-events-none absolute bottom-3 left-3 h-3 w-3 border-b-2 border-l-2 border-[var(--text-ink)] opacity-30" />
      <span aria-hidden="true" className="pointer-events-none absolute bottom-3 right-3 h-3 w-3 border-b-2 border-r-2 border-[var(--text-ink)] opacity-30" />

      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        aria-label="Choose files"
        className="hidden"
        onChange={(e) => {
          handleFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        aria-label="Take photo"
        className="hidden"
        onChange={(e) => {
          handleFiles(e.target.files);
          e.target.value = '';
        }}
      />

      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-[12px] border border-[var(--border-ink)] bg-[var(--bg-paper)] text-[var(--text-ink)]">
        <FileUp className="h-6 w-6" aria-hidden="true" />
      </div>

      <p className="font-heading text-xl sm:text-2xl font-semibold text-[var(--text-ink)]">
        {title}
      </p>
      <p className="mt-2 max-w-md text-sm text-[var(--text-muted)]">
        {subtitle}
      </p>

      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            inputRef.current?.click();
          }}
          className="inline-flex min-h-[48px] items-center justify-center rounded-[12px] bg-[var(--accent)] px-6 text-sm font-semibold text-[var(--accent-ink)] transition-opacity duration-150 hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
        >
          Choose file
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            cameraRef.current?.click();
          }}
          className="inline-flex min-h-[48px] sm:hidden items-center justify-center gap-2 rounded-[12px] border border-[var(--border-ink-strong)] bg-[var(--bg-paper)] px-4 text-sm font-medium text-[var(--text-ink)]"
        >
          <Camera className="h-4 w-4" aria-hidden="true" />
          Take photo
        </button>

        <span className="hidden sm:inline-block text-xs text-[var(--text-muted)]">
          or press <kbd className="rounded border border-[var(--border-ink)] bg-[var(--bg-paper)] px-1.5 py-0.5 font-mono-num text-[11px]">Ctrl+V</kbd> to paste
        </span>
      </div>
    </div>
  );
}
