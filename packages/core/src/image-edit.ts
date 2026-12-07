export interface BlurRegionNorm {
  /** Left fraction 0..1 */
  x: number;
  /** Top fraction 0..1 */
  y: number;
  /** Width fraction 0..1 */
  width: number;
  /** Height fraction 0..1 */
  height: number;
}

/**
 * Applies a crisp 3x3 unsharp-mask sharpen pass to an RGBA buffer in-place (returning a new copy).
 * `amount` ranges cleanly from 0 (no-op) to 1.5 (strong text/scan sharpening).
 */
export function sharpenRgbaPixels(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  amount = 0.55,
): Uint8ClampedArray {
  if (width < 3 || height < 3 || amount <= 0) {
    return new Uint8ClampedArray(src);
  }

  const strength = Math.max(0, Math.min(2, amount));
  const out = new Uint8ClampedArray(src);

  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const idx = (y * width + x) * 4;
      const up = ((y - 1) * width + x) * 4;
      const down = ((y + 1) * width + x) * 4;
      const left = idx - 4;
      const right = idx + 4;

      for (let c = 0; c < 3; c += 1) {
        const center = src[idx + c]!;
        const blur =
          (src[up + c]! + src[down + c]! + src[left + c]! + src[right + c]!) * 0.25;
        const sharpened = center + strength * (center - blur);
        out[idx + c] = sharpened < 0 ? 0 : sharpened > 255 ? 255 : Math.round(sharpened);
      }
      out[idx + 3] = src[idx + 3]!;
    }
  }

  return out;
}

function sinc(x: number): number {
  if (Math.abs(x) < 1e-6) return 1;
  const px = Math.PI * x;
  return Math.sin(px) / px;
}

function lanczos3Kernel(x: number): number {
  const ax = Math.abs(x);
  if (ax >= 3) return 0;
  return sinc(x) * sinc(x / 3);
}

interface AxisTapPlan {
  indices: Int32Array;
  weights: Float32Array;
  nearA: Int32Array;
  nearB: Int32Array;
}

function buildLanczos3Plan(srcLen: number, dstLen: number): AxisTapPlan {
  const taps = 6;
  const indices = new Int32Array(dstLen * taps);
  const weights = new Float32Array(dstLen * taps);
  const nearA = new Int32Array(dstLen);
  const nearB = new Int32Array(dstLen);
  const ratio = srcLen / dstLen;

  for (let dst = 0; dst < dstLen; dst += 1) {
    const srcCenter = (dst + 0.5) * ratio - 0.5;
    const base = Math.floor(srcCenter);
    nearA[dst] = Math.max(0, Math.min(srcLen - 1, base));
    nearB[dst] = Math.max(0, Math.min(srcLen - 1, base + 1));

    let wSum = 0;
    const offset = dst * taps;
    for (let t = 0; t < taps; t += 1) {
      const sampleIdx = base - 2 + t;
      const clampedIdx = Math.max(0, Math.min(srcLen - 1, sampleIdx));
      const w = lanczos3Kernel(srcCenter - sampleIdx);
      indices[offset + t] = clampedIdx;
      weights[offset + t] = w;
      wSum += w;
    }

    if (wSum !== 0) {
      const inv = 1 / wSum;
      for (let t = 0; t < taps; t += 1) {
        weights[offset + t] = weights[offset + t]! * inv;
      }
    }
  }

  return { indices, weights, nearA, nearB };
}

/**
 * High-clarity image upscaler combining separable Lanczos-3 resampling (with local
 * anti-ringing bounds) and multi-radius luminance Contrast-Adaptive Sharpening (CAS).
 */
