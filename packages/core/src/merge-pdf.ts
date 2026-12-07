import { PDFDocument } from 'pdf-lib';
import type { CoreHandlerResult } from '@shrinkto/types';
import { bytesToKB } from './target-search';

export interface MergePdfInput {
  bytes: Uint8Array;
  name?: string;
}

/**
 * Reads page count of a PDF buffer using pdf-lib. Returns null if encrypted or invalid.
 */
export async function getPdfPageCount(bytes: Uint8Array): Promise<number | null> {
  try {
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
    return doc.getPageCount();
  } catch {
    return null;
  }
}

/**
 * Pure handler that merges PDFs in the exact input order using pdf-lib.
 */
export async function mergePdfs(inputs: MergePdfInput[]): Promise<CoreHandlerResult> {
  if (inputs.length < 2) {
    throw new Error('Select at least 2 PDF files to merge');
  }

  const merged = await PDFDocument.create();
  let originalBytes = 0;
  let totalPages = 0;

  for (const item of inputs) {
    originalBytes += item.bytes.byteLength;
    const src = await PDFDocument.load(item.bytes);
    const copied = await merged.copyPages(src, src.getPageIndices());
    for (const page of copied) {
      merged.addPage(page);
      totalPages += 1;
    }
  }

  const outBytes = await merged.save();
  return {
    buffer: outBytes,
    originalKB: bytesToKB(originalBytes),
    finalKB: bytesToKB(outBytes.byteLength),
    targetMet: true,
    notes: [`Merged ${inputs.length} PDFs (${totalPages} total pages) locally in your browser.`],
    mimeType: 'application/pdf',
  };
}
