import type { CompressOptions, CoreHandlerResult } from '@shrinkto/types';
import { binarySearchQuality, bytesToKB, type ImageEncoderFn } from './target-search';

export interface CompressImageSource {
  input: Uint8Array;
  width: number;
  height: number;
  sourceMimeType: string;
}

export interface CompressImageContext {
  source: CompressImageSource;
  encode: ImageEncoderFn;
  onProgress?: (percent: number, stage: string) => void;
}

const MIN_LONGEST_SIDE = 200;
const DOWNSCALE_STEP = 0.9;
const MAX_DOWNSCALE_ROUNDS = 12;

export function resolveOutputMimeType(
  sourceMimeType: string,
  requestedFormat: CompressOptions['format'],
): string {
  if (requestedFormat === 'jpeg') return 'image/jpeg';
  if (requestedFormat === 'webp') return 'image/webp';
  if (requestedFormat === 'png') return 'image/png';
  if (sourceMimeType === 'image/png' || sourceMimeType === 'image/webp') {
    return sourceMimeType;
  }
  return 'image/jpeg';
}

export function formatOutputFilename(
  originalName: string,
  mimeType: string,
  suffix = '-compressed',
): string {
  const dotIndex = originalName.lastIndexOf('.');
  const baseName = dotIndex > 0 ? originalName.slice(0, dotIndex) : originalName;

  const ext =
    mimeType === 'image/jpeg'
      ? 'jpg'
      : mimeType === 'image/webp'
        ? 'webp'
        : mimeType === 'image/png'
          ? 'png'
          : mimeType === 'application/pdf'
            ? 'pdf'
            : mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
              ? 'docx'
              : mimeType === 'text/plain'
                ? 'txt'
                : 'bin';

  return `${baseName}${suffix}.${ext}`;
}

function fitBoundingBox(
  width: number,
  height: number,
  maxWidth?: number,
  maxHeight?: number,
): { width: number; height: number } {
  let w = width;
  let h = height;
  if (maxWidth && w > maxWidth) {
    const ratio = maxWidth / w;
    w = maxWidth;
    h = Math.max(1, Math.round(h * ratio));
  }
  if (maxHeight && h > maxHeight) {
    const ratio = maxHeight / h;
    h = maxHeight;
    w = Math.max(1, Math.round(w * ratio));
  }
  return { width: w, height: h };
}

/**
 * Pure target-size image compression pipeline:
 * 1. If already under target (and no explicit resize/format conversion forced), return as is.
 * 2. Binary search quality 95 -> 10 (max 8 iterations).
 * 3. If still above target, downscale dimensions by 10% steps and re-run search.
 * 4. Stop at floor (min 200px longest side or quality 10). Return best with targetMet=false if unreachable.
 */
