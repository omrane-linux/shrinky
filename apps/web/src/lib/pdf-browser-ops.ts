'use client';

import type { CompressedPageImage, OcrPageInput, OcrWordBox } from '@shrinkto/core';
import {
  runBrowserEmbedOcrPdf,
  runBrowserOptimizePdfStructure,
  runBrowserPackCompressedPdf,
  runBrowserRepairPdf,
  type BrowserProcessResult,
} from '@shrinkto/core/browser';
import { getPdfJs } from './pdf-preview';

export type PdfCompressMode = 'recommended' | 'extreme' | 'lossless' | 'target';

interface RenderedPageCanvas {
  canvas: HTMLCanvasElement;
  widthPt: number;
  heightPt: number;
}

async function canvasToJpegBytes(canvas: HTMLCanvasElement, quality: number): Promise<Uint8Array> {
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Canvas JPEG encoding failed'))),
      'image/jpeg',
      Math.max(0.2, Math.min(0.92, quality)),
    );
  });
  return new Uint8Array(await blob.arrayBuffer());
}

function downscaleCanvas(source: HTMLCanvasElement, factor: number): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = Math.max(120, Math.round(source.width * factor));
  out.height = Math.max(120, Math.round(source.height * factor));
  const ctx = out.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, out.width, out.height);
  }
  return out;
}

export class PdfPasswordRequiredError extends Error {
  constructor(message = 'This PDF is password-protected. Enter the password to unlock and compress it.') {
    super(message);
    this.name = 'PdfPasswordRequiredError';
  }
}

async function renderPagesToCanvases(
  bytes: Uint8Array,
  maxWidthPx: number,
  onProgress?: (pct: number, stage: string) => void,
  tolerant = false,
  password?: string,
): Promise<{ pages: RenderedPageCanvas[]; skippedCount: number }> {
  const pdfjs = await getPdfJs();
  const loadingTask = pdfjs.getDocument({ data: bytes, password });
  let doc: Awaited<typeof loadingTask.promise>;
  try {
    doc = await loadingTask.promise;
  } catch (err) {
    if (err instanceof Error && err.name === 'PasswordException') {
      throw new PdfPasswordRequiredError(
        password
          ? 'Incorrect PDF password. Try again.'
          : 'This PDF is password-protected. Enter the password to continue.',
      );
    }
    throw err;
  }

  try {
    const pages: RenderedPageCanvas[] = [];
    let skippedCount = 0;

    for (let pageNum = 1; pageNum <= doc.numPages; pageNum += 1) {
      onProgress?.(
        Math.round(10 + (pageNum / doc.numPages) * 55),
        `Rendering page ${pageNum} of ${doc.numPages}...`,
      );
      try {
        const page = await doc.getPage(pageNum);
        const base = page.getViewport({ scale: 1 });
        const scale = Math.max(0.5, Math.min(2.2, maxWidthPx / Math.max(1, base.width)));
        const viewport = page.getViewport({ scale });

        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(viewport.width));
        canvas.height = Math.max(1, Math.round(viewport.height));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          page.cleanup();
          skippedCount += 1;
          continue;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvas, viewport }).promise;
        page.cleanup();

        pages.push({
          canvas,
          widthPt: base.width,
          heightPt: base.height,
        });
      } catch (err) {
        if (!tolerant) throw err;
        skippedCount += 1;
      }
    }

    return { pages, skippedCount };
  } finally {
    await doc.cleanup();
    await loadingTask.destroy();
  }
}

async function encodeAndPack(
  originalName: string,
  originalBytes: number,
  canvases: RenderedPageCanvas[],
  quality: number,
  targetKB?: number,
  extraNote?: string,
  onProgress?: (pct: number, stage: string) => void,
): Promise<BrowserProcessResult> {
  const pageImages: CompressedPageImage[] = [];
  for (const p of canvases) {
    const jpegBytes = await canvasToJpegBytes(p.canvas, quality);
    pageImages.push({ jpegBytes, widthPt: p.widthPt, heightPt: p.heightPt });
  }
  return runBrowserPackCompressedPdf({
    originalName,
    originalBytes,
    pages: pageImages,
    targetKB,
    extraNote,
    onProgress,
  });
}

