import { PDFDocument } from 'pdf-lib';
import type { CoreHandlerResult } from '@shrinkto/types';
import { bytesToKB } from './target-search';

export interface PdfImageInput {
  bytes: Uint8Array;
  mimeType: string;
  width?: number;
  height?: number;
}

/**
 * Pure handler that embeds one or more JPEG/PNG images into an A4-fitted PDF
 * using pdf-lib. Works identically in browser and Node.
 */
export async function imagesToPdf(
  images: PdfImageInput[],
  options: { originalTotalBytes?: number } = {},
): Promise<CoreHandlerResult> {
  if (images.length === 0) {
    throw new Error('At least one image is required to build a PDF');
  }

  const pdfDoc = await PDFDocument.create();
  // A4 portrait in points (72 DPI): 595.28 x 841.89
  const a4Width = 595.28;
  const a4Height = 841.89;
  const margin = 24;

  let originalBytes = options.originalTotalBytes ?? 0;

  for (const img of images) {
    if (!options.originalTotalBytes) {
      originalBytes += img.bytes.byteLength;
    }

    const embedded =
      img.mimeType === 'image/png'
        ? await pdfDoc.embedPng(img.bytes)
        : await pdfDoc.embedJpg(img.bytes);

    const landscape = embedded.width > embedded.height;
    const pageW = landscape ? a4Height : a4Width;
    const pageH = landscape ? a4Width : a4Height;
    const page = pdfDoc.addPage([pageW, pageH]);

    const maxW = pageW - margin * 2;
    const maxH = pageH - margin * 2;
    const scale = Math.min(maxW / embedded.width, maxH / embedded.height, 1);

    const drawW = embedded.width * scale;
    const drawH = embedded.height * scale;

    page.drawImage(embedded, {
      x: (pageW - drawW) / 2,
      y: (pageH - drawH) / 2,
      width: drawW,
      height: drawH,
    });
  }

  const pdfBytes = await pdfDoc.save();
  return {
    buffer: pdfBytes,
    originalKB: bytesToKB(originalBytes),
    finalKB: bytesToKB(pdfBytes.byteLength),
    targetMet: true,
    notes: [`Created ${images.length}-page PDF locally.`],
    mimeType: 'application/pdf',
  };
}