export async function compressImagePipeline(
  ctx: CompressImageContext,
  options: CompressOptions,
): Promise<CoreHandlerResult & { iterationsUsed: number }> {
  const { source, encode, onProgress } = ctx;
  const originalBytes = source.input.byteLength;
  const originalKB = bytesToKB(originalBytes);
  const notes: string[] = [];

  const targetMime = resolveOutputMimeType(source.sourceMimeType, options.format);
  const fitted = fitBoundingBox(source.width, source.height, options.maxWidth, options.maxHeight);
  const dimensionsChanged = fitted.width !== source.width || fitted.height !== source.height;
  const formatChanged = targetMime !== source.sourceMimeType;

  onProgress?.(10, 'Inspecting image...');

  // If no targetKB is given ("Smallest good quality"), optimize cleanly below originalBytes
  if (!options.targetKB) {
    const startQ = options.quality ?? 82;
    onProgress?.(45, 'Optimizing quality...');

    const attempts: Array<{ quality: number; mimeType: string; note?: string }> = [
      { quality: startQ, mimeType: targetMime },
    ];

    if (options.format !== 'png' && targetMime === 'image/png') {
      attempts.push({
        quality: startQ,
        mimeType: 'image/webp',
        note: 'Converted PNG to WebP for smaller size while preserving crispness and transparency.',
      });
      attempts.push({
        quality: 72,
        mimeType: 'image/webp',
        note: 'Converted PNG to WebP (quality 72) for smaller size.',
      });
    } else if (targetMime === 'image/jpeg' || targetMime === 'image/webp') {
      for (const fallbackQ of [72, 62]) {
        if (fallbackQ < startQ) {
          attempts.push({ quality: fallbackQ, mimeType: targetMime });
        }
      }
      if (options.format !== 'jpeg' && options.format !== 'webp' && targetMime === 'image/jpeg') {
        attempts.push({
          quality: 78,
          mimeType: 'image/webp',
          note: 'Used WebP encoding for smaller size at equivalent quality.',
        });
      }
    }

    let bestFrame: Awaited<ReturnType<ImageEncoderFn>> | null = null;
    let bestNote: string | undefined;
    let passes = 0;

    for (const attempt of attempts) {
      passes += 1;
      const candidate = await encode({
        quality: attempt.quality,
        width: fitted.width,
        height: fitted.height,
        mimeType: attempt.mimeType,
      });

      if (!bestFrame || candidate.buffer.byteLength < bestFrame.buffer.byteLength) {
        bestFrame = candidate;
        bestNote = attempt.note;
      }

      if (candidate.buffer.byteLength < originalBytes) {
        break;
      }
    }

    const chosen = bestFrame!;
    const finalBytes = chosen.buffer.byteLength;
    if (finalBytes >= originalBytes && !dimensionsChanged && !formatChanged) {
      notes.push('Original file is already smaller than re-encoded output; kept original.');
      onProgress?.(100, 'Done');
      return {
        buffer: source.input,
        originalKB,
        finalKB: originalKB,
        targetMet: true,
        notes,
        width: source.width,
        height: source.height,
        mimeType: source.sourceMimeType,
        iterationsUsed: passes,
      };
    }

    if (bestNote) notes.push(bestNote);
    onProgress?.(100, 'Done');
    return {
      buffer: chosen.buffer,
      originalKB,
      finalKB: bytesToKB(finalBytes),
      targetMet: true,
      notes,
      width: chosen.width,
      height: chosen.height,
      mimeType: chosen.mimeType,
      iterationsUsed: passes,
    };
  }

  const targetBytes = Math.floor(options.targetKB * 1024);

  // Step 1: Already under target and no forced dimension/format change
  if (originalBytes <= targetBytes && !dimensionsChanged && !formatChanged) {
    notes.push(`Already under ${options.targetKB} KB (${originalKB} KB); returned original.`);
    onProgress?.(100, 'Done');
    return {
      buffer: source.input,
      originalKB,
      finalKB: originalKB,
      targetMet: true,
      notes,
      width: source.width,
      height: source.height,
      mimeType: source.sourceMimeType,
      iterationsUsed: 0,
    };
  }

  // Note: PNG is lossless so quality slider has minimal effect; switch to JPEG if needed for target KB
  let activeMime = targetMime;
  if (activeMime === 'image/png' && options.format !== 'png') {
    activeMime = 'image/jpeg';
    notes.push('Converted PNG to JPG to reach exact KB target.');
  }

  let curWidth = fitted.width;
  let curHeight = fitted.height;
  let overallSmallest = {
    buffer: source.input,
    width: source.width,
    height: source.height,
    mimeType: source.sourceMimeType,
    quality: 100,
  };
  let totalIterations = 0;

  // Step 2 & 3: Binary search quality, then downscale by 10% steps until floor
  for (let round = 0; round <= MAX_DOWNSCALE_ROUNDS; round += 1) {
    const progressPct = Math.min(92, 20 + round * 10);
    onProgress?.(
      progressPct,
      round === 0
        ? 'Searching optimal quality...'
        : `Scaling to ${curWidth}×${curHeight}...`,
    );

    const search = await binarySearchQuality({
      targetBytes,
      width: curWidth,
      height: curHeight,
      mimeType: activeMime,
      encode,
      minQuality: 10,
      maxQuality: 95,
      maxIterations: 8,
    });
    totalIterations += search.iterations;

    if (search.smallestAttempt.buffer.byteLength < overallSmallest.buffer.byteLength) {
      overallSmallest = search.smallestAttempt;
    }

    if (search.bestUnderTarget) {
      const winner = search.bestUnderTarget;
      if (round > 0) {
        notes.push(`Resized to ${winner.width}×${winner.height} to stay under ${options.targetKB} KB.`);
      }
      notes.push(`Converged at quality ${winner.quality} in ${search.iterations} passes.`);
      onProgress?.(100, 'Done');
      return {
        buffer: winner.buffer,
        originalKB,
        finalKB: bytesToKB(winner.buffer.byteLength),
        targetMet: true,
        notes,
        width: winner.width,
        height: winner.height,
        mimeType: winner.mimeType,
        iterationsUsed: search.iterations,
      };
    }

    const longestSide = Math.max(curWidth, curHeight);
    if (longestSide <= MIN_LONGEST_SIDE) {
      break;
    }

    const nextLongest = Math.max(MIN_LONGEST_SIDE, Math.round(longestSide * DOWNSCALE_STEP));
    const scale = nextLongest / longestSide;
    const nextWidth = Math.max(1, Math.round(curWidth * scale));
    const nextHeight = Math.max(1, Math.round(curHeight * scale));

    if (nextWidth === curWidth && nextHeight === curHeight) {
      break;
    }
    curWidth = nextWidth;
    curHeight = nextHeight;
  }

  // Step 4: Floor reached without meeting target
  const finalKB = bytesToKB(overallSmallest.buffer.byteLength);
  notes.push(
    `Reached quality/dimension floor (${overallSmallest.width}×${overallSmallest.height}). Smallest achieved: ${finalKB} KB.`,
  );
  onProgress?.(100, 'Done');

  return {
    buffer: overallSmallest.buffer,
    originalKB,
    finalKB,
    targetMet: false,
    notes,
    width: overallSmallest.width,
    height: overallSmallest.height,
    mimeType: overallSmallest.mimeType,
    iterationsUsed: totalIterations,
  };
}
