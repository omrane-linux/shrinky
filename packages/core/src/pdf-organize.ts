import { PDFDocument, degrees } from 'pdf-lib';
import type { CoreHandlerResult } from '@shrinkto/types';
import { bytesToKB } from './target-search';

/**
 * Parses human page ranges like "1-3, 5, 7-8" (1-based) into sorted unique 0-based indices.
 */
export function parsePageRanges(rangeStr: string, totalPages: number): number[] {
  if (totalPages <= 0) return [];
  const trimmed = rangeStr.trim();
  if (!trimmed || trimmed.toLowerCase() === 'all') {
    return Array.from({ length: totalPages }, (_, i) => i);
  }

  const selected = new Set<number>();
  const parts = trimmed.split(',').map((p) => p.trim()).filter(Boolean);

  for (const part of parts) {
    const dashMatch = /^(\d+)\s*-\s*(\d+)$/.exec(part);
    if (dashMatch) {
      const start = Number(dashMatch[1]);
      const end = Number(dashMatch[2]);
      if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end < start) {
        throw new Error(`Invalid page range: "${part}"`);
      }
      for (let p = start; p <= Math.min(end, totalPages); p += 1) {
        selected.add(p - 1);
      }
      continue;
    }

    if (/^\d+$/.test(part)) {
      const pageNum = Number(part);
      if (pageNum < 1 || pageNum > totalPages) {
        throw new Error(`Page ${pageNum} is out of range (1–${totalPages}).`);
      }
      selected.add(pageNum - 1);
      continue;
    }

    throw new Error(`Invalid page selection token: "${part}"`);
  }

  return Array.from(selected).sort((a, b) => a - b);
}

export interface SplitPdfPagesResult {
  files: Array<{ pageNumber: number; buffer: Uint8Array }>;
  originalKB: number;
  totalPages: number;
}

/**
 * Splits a PDF into one single-page PDF per page.
 */
export async function splitPdfIntoSinglePages(bytes: Uint8Array): Promise<SplitPdfPagesResult> {
  const src = await PDFDocument.load(bytes);
  const totalPages = src.getPageCount();
  const files: Array<{ pageNumber: number; buffer: Uint8Array }> = [];

  for (let i = 0; i < totalPages; i += 1) {
    const out = await PDFDocument.create();
    const [copied] = await out.copyPages(src, [i]);
    if (copied) {
      out.addPage(copied);
    }
    files.push({
      pageNumber: i + 1,
      buffer: await out.save(),
    });
  }

  return {
    files,
    originalKB: bytesToKB(bytes.byteLength),
    totalPages,
  };
}

/**
 * Extracts a specific list of 0-based page indices into a single PDF.
 */
export async function extractPdfPages(
  bytes: Uint8Array,
  pageIndices: number[],
): Promise<CoreHandlerResult> {
  if (pageIndices.length === 0) {
    throw new Error('Select at least 1 page to extract.');
  }

  const src = await PDFDocument.load(bytes);
  const totalPages = src.getPageCount();
  for (const idx of pageIndices) {
    if (idx < 0 || idx >= totalPages) {
      throw new Error(`Page ${idx + 1} is out of range (1–${totalPages}).`);
    }
  }

  const out = await PDFDocument.create();
  const copied = await out.copyPages(src, pageIndices);
  for (const page of copied) {
    out.addPage(page);
  }

  const outBytes = await out.save();
  return {
    buffer: outBytes,
    originalKB: bytesToKB(bytes.byteLength),
    finalKB: bytesToKB(outBytes.byteLength),
    targetMet: true,
    notes: [`Extracted ${pageIndices.length} of ${totalPages} pages locally.`],
    mimeType: 'application/pdf',
  };
}

/**
 * Reorders and/or deletes pages in a PDF according to the provided 0-based page order.
 */
