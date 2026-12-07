import type { FileKind, IntentPageDef, SeoSizePageParams, ToolDef, ToolSection } from '@shrinkto/types';
import { INTENT_PAGES } from './intents';
import {
  GB,
  LIMITS,
  MB,
  MOBILE_WASM_MEMORY_WARN_MB,
  PLAN_CATALOG,
  R2_CONFIG,
  RATE_LIMITS,
  SERVER_DELETION_PROMISE,
  SERVER_DELETION_SHORT,
  TOOL_LIMIT_GROUPS,
  buildPlanLimitsForApi,
  formatLimitSummary,
  formatMB,
  getMaxPerFileMB,
  getToolLimit,
  makeApiError,
  validateFilesAgainstLimits,
} from './limits';
import { TOOL_REGISTRY } from './registry';

/**
 * Compatibility exports derived strictly from the single LIMITS config.
 */
export const MAX_FREE_FILE_BYTES = getToolLimit('compress-image', 'free').perFileMB * MB;
export const MAX_FREE_QUEUE_FILES = getToolLimit('compress-image', 'free').maxFiles;

export {
  GB,
  INTENT_PAGES,
  LIMITS,
  MB,
  MOBILE_WASM_MEMORY_WARN_MB,
  PLAN_CATALOG,
  R2_CONFIG,
  RATE_LIMITS,
  SERVER_DELETION_PROMISE,
  SERVER_DELETION_SHORT,
  TOOL_LIMIT_GROUPS,
  TOOL_REGISTRY,
  buildPlanLimitsForApi,
  formatLimitSummary,
  formatMB,
  getMaxPerFileMB,
  getToolLimit,
  makeApiError,
  validateFilesAgainstLimits,
};

export function getAllTools(): ToolDef[] {
  return TOOL_REGISTRY;
}

export function getLiveTools(): ToolDef[] {
  return TOOL_REGISTRY.filter((t) => t.status === 'live');
}

export function getToolById(id: string): ToolDef | undefined {
  return TOOL_REGISTRY.find((t) => t.id === id);
}

export function getToolsForFileKind(kind: FileKind): ToolDef[] {
  if (kind === 'unknown') return [];
  return TOOL_REGISTRY.filter((t) => t.fileKinds.includes(kind));
}

export function getToolsBySection(section: ToolSection): ToolDef[] {
  return TOOL_REGISTRY.filter((t) => t.section === section);
}

export type ToolSummary = Omit<ToolDef, 'options'>;

export function getToolSummariesBySection(section: ToolSection): ToolSummary[] {
  return getToolsBySection(section).map((tool) => {
    const { options: _options, ...summary } = tool;
    void _options;
    return summary;
  });
}

export function detectFileKind(file: { type?: string; name?: string }): FileKind {
  const mime = (file.type || '').toLowerCase();
  const name = (file.name || '').toLowerCase();

  if (
    mime === 'image/jpeg' ||
    mime === 'image/jpg' ||
    mime === 'image/png' ||
    mime === 'image/webp' ||
    /\.(jpe?g|png|webp)$/i.test(name)
  ) {
    return 'image';
  }

  if (mime === 'application/pdf' || name.endsWith('.pdf')) {
    return 'pdf';
  }

  if (
    mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    name.endsWith('.docx')
  ) {
    return 'docx';
  }

  return 'unknown';
}

/**
 * Generates all SEO size pages (e.g. `compress-image-to-50kb`, `compress-pdf-to-200kb`)
 * directly from the registry so web routes and sitemap stay in sync.
 */
export function getAllSeoSizePages(): SeoSizePageParams[] {
  const pages: SeoSizePageParams[] = [];

  for (const tool of TOOL_REGISTRY) {
    const sizes = tool.seo.sizes ?? [];
    for (const pattern of tool.seo.slugPatterns) {
      if (!pattern.includes('{size}')) continue;
      for (const size of sizes) {
        const slug = pattern.replace('{size}', String(size));
        pages.push({ slug, tool, targetKB: size });
      }
    }
  }

  return pages;
}

export function getSeoSizePageBySlug(slug: string): SeoSizePageParams | undefined {
  return getAllSeoSizePages().find((p) => p.slug === slug);
}

export function getAllIntentPages(): IntentPageDef[] {
  return INTENT_PAGES;
}

export function getIntentPageBySlug(slug: string): IntentPageDef | undefined {
  return INTENT_PAGES.find((p) => p.slug === slug);
}
