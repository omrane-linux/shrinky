import { describe, expect, it } from 'vitest';
import {
  detectFileKind,
  getAllIntentPages,
  getAllSeoSizePages,
  getAllTools,
  getSeoSizePageBySlug,
  getToolById,
  getToolsBySection,
  getToolsForFileKind,
} from './index';

describe('@shrinkto/tools registry', () => {
  it('has unique tool IDs', () => {
    const tools = getAllTools();
    const ids = tools.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('generates at least 20 SEO size pages from the registry', () => {
    const pages = getAllSeoSizePages();
    expect(pages.length).toBeGreaterThanOrEqual(20);
    const fiftyKb = getSeoSizePageBySlug('compress-image-to-50kb');
    expect(fiftyKb).toBeDefined();
    expect(fiftyKb?.targetKB).toBe(50);
    expect(fiftyKb?.tool.id).toBe('compress-image');
  });

  it('detects file kinds from mime or extension', () => {
    expect(detectFileKind({ type: 'image/jpeg', name: 'photo.jpg' })).toBe('image');
    expect(detectFileKind({ type: '', name: 'scan.WEBP' })).toBe('image');
    expect(detectFileKind({ type: 'application/pdf', name: 'form.pdf' })).toBe('pdf');
    expect(detectFileKind({ type: '', name: 'resume.docx' })).toBe('docx');
    expect(detectFileKind({ type: 'application/zip', name: 'archive.zip' })).toBe('unknown');
  });

  it('returns smart actions for each file kind', () => {
    expect(getToolsForFileKind('image').map((t) => t.id)).toContain('compress-image');
    expect(getToolsForFileKind('pdf').map((t) => t.id)).toContain('compress-pdf');
    expect(getToolsForFileKind('docx').map((t) => t.id)).toContain('compress-docx');
    expect(getToolsForFileKind('unknown')).toEqual([]);
  });

  it('separates PDF and Image services into distinct sections', () => {
    const pdfTools = getToolsBySection('pdf');
    const imageTools = getToolsBySection('image');
    expect(pdfTools.length).toBeGreaterThanOrEqual(20);
    expect(imageTools.length).toBeGreaterThanOrEqual(8);
    expect(pdfTools.map((t) => t.id)).toContain('merge-pdf');
    expect(imageTools.map((t) => t.id)).toContain('compress-image');
  });

  it('has valid tool references on all intent pages', () => {
    for (const intent of getAllIntentPages()) {
      expect(getToolById(intent.toolId)).toBeDefined();
    }
  });
});
