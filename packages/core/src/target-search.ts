export interface EncodedFrame {
  buffer: Uint8Array;
  width: number;
  height: number;
  mimeType: string;
}

export type ImageEncoderFn = (params: {
  quality: number;
  width: number;
  height: number;
  mimeType: string;
}) => Promise<EncodedFrame>;

export interface BinarySearchParams {
  targetBytes: number;
  width: number;
  height: number;
  mimeType: string;
  encode: ImageEncoderFn;
  minQuality?: number;
  maxQuality?: number;
  maxIterations?: number;
}

export interface BinarySearchResult {
  bestUnderTarget: (EncodedFrame & { quality: number }) | null;
  smallestAttempt: EncodedFrame & { quality: number };
  iterations: number;
}

/**
 * Converts a byte count to kilobytes (1 KB = 1024 bytes), rounded to 1 decimal
 * when below 100 KB or integer otherwise, preserving exact positive values.
 */
export function bytesToKB(bytes: number): number {
  if (bytes <= 0) return 0;
  const kb = bytes / 1024;
  return kb < 100 ? Math.round(kb * 10) / 10 : Math.round(kb);
}

/**
 * Binary-searches quality [minQuality..maxQuality] to find the highest quality
 * whose encoded size is <= targetBytes within at most maxIterations (default 8).
 */
export async function binarySearchQuality(
  params: BinarySearchParams,
): Promise<BinarySearchResult> {
  const minQuality = params.minQuality ?? 10;
  const maxQuality = params.maxQuality ?? 95;
  const maxIterations = params.maxIterations ?? 8;

  let low = minQuality;
  let high = maxQuality;
  let iterations = 0;

  let bestUnderTarget: (EncodedFrame & { quality: number }) | null = null;
  let smallestAttempt: (EncodedFrame & { quality: number }) | null = null;

  while (low <= high && iterations < maxIterations) {
    const mid = Math.floor((low + high) / 2);
    iterations += 1;

    const frame = await params.encode({
      quality: mid,
      width: params.width,
      height: params.height,
      mimeType: params.mimeType,
    });
    const candidate = { ...frame, quality: mid };

    if (!smallestAttempt || candidate.buffer.byteLength < smallestAttempt.buffer.byteLength) {
      smallestAttempt = candidate;
    }

    if (candidate.buffer.byteLength <= params.targetBytes) {
      if (!bestUnderTarget || mid > bestUnderTarget.quality) {
        bestUnderTarget = candidate;
      }
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  if (!smallestAttempt) {
    throw new Error('Binary search failed to run at least one encoding pass');
  }

  return {
    bestUnderTarget,
    smallestAttempt,
    iterations,
  };
}
