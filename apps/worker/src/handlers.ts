import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import {
  bytesToKB,
  compressDocxPackage,
  compressImagePipeline,
  cropPdfPages,
  extractPdfPages,
  imagesToPdf,
  mergePdfs,
  optimizePdfStructure,
  parsePageRanges,
  repairPdfDocument,
  rotatePdfPages,
  splitPdfIntoSinglePages,
  type ImageEncoderFn,
} from '@shrinkto/core';
import type { CompressOptions, CoreHandlerResult } from '@shrinkto/types';
import { runSandboxedCommand, runWithJobTempDir } from './sandbox';

function detectSharpMime(format: string | undefined): string {
  if (format === 'png') return 'image/png';
  if (format === 'webp') return 'image/webp';
  return 'image/jpeg';
}

export async function compressImageWithSharp(
  input: Uint8Array,
  options: CompressOptions = {},
): Promise<CoreHandlerResult> {
  const metadata = await sharp(input).metadata();
  const width = metadata.width ?? 1;
  const height = metadata.height ?? 1;
  const sourceMimeType = detectSharpMime(metadata.format);

  const encode: ImageEncoderFn = async ({ quality, width: w, height: h, mimeType }) => {
    let pipeline = sharp(input).rotate().resize(w, h, { fit: 'inside', withoutEnlargement: true });
    if (mimeType === 'image/png') {
      pipeline = pipeline.png({ compressionLevel: 9, palette: true, quality });
    } else if (mimeType === 'image/webp') {
      pipeline = pipeline.webp({ quality });
    } else {
      pipeline = pipeline.jpeg({ quality, mozjpeg: true });
    }
    const { data, info } = await pipeline.toBuffer({ resolveWithObject: true });
    return {
      buffer: new Uint8Array(data),
      width: info.width,
      height: info.height,
      mimeType,
      quality,
    };
  };

  return compressImagePipeline(
    {
      source: { input, width, height, sourceMimeType },
      encode,
    },
    options,
  );
}

export async function compressDocxWithSharp(
  input: Uint8Array,
  options: { targetKB?: number; quality?: number; maxDimension?: number } = {},
): Promise<CoreHandlerResult> {
  const quality = options.quality ?? 78;
  const maxDim = options.maxDimension ?? 1600;
  return compressDocxPackage(
    input,
    async ({ bytes, mimeType }) => {
      try {
        let p = sharp(bytes).rotate().resize(maxDim, maxDim, { fit: 'inside', withoutEnlargement: true });
        if (mimeType === 'image/png') {
          p = p.png({ compressionLevel: 9, palette: true, quality });
        } else if (mimeType === 'image/webp') {
          p = p.webp({ quality });
        } else {
          p = p.jpeg({ quality, mozjpeg: true });
        }
        const out = await p.toBuffer();
        return new Uint8Array(out);
      } catch {
        return null;
      }
    },
    options,
  );
}

async function compressPdfWithGhostscriptOrCore(
  input: Uint8Array,
  options: CompressOptions = {},
  timeoutMs = 60_000,
): Promise<CoreHandlerResult> {
  const originalKB = bytesToKB(input.byteLength);
  const targetKB = options.targetKB;

  if (targetKB && originalKB <= targetKB) {
    return {
      buffer: input,
      originalKB,
      finalKB: originalKB,
      targetMet: true,
      notes: [`Already under ${targetKB} KB (${originalKB} KB); returned original.`],
      mimeType: 'application/pdf',
    };
  }

  const gsBin = process.env.GS_BIN || (process.platform === 'win32' ? 'gswin64c' : 'gs');
  try {
    return await runWithJobTempDir(async (workDir) => {
      const inPath = join(workDir, 'input.pdf');
      await writeFile(inPath, input);

      const candidates: { label: string; args: string[]; note?: string }[] = [
        { label: 'printer', args: ['-dPDFSETTINGS=/printer'] },
        { label: 'ebook', args: ['-dPDFSETTINGS=/ebook'] },
        { label: 'screen', args: ['-dPDFSETTINGS=/screen'] },
        {
          label: 'dpi-110',
          args: [
            '-dDownsampleColorImages=true',
            '-dColorImageResolution=110',
            '-dColorImageDownsampleType=/Bicubic',
          ],
        },
        {
          label: 'dpi-72',
          args: [
            '-dDownsampleColorImages=true',
            '-dColorImageResolution=72',
            '-dColorImageDownsampleType=/Bicubic',
          ],
        },
        {
          label: 'grayscale-50',
          args: [
            '-sColorConversionStrategy=Gray',
            '-dProcessColorModel=/DeviceGray',
            '-dDownsampleGrayImages=true',
            '-dGrayImageResolution=50',
          ],
          note: 'Converted to grayscale as last resort to approach target size.',
        },
      ];

      let bestBuffer: Uint8Array = input;
      const notes: string[] = [];

      for (let i = 0; i < candidates.length; i += 1) {
        const cand = candidates[i]!;
        const outPath = join(workDir, `out-${i}.pdf`);
        const res = await runSandboxedCommand({
          command: gsBin,
          args: [
            '-sDEVICE=pdfwrite',
            '-dCompatibilityLevel=1.4',
            '-dNOPAUSE',
            '-dQUIET',
            '-dBATCH',
            ...cand.args,
            `-sOutputFile=${outPath}`,
            inPath,
          ],
          cwd: workDir,
          timeoutMs,
        });

        if (res.code === 0) {
          const outBytes = new Uint8Array(await readFile(outPath));
          if (outBytes.byteLength < bestBuffer.byteLength) {
            bestBuffer = outBytes;
          }
          const outKB = bytesToKB(outBytes.byteLength);
          if (targetKB && outKB <= targetKB) {
            if (cand.note) notes.push(cand.note);
            notes.push(`Compressed with Ghostscript (${cand.label}).`);
            return {
              buffer: outBytes,
              originalKB,
              finalKB: outKB,
              targetMet: true,
              notes,
              mimeType: 'application/pdf',
            };
          }
        }
      }

      const finalKB = bytesToKB(bestBuffer.byteLength);
      if (targetKB && finalKB > targetKB) {
        notes.push(`Smallest achieved with Ghostscript: ${finalKB} KB.`);
      }
      return {
        buffer: bestBuffer,
        originalKB,
        finalKB,
        targetMet: targetKB ? finalKB <= targetKB : bestBuffer.byteLength <= input.byteLength,
        notes,
        mimeType: 'application/pdf',
      };
    });
  } catch {
    // Fallback to pure-JS lossless structural optimization when Ghostscript binary is absent
    const optimized = await optimizePdfStructure(input);
    const targetMet = targetKB ? optimized.finalKB <= targetKB : true;
    return {
      ...optimized,
      targetMet,
      notes: targetMet
        ? ['Optimized PDF structure cleanly.']
        : [`Lossless pass reached ${optimized.finalKB} KB (Ghostscript unavailable in current host).`],
    };
  }
}

