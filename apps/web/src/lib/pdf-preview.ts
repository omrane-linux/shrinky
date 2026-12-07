'use client';

export interface PdfPreviewResult {
  previewUrl: string | null;
  pageCount: number | null;
}

export interface PdfPageThumb {
  pageNumber: number;
  previewUrl: string | null;
  width: number;
  height: number;
}

export interface PdfAllPagesPreviewResult {
  pageCount: number | null;
  pages: PdfPageThumb[];
}

let workerConfigured = false;

export async function getPdfJs() {
  const pdfjs = await import('pdfjs-dist');
  if (!workerConfigured) {
    pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
    workerConfigured = true;
  }
  return pdfjs;
}

/**
 * Renders any 1-based page of a PDF File to a crisp JPEG data URL thumbnail in the browser.
 * Returns null previewUrl gracefully if PDF rendering fails or the file is encrypted.
 */
export async function renderPdfPagePreview(
  file: File,
  pageNumber = 1,
  targetWidth = 480,
): Promise<PdfPreviewResult> {
  if (typeof window === 'undefined') {
    return { previewUrl: null, pageCount: null };
  }

  try {
    const pdfjs = await getPdfJs();
    const bytes = new Uint8Array(await file.arrayBuffer());
    const loadingTask = pdfjs.getDocument({ data: bytes });
    const doc = await loadingTask.promise;

    try {
      const pageCount = doc.numPages;
      const safePage = Math.max(1, Math.min(pageCount, Math.round(pageNumber)));
      const page = await doc.getPage(safePage);
      const baseViewport = page.getViewport({ scale: 1 });
      const scale = Math.max(0.25, Math.min(2, targetWidth / Math.max(1, baseViewport.width)));
      const viewport = page.getViewport({ scale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));

      const ctx = canvas.getContext('2d');
      if (!ctx) {
        return { previewUrl: null, pageCount };
      }

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({ canvas, viewport }).promise;
      page.cleanup();

      const previewUrl = canvas.toDataURL('image/jpeg', 0.85);
      return { previewUrl, pageCount };
    } finally {
      await doc.cleanup();
      await loadingTask.destroy();
    }
  } catch {
    return { previewUrl: null, pageCount: null };
  }
}

/**
 * Renders page 1 of a PDF File to a crisp JPEG data URL thumbnail in the browser.
 */
export async function renderPdfFrontPagePreview(
  file: File,
  targetWidth = 280,
): Promise<PdfPreviewResult> {
  return renderPdfPagePreview(file, 1, targetWidth);
}

/**
 * Renders thumbnails for pages 1..min(numPages, maxPages) of a PDF File in the browser.
 */
export async function renderPdfAllPagesPreviews(
  file: File,
  targetWidth = 200,
  maxPages = 40,
): Promise<PdfAllPagesPreviewResult> {
  if (typeof window === 'undefined') {
    return { pageCount: null, pages: [] };
  }

  try {
    const pdfjs = await getPdfJs();
    const bytes = new Uint8Array(await file.arrayBuffer());
    const loadingTask = pdfjs.getDocument({ data: bytes });
    const doc = await loadingTask.promise;

    try {
      const pageCount = doc.numPages;
      const renderCount = Math.min(pageCount, maxPages);
      const pages: PdfPageThumb[] = [];

      for (let pageNumber = 1; pageNumber <= renderCount; pageNumber += 1) {
        const page = await doc.getPage(pageNumber);
        const baseViewport = page.getViewport({ scale: 1 });
        const scale = Math.max(0.2, Math.min(2, targetWidth / Math.max(1, baseViewport.width)));
        const viewport = page.getViewport({ scale });

        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(viewport.width));
        canvas.height = Math.max(1, Math.round(viewport.height));

        const ctx = canvas.getContext('2d');
        let previewUrl: string | null = null;
        if (ctx) {
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          await page.render({ canvas, viewport }).promise;
          previewUrl = canvas.toDataURL('image/jpeg', 0.8);
        }
        page.cleanup();

        pages.push({
          pageNumber,
          previewUrl,
          width: baseViewport.width,
          height: baseViewport.height,
        });
      }

      // If PDF has > maxPages, still return entries for remaining pages with fallback icon
      for (let pageNumber = renderCount + 1; pageNumber <= pageCount; pageNumber += 1) {
        pages.push({
          pageNumber,
          previewUrl: null,
          width: 400,
          height: 560,
        });
      }

      return { pageCount, pages };
    } finally {
      await doc.cleanup();
      await loadingTask.destroy();
    }
  } catch {
    return { pageCount: null, pages: [] };
  }
}
