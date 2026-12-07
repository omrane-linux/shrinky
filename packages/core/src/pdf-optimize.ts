import { PDFDocument, StandardFonts } from 'pdf-lib';
import type { CoreHandlerResult } from '@shrinkto/types';
import { bytesToKB } from './target-search';

export interface CompressedPageImage {
  jpegBytes: Uint8Array;
  widthPt: number;
  heightPt: number;
}

export interface PdfRepairResult extends CoreHandlerResult {
  recoveredPages: number;
  skippedPages: number;
  trimmedHeaderBytes: number;
}

export interface OcrWordBox {
  text: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface OcrPageInput {
  pageIndex: number;
  imageWidth: number;
  imageHeight: number;
  words: OcrWordBox[];
}

const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d] as const; // %PDF-

function findPdfHeaderOffset(bytes: Uint8Array): number {
  const maxScan = Math.min(bytes.length - PDF_MAGIC.length, 4096);
  for (let i = 0; i <= maxScan; i += 1) {
    if (
      bytes[i] === PDF_MAGIC[0] &&
      bytes[i + 1] === PDF_MAGIC[1] &&
      bytes[i + 2] === PDF_MAGIC[2] &&
      bytes[i + 3] === PDF_MAGIC[3] &&
      bytes[i + 4] === PDF_MAGIC[4]
    ) {
      return i;
    }
  }
  return -1;
}

function sanitizeWinAnsiText(input: string): string {
  const normalized = input
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...');

  let out = '';
  for (let i = 0; i < normalized.length; i += 1) {
    const code = normalized.charCodeAt(i);
    if ((code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff)) {
      out += normalized[i]!;
    }
  }
  return out.trim();
}

/**
 * Lossless structural PDF optimization: re-serializes streams with object streams
 * enabled while keeping vector text and page layout intact.
 */
export async function optimizePdfStructure(bytes: Uint8Array): Promise<CoreHandlerResult> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const outBytes = await doc.save({ useObjectStreams: true });
  const originalKB = bytesToKB(bytes.byteLength);
  const finalKB = bytesToKB(outBytes.byteLength);
  const savedPct =
    bytes.byteLength > 0
      ? Math.round(((bytes.byteLength - outBytes.byteLength) / bytes.byteLength) * 100)
      : 0;

  return {
    buffer: outBytes,
    originalKB,
    finalKB,
    targetMet: outBytes.byteLength <= bytes.byteLength,
    notes: [
      savedPct > 0
        ? `Optimized PDF structure losslessly (${savedPct}% smaller) with selectable text preserved.`
        : 'PDF structure was already tightly packed; re-serialized with clean object streams.',
    ],
    mimeType: 'application/pdf',
  };
}

/**
 * Packs rasterized page JPEGs into a clean PDF preserving each page's original point dimensions.
 */
export async function buildCompressedPdfFromPageImages(
  pages: CompressedPageImage[],
  originalBytes: number,
  options: { targetKB?: number; extraNote?: string } = {},
): Promise<CoreHandlerResult> {
  if (pages.length === 0) {
    throw new Error('No PDF pages provided for compression.');
  }

  const doc = await PDFDocument.create();
  for (const p of pages) {
    const embedded = await doc.embedJpg(p.jpegBytes);
    const w = Math.max(1, p.widthPt);
    const h = Math.max(1, p.heightPt);
    const page = doc.addPage([w, h]);
    page.drawImage(embedded, { x: 0, y: 0, width: w, height: h });
  }

  const outBytes = await doc.save({ useObjectStreams: true });
  const originalKB = bytesToKB(originalBytes);
  const finalKB = bytesToKB(outBytes.byteLength);
  const targetMet = options.targetKB ? finalKB <= options.targetKB : outBytes.byteLength <= originalBytes;

  const notes = [
    `Compressed ${pages.length} ${pages.length === 1 ? 'page' : 'pages'} locally in your browser.`,
  ];
  if (options.extraNote) notes.push(options.extraNote);

  return {
    buffer: outBytes,
    originalKB,
    finalKB,
    targetMet,
    notes,
    mimeType: 'application/pdf',
  };
}

/**
 * Repairs damaged PDFs by stripping leading pre-header junk, loading leniently,
 * copying recoverable pages into a fresh PDF document, and rebuilding a clean xref table.
 */