export async function createSampleJpegBytes(width = 64, height = 64): Promise<Uint8Array> {
  const buf = await sharp({
    create: { width, height, channels: 3, background: { r: 220, g: 80, b: 40 } },
  })
    .jpeg({ quality: 92 })
    .toBuffer();
  return new Uint8Array(buf);
}

export async function runWorkerTool(params: {
  toolId: string;
  inputs: { bytes: Uint8Array; mimeType: string; name?: string }[];
  options?: Record<string, unknown>;
  timeoutMs?: number;
}): Promise<CoreHandlerResult> {
  const { toolId, inputs, options = {}, timeoutMs = 60_000 } = params;
  const primary = inputs[0];
  if (!primary) {
    throw new Error('At least one input file is required.');
  }

  switch (toolId) {
    case 'compress-image':
    case 'resize-image':
    case 'convert-image':
      return compressImageWithSharp(primary.bytes, {
        targetKB: typeof options.targetKB === 'number' ? options.targetKB : undefined,
        quality: typeof options.quality === 'number' ? options.quality : undefined,
        format:
          options.format === 'jpeg' ||
          options.format === 'webp' ||
          options.format === 'png' ||
          options.format === 'auto'
            ? options.format
            : options.targetFormat === 'jpeg' ||
                options.targetFormat === 'webp' ||
                options.targetFormat === 'png'
              ? options.targetFormat
              : undefined,
        maxWidth:
          typeof options.maxWidth === 'number'
            ? options.maxWidth
            : typeof options.width === 'number'
              ? options.width
              : undefined,
        maxHeight:
          typeof options.maxHeight === 'number'
            ? options.maxHeight
            : typeof options.height === 'number'
              ? options.height
              : undefined,
      });

    case 'compress-docx':
      return compressDocxWithSharp(primary.bytes, {
        targetKB: typeof options.targetKB === 'number' ? options.targetKB : undefined,
        quality: typeof options.quality === 'number' ? options.quality : undefined,
      });

    case 'compress-pdf':
      return compressPdfWithGhostscriptOrCore(
        primary.bytes,
        {
          targetKB: typeof options.targetKB === 'number' ? options.targetKB : undefined,
          quality: typeof options.quality === 'number' ? options.quality : undefined,
        },
        timeoutMs,
      );

    case 'merge-pdf':
      return mergePdfs(inputs.map((i) => ({ bytes: i.bytes })));

    case 'image-to-pdf':
    case 'scan-to-pdf':
      return imagesToPdf(
        inputs.map((i) => ({
          bytes: i.bytes,
          mimeType: i.mimeType === 'image/png' ? 'image/png' : 'image/jpeg',
        })),
      );

    case 'rotate-pdf': {
      const angle = typeof options.angle === 'number' ? options.angle : 90;
      return rotatePdfPages(primary.bytes, { globalAngle: angle });
    }

    case 'crop-pdf':
      return cropPdfPages(primary.bytes, {
        margins: { top: 5, right: 5, bottom: 5, left: 5 },
      });

    case 'split-pdf': {
      const rangeStr = typeof options.pageRanges === 'string' ? options.pageRanges : '';
      if (rangeStr && rangeStr !== 'all') {
        return extractPdfPages(primary.bytes, parsePageRanges(rangeStr, 1000));
      }
      const pages = await splitPdfIntoSinglePages(primary.bytes);
      const firstPage = pages.files[0]?.buffer ?? primary.bytes;
      return {
        buffer: firstPage,
        originalKB: bytesToKB(primary.bytes.byteLength),
        finalKB: bytesToKB(firstPage.byteLength),
        targetMet: true,
        notes: [`Split into ${pages.files.length} single-page PDF(s).`],
        mimeType: 'application/pdf',
      };
    }

    case 'repair-pdf':
      return repairPdfDocument(primary.bytes);

    default:
      throw new Error(`Server handler for "${toolId}" requires LibreOffice/OCR worker binary.`);
  }
}
