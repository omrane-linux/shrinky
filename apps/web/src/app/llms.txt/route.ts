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
  const intents = getAllIntentPages();
  const sizePages = getAllSeoSizePages();
  const maxFreeFile = formatMB(getMaxPerFileMB('free'));

  const lines: string[] = [
    '# ShrinkTo',
    '',
    '> Free, browser-first PDF and image compression, merging, resizing, and format conversion tools with exact KB target compression, REST API, and MCP server.',
    '',
    `Last updated: ${LAST_UPDATED_ISO}`,
    `Canonical URL: ${absoluteUrl('/')}`,
    '',
    '## Key Technical Facts',
    '- Image tools (Compress Image, Resize Image, Crop Image, Rotate & Flip Image, Convert Image, Image to PDF) and Merge PDF execute 100% locally in the user browser without uploading files to a server.',
    '- Exact-KB image compression uses binary search across quality 95 to 10 (converging in <= 8 passes), followed by 10% dimension scaling down to a 200 px longest-side floor if needed.',
    `- Free web tools require no account or sign-up and support files up to ${maxFreeFile} per file (tool-group dependent).`,
    `- Server-processed document tools follow this rule: ${SERVER_DELETION_PROMISE} Never log file contents.`,
    '',
    '## Core Directories',
    `- [Homepage](${absoluteUrl('/')}): Universal dropzone with smart file-type detection and full PDF + Image service catalog.`,
    `- [All PDF Tools](${absoluteUrl('/pdf-tools')}): ${pdfTools.length} PDF tools including Merge, Split, Compress, Convert, Edit, Sign, and Security.`,
    `- [All Image Tools](${absoluteUrl('/image-tools')}): ${imageTools.length} image tools including Exact-KB Compress, Resize, Crop, Rotate, Convert, and Image to PDF.`,
    `- [MCP & API Guide](${absoluteUrl('/mcp')}): Streamable HTTP Model Context Protocol integration guide for Claude and Cursor.`,
    `- [Availability](${absoluteUrl('/pricing')}): 100% free for everyone in Phase 1 with no login required; accounts and Pro plans coming in Phase 2.`,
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
    '## Additional PDF Tools',
    ...pdfTools
      .filter((t) => t.status !== 'live')
      .map((t) => `- [${t.name}](${absoluteUrl(`/${t.id}`)}): ${t.benefit}`),
  ];

  return new Response(lines.join('\n'), {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=3600, s-maxage=3600',
    },
  });
}