/**
 * Compresses a PDF in the browser using lossless stream packing or adaptive
 * page rasterization + binary-search quality fitting when a target KB limit is requested.
 */
export async function compressPdfInBrowser(params: {
  file: File;
  mode: PdfCompressMode;
  targetKB?: number;
  password?: string;
  onProgress?: (percent: number, stage: string) => void;
}): Promise<BrowserProcessResult> {
  const { file, mode, targetKB, password, onProgress } = params;

  if (mode === 'lossless') {
    return runBrowserOptimizePdfStructure({ file, onProgress });
  }

  onProgress?.(5, 'Reading PDF...');
  const rawBytes = new Uint8Array(await file.arrayBuffer());

  // Always check lossless structural pass first so small vector PDFs aren't unnecessarily inflated
  let structural: BrowserProcessResult | null = null;
  if (mode === 'recommended') {
    try {
      structural = await runBrowserOptimizePdfStructure({ file });
    } catch {
      structural = null;
    }
  }

  const maxWidth = mode === 'extreme' ? 920 : mode === 'target' && (targetKB ?? 999) <= 250 ? 960 : 1240;
  const { pages } = await renderPagesToCanvases(rawBytes, maxWidth, onProgress, false, password);
  if (pages.length === 0) {
    if (structural) return structural;
    throw new Error('Could not read any pages from this PDF.');
  }

  if (mode === 'extreme') {
    onProgress?.(78, 'Applying maximum compression...');
    const res = await encodeAndPack(
      file.name,
      file.size,
      pages,
      0.52,
      undefined,
      'Extreme compression applied for smallest file size.',
      onProgress,
    );
    return res;
  }

  if (mode === 'target' && targetKB && targetKB > 0) {
    let working = pages;
    let best: BrowserProcessResult | null = null;

    for (let round = 0; round < 3; round += 1) {
      let low = 0.25;
      let high = 0.86;
      for (let iter = 0; iter < 4; iter += 1) {
        const mid = (low + high) / 2;
        onProgress?.(
          Math.min(92, 68 + round * 8 + iter * 2),
          `Fitting under ${targetKB} KB (pass ${round * 4 + iter + 1})...`,
        );
        const candidate = await encodeAndPack(
          file.name,
          file.size,
          working,
          mid,
          targetKB,
          undefined,
        );
        const candidateMeetsTarget = candidate.finalKB <= targetKB;
        const bestMeetsTarget = best ? best.finalKB <= targetKB : false;
        const isBetter =
          !best ||
          (candidateMeetsTarget && !bestMeetsTarget) ||
          (candidateMeetsTarget && bestMeetsTarget && candidate.blob.size > best.blob.size) ||
          (!candidateMeetsTarget && !bestMeetsTarget && candidate.blob.size < best.blob.size);

        if (isBetter) {
          if (best) URL.revokeObjectURL(best.url);
          best = candidate;
        } else {
          URL.revokeObjectURL(candidate.url);
        }

        if (candidateMeetsTarget) {
          low = mid + 0.04;
        } else {
          high = mid - 0.04;
        }
      }
      if (best && best.finalKB <= targetKB) {
        onProgress?.(100, 'Done');
        return best;
      }
      working = working.map((p) => ({
        ...p,
        canvas: downscaleCanvas(p.canvas, 0.72),
      }));
    }

    onProgress?.(100, 'Done');
    if (best) return best;
  }

  // Recommended mode: optimize scanned pages at 0.72 quality, keep structural if strictly smaller
  onProgress?.(75, 'Balancing size and readability...');
  const rasterRes = await encodeAndPack(
    file.name,
    file.size,
    pages,
    0.72,
    undefined,
    'Recommended balance between sharpness and size.',
    onProgress,
  );

  if (structural && structural.blob.size < rasterRes.blob.size) {
    URL.revokeObjectURL(rasterRes.url);
    onProgress?.(100, 'Done');
    return structural;
  }
  if (structural) URL.revokeObjectURL(structural.url);
  return rasterRes;
}

/**
 * Attempts clean structural repair with pdf-lib first, falling back to tolerant
 * PDF.js page-by-page rescue if headers or xref tables are severely damaged.
 */
