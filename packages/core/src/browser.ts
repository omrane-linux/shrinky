import type { CompressOptions, CoreHandlerResult, ResizeOptions, ToolResult } from '@shrinkto/types';
import { compressImagePipeline, formatOutputFilename } from './compress-image';
import { imagesToPdf, type PdfImageInput } from './image-to-pdf';
import { getPdfPageCount, mergePdfs } from './merge-pdf';
import {
  cropPdfPages,
  extractPdfPages,
  organizePdfPages,
  rotatePdfPages,
  splitPdfIntoSinglePages,
  type CropMarginPercents,
} from './pdf-organize';
import {
  buildCompressedPdfFromPageImages,
  embedOcrWordsIntoPdf,
  optimizePdfStructure,
  repairPdfDocument,
  type CompressedPageImage,
  type OcrPageInput,
} from './pdf-optimize';
import {
  applyPixelateRegionsRgba,
  removeEdgeBackgroundRgba,
  upscaleRgbaPixels,
  type BlurRegionNorm,
} from './image-edit';
import { compressDocxPackage } from './docx-compress';
import { bytesToKB, type EncodedFrame, type ImageEncoderFn } from './target-search';

export interface BrowserProcessResult extends ToolResult {
  blob: Blob;
  filename: string;
}

interface DecodedImage {
  width: number;
  height: number;
  source: CanvasImageSource;
  drawToCanvas: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
  cleanup: () => void;
}

async function decodeImageFile(file: Blob): Promise<DecodedImage> {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(file);
    return {
      width: bitmap.width,
      height: bitmap.height,
      source: bitmap,
      drawToCanvas: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
      cleanup: () => bitmap.close(),
    };
  }

  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode image file'));
      el.src = url;
    });
    return {
      width: img.naturalWidth,
      height: img.naturalHeight,
      source: img,
      drawToCanvas: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
      cleanup: () => URL.revokeObjectURL(url),
    };
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
}

function createCanvasEncoder(decoded: DecodedImage): ImageEncoderFn {
  return async ({ quality, width, height, mimeType }): Promise<EncodedFrame> => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable in this browser');
    }

    // Fill white behind transparent sources when encoding JPEG
    if (mimeType === 'image/jpeg') {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    decoded.drawToCanvas(ctx, width, height);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) => {
          if (result) resolve(result);
          else reject(new Error(`Failed to encode ${mimeType}`));
        },
        mimeType,
        Math.min(1, Math.max(0.1, quality / 100)),
      );
    });

    const buffer = new Uint8Array(await blob.arrayBuffer());
    return { buffer, width, height, mimeType: blob.type || mimeType };
  };
}

function toBrowserResult(
  res: CoreHandlerResult,
  originalName: string,
  suffix: string,
): BrowserProcessResult {
  const bytes = new Uint8Array(res.buffer);
  const blob = new Blob([bytes.buffer], { type: res.mimeType });
  const url = URL.createObjectURL(blob);
  const filename = formatOutputFilename(originalName, res.mimeType, suffix);
  return {
    originalKB: res.originalKB,
    finalKB: res.finalKB,
    targetMet: res.targetMet,
    url,
    notes: res.notes,
    width: res.width,
    height: res.height,
    mimeType: res.mimeType,
    blob,
    filename,
  };
}