export async function organizePdfPages(
  bytes: Uint8Array,
  pageOrder: number[],
): Promise<CoreHandlerResult> {
  if (pageOrder.length === 0) {
    throw new Error('Keep at least 1 page in the PDF.');
  }

  const src = await PDFDocument.load(bytes);
  const totalPages = src.getPageCount();
  for (const idx of pageOrder) {
    if (idx < 0 || idx >= totalPages) {
      throw new Error(`Invalid page index ${idx + 1} for ${totalPages}-page PDF.`);
    }
  }

  const out = await PDFDocument.create();
  const copied = await out.copyPages(src, pageOrder);
  for (const page of copied) {
    out.addPage(page);
  }

  const outBytes = await out.save();
  return {
    buffer: outBytes,
    originalKB: bytesToKB(bytes.byteLength),
    finalKB: bytesToKB(outBytes.byteLength),
    targetMet: true,
    notes: [`Organized ${pageOrder.length} pages (from ${totalPages} original pages) locally.`],
    mimeType: 'application/pdf',
  };
}

/**
 * Permanently rotates PDF pages by per-page delta degrees (0-based index -> degrees)
 * or a global delta angle.
 */
export async function rotatePdfPages(
  bytes: Uint8Array,
  options: { pageRotations?: Record<number, number>; globalAngle?: number },
): Promise<CoreHandlerResult> {
  const doc = await PDFDocument.load(bytes);
  const pages = doc.getPages();
  let rotatedCount = 0;

  pages.forEach((page, idx) => {
    const delta = options.pageRotations?.[idx] ?? options.globalAngle ?? 0;
    const normalizedDelta = ((delta % 360) + 360) % 360;
    if (normalizedDelta !== 0) {
      const current = page.getRotation().angle;
      page.setRotation(degrees((current + normalizedDelta) % 360));
      rotatedCount += 1;
    }
  });

  if (rotatedCount === 0) {
    throw new Error('Rotate at least one page before saving.');
  }

  const outBytes = await doc.save();
  return {
    buffer: outBytes,
    originalKB: bytesToKB(bytes.byteLength),
    finalKB: bytesToKB(outBytes.byteLength),
    targetMet: true,
    notes: [`Rotated ${rotatedCount} of ${pages.length} pages permanently in your browser.`],
    mimeType: 'application/pdf',
  };
}

export interface CropMarginPercents {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/**
 * Crops PDF page margins using percentage insets (0..45% per edge) on either
 * all pages or specified 0-based page indices.
 */
export async function cropPdfPages(
  bytes: Uint8Array,
  options: { margins: CropMarginPercents; pageIndices?: number[] },
): Promise<CoreHandlerResult> {
  const { margins, pageIndices } = options;
  const clampPct = (v: number) => Math.max(0, Math.min(90, Math.round(v * 10) / 10));
  const top = clampPct(margins.top);
  const right = clampPct(margins.right);
  const bottom = clampPct(margins.bottom);
  const left = clampPct(margins.left);

  if (left + right >= 90 || top + bottom >= 90) {
    throw new Error('Crop margins are too large; leave at least 10% visible area.');
  }
  if (top === 0 && right === 0 && bottom === 0 && left === 0) {
    throw new Error('Set at least one margin greater than 0% to crop.');
  }

  const doc = await PDFDocument.load(bytes);
  const pages = doc.getPages();
  const targetSet = pageIndices ? new Set(pageIndices) : null;
  let croppedCount = 0;

  pages.forEach((page, idx) => {
    if (targetSet && !targetSet.has(idx)) return;
    const box = page.getCropBox() || page.getMediaBox();
    const x = box.x + (box.width * left) / 100;
    const y = box.y + (box.height * bottom) / 100;
    const w = Math.max(10, box.width * (1 - (left + right) / 100));
    const h = Math.max(10, box.height * (1 - (top + bottom) / 100));
    page.setCropBox(x, y, w, h);
    croppedCount += 1;
  });

  if (croppedCount === 0) {
    throw new Error('No matching pages were selected to crop.');
  }

  const outBytes = await doc.save();
  return {
    buffer: outBytes,
    originalKB: bytesToKB(bytes.byteLength),
    finalKB: bytesToKB(outBytes.byteLength),
    targetMet: true,
    notes: [
      `Cropped ${croppedCount} of ${pages.length} pages (T:${top}% R:${right}% B:${bottom}% L:${left}%).`,
    ],
    mimeType: 'application/pdf',
  };
}