export async function repairPdfInBrowser(params: {
  file: File;
  onProgress?: (percent: number, stage: string) => void;
}): Promise<BrowserProcessResult> {
  const { file, onProgress } = params;
  try {
    return await runBrowserRepairPdf({ file, onProgress });
  } catch (primaryErr) {
    onProgress?.(20, 'Standard repair failed; trying deep page-by-page rescue...');
    const bytes = new Uint8Array(await file.arrayBuffer());
    const { pages, skippedCount } = await renderPagesToCanvases(bytes, 1400, onProgress, true);
    if (pages.length === 0) {
      throw primaryErr instanceof Error
        ? primaryErr
        : new Error('Unable to recover readable pages from this PDF.');
    }

    const rescuedName = file.name.replace(/(\.pdf)?$/i, '') + '-repaired-tmp.pdf';
    const packed = await encodeAndPack(
      rescuedName,
      file.size,
      pages,
      0.88,
      undefined,
      skippedCount > 0
        ? `Deep rescue recovered ${pages.length} page(s) and skipped ${skippedCount} unreadable page(s).`
        : `Deep rescue rebuilt ${pages.length} readable page(s).`,
      onProgress,
    );
    return {
      ...packed,
      filename: `${file.name.replace(/\.pdf$/i, '')}-repaired.pdf`,
    };
  }
}

export interface OcrPdfBrowserResult {
  pdfResult: BrowserProcessResult;
  extractedText: string;
  pageTexts: Array<{ pageNumber: number; text: string; wordCount: number }>;
  totalWords: number;
}

/**
 * Runs client-side OCR across PDF pages using PDF.js + Tesseract.js and builds
 * a searchable PDF with an invisible selectable text layer.
 */
export async function ocrPdfInBrowser(params: {
  file: File;
  language?: string;
  onProgress?: (percent: number, stage: string) => void;
}): Promise<OcrPdfBrowserResult> {
  const { file, language = 'eng', onProgress } = params;
  onProgress?.(5, 'Loading PDF pages...');
  const bytes = new Uint8Array(await file.arrayBuffer());

  const { pages } = await renderPagesToCanvases(bytes, 1600, (pct, stage) => {
    onProgress?.(Math.round(pct * 0.25), stage);
  });

  if (pages.length === 0) {
    throw new Error('Could not render any pages from this PDF for OCR.');
  }

  onProgress?.(22, `Starting OCR engine (${language})...`);
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker(language);

  const ocrPages: OcrPageInput[] = [];
  const pageTexts: Array<{ pageNumber: number; text: string; wordCount: number }> = [];
  let totalWords = 0;

  try {
    for (let idx = 0; idx < pages.length; idx += 1) {
      const rendered = pages[idx]!;
      onProgress?.(
        Math.round(25 + ((idx + 0.5) / pages.length) * 60),
        `Recognizing text on page ${idx + 1} of ${pages.length}...`,
      );

      const res = await worker.recognize(rendered.canvas, {}, { blocks: true, text: true });
      const words: OcrWordBox[] = [];

      for (const block of res.data.blocks ?? []) {
        for (const para of block.paragraphs ?? []) {
          for (const line of para.lines ?? []) {
            for (const word of line.words ?? []) {
              const trimmed = word.text.trim();
              if (!trimmed) continue;
              words.push({
                text: trimmed,
                x0: word.bbox.x0,
                y0: word.bbox.y0,
                x1: word.bbox.x1,
                y1: word.bbox.y1,
              });
            }
          }
        }
      }

      const cleanText = (res.data.text ?? '').trim();
      ocrPages.push({
        pageIndex: idx,
        imageWidth: rendered.canvas.width,
        imageHeight: rendered.canvas.height,
        words,
      });
      pageTexts.push({
        pageNumber: idx + 1,
        text: cleanText,
        wordCount: words.length,
      });
      totalWords += words.length;
    }
  } finally {
    await worker.terminate();
  }

  const pdfResult = await runBrowserEmbedOcrPdf({
    file,
    ocrPages,
    onProgress: (pct, stage) => {
      onProgress?.(Math.max(88, pct), stage);
    },
  });

  const extractedText = pageTexts
    .map((p) => (pageTexts.length > 1 ? `--- Page ${p.pageNumber} ---\n${p.text}` : p.text))
    .join('\n\n')
    .trim();

  return {
    pdfResult,
    extractedText,
    pageTexts,
    totalWords,
  };
}
