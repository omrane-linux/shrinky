import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import {
  cropPdfPages,
  extractPdfPages,
  organizePdfPages,
  parsePageRanges,
  rotatePdfPages,
  splitPdfIntoSinglePages,
} from './pdf-organize';
import { getPdfPageCount } from './merge-pdf';

async function makeSamplePdf(pageCount: number): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pageCount; i += 1) {
    doc.addPage([400, 600]);
  }
  return doc.save();
}

describe('parsePageRanges', () => {
  it('parses comma-separated ranges and single pages into 0-based indices', () => {
    expect(parsePageRanges('1-3, 5', 6)).toEqual([0, 1, 2, 4]);
    expect(parsePageRanges('all', 3)).toEqual([0, 1, 2]);
  });

  it('throws on out-of-range or invalid tokens', () => {
    expect(() => parsePageRanges('9', 4)).toThrow();
    expect(() => parsePageRanges('4-2', 5)).toThrow();
    expect(() => parsePageRanges('abc', 5)).toThrow();
  });
});

describe('splitPdfIntoSinglePages & extractPdfPages', () => {
  it('splits a 3-page PDF into 3 single-page PDFs', async () => {
    const src = await makeSamplePdf(3);
    const res = await splitPdfIntoSinglePages(src);
    expect(res.totalPages).toBe(3);
    expect(res.files).toHaveLength(3);
    for (const file of res.files) {
      expect(await getPdfPageCount(file.buffer)).toBe(1);
    }
  });

  it('extracts selected pages into a single PDF', async () => {
    const src = await makeSamplePdf(5);
    const res = await extractPdfPages(src, [1, 3]);
    expect(await getPdfPageCount(res.buffer)).toBe(2);
  });
});

describe('organizePdfPages', () => {
  it('reorders and deletes pages cleanly', async () => {
    const doc = await PDFDocument.create();
    doc.addPage([200, 200]);
    doc.addPage([300, 300]);
    doc.addPage([400, 400]);
    const src = await doc.save();

    const res = await organizePdfPages(src, [2, 0]);
    const loaded = await PDFDocument.load(res.buffer);
    expect(loaded.getPageCount()).toBe(2);
    expect(loaded.getPage(0).getWidth()).toBe(400);
    expect(loaded.getPage(1).getWidth()).toBe(200);
  });
});

describe('rotatePdfPages', () => {
  it('applies per-page rotation angles permanently', async () => {
    const src = await makeSamplePdf(2);
    const res = await rotatePdfPages(src, { pageRotations: { 0: 90, 1: 180 } });
    const loaded = await PDFDocument.load(res.buffer);
    expect(loaded.getPage(0).getRotation().angle).toBe(90);
    expect(loaded.getPage(1).getRotation().angle).toBe(180);
  });
});

describe('cropPdfPages', () => {
  it('reduces crop box width and height according to margin percentages', async () => {
    const src = await makeSamplePdf(2);
    const res = await cropPdfPages(src, {
      margins: { top: 10, right: 10, bottom: 10, left: 10 },
    });
    const loaded = await PDFDocument.load(res.buffer);
    const box = loaded.getPage(0).getCropBox();
    expect(Math.round(box.width)).toBe(320); // 400 * 0.8
    expect(Math.round(box.height)).toBe(480); // 600 * 0.8
  });

  it('throws when margins exceed 90% combined', async () => {
    const src = await makeSamplePdf(1);
    await expect(
      cropPdfPages(src, { margins: { top: 45, right: 45, bottom: 45, left: 45 } }),
    ).rejects.toThrow();
  });

  it('supports asymmetric drag-selected regions over 45% on a single edge', async () => {
    const src = await makeSamplePdf(1);
    const res = await cropPdfPages(src, {
      margins: { top: 10, right: 60, bottom: 20, left: 10 },
    });
    const loaded = await PDFDocument.load(res.buffer);
    const box = loaded.getPage(0).getCropBox();
    expect(Math.round(box.width)).toBe(120); // 400 * (1 - 0.7)
    expect(Math.round(box.height)).toBe(420); // 600 * (1 - 0.3)
  });
});