export function upscaleRgbaPixels(
  src: Uint8ClampedArray,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
  detailStrength = 0.75,
): Uint8ClampedArray {
  if (srcW <= 0 || srcH <= 0 || dstW <= 0 || dstH <= 0) {
    throw new Error('Invalid dimensions for image upscale.');
  }
  if (srcW === dstW && srcH === dstH && detailStrength <= 0) {
    return new Uint8ClampedArray(src);
  }

  const taps = 6;
  const xPlan = buildLanczos3Plan(srcW, dstW);
  const yPlan = buildLanczos3Plan(srcH, dstH);

  // Pass 1: Horizontal Lanczos-3 into float intermediate (dstW x srcH x 4)
  const horiz = new Float32Array(dstW * srcH * 4);
  for (let y = 0; y < srcH; y += 1) {
    const srcRow = y * srcW * 4;
    const dstRow = y * dstW * 4;
    for (let dx = 0; dx < dstW; dx += 1) {
      const pOff = dx * taps;
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let t = 0; t < taps; t += 1) {
        const sx = xPlan.indices[pOff + t]! * 4;
        const w = xPlan.weights[pOff + t]!;
        r += src[srcRow + sx]! * w;
        g += src[srcRow + sx + 1]! * w;
        b += src[srcRow + sx + 2]! * w;
        a += src[srcRow + sx + 3]! * w;
      }
      // Anti-ringing clamp against immediate source neighbors
      const nA = srcRow + xPlan.nearA[dx]! * 4;
      const nB = srcRow + xPlan.nearB[dx]! * 4;
      const minR = Math.min(src[nA]!, src[nB]!);
      const maxR = Math.max(src[nA]!, src[nB]!);
      const minG = Math.min(src[nA + 1]!, src[nB + 1]!);
      const maxG = Math.max(src[nA + 1]!, src[nB + 1]!);
      const minB = Math.min(src[nA + 2]!, src[nB + 2]!);
      const maxB = Math.max(src[nA + 2]!, src[nB + 2]!);

      const dIdx = dstRow + dx * 4;
      horiz[dIdx] = Math.max(minR, Math.min(maxR, r));
      horiz[dIdx + 1] = Math.max(minG, Math.min(maxG, g));
      horiz[dIdx + 2] = Math.max(minB, Math.min(maxB, b));
      horiz[dIdx + 3] = Math.max(0, Math.min(255, a));
    }
  }

  // Pass 2: Vertical Lanczos-3 into upscaled RGBA buffer (dstW x dstH x 4)
  const upscaled = new Uint8ClampedArray(dstW * dstH * 4);
  for (let dy = 0; dy < dstH; dy += 1) {
    const pOff = dy * taps;
    const rowA = yPlan.nearA[dy]! * dstW * 4;
    const rowB = yPlan.nearB[dy]! * dstW * 4;
    const dstRow = dy * dstW * 4;

    for (let dx = 0; dx < dstW; dx += 1) {
      const col = dx * 4;
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let t = 0; t < taps; t += 1) {
        const syRow = yPlan.indices[pOff + t]! * dstW * 4 + col;
        const w = yPlan.weights[pOff + t]!;
        r += horiz[syRow]! * w;
        g += horiz[syRow + 1]! * w;
        b += horiz[syRow + 2]! * w;
        a += horiz[syRow + 3]! * w;
      }

      const nA = rowA + col;
      const nB = rowB + col;
      const minR = Math.min(horiz[nA]!, horiz[nB]!);
      const maxR = Math.max(horiz[nA]!, horiz[nB]!);
      const minG = Math.min(horiz[nA + 1]!, horiz[nB + 1]!);
      const maxG = Math.max(horiz[nA + 1]!, horiz[nB + 1]!);
      const minB = Math.min(horiz[nA + 2]!, horiz[nB + 2]!);
      const maxB = Math.max(horiz[nA + 2]!, horiz[nB + 2]!);

      const dIdx = dstRow + col;
      upscaled[dIdx] = Math.round(Math.max(minR, Math.min(maxR, r)));
      upscaled[dIdx + 1] = Math.round(Math.max(minG, Math.min(maxG, g)));
      upscaled[dIdx + 2] = Math.round(Math.max(minB, Math.min(maxB, b)));
      upscaled[dIdx + 3] = Math.round(Math.max(0, Math.min(255, a)));
    }
  }

  const strength = Math.max(0, Math.min(2, detailStrength));
  if (strength <= 0 || dstW < 5 || dstH < 5) {
    return upscaled;
  }

  // Pass 3: Luminance Contrast-Adaptive Sharpening (multi-scale radius-2 unsharp mask)
  const pixelCount = dstW * dstH;
  const luma = new Float32Array(pixelCount);
  for (let i = 0; i < pixelCount; i += 1) {
    const p = i * 4;
    luma[i] = 0.299 * upscaled[p]! + 0.587 * upscaled[p + 1]! + 0.114 * upscaled[p + 2]!;
  }

  // Two separable 5-tap Gaussian passes ([1, 4, 6, 4, 1]/16) give smooth ~2px radius blur
  const blurTmp = new Float32Array(pixelCount);
  const blurOut = new Float32Array(pixelCount);
  const gaussianPass = (inputArr: Float32Array) => {
    for (let y = 0; y < dstH; y += 1) {
      const row = y * dstW;
      for (let x = 0; x < dstW; x += 1) {
        const xm2 = x >= 2 ? x - 2 : 0;
        const xm1 = x >= 1 ? x - 1 : 0;
        const xp1 = x + 1 < dstW ? x + 1 : dstW - 1;
        const xp2 = x + 2 < dstW ? x + 2 : dstW - 1;
        blurTmp[row + x] =
          (inputArr[row + xm2]! +
            4 * inputArr[row + xm1]! +
            6 * inputArr[row + x]! +
            4 * inputArr[row + xp1]! +
            inputArr[row + xp2]!) /
          16;
      }
    }
    for (let y = 0; y < dstH; y += 1) {
      const ym2 = (y >= 2 ? y - 2 : 0) * dstW;
      const ym1 = (y >= 1 ? y - 1 : 0) * dstW;
      const y0 = y * dstW;
      const yp1 = (y + 1 < dstH ? y + 1 : dstH - 1) * dstW;
      const yp2 = (y + 2 < dstH ? y + 2 : dstH - 1) * dstW;
      for (let x = 0; x < dstW; x += 1) {
        blurOut[y0 + x] =
          (blurTmp[ym2 + x]! +
            4 * blurTmp[ym1 + x]! +
            6 * blurTmp[y0 + x]! +
            4 * blurTmp[yp1 + x]! +
            blurTmp[yp2 + x]!) /
          16;
      }
    }
  };

  gaussianPass(luma);
  gaussianPass(blurOut);

  // Apply luminance detail boost gated by local contrast so flat skin/sky stays clean
  for (let y = 1; y < dstH - 1; y += 1) {
    const row = y * dstW;
    for (let x = 1; x < dstW - 1; x += 1) {
      const idx = row + x;
      const center = luma[idx]!;
      const up = luma[idx - dstW]!;
      const down = luma[idx + dstW]!;
      const left = luma[idx - 1]!;
      const right = luma[idx + 1]!;

      const localMin = Math.min(center, up, down, left, right);
      const localMax = Math.max(center, up, down, left, right);
      const contrast = localMax - localMin;

      // Noise coring: skip micro-variations (< 3 luma units), ramp cleanly on real edges
      if (contrast < 3) continue;
      const edgeWeight = Math.min(1, (contrast - 3) / 22);

      const fineDelta = center - 0.25 * (up + down + left + right);
      const medDelta = center - blurOut[idx]!;
      const rawBoost = (medDelta * 0.85 + fineDelta * 0.55) * strength * edgeWeight;

      // Clamp boost to prevent harsh bright/dark halos
      const maxHalo = Math.max(12, contrast * 0.65);
      const delta = Math.max(-maxHalo, Math.min(maxHalo, rawBoost));

      const p = idx * 4;
      upscaled[p] = Math.round(Math.max(0, Math.min(255, upscaled[p]! + delta)));
      upscaled[p + 1] = Math.round(Math.max(0, Math.min(255, upscaled[p + 1]! + delta)));
      upscaled[p + 2] = Math.round(Math.max(0, Math.min(255, upscaled[p + 2]! + delta)));
    }
  }

  return upscaled;
}