export async function runBrowserImageTool(params: {
  toolId: string;
  file: File;
  options: Record<string, unknown>;
  onProgress?: (percent: number, stage: string) => void;
}): Promise<BrowserProcessResult> {
  const { toolId, file, options, onProgress } = params;
  onProgress?.(5, 'Reading file...');
  const rawBuffer = new Uint8Array(await file.arrayBuffer());
  const decoded = await decodeImageFile(file);

  try {
    const encoder = createCanvasEncoder(decoded);

    if (toolId === 'compress-image') {
      const compressOpts: CompressOptions = {
        targetKB: typeof options.targetKB === 'number' ? options.targetKB : undefined,
        quality: typeof options.quality === 'number' ? options.quality : undefined,
        format:
          options.format === 'jpeg' ||
          options.format === 'webp' ||
          options.format === 'png' ||
          options.format === 'auto'
            ? options.format
            : 'auto',
        maxWidth: typeof options.maxWidth === 'number' ? options.maxWidth : undefined,
        maxHeight: typeof options.maxHeight === 'number' ? options.maxHeight : undefined,
      };
      const result = await compressImagePipeline(
        {
          source: {
            input: rawBuffer,
            width: decoded.width,
            height: decoded.height,
            sourceMimeType: file.type || 'image/jpeg',
          },
          encode: encoder,
          onProgress,
        },
        compressOpts,
      );
      return toBrowserResult(result, file.name, '-compressed');
    }

    if (toolId === 'resize-image') {
      const resizeOpts = options as Partial<ResizeOptions> & {
        percent?: number;
        doNotEnlarge?: boolean;
      };
      const maintain = resizeOpts.maintainAspect ?? true;
      const doNotEnlarge = Boolean(resizeOpts.doNotEnlarge);
      let targetW = decoded.width;
      let targetH = decoded.height;

      if (typeof resizeOpts.percent === 'number' && resizeOpts.percent > 0) {
        const scale = resizeOpts.percent / 100;
        targetW = Math.max(1, Math.round(decoded.width * scale));
        targetH = Math.max(1, Math.round(decoded.height * scale));
      } else {
        targetW = resizeOpts.width ?? decoded.width;
        targetH = resizeOpts.height ?? decoded.height;
        if (maintain) {
          if (resizeOpts.width && !resizeOpts.height) {
            targetH = Math.max(1, Math.round((decoded.height * resizeOpts.width) / decoded.width));
          } else if (resizeOpts.height && !resizeOpts.width) {
            targetW = Math.max(1, Math.round((decoded.width * resizeOpts.height) / decoded.height));
          } else if (resizeOpts.width && resizeOpts.height) {
            const ratio = Math.min(resizeOpts.width / decoded.width, resizeOpts.height / decoded.height);
            targetW = Math.max(1, Math.round(decoded.width * ratio));
            targetH = Math.max(1, Math.round(decoded.height * ratio));
          }
        }
      }

      if (doNotEnlarge) {
        if (targetW > decoded.width || targetH > decoded.height) {
          const downScale = Math.min(decoded.width / targetW, decoded.height / targetH, 1);
          targetW = Math.max(1, Math.round(targetW * downScale));
          targetH = Math.max(1, Math.round(targetH * downScale));
        }
      }

      if (typeof resizeOpts.targetKB === 'number' && resizeOpts.targetKB > 0) {
        const result = await compressImagePipeline(
          {
            source: {
              input: rawBuffer,
              width: decoded.width,
              height: decoded.height,
              sourceMimeType: file.type || 'image/jpeg',
            },
            encode: encoder,
            onProgress,
          },
          {
            maxWidth: targetW,
            maxHeight: targetH,
            targetKB: resizeOpts.targetKB,
            quality: 88,
            format: resizeOpts.format ?? 'jpeg',
          },
        );
        return toBrowserResult(result, file.name, '-resized');
      }

      const outMime =
        resizeOpts.format && resizeOpts.format !== 'auto'
          ? `image/${resizeOpts.format}`
          : file.type === 'image/png' || file.type === 'image/webp'
            ? file.type
            : 'image/jpeg';

      onProgress?.(55, `Resizing to ${targetW}×${targetH} px...`);
      const exact = await encoder({
        quality: 90,
        width: targetW,
        height: targetH,
        mimeType: outMime,
      });
      onProgress?.(100, 'Done');
      return toBrowserResult(
        {
          buffer: exact.buffer,
          originalKB: bytesToKB(rawBuffer.byteLength),
          finalKB: bytesToKB(exact.buffer.byteLength),
          targetMet: true,
          notes: [`Resized from ${decoded.width}×${decoded.height} to ${targetW}×${targetH} px.`],
          width: targetW,
          height: targetH,
          mimeType: exact.mimeType,
        },
        file.name,
        `-${targetW}x${targetH}`,
      );
    }

    if (toolId === 'convert-image') {
      const fmt =
        options.targetFormat === 'webp' || options.targetFormat === 'png'
          ? options.targetFormat
          : 'jpeg';
      const targetMime = `image/${fmt}`;
      onProgress?.(45, `Converting to ${fmt.toUpperCase()}...`);
      const frame = await encoder({
        quality: typeof options.quality === 'number' ? options.quality : 88,
        width: decoded.width,
        height: decoded.height,
        mimeType: targetMime,
      });
      onProgress?.(100, 'Done');
      return toBrowserResult(
        {
          buffer: frame.buffer,
          originalKB: bytesToKB(rawBuffer.byteLength),
          finalKB: bytesToKB(frame.buffer.byteLength),
          targetMet: true,
          notes: [`Converted to ${fmt.toUpperCase()}.`],
          width: frame.width,
          height: frame.height,
          mimeType: frame.mimeType,
        },
        file.name,
        '',
      );
    }

    if (toolId === 'image-to-pdf') {
      onProgress?.(40, 'Preparing image for PDF...');
      let imgBytes: Uint8Array = rawBuffer;
      let imgMime = file.type || 'image/jpeg';

      // pdf-lib embeds JPEG and PNG natively; transcode WebP or target-constrained images to JPEG
      const targetKB = typeof options.targetKB === 'number' ? options.targetKB : undefined;
      if (imgMime !== 'image/jpeg' && imgMime !== 'image/png') {
        const frame = await encoder({
          quality: typeof options.quality === 'number' ? options.quality : 88,
          width: decoded.width,
          height: decoded.height,
          mimeType: 'image/jpeg',
        });
        imgBytes = frame.buffer;
        imgMime = 'image/jpeg';
      } else if (targetKB) {
        const compressed = await compressImagePipeline(
          {
            source: {
              input: rawBuffer,
              width: decoded.width,
              height: decoded.height,
              sourceMimeType: imgMime,
            },
            encode: encoder,
          },
          { targetKB: Math.max(10, targetKB - 6), format: 'jpeg' },
        );
        imgBytes = compressed.buffer;
        imgMime = compressed.mimeType;
      }

      onProgress?.(80, 'Building PDF...');
      const pdfRes = await imagesToPdf(
        [{ bytes: imgBytes, mimeType: imgMime, width: decoded.width, height: decoded.height }],
        { originalTotalBytes: rawBuffer.byteLength },
      );

      if (targetKB && pdfRes.finalKB > targetKB) {
        pdfRes.targetMet = false;
        pdfRes.notes.push(`Smallest PDF reached is ${pdfRes.finalKB} KB.`);
      }
      onProgress?.(100, 'Done');
      return toBrowserResult(pdfRes, file.name, '');
    }

    if (toolId === 'crop-image') {
      let sx = 0;
      let sy = 0;
      let cropW = decoded.width;
      let cropH = decoded.height;
      let noteLabel = '';

      if (
        typeof options.width === 'number' &&
        typeof options.height === 'number' &&
        options.width > 0 &&
        options.height > 0
      ) {
        sx = Math.max(0, Math.min(decoded.width - 1, Math.round(typeof options.x === 'number' ? options.x : 0)));
        sy = Math.max(0, Math.min(decoded.height - 1, Math.round(typeof options.y === 'number' ? options.y : 0)));
        cropW = Math.max(1, Math.min(decoded.width - sx, Math.round(options.width)));
        cropH = Math.max(1, Math.min(decoded.height - sy, Math.round(options.height)));
        noteLabel = `Cropped to ${cropW}×${cropH} px at (${sx}, ${sy}).`;
      } else {
        const ratioStr = typeof options.aspectRatio === 'string' ? options.aspectRatio : '1:1';
        const [rw = 1, rh = 1] = ratioStr.split(':').map(Number);
        const targetRatio = rw > 0 && rh > 0 ? rw / rh : 1;
        const srcRatio = decoded.width / decoded.height;

        if (srcRatio > targetRatio) {
          cropW = Math.max(1, Math.round(decoded.height * targetRatio));
        } else {
          cropH = Math.max(1, Math.round(decoded.width / targetRatio));
        }
        sx = Math.floor((decoded.width - cropW) / 2);
        sy = Math.floor((decoded.height - cropH) / 2);
        noteLabel = `Center-cropped to ${ratioStr} (${cropW}×${cropH} px).`;
      }

      onProgress?.(50, `Cropping to ${cropW}×${cropH} px...`);
      const canvas = document.createElement('canvas');
      canvas.width = cropW;
      canvas.height = cropH;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D context unavailable');

      const outMime = file.type === 'image/png' || file.type === 'image/webp' ? file.type : 'image/jpeg';
      if (outMime === 'image/jpeg') {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, cropW, cropH);
      }
      ctx.drawImage(decoded.source, sx, sy, cropW, cropH, 0, 0, cropW, cropH);

      const q = typeof options.quality === 'number' ? options.quality : 90;
      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('Failed to encode cropped image'))),
          outMime,
          q / 100,
        );
      });
      const buf = new Uint8Array(await blob.arrayBuffer());
      onProgress?.(100, 'Done');
      return toBrowserResult(
        {
          buffer: buf,
          originalKB: bytesToKB(rawBuffer.byteLength),
          finalKB: bytesToKB(buf.byteLength),
          targetMet: true,
          notes: [noteLabel],
          width: cropW,
          height: cropH,
          mimeType: outMime,
        },
        file.name,
        `-cropped`,
      );
    }

    if (toolId === 'rotate-image') {
      const deg = typeof options.rotateDeg === 'number' ? ((options.rotateDeg % 360) + 360) % 360 : 0;
      const flipX = Boolean(options.flipX);
      const swap = deg === 90 || deg === 270;
      const outW = swap ? decoded.height : decoded.width;
      const outH = swap ? decoded.width : decoded.height;

      onProgress?.(50, flipX ? 'Flipping image...' : `Rotating ${deg}°...`);
      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D context unavailable');

      const outMime = file.type === 'image/png' || file.type === 'image/webp' ? file.type : 'image/jpeg';
      if (outMime === 'image/jpeg') {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, outW, outH);
      }

      ctx.translate(outW / 2, outH / 2);
      if (deg !== 0) ctx.rotate((deg * Math.PI) / 180);
      if (flipX) ctx.scale(-1, 1);
      ctx.drawImage(decoded.source, -decoded.width / 2, -decoded.height / 2);

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('Failed to encode transformed image'))),
          outMime,
          0.92,
        );
      });
      const buf = new Uint8Array(await blob.arrayBuffer());
      onProgress?.(100, 'Done');
      return toBrowserResult(
        {
          buffer: buf,
          originalKB: bytesToKB(rawBuffer.byteLength),
          finalKB: bytesToKB(buf.byteLength),
          targetMet: true,
          notes: [flipX ? 'Flipped horizontally.' : `Rotated ${deg}° clockwise.`],
          width: outW,
          height: outH,
          mimeType: outMime,
        },
        file.name,
        flipX ? '-flipped' : `-rot${deg}`,
      );
    }

    throw new Error(`Unsupported browser tool: ${toolId}`);
  } finally {
    decoded.cleanup();
  }
}

