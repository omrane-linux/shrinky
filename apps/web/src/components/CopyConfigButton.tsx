'use client';

import React from 'react';
import { Check, Copy } from 'lucide-react';

export function CopyConfigButton({ text }: { text: string }) {
  const [copied, setCopied] = React.useState(false);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <button
      type="button"
      onClick={() => void handleCopy()}
      className="inline-flex min-h-[44px] items-center gap-2 rounded-[10px] border border-[var(--border-ink-strong)] bg-[var(--bg-surface)] px-4 text-sm font-medium text-[var(--text-ink)] hover:bg-[var(--bg-subtle)]"
    >
      {copied ? (
        <>
          <Check className="h-4 w-4 text-[var(--success)]" aria-hidden="true" />
          Copied
        </>
      ) : (
        <>
          <Copy className="h-4 w-4" aria-hidden="true" />
          Copy config
        </>
      )}
    </button>
  );
}
