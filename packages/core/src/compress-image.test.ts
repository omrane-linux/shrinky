import { describe, expect, it } from 'vitest';
import {
  binarySearchQuality,
  compressImagePipeline,
  formatOutputFilename,
  getPdfPageCount,
  imagesToPdf,
  mergePdfs,
  type ImageEncoderFn,
} from './index';

/**
 * Deterministic synthetic encoder whose output byte length scales monotonically
 * with quality and pixel area (width * height).
 */
function createSyntheticEncoder(bytesPerPixelAtMaxQuality = 1.2): ImageEncoderFn {
  return async ({ quality, width, height, mimeType }) => {
    const area = width * height;
    const qualityFactor = Math.pow(quality / 100, 1.4);
    const byteLength = Math.max(4_000, Math.round(area * bytesPerPixelAtMaxQuality * qualityFactor));
    return {
      buffer: new Uint8Array(byteLength),
      width,
      height,
      mimeType,
    };
  };
}

describe('binarySearchQuality', () => {
  it('converges within 8 iterations across the full quality range 10..95', async () => {
    const encode = createSyntheticEncoder(0.5);
    const res = await binarySearchQuality({
      targetBytes: 100 * 1024,
      width: 1000,
      height: 1000,
      mimeType: 'image/jpeg',
      encode,
      minQuality: 10,
      maxQuality: 95,
      maxIterations: 8,
    });

    expect(res.iterations).toBeLessThanOrEqual(8);
    expect(res.bestUnderTarget).not.toBeNull();
    expect(res.bestUnderTarget!.buffer.byteLength).toBeLessThanOrEqual(100 * 1024);

    // Verify no higher quality would still fit under targetBytes
    const nextHigher = await encode({
      quality: res.bestUnderTarget!.quality + 1,
      width: 1000,
      height: 1000,
      mimeType: 'image/jpeg',
    });
    if (res.bestUnderTarget!.quality < 95) {
      expect(nextHigher.buffer.byteLength).toBeGreaterThan(100 * 1024);
    }
  });
});

describe('compressImagePipeline', () => {
  it('returns original image unchanged when already under targetKB', async () => {
    const original = new Uint8Array(40 * 1024);
    const res = await compressImagePipeline(
      {
        source: {
          input: original,
          width: 800,
          height: 600,
          sourceMimeType: 'image/jpeg',
        },
        encode: createSyntheticEncoder(1.0),
      },
      { targetKB: 100, format: 'auto' },
    );

    expect(res.targetMet).toBe(true);
    expect(res.finalKB).toBe(res.originalKB);
    expect(res.buffer).toBe(original);
    expect(res.iterationsUsed).toBe(0);
  });

  it('hits targetKB via binary search in <= 8 iterations without resizing when possible', async () => {
    const original = new Uint8Array(600 * 1024);
    const res = await compressImagePipeline(
      {
        source: {
          input: original,
          width: 1000,
          height: 800,
          sourceMimeType: 'image/jpeg',
        },
        encode: createSyntheticEncoder(0.8),
      },
      { targetKB: 200, format: 'jpeg' },
    );

    expect(res.targetMet).toBe(true);
    expect(res.finalKB).toBeLessThanOrEqual(200);
    expect(res.width).toBe(1000);
    expect(res.height).toBe(800);
    expect(res.iterationsUsed).toBeLessThanOrEqual(8);
  });

  it('downscales in 10% steps when quality 10 alone exceeds targetKB', async () => {
    const original = new Uint8Array(2_000 * 1024);
    const res = await compressImagePipeline(
      {
        source: {
          input: original,
          width: 2400,
          height: 1800,
          sourceMimeType: 'image/jpeg',
        },
        encode: createSyntheticEncoder(1.2),
      },
      { targetKB: 50, format: 'jpeg' },
    );

    expect(res.targetMet).toBe(true);
    expect(res.finalKB).toBeLessThanOrEqual(50);
    expect(res.width!).toBeLessThan(2400);
    expect(res.width!).toBeGreaterThanOrEqual(200);
  });

  it('stops at 200px floor and returns targetMet=false when target is unreachable', async () => {
    const original = new Uint8Array(500 * 1024);
    // Floor encoder always returns at least 15 KB
    const floorEncoder: ImageEncoderFn = async ({ quality, width, height, mimeType }) => ({
      buffer: new Uint8Array(Math.max(15 * 1024, Math.round(width * height * (quality / 100)))),
      width,
      height,
      mimeType,
    });

    const res = await compressImagePipeline(
      {
        source: {
          input: original,
          width: 600,
          height: 400,
          sourceMimeType: 'image/jpeg',
        },
        encode: floorEncoder,
      },
      { targetKB: 5, format: 'jpeg' },
    );

    expect(res.targetMet).toBe(false);
    expect(res.finalKB).toBe(15);
    expect(Math.max(res.width!, res.height!)).toBeGreaterThanOrEqual(200);
  });

  it('shrinks PNG inputs under format=auto by switching to WebP when lossless PNG would inflate size', async () => {
    const original = new Uint8Array(442 * 1024);
    const pngInflatingEncoder: ImageEncoderFn = async ({ quality, width, height, mimeType }) => {
      const size =
        mimeType === 'image/png'
          ? 520 * 1024
          : Math.round(90 * 1024 * (quality / 100));
      return { buffer: new Uint8Array(size), width, height, mimeType };
    };

    const res = await compressImagePipeline(
      {
        source: {
          input: original,
          width: 1584,
          height: 396,
          sourceMimeType: 'image/png',
        },
        encode: pngInflatingEncoder,
      },
      { quality: 82, format: 'auto' },
    );

    expect(res.finalKB).toBeLessThan(res.originalKB);
    expect(res.mimeType).toBe('image/webp');
  });

  it('steps down quality when start quality 82 is still >= original JPEG size', async () => {
    const original = new Uint8Array(200 * 1024);
    const encoder: ImageEncoderFn = async ({ quality, width, height, mimeType }) => {
      const size = quality >= 80 ? 215 * 1024 : 150 * 1024;
      return { buffer: new Uint8Array(size), width, height, mimeType };
    };

    const res = await compressImagePipeline(
      {
        source: {
          input: original,
          width: 1200,
          height: 800,
          sourceMimeType: 'image/jpeg',
        },
        encode: encoder,
      },
      { quality: 82, format: 'auto' },
    );

    expect(res.finalKB).toBeLessThan(res.originalKB);
    expect(res.finalKB).toBe(150);
  });
});