export async function readBrowserPdfPageCount(file: File): Promise<number | null> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  return getPdfPageCount(bytes);
}

export async function runBrowserMergePdf(params: {
  files: File[];
  onProgress?: (percent: number, stage: string) => void;
}): Promise<BrowserProcessResult> {
  const { files, onProgress } = params;
  if (files.length < 2) {
    throw new Error('Add at least 2 PDF files to merge.');
  }

  const inputs = [];
  for (let i = 0; i < files.length; i += 1) {
    const file = files[i]!;
    onProgress?.(
      Math.round(((i + 1) / (files.length + 1)) * 75),
      `Reading ${file.name}...`,
    );
    inputs.push({
      bytes: new Uint8Array(await file.arrayBuffer()),
      name: file.name,
    });
  }

  onProgress?.(85, 'Combining PDFs...');
  const result = await mergePdfs(inputs);
  onProgress?.(100, 'Done');
  const firstName = files[0]?.name.replace(/\.pdf$/i, '') || 'merged';
  return toBrowserResult(result, `${firstName}.pdf`, '-merged');
}

export async function runBrowserSplitPdfAll(params: {
  file: File;
  onProgress?: (percent: number, stage: string) => void;
}): Promise<{
  files: Array<{ pageNumber: number; filename: string; buffer: Uint8Array }>;
  originalKB: number;
  totalPages: number;
}> {
  const { file, onProgress } = params;
  onProgress?.(20, 'Reading PDF...');
  const bytes = new Uint8Array(await file.arrayBuffer());
  onProgress?.(60, 'Splitting pages...');
  const res = await splitPdfIntoSinglePages(bytes);
  const base = file.name.replace(/\.pdf$/i, '') || 'document';
  onProgress?.(100, 'Done');
  return {
    originalKB: res.originalKB,
    totalPages: res.totalPages,
    files: res.files.map((f) => ({
      pageNumber: f.pageNumber,
      filename: `${base}-page-${f.pageNumber}.pdf`,
      buffer: f.buffer,
    })),
  };
}

