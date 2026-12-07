import { describe, expect, it } from 'vitest';
import {
  applyPixelateRegionsRgba,
  removeEdgeBackgroundRgba,
  sharpenRgbaPixels,
  upscaleRgbaPixels,
} from './image-edit';

describe('sharpenRgbaPixels', () => {
  it('enhances high-contrast edges while preserving alpha and dimensions', () => {
    const w = 4;
    const h = 4;
    const src = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i += 1) {
      const x = i % w;
      const val = x >= 2 ? 200 : 50;
      src[i * 4] = val;
      src[i * 4 + 1] = val;
      src[i * 4 + 2] = val;
      src[i * 4 + 3] = 255;
    }

    const out = sharpenRgbaPixels(src, w, h, 0.8);
    expect(out.length).toBe(src.length);
    // Pixel at (2, 1) sits beside darker column (50), so sharpening boosts it > 200
    expect(out[(1 * w + 2) * 4]!).toBeGreaterThan(200);
    // Alpha preserved
    expect(out[(1 * w + 2) * 4 + 3]!).toBe(255);
  });
});

describe('removeEdgeBackgroundRgba', () => {
  it('clears outer white border while leaving isolated center subject opaque', () => {
    const w = 5;
    const h = 5;
    const src = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const idx = (y * w + x) * 4;
        const isCenter = x >= 1 && x <= 3 && y >= 1 && y <= 3;
        src[idx] = isCenter ? 20 : 255;
        src[idx + 1] = isCenter ? 20 : 255;
        src[idx + 2] = isCenter ? 20 : 255;
        src[idx + 3] = 255;
      }
    }
    // Also place a white interior highlight dot at (2, 2) surrounded by dark subject
    const hole = (2 * w + 2) * 4;
    src[hole] = 255;
    src[hole + 1] = 255;
    src[hole + 2] = 255;

    const out = removeEdgeBackgroundRgba(src, w, h, { tolerance: 25, replacementRgb: null });
    // Corner pixel (0, 0) becomes transparent
    expect(out[3]).toBe(0);
    // Center white dot (2, 2) protected by border BFS remains opaque!
    expect(out[hole + 3]).toBe(255);
  });

  it('replaces outer background with solid white when replacementRgb is specified', () => {
    const w = 4;
    const h = 4;
    const src = new Uint8ClampedArray(w * h * 4).fill(210);
    for (let i = 0; i < w * h; i += 1) src[i * 4 + 3] = 255;
    const center = (1 * w + 1) * 4;
    src[center] = 10;
    src[center + 1] = 10;
    src[center + 2] = 10;

    const out = removeEdgeBackgroundRgba(src, w, h, {
      tolerance: 20,
      replacementRgb: [255, 255, 255],
    });
    expect(out[0]).toBe(255);
    expect(out[1]).toBe(255);
    expect(out[2]).toBe(255);
    expect(out[center]).toBe(10);
  });
});

describe('applyPixelateRegionsRgba', () => {
  it('averages pixels within target region without modifying outside pixels', () => {
    const w = 4;
    const h = 4;
    const src = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i += 1) {
      src[i * 4] = i * 10;
      src[i * 4 + 1] = i * 10;
      src[i * 4 + 2] = i * 10;
      src[i * 4 + 3] = 255;
    }

    const out = applyPixelateRegionsRgba(src, w, h, [{ x: 0.5, y: 0.5, width: 0.5, height: 0.5 }], 4);
    // Outside region pixel (0, 0) untouched
    expect(out[0]).toBe(src[0]);
    // Inside bottom-right 2x2 block all pixels share identical averaged value
    const a = out[(2 * w + 2) * 4]!;
    const b = out[(3 * w + 3) * 4]!;
    expect(a).toBe(b);
  });
});

describe('upscaleRgbaPixels', () => {
  it('upscales 2x with Lanczos-3 + CAS while preserving sharp edge transition and alpha', () => {
    const srcW = 8;
    const srcH = 8;
    const src = new Uint8ClampedArray(srcW * srcH * 4);
    for (let y = 0; y < srcH; y += 1) {
      for (let x = 0; x < srcW; x += 1) {
        const idx = (y * srcW + x) * 4;
        const val = x >= 4 ? 220 : 40;
        src[idx] = val;
        src[idx + 1] = val;
        src[idx + 2] = val;
        src[idx + 3] = 255;
      }
    }

    const out = upscaleRgbaPixels(src, srcW, srcH, 16, 16, 0.75);
    expect(out.length).toBe(16 * 16 * 4);
    // Flat left region stays ~40, flat right region stays ~220, alpha stays 255
    expect(out[(8 * 16 + 1) * 4]!).toBeLessThanOrEqual(45);
    expect(out[(8 * 16 + 14) * 4]!).toBeGreaterThanOrEqual(215);
    expect(out[(8 * 16 + 14) * 4 + 3]!).toBe(255);
  });
});
