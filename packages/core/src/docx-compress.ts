import JSZip from 'jszip';
import type { CoreHandlerResult } from '@shrinkto/types';
import { bytesToKB } from './target-search';

export interface DocxCompressOptions {
  targetKB?: number;
  quality?: number;
  maxDimension?: number;
}

export interface DocxCompressResult extends CoreHandlerResult {
  imagesFound: number;
  imagesOptimized: number;
}

export type DocxImageOptimizerFn = (params: {
  bytes: Uint8Array;
  mimeType: string;
  path: string;
}) => Promise<Uint8Array | null>;

const DOCX_MIME =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

function mimeForMediaPath(path: string): string | null {
  const lower = path.toLowerCase();
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.bmp')) return 'image/bmp';
  if (lower.endsWith('.gif')) return 'image/gif';
  return null;
}

/**
 * Compresses a .docx OOXML archive by re-encoding embedded `word/media/*` images
 * via the supplied optimizer callback and re-packing XML entries with DEFLATE level 9.
 * Never alters XML text or breaks `.rels` filenames.
 */
export async function compressDocxPackage(
  bytes: Uint8Array,
  optimizeImage: DocxImageOptimizerFn,
  options: DocxCompressOptions = {},
): Promise<DocxCompressResult> {
  if (bytes.byteLength === 0) {
    throw new Error('The selected DOCX file is empty.');
  }

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch {
    throw new Error('Could not read file. Make sure it is a valid .docx document.');
  }

  const hasWordDoc = Boolean(zip.file('word/document.xml'));
  const hasContentTypes = Boolean(zip.file('[Content_Types].xml'));
  if (!hasWordDoc && !hasContentTypes) {
    throw new Error('Archive does not look like a valid Word (.docx) document.');
  }

  const mediaEntries = Object.values(zip.files).filter(
    (entry) => !entry.dir && entry.name.startsWith('word/media/') && mimeForMediaPath(entry.name) !== null,
  );

  let imagesOptimized = 0;
  let mediaBytesSaved = 0;

  for (const entry of mediaEntries) {
    const mimeType = mimeForMediaPath(entry.name);
    if (!mimeType) continue;

    const orig = await entry.async('uint8array');
    const optimized = await optimizeImage({
      bytes: orig,
      mimeType,
      path: entry.name,
    });

    if (optimized && optimized.byteLength > 0 && optimized.byteLength < orig.byteLength) {
      mediaBytesSaved += orig.byteLength - optimized.byteLength;
      imagesOptimized += 1;
      zip.file(entry.name, optimized, { binary: true });
    }
  }

  const packed = await zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 9 },
  });

  // Never output a DOCX larger than the original if targetKB isn't forcing a trade-off
  const finalBuffer = packed.byteLength <= bytes.byteLength ? packed : bytes;

  const originalKB = bytesToKB(bytes.byteLength);
  const finalKB = bytesToKB(finalBuffer.byteLength);
  const targetMet = options.targetKB
    ? finalKB <= options.targetKB
    : finalBuffer.byteLength <= bytes.byteLength;

  const notes: string[] = [];
  if (mediaEntries.length === 0) {
    notes.push('No embedded images found inside word/media; re-compressed XML cleanly.');
  } else if (imagesOptimized > 0) {
    notes.push(
      `Optimized ${imagesOptimized} of ${mediaEntries.length} embedded images (saved ${bytesToKB(mediaBytesSaved)} KB media data).`,
    );
  } else {
    notes.push(
      `Inspected ${mediaEntries.length} embedded image(s); kept originals where already optimal.`,
    );
  }

  return {
    buffer: finalBuffer,
    originalKB,
    finalKB,
    targetMet,
    notes,
    mimeType: DOCX_MIME,
    imagesFound: mediaEntries.length,
    imagesOptimized,
  };
}