export async function runBrowserExtractPdfPages(params: {
  file: File;
  pageIndices: number[];
  onProgress?: (percent: number, stage: string) => void;
}): Promise<BrowserProcessResult> {
  const { file, pageIndices, onProgress } = params;
  onProgress?.(25, 'Reading PDF...');
  const bytes = new Uint8Array(await file.arrayBuffer());
  onProgress?.(70, 'Extracting selected pages...');
  const res = await extractPdfPages(bytes, pageIndices);
  onProgress?.(100, 'Done');
  return toBrowserResult(res, file.name, '-extracted');
}

export async function runBrowserOrganizePdf(params: {
  file: File;
  pageOrder: number[];
  onProgress?: (percent: number, stage: string) => void;
}): Promise<BrowserProcessResult> {
  const { file, pageOrder, onProgress } = params;
  onProgress?.(25, 'Reading PDF...');
  const bytes = new Uint8Array(await file.arrayBuffer());
  onProgress?.(70, 'Applying page order...');
  const res = await organizePdfPages(bytes, pageOrder);
  onProgress?.(100, 'Done');
  return toBrowserResult(res, file.name, '-organized');
}

export async function runBrowserRotatePdf(params: {
  file: File;
  pageRotations: Record<number, number>;
  onProgress?: (percent: number, stage: string) => void;
}): Promise<BrowserProcessResult> {
  const { file, pageRotations, onProgress } = params;
  onProgress?.(25, 'Reading PDF...');
  const bytes = new Uint8Array(await file.arrayBuffer());
  onProgress?.(70, 'Rotating pages...');
  const res = await rotatePdfPages(bytes, { pageRotations });
  onProgress?.(100, 'Done');
  return toBrowserResult(res, file.name, '-rotated');
}

export async function runBrowserCropPdf(params: {
  file: File;
  margins: CropMarginPercents;
  pageIndices?: number[];
  onProgress?: (percent: number, stage: string) => void;
}): Promise<BrowserProcessResult> {
  const { file, margins, pageIndices, onProgress } = params;
  onProgress?.(25, 'Reading PDF...');
  const bytes = new Uint8Array(await file.arrayBuffer());
  onProgress?.(70, 'Cropping PDF margins...');
  const res = await cropPdfPages(bytes, { margins, pageIndices });
  onProgress?.(100, 'Done');
  return toBrowserResult(res, file.name, '-cropped');
}