function colorDistSq(
  r1: number,
  g1: number,
  b1: number,
  r2: number,
  g2: number,
  b2: number,
): number {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return dr * dr + dg * dg + db * db;
}

/**
 * Removes connected outer background using border/seed BFS flood-fill plus soft
 * edge feathering so interior subject highlights stay protected.
 * If `replacementRgb` is provided (e.g. [255, 255, 255] for passport white),
 * removed pixels blend onto that solid color; otherwise alpha is set transparent.
 */
export function removeEdgeBackgroundRgba(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  options: {
    tolerance?: number;
    seedPoints?: Array<{ x: number; y: number }>;
    replacementRgb?: [number, number, number] | null;
  } = {},
): Uint8ClampedArray {
  const total = width * height;
  if (total === 0) return new Uint8ClampedArray(src);

  const tolerance = Math.max(5, Math.min(120, options.tolerance ?? 38));
  const tolSq = tolerance * tolerance * 3;
  const softTolSq = (tolerance * 1.35) * (tolerance * 1.35) * 3;
  const stepTolSq = Math.max(120, tolerance * tolerance * 1.1);

  // Sample average border color (or explicit user-picked seed points)
  const sampleCoords: Array<[number, number]> =
    options.seedPoints && options.seedPoints.length > 0
      ? options.seedPoints.map((p) => [
          Math.max(0, Math.min(width - 1, Math.round(p.x * (width - 1)))),
          Math.max(0, Math.min(height - 1, Math.round(p.y * (height - 1)))),
        ])
      : [
          [0, 0],
          [width - 1, 0],
          [0, height - 1],
          [width - 1, height - 1],
          [Math.floor(width / 2), 0],
          [Math.floor(width / 2), height - 1],
        ];

  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  for (const [sx, sy] of sampleCoords) {
    const i = (sy * width + sx) * 4;
    sumR += src[i]!;
    sumG += src[i + 1]!;
    sumB += src[i + 2]!;
  }
  const bgR = sumR / sampleCoords.length;
  const bgG = sumG / sampleCoords.length;
  const bgB = sumB / sampleCoords.length;

  const isBg = new Uint8Array(total);
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const trySeed = (idx: number) => {
    if (visited[idx]) return;
    visited[idx] = 1;
    const p = idx * 4;
    const dist = colorDistSq(src[p]!, src[p + 1]!, src[p + 2]!, bgR, bgG, bgB);
    if (dist <= tolSq) {
      isBg[idx] = 1;
      queue[tail++] = idx;
    }
  };

  if (options.seedPoints && options.seedPoints.length > 0) {
    for (const [sx, sy] of sampleCoords) {
      trySeed(sy * width + sx);
    }
  } else {
    for (let x = 0; x < width; x += 1) {
      trySeed(x);
      trySeed((height - 1) * width + x);
    }
    for (let y = 0; y < height; y += 1) {
      trySeed(y * width);
      trySeed(y * width + (width - 1));
    }
  }

  while (head < tail) {
    const cur = queue[head++]!;
    const cx = cur % width;
    const cy = (cur - cx) / width;
    const cp = cur * 4;
    const cr = src[cp]!;
    const cg = src[cp + 1]!;
    const cb = src[cp + 2]!;

    const pushNeighbor = (nx: number, ny: number) => {
      if (nx < 0 || nx >= width || ny < 0 || ny >= height) return;
      const nIdx = ny * width + nx;
      if (visited[nIdx]) return;
      visited[nIdx] = 1;

      const np = nIdx * 4;
      const nr = src[np]!;
      const ng = src[np + 1]!;
      const nb = src[np + 2]!;
      const dGlobal = colorDistSq(nr, ng, nb, bgR, bgG, bgB);
      const dLocal = colorDistSq(nr, ng, nb, cr, cg, cb);

      if (dGlobal <= tolSq && dLocal <= stepTolSq * 3) {
        isBg[nIdx] = 1;
        queue[tail++] = nIdx;
      }
    };

    pushNeighbor(cx - 1, cy);
    pushNeighbor(cx + 1, cy);
    pushNeighbor(cx, cy - 1);
    pushNeighbor(cx, cy + 1);
  }

  const out = new Uint8ClampedArray(src);
  const replacement = options.replacementRgb ?? null;

  for (let i = 0; i < total; i += 1) {
    const p = i * 4;
    if (isBg[i]) {
      if (replacement) {
        out[p] = replacement[0];
        out[p + 1] = replacement[1];
        out[p + 2] = replacement[2];
        out[p + 3] = 255;
      } else {
        out[p + 3] = 0;
      }
      continue;
    }

    // Soft feather edge pixels bordering removed background
    const x = i % width;
    const y = (i - x) / width;
    const touchesBg =
      (x > 0 && isBg[i - 1]) ||
      (x < width - 1 && isBg[i + 1]) ||
      (y > 0 && isBg[i - width]) ||
      (y < height - 1 && isBg[i + width]);

    if (touchesBg) {
      const dist = colorDistSq(src[p]!, src[p + 1]!, src[p + 2]!, bgR, bgG, bgB);
      if (dist < softTolSq) {
        const keepAlpha = Math.max(0.2, Math.min(1, dist / softTolSq));
        if (replacement) {
          out[p] = Math.round(src[p]! * keepAlpha + replacement[0] * (1 - keepAlpha));
          out[p + 1] = Math.round(src[p + 1]! * keepAlpha + replacement[1] * (1 - keepAlpha));
          out[p + 2] = Math.round(src[p + 2]! * keepAlpha + replacement[2] * (1 - keepAlpha));
          out[p + 3] = 255;
        } else {
          out[p + 3] = Math.round(src[p + 3]! * keepAlpha);
        }
      }
    }
  }

  return out;
}

