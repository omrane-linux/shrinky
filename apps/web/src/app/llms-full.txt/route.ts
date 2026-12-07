import {
  formatMB,
  getAllIntentPages,
  getAllTools,
  getToolLimit,
} from '@shrinkto/tools';
import { LAST_UPDATED_ISO, absoluteUrl } from '@/lib/seo';

export const dynamic = 'force-static';

export function GET() {
  const tools = getAllTools();
  const liveTools = tools.filter((t) => t.status === 'live');
  const intents = getAllIntentPages();

  const lines: string[] = [
    '# ShrinkTo — Full Technical & Tool Reference',
    '',
    `Canonical URL: ${absoluteUrl('/')}`,
    `Last updated: ${LAST_UPDATED_ISO}`,
    '',
    '## Live Tools (Browser-Local, Free, No Login)',
    '',
  ];

  for (const tool of liveTools) {
    const lim = getToolLimit(tool.id, 'free');
    lines.push(`### ${tool.name} (${absoluteUrl(`/${tool.id}`)})`);
    lines.push(`- Benefit: ${tool.benefit}`);
    lines.push(`- Accepts: ${tool.acceptLabel}`);
    lines.push(
      `- Free limits: ${formatMB(lim.perFileMB)} per file, ${lim.maxFiles} files max, ${formatMB(lim.perJobTotalMB)} per job`,
    );
    if (tool.presets.length > 0) {
      lines.push(`- Presets: ${tool.presets.map((p) => p.label).join(' | ')}`);
    }
    for (const faq of tool.seo.faq) {
      lines.push(`- Q: ${faq.q} A: ${faq.a}`);
    }
    lines.push('');
  }

  lines.push('## Exam & Form Guides');
  lines.push('');
  for (const intent of intents) {
    lines.push(`### ${intent.h1} (${absoluteUrl(`/for/${intent.slug}`)})`);
    lines.push(`- Description: ${intent.description}`);
    lines.push(`- Default target: <= ${intent.defaultTargetKB} KB`);
    for (const req of intent.requirements) {
      lines.push(`- ${req.label}: ${req.value}`);
    }
    lines.push('');
  }

  return new Response(lines.join('\n'), {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=3600, s-maxage=3600',
    },
  });
}
