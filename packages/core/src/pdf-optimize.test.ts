import JSZip from 'jszip';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { compressDocxPackage } from './docx-compress';
import {
  buildCompressedPdfFromPageImages,
  embedOcrWordsIntoPdf,
  optimizePdfStructure,
  repairPdfDocument,
} from './pdf-optimize';

async function makeTextPdf(pagesCount = 2): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < pagesCount; i += 1) {
    const page = doc.addPage([400, 600]);
    page.drawText(`Page ${i + 1} hello ShrinkTo`, { x: 40, y: 500, size: 18, font });
  }
  return doc.save({ useObjectStreams: false });
}

describe('optimizePdfStructure & buildCompressedPdfFromPageImages', () => {
  it('re-serializes a PDF cleanly with object streams', async () => {
    const src = await makeTextPdf(2);
    const res = await optimizePdfStructure(src);
    expect(res.mimeType).toBe('application/pdf');
    expect(res.finalKB).toBeGreaterThan(0);
    const loaded = await PDFDocument.load(res.buffer);
    expect(loaded.getPageCount()).toBe(2);
  });

  it('packs page JPEGs into a compressed PDF preserving exact dimensions', async () => {
    // 1x1 valid JPEG bytes
    const tinyJpg = Uint8Array.from(
      Buffer.from(
        '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=',
        'base64',
      ),
    );
    const res = await buildCompressedPdfFromPageImages(
      [
        { jpegBytes: tinyJpg, widthPt: 500, heightPt: 700 },
        { jpegBytes: tinyJpg, widthPt: 800, heightPt: 400 },
      ],
      120_000,
      { targetKB: 100 },
    );
    expect(res.targetMet).toBe(true);
    const loaded = await PDFDocument.load(res.buffer);
    expect(loaded.getPageCount()).toBe(2);
    expect(Math.round(loaded.getPage(1).getWidth())).toBe(800);
    expect(Math.round(loaded.getPage(1).getHeight())).toBe(400);
  });
});

describe('repairPdfDocument', () => {
  it('strips leading corrupt junk bytes before %PDF- and rebuilds clean xref table', async () => {
    const valid = await makeTextPdf(2);
    const junk = new Uint8Array([0x00, 0x11, 0x22, 0xff, 0xaa, 0xbb]);
    const damaged = new Uint8Array(junk.length + valid.length);
    damaged.set(junk, 0);
    damaged.set(valid, junk.length);

    const res = await repairPdfDocument(damaged);
    expect(res.trimmedHeaderBytes).toBe(junk.length);
    expect(res.recoveredPages).toBe(2);
    expect(res.skippedPages).toBe(0);

    const reloaded = await PDFDocument.load(res.buffer);
    expect(reloaded.getPageCount()).toBe(2);
  });

  it('throws a clean error for non-PDF files', async () => {
    const garbage = new TextEncoder().encode('not a pdf document at all');
    await expect(repairPdfDocument(garbage)).rejects.toThrow(/%PDF header/i);
  });
});

describe('embedOcrWordsIntoPdf', () => {
  it('overlays invisible OCR words cleanly and ignores non-WinAnsi symbols without crashing', async () => {
    const src = await makeTextPdf(1);
    const res = await embedOcrWordsIntoPdf(src, [
      {
        pageIndex: 0,
        imageWidth: 800,
        imageHeight: 1200,
        words: [
          { text: 'Invoice', x0: 100, y0: 100, x1: 260, y1: 140 },
          { text: '₹1,250', x0: 300, y0: 100, x1: 420, y1: 140 },
          { text: '漢字', x0: 100, y0: 200, x1: 180, y1: 240 },
        ],
      },
    ]);
    expect(res.mimeType).toBe('application/pdf');
    expect(res.notes[0]).toContain('Embedded 2 searchable words');
    const reloaded = await PDFDocument.load(res.buffer);
    expect(reloaded.getPageCount()).toBe(1);
  });
});

describe('compressDocxPackage', () => {
  it('optimizes embedded word/media/* images while keeping DOCX XML valid', async () => {
    const zip = new JSZip();
    zip.file(
      '[Content_Types].xml',
      '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"></Types>',
    );
    zip.file('word/document.xml', '<w:document><w:body><w:p/></w:body></w:document>');
    zip.file('word/media/image1.jpg', new Uint8Array(8000).fill(65), { binary: true });

    const originalDocx = await zip.generateAsync({ type: 'uint8array', compression: 'STORE' });

    const res = await compressDocxPackage(originalDocx, async ({ bytes }) => {
      // Simulate 75% image byte reduction
      return bytes.slice(0, 2000);
    });

    expect(res.imagesFound).toBe(1);
    expect(res.imagesOptimized).toBe(1);
    expect(res.finalKB).toBeLessThan(res.originalKB);

    const outZip = await JSZip.loadAsync(res.buffer);
    expect(await outZip.file('word/document.xml')?.async('string')).toContain('<w:document>');
    const outMedia = await outZip.file('word/media/image1.jpg')?.async('uint8array');
    expect(outMedia?.byteLength).toBe(2000);
  });

  it('throws on invalid non-DOCX binary buffers', async () => {
    await expect(
      compressDocxPackage(new TextEncoder().encode('hello world'), async () => null),
    ).rejects.toThrow(/valid .docx/i);
  });
});
