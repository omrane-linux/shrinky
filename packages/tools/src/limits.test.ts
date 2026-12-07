import { describe, expect, it } from 'vitest';
import {
  LIMITS,
  MB,
  RATE_LIMITS,
  getToolLimit,
  validateFilesAgainstLimits,
} from './index';

describe('@shrinkto/tools limits config (04-LIMITS-AND-QUOTAS.md)', () => {
  it('enforces per-file limit boundaries (just under, exact, just over)', () => {
    const limit = getToolLimit('compress-pdf', 'free'); // 120 MB
    const maxBytes = limit.perFileMB * MB;

    expect(
      validateFilesAgainstLimits('compress-pdf', [{ name: 'a.pdf', size: maxBytes - 1 }], 'free').ok,
    ).toBe(true);
    expect(
      validateFilesAgainstLimits('compress-pdf', [{ name: 'a.pdf', size: maxBytes }], 'free').ok,
    ).toBe(true);

    const over = validateFilesAgainstLimits(
      'compress-pdf',
      [{ name: 'a.pdf', size: maxBytes + 1 }],
      'free',
    );
    expect(over.ok).toBe(false);
    expect(over.code).toBe('FILE_TOO_LARGE');
  });

  it('enforces heavy tool 60 MB limit and per-job total 300 MB limit', () => {
    const limit = getToolLimit('ocr-pdf', 'free'); // 60 MB / 300 MB / 20 files
    expect(limit.perFileMB).toBe(60);
    expect(limit.perJobTotalMB).toBe(300);
    expect(limit.maxFiles).toBe(20);

    // 5 files x 60 MB = 300 MB (exact total)
    const exactTotal = Array.from({ length: 5 }, (_, i) => ({
      name: `doc-${i}.pdf`,
      size: 60 * MB,
    }));
    expect(validateFilesAgainstLimits('ocr-pdf', exactTotal, 'free').ok).toBe(true);

    // 6 files x 55 MB = 330 MB (over 300 MB total, each file under 60 MB)
    const overTotal = Array.from({ length: 6 }, (_, i) => ({
      name: `doc-${i}.pdf`,
      size: 55 * MB,
    }));
    const res = validateFilesAgainstLimits('ocr-pdf', overTotal, 'free');
    expect(res.ok).toBe(false);
    expect(res.code).toBe('JOB_TOTAL_TOO_LARGE');
  });

  it('enforces maxFiles boundary (just under, exact, just over)', () => {
    const limit = getToolLimit('split-pdf', 'free'); // 50 files
    const makeFiles = (n: number) =>
      Array.from({ length: n }, (_, i) => ({ name: `f-${i}.pdf`, size: 1024 }));

    expect(validateFilesAgainstLimits('split-pdf', makeFiles(limit.maxFiles - 1), 'free').ok).toBe(
      true,
    );
    expect(validateFilesAgainstLimits('split-pdf', makeFiles(limit.maxFiles), 'free').ok).toBe(
      true,
    );
    const over = validateFilesAgainstLimits('split-pdf', makeFiles(limit.maxFiles + 1), 'free');
    expect(over.ok).toBe(false);
    expect(over.code).toBe('TOO_MANY_FILES');
  });

  it('exposes pro and developer plan limits and rate limits from the single config', () => {
    expect(LIMITS['compress-pdf']?.pro.perFileMB).toBe(500);
    expect(LIMITS['merge-pdf']?.free.maxFiles).toBe(200);
    expect(RATE_LIMITS.free.jobsPerDay).toBe(500);
    expect(RATE_LIMITS.pro.jobsPerDay).toBe(10000);
    expect(RATE_LIMITS.developer.jobsPerDay).toBe(50000);
  });
});