export async function runBrowserScanToPdf(params: {
  scans: Array<{ file: File; rotateDeg?: number }>;
  onProgress?: (percent: number, stage: string) => void;
}): Promise<BrowserProcessResult> {
  const { scans, onProgress } = params;
  if (scans.length === 0) {
    throw new Error('Add at least 1 scan or photo.');
  }

  const pdfInputs: PdfImageInput[] = [];
  let totalBytes = 0;

  for (let i = 0; i < scans.length; i += 1) {
    const { file, rotateDeg = 0 } = scans[i]!;
    totalBytes += file.size;
    onProgress?.(Math.round(((i + 1) / (scans.length + 1)) * 80), `Preparing ${file.name}...`);

    const deg = ((rotateDeg % 360) + 360) % 360;
    const rawMime = file.type || 'image/jpeg';

    if (deg === 0 && (rawMime === 'image/jpeg' || rawMime === 'image/png')) {
      pdfInputs.push({
        bytes: new Uint8Array(await file.arrayBuffer()),
        mimeType: rawMime,
      });
      continue;
    }

    // Re-encode WebP or rotated scan via Canvas to JPEG
    const decoded = await decodeImageFile(file);
    try {
      const swap = deg === 90 || deg === 270;
      const outW = swap ? decoded.height : decoded.width;
      const outH = swap ? decoded.width : decoded.height;
      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D context unavailable');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, outW, outH);
      ctx.translate(outW / 2, outH / 2);
      if (deg !== 0) ctx.rotate((deg * Math.PI) / 180);
      ctx.drawImage(decoded.source, -decoded.width / 2, -decoded.height / 2);

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('Failed to encode scan image'))),
          'image/jpeg',
          0.9,
        );
      });
      pdfInputs.push({
        bytes: new Uint8Array(await blob.arrayBuffer()),
        mimeType: 'image/jpeg',
        width: outW,
        height: outH,
      });
    } finally {
      decoded.cleanup();
    }
  }

  onProgress?.(90, 'Building multi-page PDF...');
  const res = await imagesToPdf(pdfInputs, { originalTotalBytes: totalBytes });
  onProgress?.(100, 'Done');
  const baseName = scans[0]?.file.name.replace(/\.[^.]+$/, '') || 'scans';
  return toBrowserResult(res, `${baseName}.pdf`, '-scanned');
}

export async function runBrowserOptimizePdfStructure(params: {
  file: File;
  onProgress?: (percent: number, stage: string) => void;
}): Promise<BrowserProcessResult> {
  const { file, onProgress } = params;
  onProgress?.(25, 'Reading PDF...');
  const bytes = new Uint8Array(await file.arrayBuffer());
  onProgress?.(70, 'Optimizing PDF streams...');
  const res = await optimizePdfStructure(bytes);
  onProgress?.(100, 'Done');
  return toBrowserResult(res, file.name, '-compressed');
}

export async function runBrowserPackCompressedPdf(params: {
  originalName: string;
  originalBytes: number;
  pages: CompressedPageImage[];
  targetKB?: number;
  extraNote?: string;
  onProgress?: (percent: number, stage: string) => void;
}): Promise<BrowserProcessResult> {
  const { originalName, originalBytes, pages, targetKB, extraNote, onProgress } = params;
  onProgress?.(90, 'Packing compressed PDF...');
  const res = await buildCompressedPdfFromPageImages(pages, originalBytes, {
    targetKB,
    extraNote,
  });
  onProgress?.(100, 'Done');
  return toBrowserResult(res, originalName, '-compressed');
}

export async function runBrowserRepairPdf(params: {
  file: File;
  onProgress?: (percent: number, stage: string) => void;
}): Promise<BrowserProcessResult> {
  const { file, onProgress } = params;
  onProgress?.(25, 'Scanning PDF header and xref table...');
  const bytes = new Uint8Array(await file.arrayBuffer());
  onProgress?.(70, 'Rebuilding readable pages...');
  const res = await repairPdfDocument(bytes);
  onProgress?.(100, 'Done');
  return toBrowserResult(res, file.name, '-repaired');
}

export async function runBrowserEmbedOcrPdf(params: {
  file: File;
  ocrPages: OcrPageInput[];
  onProgress?: (percent: number, stage: string) => void;
}): Promise<BrowserProcessResult> {
  const { file, ocrPages, onProgress } = params;
  onProgress?.(85, 'Embedding searchable text layer...');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const res = await embedOcrWordsIntoPdf(bytes, ocrPages);
  onProgress?.(100, 'Done');
  return toBrowserResult(res, file.name, '-ocr');
}