describe('formatOutputFilename', () => {
  it('preserves user filename with compressed suffix and target extension', () => {
    expect(formatOutputFilename('passport-photo.png', 'image/jpeg')).toBe(
      'passport-photo-compressed.jpg',
    );
    expect(formatOutputFilename('report.pdf', 'application/pdf')).toBe(
      'report-compressed.pdf',
    );
  });
});

describe('imagesToPdf', () => {
  it('throws when no images are provided', async () => {
    await expect(imagesToPdf([])).rejects.toThrow();
  });

  it('creates a valid PDF from a 1x1 PNG buffer', async () => {
    // Minimal 1x1 transparent PNG
    const tinyPng = Uint8Array.from(
      Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
        'base64',
      ),
    );
    const res = await imagesToPdf([{ bytes: tinyPng, mimeType: 'image/png' }]);
    expect(res.targetMet).toBe(true);
    expect(res.mimeType).toBe('application/pdf');
    expect(new TextDecoder().decode(res.buffer.slice(0, 5))).toBe('%PDF-');
  });
});

describe('mergePdfs', () => {
  it('merges two PDFs in order and preserves total page count', async () => {
    const tinyPng = Uint8Array.from(
      Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
        'base64',
      ),
    );
    const pdf1 = await imagesToPdf([{ bytes: tinyPng, mimeType: 'image/png' }]);
    const pdf2 = await imagesToPdf([
      { bytes: tinyPng, mimeType: 'image/png' },
      { bytes: tinyPng, mimeType: 'image/png' },
    ]);

    const merged = await mergePdfs([
      { bytes: pdf1.buffer, name: 'a.pdf' },
      { bytes: pdf2.buffer, name: 'b.pdf' },
    ]);

    expect(merged.targetMet).toBe(true);
    expect(merged.mimeType).toBe('application/pdf');
    expect(await getPdfPageCount(merged.buffer)).toBe(3);
  });

  it('throws when fewer than 2 PDFs are provided', async () => {
    await expect(mergePdfs([])).rejects.toThrow();
  });
});