export async function repairPdfDocument(bytes: Uint8Array): Promise<PdfRepairResult> {
  if (bytes.byteLength === 0) {
    throw new Error('The selected file is empty and cannot be repaired.');
  }

  const headerOffset = findPdfHeaderOffset(bytes);
  if (headerOffset < 0) {
    throw new Error('No %PDF header signature was found in this file.');
  }

  const candidate = headerOffset > 0 ? bytes.slice(headerOffset) : bytes;
  const src = await PDFDocument.load(candidate, {
    ignoreEncryption: true,
    updateMetadata: false,
  });

  const totalPages = src.getPageCount();
  if (totalPages === 0) {
    throw new Error('The PDF contains zero pages to recover.');
  }

  const clean = await PDFDocument.create();
  let recoveredPages = 0;
  let skippedPages = 0;

  for (let i = 0; i < totalPages; i += 1) {
    try {
      const [copied] = await clean.copyPages(src, [i]);
      clean.addPage(copied);
      recoveredPages += 1;
    } catch {
      skippedPages += 1;
    }
  }

  if (recoveredPages === 0) {
    throw new Error('Found page entries, but none of them could be copied cleanly.');
  }

  const outBytes = await clean.save({ useObjectStreams: true });
  const notes: string[] = [
    `Rebuilt PDF cross-reference table and recovered ${recoveredPages} of ${totalPages} pages.`,
  ];
  if (headerOffset > 0) {
    notes.push(`Stripped ${headerOffset} corrupt bytes before the %PDF header.`);
  }
  if (skippedPages > 0) {
    notes.push(`Skipped ${skippedPages} unreadable page(s).`);
  }

  return {
    buffer: outBytes,
    originalKB: bytesToKB(bytes.byteLength),
    finalKB: bytesToKB(outBytes.byteLength),
    targetMet: true,
    notes,
    mimeType: 'application/pdf',
    recoveredPages,
    skippedPages,
    trimmedHeaderBytes: headerOffset,
  };
}

/**
 * Overlays an invisible (opacity: 0) searchable & selectable text layer onto existing PDF pages
 * using OCR word bounding boxes measured in rendered page image pixels.
 */
export async function embedOcrWordsIntoPdf(
  bytes: Uint8Array,
  ocrPages: OcrPageInput[],
): Promise<CoreHandlerResult> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = doc.getPages();

  let wordCount = 0;

  for (const ocrPage of ocrPages) {
    const page = pages[ocrPage.pageIndex];
    if (!page || ocrPage.imageWidth <= 0 || ocrPage.imageHeight <= 0) continue;

    const box = page.getCropBox() || page.getMediaBox();
    const scaleX = box.width / ocrPage.imageWidth;
    const scaleY = box.height / ocrPage.imageHeight;

    for (const word of ocrPage.words) {
      const cleanWord = sanitizeWinAnsiText(word.text);
      if (!cleanWord) continue;

      const boxH = Math.max(4, (word.y1 - word.y0) * scaleY);
      const boxW = Math.max(4, (word.x1 - word.x0) * scaleX);
      const fontSize = Math.max(4, Math.min(72, boxH * 0.85));
      const pdfX = box.x + Math.max(0, word.x0 * scaleX);
      const pdfY = box.y + Math.max(0, box.height - word.y1 * scaleY + boxH * 0.12);

      // Fit horizontal width if OCR bbox is narrower/wider than Helvetica metrics
      let adjustedSize = fontSize;
      try {
        const measured = font.widthOfTextAtSize(cleanWord, fontSize);
        if (measured > 0 && boxW > 0) {
          adjustedSize = Math.max(4, Math.min(72, fontSize * Math.min(1.35, boxW / measured)));
        }
        page.drawText(cleanWord, {
          x: pdfX,
          y: pdfY,
          size: adjustedSize,
          font,
          opacity: 0,
        });
        wordCount += 1;
      } catch {
        // Ignore individual words that still fail font glyph encoding
      }
    }
  }

  const outBytes = await doc.save({ useObjectStreams: true });
  return {
    buffer: outBytes,
    originalKB: bytesToKB(bytes.byteLength),
    finalKB: bytesToKB(outBytes.byteLength),
    targetMet: true,
    notes: [
      `Embedded ${wordCount} searchable words across ${ocrPages.length} ${ocrPages.length === 1 ? 'page' : 'pages'} locally.`,
    ],
    mimeType: 'application/pdf',
  };
}