/**
 * Permanently pixelates rectangular regions in an RGBA pixel buffer.
 */
export function applyPixelateRegionsRgba(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  regions: BlurRegionNorm[],
  blockSize = 14,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(src);
  const step = Math.max(4, Math.min(64, Math.round(blockSize)));

  for (const reg of regions) {
    const x0 = Math.max(0, Math.floor(reg.x * width));
    const y0 = Math.max(0, Math.floor(reg.y * height));
    const x1 = Math.min(width, Math.ceil((reg.x + reg.width) * width));
    const y1 = Math.min(height, Math.ceil((reg.y + reg.height) * height));

    for (let by = y0; by < y1; by += step) {
      const bh = Math.min(step, y1 - by);
      for (let bx = x0; bx < x1; bx += step) {
        const bw = Math.min(step, x1 - bx);
        let r = 0;
        let g = 0;
        let b = 0;
        let a = 0;
        let count = 0;

        for (let py = by; py < by + bh; py += 1) {
          for (let px = bx; px < bx + bw; px += 1) {
            const idx = (py * width + px) * 4;
            r += out[idx]!;
            g += out[idx + 1]!;
            b += out[idx + 2]!;
            a += out[idx + 3]!;
            count += 1;
          }
        }

        if (count === 0) continue;
        const avgR = Math.round(r / count);
        const avgG = Math.round(g / count);
        const avgB = Math.round(b / count);
        const avgA = Math.round(a / count);

        for (let py = by; py < by + bh; py += 1) {
          for (let px = bx; px < bx + bw; px += 1) {
            const idx = (py * width + px) * 4;
            out[idx] = avgR;
            out[idx + 1] = avgG;
            out[idx + 2] = avgB;
            out[idx + 3] = avgA;
          }
        }
      }
    }
  }

  return out;
}