async function reencodeEmbeddedImage(
  rawBytes: Uint8Array,
  mimeType: string,
  maxDimension: number,
  qualityPct: number,
): Promise<Uint8Array | null> {
  // GIF animations can lose frames if rasterized on a single canvas
  if (mimeType === 'image/gif') return null;

  const blob = new Blob([new Uint8Array(rawBytes)], { type: mimeType });
  let decoded: DecodedImage;
  try {
    decoded = await decodeImageFile(blob);
  } catch {
    return null;
  }

  try {
    const longest = Math.max(decoded.width, decoded.height);
    const scale = longest > maxDimension ? maxDimension / longest : 1;
    const outW = Math.max(1, Math.round(decoded.width * scale));
    const outH = Math.max(1, Math.round(decoded.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const targetMime =
      mimeType === 'image/jpeg' || mimeType === 'image/webp' ? mimeType : 'image/png';
    if (targetMime === 'image/jpeg') {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, outW, outH);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    decoded.drawToCanvas(ctx, outW, outH);

    const outBlob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(
        (b) => resolve(b),
        targetMime,
        targetMime === 'image/png' ? undefined : Math.min(0.95, Math.max(0.2, qualityPct / 100)),
      );
    });
    if (!outBlob) return null;
    return new Uint8Array(await outBlob.arrayBuffer());
  } finally {
    decoded.cleanup();
  }
}

export async function runBrowserCompressDocx(params: {
  file: File;
  quality?: number;
  maxDimension?: number;
  targetKB?: number;
  onProgress?: (percent: number, stage: string) => void;
}): Promise<BrowserProcessResult> {
  const { file, quality = 78, maxDimension = 1600, targetKB, onProgress } = params;
  onProgress?.(15, 'Opening DOCX archive...');
  const rawBytes = new Uint8Array(await file.arrayBuffer());

  const passes: Array<{ maxDim: number; qual: number }> = targetKB
    ? [
        { maxDim: maxDimension, qual: quality },
        { maxDim: Math.min(maxDimension, 1080), qual: Math.min(quality, 58) },
        { maxDim: Math.min(maxDimension, 760), qual: Math.min(quality, 38) },
      ]
    : [{ maxDim: maxDimension, qual: quality }];

  let best = await compressDocxPackage(
    rawBytes,
    ({ bytes, mimeType }) =>
      reencodeEmbeddedImage(bytes, mimeType, passes[0]!.maxDim, passes[0]!.qual),
    { targetKB, quality: passes[0]!.qual, maxDimension: passes[0]!.maxDim },
  );

  for (let i = 1; i < passes.length; i += 1) {
    if (best.targetMet || (targetKB && best.finalKB <= targetKB)) break;
    const pass = passes[i]!;
    onProgress?.(40 + i * 25, `Fitting under ${targetKB} KB (pass ${i + 1})...`);
    const nextRes = await compressDocxPackage(
      rawBytes,
      ({ bytes, mimeType }) => reencodeEmbeddedImage(bytes, mimeType, pass.maxDim, pass.qual),
      { targetKB, quality: pass.qual, maxDimension: pass.maxDim },
    );
    if (nextRes.buffer.byteLength < best.buffer.byteLength) {
      best = nextRes;
    }
  }

  onProgress?.(100, 'Done');
  return toBrowserResult(best, file.name, '-compressed');
}

async function encodeCanvasToBuffer(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality = 0.92,
): Promise<Uint8Array> {
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error(`Failed to encode ${mimeType}`))),
      mimeType,
      mimeType === 'image/png' ? undefined : Math.max(0.1, Math.min(1, quality)),
    );
  });
  return new Uint8Array(await blob.arrayBuffer());
}

export async function runBrowserUpscaleImage(params: {
  file: File;
  scale?: number;
  sharpenAmount?: number;
  format?: 'auto' | 'jpeg' | 'png' | 'webp';
  onProgress?: (percent: number, stage: string) => void;
}): Promise<BrowserProcessResult> {
  const { file, scale = 2, sharpenAmount = 0.75, format = 'auto', onProgress } = params;
  onProgress?.(15, 'Decoding image...');
  const rawBuffer = new Uint8Array(await file.arrayBuffer());
  const decoded = await decodeImageFile(file);

  try {
    const requestedScale = Math.max(1.5, Math.min(4, scale));
    const maxAllowedSide = 4800;
    const longest = Math.max(decoded.width, decoded.height);
    const effectiveScale =
      longest * requestedScale > maxAllowedSide
        ? Math.max(1, maxAllowedSide / Math.max(1, longest))
        : requestedScale;

    const targetW = Math.max(1, Math.round(decoded.width * effectiveScale));
    const targetH = Math.max(1, Math.round(decoded.height * effectiveScale));

    // Read original source RGBA pixels for Lanczos-3 + Contrast-Adaptive Sharpening
    const srcCanvas = document.createElement('canvas');
    srcCanvas.width = decoded.width;
    srcCanvas.height = decoded.height;
    const srcCtx = srcCanvas.getContext('2d');
    if (!srcCtx) throw new Error('Canvas 2D context unavailable');
    decoded.drawToCanvas(srcCtx, decoded.width, decoded.height);
    const srcRgba = srcCtx.getImageData(0, 0, decoded.width, decoded.height).data;

    onProgress?.(45, `Running Lanczos-3 HD upscale (${targetW}×${targetH} px)...`);
    await new Promise((r) => setTimeout(r, 0));

    const upscaledRgba = upscaleRgbaPixels(
      srcRgba,
      decoded.width,
      decoded.height,
      targetW,
      targetH,
      sharpenAmount,
    );

    const workCanvas = document.createElement('canvas');
    workCanvas.width = targetW;
    workCanvas.height = targetH;
    const ctx = workCanvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');

    onProgress?.(80, 'Packing high-detail image...');
    ctx.putImageData(new ImageData(new Uint8ClampedArray(upscaledRgba), targetW, targetH), 0, 0);

    const outMime =
      format !== 'auto'
        ? `image/${format}`
        : file.type === 'image/png' || file.type === 'image/webp'
          ? file.type
          : 'image/jpeg';

    onProgress?.(90, 'Encoding upscaled image...');
    const buf = await encodeCanvasToBuffer(workCanvas, outMime, 0.94);
    onProgress?.(100, 'Done');
    return toBrowserResult(
      {
        buffer: buf,
        originalKB: bytesToKB(rawBuffer.byteLength),
        finalKB: bytesToKB(buf.byteLength),
        targetMet: true,
        notes: [
          `Upscaled from ${decoded.width}×${decoded.height} to ${targetW}×${targetH} px (${effectiveScale.toFixed(1).replace(/\.0$/, '')}×) using Lanczos-3 + Contrast-Adaptive Sharpening.`,
        ],
        width: targetW,
        height: targetH,
        mimeType: outMime,
      },
      file.name,
      `-${Math.round(effectiveScale * 10) / 10}x`,
    );
  } finally {
    decoded.cleanup();
  }
}

