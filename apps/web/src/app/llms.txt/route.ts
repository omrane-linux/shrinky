import {
  SERVER_DELETION_PROMISE,
  formatMB,
  getAllIntentPages,
  getAllSeoSizePages,
  getAllTools,
  getMaxPerFileMB,
} from '@shrinkto/tools';
import { LAST_UPDATED_ISO, absoluteUrl } from '@/lib/seo';

export const dynamic = 'force-static';

export function GET() {
  const tools = getAllTools();
  const liveTools = tools.filter((t) => t.status === 'live');
  const pdfTools = tools.filter((t) => t.section === 'pdf');
  const imageTools = tools.filter((t) => t.section === 'image');
  const comingSoonTools = tools.filter((t) => t.status !== 'live');
  const intents = getAllIntentPages();
  const sizePages = getAllSeoSizePages().filter((s) => s.tool.status === 'live');
  const maxFreeFile = formatMB(getMaxPerFileMB('free'));

  const lines: string[] = [
    '# ShrinkTo',
    '',
    '> Free, browser-first PDF, image, and Word (.docx) utility platform at https://shrinkto.loopwave.me with exact-KB compression, visual pixel crop/resize/rotate, Lanczos-3 upscaling, OCR, and zero-upload privacy.',
    '',
    `Last updated: ${LAST_UPDATED_ISO}`,
    `Canonical URL: ${absoluteUrl('/')}`,
    `Sitemap: ${absoluteUrl('/sitemap.xml')}`,
    `Full LLM Reference: ${absoluteUrl('/llms-full.txt')}`,
    '',
    '## Key Technical Facts',
    `- All ${liveTools.length} live tools run 100% locally inside the user's browser (HTML5 Canvas, pdf-lib, pdfjs-dist, JSZip, Tesseract.js) so files never leave the device.`,
    '- Exact-KB image compression uses binary search across quality 95 to 10 (converging in <= 8 passes), followed by 10% dimension scaling down to a 200 px longest-side floor, and switches PNG inputs to WebP under format=auto when lossless PNG inflates file size.',
    '- Free for everyone in Phase 1 with zero sign-up or login required, supporting up to ' +
      `${maxFreeFile} per file (tool-group dependent).`,
    `- Future Phase 2 server worker tools follow this deletion rule: ${SERVER_DELETION_PROMISE} Never log file contents.`,
    '',
    '## Core Pages',
    `- [Homepage](${absoluteUrl('/')}): Universal dropzone with automatic file-type detection and full tool catalog.`,
    `- [All PDF Tools](${absoluteUrl('/pdf-tools')}): ${pdfTools.length} PDF tools including Merge, Split, Compress, Rotate, Organize, Crop, Repair, Scan to PDF, and OCR.`,
    `- [All Image Tools](${absoluteUrl('/image-tools')}): ${imageTools.length} image tools including Exact-KB Compress, Pixel/Percent Resize, Visual Crop, Live-Preview Rotate, Convert, Image to PDF, Watermark, Background Removal, Lanczos-3 Upscale, and Blur/Redact.`,
    `- [Guides & Notes](${absoluteUrl('/blog')}): Plain-English guides on exam photo limits, local browser privacy, and MCP setup.`,
    `- [MCP & API Guide](${absoluteUrl('/mcp')}): Streamable HTTP Model Context Protocol integration guide for Claude and Cursor.`,
    `- [Privacy Policy](${absoluteUrl('/privacy')}): Zero-upload browser execution and 10-minute max server deletion policy.`,
    `- [Terms & Conditions](${absoluteUrl('/terms')}): Acceptable use and fair-use limits.`,
    '',
    '## Live Browser Tools',
    ...liveTools.map(
      (t) => `- [${t.name}](${absoluteUrl(`/${t.id}`)}): ${t.benefit} Accepts ${t.acceptLabel}.`,
    ),
    '',
    '## Exam & Government Form Guides',
    ...intents.map(
      (p) =>
        `- [${p.h1}](${absoluteUrl(`/for/${p.slug}`)}): Target <= ${p.defaultTargetKB} KB. ${p.description}`,
    ),
    '',
    '## Exact KB Target Pages',
    ...sizePages.map(
      (s) =>
        `- [${s.tool.name} under ${s.targetKB >= 1024 ? `${s.targetKB / 1024} MB` : `${s.targetKB} KB`}](${absoluteUrl(`/${s.slug}`)})`,
    ),
    '',
    '## Coming Soon (Phase 2)',
    ...comingSoonTools.map(
      (t) => `- ${t.name} (${t.id}): ${t.benefit}`,
    ),
  ];

  return new Response(lines.join('\n'), {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=3600, s-maxage=3600',
    },
  });
}