export async function runBrowserWatermarkImage(params: {
  file: File;
  text: string;
  layout?: 'tiled' | 'center' | 'corner';
  color?: string;
  opacity?: number;
  fontScale?: number;
  onProgress?: (percent: number, stage: string) => void;
}): Promise<BrowserProcessResult> {
  const {
    file,
    text,
    layout = 'tiled',
    color = '#16130F',
    opacity = 0.35,
    fontScale = 1,
    onProgress,
  } = params;
  const label = text.trim();
  if (!label) {
    throw new Error('Enter watermark text before applying.');
  }

  onProgress?.(20, 'Decoding image...');
  const rawBuffer = new Uint8Array(await file.arrayBuffer());
  const decoded = await decodeImageFile(file);

  try {
    const w = decoded.width;
    const h = decoded.height;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');

    const outMime =
      file.type === 'image/png' || file.type === 'image/webp' ? file.type : 'image/jpeg';
    if (outMime === 'image/jpeg') {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, w, h);
    }
    decoded.drawToCanvas(ctx, w, h);

    onProgress?.(55, 'Stamping watermark...');
    const baseFontSize = Math.max(14, Math.round(Math.min(w, h) * 0.055 * fontScale));
    ctx.save();
    ctx.globalAlpha = Math.max(0.1, Math.min(0.9, opacity));
    ctx.fillStyle = color;
    ctx.font = `700 ${baseFontSize}px system-ui, -apple-system, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    if (layout === 'center') {
      ctx.translate(w / 2, h / 2);
      ctx.rotate((-24 * Math.PI) / 180);
      ctx.fillText(label, 0, 0);
    } else if (layout === 'corner') {
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      const pad = Math.max(12, Math.round(Math.min(w, h) * 0.03));
      ctx.fillText(label, w - pad, h - pad);
    } else {
      const textWidth = Math.max(baseFontSize * 3, ctx.measureText(label).width);
      const stepX = textWidth + baseFontSize * 2.2;
      const stepY = baseFontSize * 3.4;
      ctx.translate(w / 2, h / 2);
      ctx.rotate((-28 * Math.PI) / 180);
      const diag = Math.hypot(w, h);
      for (let y = -diag; y <= diag; y += stepY) {
        for (let x = -diag; x <= diag; x += stepX) {
          ctx.fillText(label, x, y);
        }
      }
    }
    ctx.restore();

    onProgress?.(88, 'Encoding watermarked image...');
    const buf = await encodeCanvasToBuffer(canvas, outMime, 0.92);
    onProgress?.(100, 'Done');
    return toBrowserResult(
      {
        buffer: buf,
        originalKB: bytesToKB(rawBuffer.byteLength),
        finalKB: bytesToKB(buf.byteLength),
        targetMet: true,
        notes: [`Applied "${label}" (${layout}) watermark locally.`],
        width: w,
        height: h,
        mimeType: outMime,
      },
      file.name,
      '-watermarked',
    );
  } finally {
    decoded.cleanup();
  }
}

export type BgReplacementMode = 'transparent' | 'white' | 'lightgray' | 'lightblue';

const BG_RGB_MAP: Record<Exclude<BgReplacementMode, 'transparent'>, [number, number, number]> = {
  white: [255, 255, 255],
  lightgray: [243, 244, 246],
  lightblue: [224, 242, 254],
};

export async function runBrowserRemoveBackground(params: {
  file: File;
  tolerance?: number;
  seedPoints?: Array<{ x: number; y: number }>;
  replacement?: BgReplacementMode;
  onProgress?: (percent: number, stage: string) => void;
}): Promise<BrowserProcessResult> {
  const {
    file,
    tolerance = 38,
    seedPoints,
    replacement = 'transparent',
    onProgress,
  } = params;
  onProgress?.(20, 'Analyzing outer backdrop...');
  const rawBuffer = new Uint8Array(await file.arrayBuffer());
  const decoded = await decodeImageFile(file);

  try {
    const w = decoded.width;
    const h = decoded.height;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    decoded.drawToCanvas(ctx, w, h);

    onProgress?.(55, 'Separating foreground & smoothing edges...');
    const imgData = ctx.getImageData(0, 0, w, h);
    const replacementRgb = replacement === 'transparent' ? null : BG_RGB_MAP[replacement];
    const processed = removeEdgeBackgroundRgba(imgData.data, w, h, {
      tolerance,
      seedPoints,
      replacementRgb,
    });
    ctx.putImageData(new ImageData(new Uint8ClampedArray(processed), w, h), 0, 0);

    const outMime = replacement === 'transparent' ? 'image/png' : 'image/jpeg';
    onProgress?.(88, `Encoding ${replacement === 'transparent' ? 'transparent PNG' : 'clean JPG'}...`);
    const buf = await encodeCanvasToBuffer(canvas, outMime, 0.92);
    onProgress?.(100, 'Done');
    return toBrowserResult(
      {
        buffer: buf,
        originalKB: bytesToKB(rawBuffer.byteLength),
        finalKB: bytesToKB(buf.byteLength),
        targetMet: true,
        notes: [
          replacement === 'transparent'
            ? `Removed background locally (${w}×${h} transparent PNG).`
            : `Replaced background with clean ${replacement} (${w}×${h} JPG).`,
        ],
        width: w,
        height: h,
        mimeType: outMime,
      },
      file.name,
      '-nobg',
    );
  } finally {
    decoded.cleanup();
  }
}

export async function runBrowserBlurImage(params: {
  file: File;
  regions: BlurRegionNorm[];
  effect?: 'pixelate' | 'blur' | 'solid';
  intensity?: number;
  onProgress?: (percent: number, stage: string) => void;
}): Promise<BrowserProcessResult> {
  const { file, regions, effect = 'pixelate', intensity = 16, onProgress } = params;
  if (regions.length === 0) {
    throw new Error('Draw at least one area on the image to blur or redact.');
  }

  onProgress?.(20, 'Decoding image...');
  const rawBuffer = new Uint8Array(await file.arrayBuffer());
  const decoded = await decodeImageFile(file);

  try {
    const w = decoded.width;
    const h = decoded.height;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');

    const outMime =
      file.type === 'image/png' || file.type === 'image/webp' ? file.type : 'image/jpeg';
    if (outMime === 'image/jpeg') {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, w, h);
    }
    decoded.drawToCanvas(ctx, w, h);

    onProgress?.(60, `Applying ${effect} redaction to ${regions.length} area(s)...`);

    if (effect === 'pixelate') {
      const blockSize = Math.max(6, Math.round((Math.min(w, h) / 400) * intensity));
      const imgData = ctx.getImageData(0, 0, w, h);
      const updated = applyPixelateRegionsRgba(imgData.data, w, h, regions, blockSize);
      ctx.putImageData(new ImageData(new Uint8ClampedArray(updated), w, h), 0, 0);
    } else if (effect === 'blur') {
      const blurPx = Math.max(6, Math.round((Math.min(w, h) / 400) * intensity));
      for (const reg of regions) {
        const rx = Math.round(reg.x * w);
        const ry = Math.round(reg.y * h);
        const rw = Math.max(1, Math.round(reg.width * w));
        const rh = Math.max(1, Math.round(reg.height * h));
        ctx.save();
        ctx.beginPath();
        ctx.rect(rx, ry, rw, rh);
        ctx.clip();
        ctx.filter = `blur(${blurPx}px)`;
        decoded.drawToCanvas(ctx, w, h);
        ctx.restore();
      }
    } else {
      ctx.fillStyle = '#16130F';
      for (const reg of regions) {
        const rx = Math.round(reg.x * w);
        const ry = Math.round(reg.y * h);
        const rw = Math.max(1, Math.round(reg.width * w));
        const rh = Math.max(1, Math.round(reg.height * h));
        ctx.fillRect(rx, ry, rw, rh);
      }
    }

    onProgress?.(88, 'Flattening redacted image...');
    const buf = await encodeCanvasToBuffer(canvas, outMime, 0.92);
    onProgress?.(100, 'Done');
    return toBrowserResult(
      {
        buffer: buf,
        originalKB: bytesToKB(rawBuffer.byteLength),
        finalKB: bytesToKB(buf.byteLength),
        targetMet: true,
        notes: [`Permanently flattened ${regions.length} redacted region(s).`],
        width: w,
        height: h,
        mimeType: outMime,
      },
      file.name,
      '-redacted',
    );
  } finally {
    decoded.cleanup();
  }
}
