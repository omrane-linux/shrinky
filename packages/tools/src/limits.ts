import type {
  ApiErrorCode,
  ApiErrorShape,
  Limit,
  Plan,
  PlanDefinition,
  R2StorageConfig,
  RateLimitConfig,
} from '@shrinkto/types';

export const MB = 1024 * 1024;
export const GB = 1024 * 1024 * 1024;

export interface ToolLimitGroup {
  id: string;
  label: string;
  toolIds: string[];
  limits: Record<Plan, Limit>;
}

/**
 * Single source of truth for per-tool file limits across web, API, worker, and MCP.
 * Changing a number here updates client validation, server validation, and the /pricing table.
 */
export const TOOL_LIMIT_GROUPS: ToolLimitGroup[] = [
  {
    id: 'compress',
    label: 'Compress image / PDF / DOCX & image edits',
    toolIds: [
      'compress-image',
      'compress-pdf',
      'compress-docx',
      'resize-image',
      'crop-image',
      'rotate-image',
      'convert-image',
      'watermark-image',
      'remove-background',
      'upscale-image',
      'blur-face-image',
    ],
    limits: {
      free: { perFileMB: 120, perJobTotalMB: 1000, maxFiles: 100 },
      pro: { perFileMB: 500, perJobTotalMB: 5000, maxFiles: 500 },
      developer: { perFileMB: 500, perJobTotalMB: 5000, maxFiles: 500 },
    },
  },
  {
    id: 'merge-pack',
    label: 'Merge PDF, Image to PDF, Scan to PDF',
    toolIds: ['merge-pdf', 'image-to-pdf', 'scan-to-pdf'],
    limits: {
      free: { perFileMB: 120, perJobTotalMB: 1000, maxFiles: 200 },
      pro: { perFileMB: 500, perJobTotalMB: 5000, maxFiles: 1000 },
      developer: { perFileMB: 500, perJobTotalMB: 5000, maxFiles: 1000 },
    },
  },
  {
    id: 'pdf-edit-security',
    label: 'Split, rotate, crop, watermark, page numbers, protect, unlock',
    toolIds: [
      'split-pdf',
      'rotate-pdf',
      'crop-pdf',
      'watermark-pdf',
      'page-numbers-pdf',
      'protect-pdf',
      'unlock-pdf',
      'organize-pdf',
      'edit-pdf',
      'sign-pdf',
      'redact-pdf',
      'compare-pdf',
    ],
    limits: {
      free: { perFileMB: 120, perJobTotalMB: 1000, maxFiles: 50 },
      pro: { perFileMB: 500, perJobTotalMB: 5000, maxFiles: 500 },
      developer: { perFileMB: 500, perJobTotalMB: 5000, maxFiles: 500 },
    },
  },
  {
    id: 'pdf-render',
    label: 'PDF to JPG, PDF/A, repair, markdown',
    toolIds: ['pdf-to-jpg', 'pdf-to-pdfa', 'repair-pdf', 'pdf-to-markdown'],
    limits: {
      free: { perFileMB: 120, perJobTotalMB: 1000, maxFiles: 50 },
      pro: { perFileMB: 500, perJobTotalMB: 5000, maxFiles: 500 },
      developer: { perFileMB: 500, perJobTotalMB: 5000, maxFiles: 500 },
    },
  },
  {
    id: 'heavy-office-ocr',
    label: 'Office to PDF, PDF to Office, OCR (heavy)',
    toolIds: [
      'pdf-to-word',
      'pdf-to-powerpoint',
      'pdf-to-excel',
      'docx-to-pdf',
      'pptx-to-pdf',
      'xlsx-to-pdf',
      'html-to-pdf',
      'ocr-pdf',
    ],
    limits: {
      free: { perFileMB: 60, perJobTotalMB: 300, maxFiles: 20 },
      pro: { perFileMB: 250, perJobTotalMB: 1500, maxFiles: 100 },
      developer: { perFileMB: 250, perJobTotalMB: 1500, maxFiles: 100 },
    },
  },
];

const DEFAULT_GROUP_LIMITS: Record<Plan, Limit> = {
  free: { perFileMB: 120, perJobTotalMB: 1000, maxFiles: 100 },
  pro: { perFileMB: 500, perJobTotalMB: 5000, maxFiles: 500 },
  developer: { perFileMB: 500, perJobTotalMB: 5000, maxFiles: 500 },
};

export const LIMITS: Record<string, Record<Plan, Limit>> = Object.fromEntries(
  TOOL_LIMIT_GROUPS.flatMap((group) =>
    group.toolIds.map((toolId) => [toolId, group.limits]),
  ),
);

/**
 * Single source of truth for rate limits & daily budgets per plan.
 */
export const RATE_LIMITS: Record<Plan, RateLimitConfig> = {
  free: {
    requestsPerMin: 120,
    ipBackstopMultiplier: 5,
    uploadsPerMin: 20,
    jobsPerMin: 10,
    concurrentJobs: 2,
    jobsPerDay: 500,
    dataPerDayGB: 5,
    cpuSecondsPerDay: 2400,
    jobTimeoutSec: 120,
    passwordAttemptsPerHour: 5,
    apiCallsPerMonth: null,
  },
  pro: {
    requestsPerMin: 300,
    ipBackstopMultiplier: 5,
    uploadsPerMin: 60,
    jobsPerMin: 40,
    concurrentJobs: 6,
    jobsPerDay: 10000,
    dataPerDayGB: 100,
    cpuSecondsPerDay: 48000,
    jobTimeoutSec: 300,
    passwordAttemptsPerHour: 20,
    apiCallsPerMonth: 2000,
  },
  developer: {
    requestsPerMin: 600,
    ipBackstopMultiplier: 5,
    uploadsPerMin: 200,
    jobsPerMin: 150,
    concurrentJobs: 20,
    jobsPerDay: 50000,
    dataPerDayGB: 500,
    cpuSecondsPerDay: 240000,
    jobTimeoutSec: 600,
    passwordAttemptsPerHour: 20,
    apiCallsPerMonth: 5000,
  },
};

/**
 * Cloudflare R2 free-tier protection, deletion TTLs, and streaming thresholds.
 */
export const R2_CONFIG: R2StorageConfig = {
  freeStorageGBMonth: 10,
  freeClassAOpsPerMonth: 1_000_000,
  freeClassBOpsPerMonth: 10_000_000,
  multipartPartSizeBytes: 32 * MB,
  directStreamThresholdBytes: 10 * MB,
  opsWarnRatio: 0.7,
  opsCircuitBreakerRatio: 0.9,
  inFlightCapBytes: 4 * GB,
  inFlightAlertBytes: 3 * GB,
  outputMaxTtlSeconds: 10 * 60,
  abandonedUploadTtlSeconds: 10 * 60,
  sweeperIntervalSeconds: 2 * 60,
  lifecycleBackstopDays: 1,
};

export const SERVER_DELETION_PROMISE =
  'Your files are deleted from our servers right after you download them (never kept longer than 10 minutes).';

export const SERVER_DELETION_SHORT = 'Deleted right after you download (10 min max)';

export const MOBILE_WASM_MEMORY_WARN_MB = 120;

export const PLAN_CATALOG: PlanDefinition[] = [
  {
    id: 'free',
    name: 'Free',
    priceLabel: 'Rs 0',
    periodLabel: 'No account needed',
    description: 'Generous limits with or without an account, protected by fair-use rate limits.',
    ctaLabel: 'Start using free',
    ctaHref: '/',
    extras: [
      'Client tools run locally in your browser',
      'Free API key allowed with same limits',
      'Server files deleted right after download',
    ],
  },
  {
    id: 'pro',
    name: 'Pro',
    priceLabel: 'Rs 149',
    periodLabel: 'per month',
    description: 'Larger files, batch queues, no ads, and higher API/MCP throughput.',
    highlight: true,
    ctaLabel: 'Open dashboard',
    ctaHref: '/dashboard',
    extras: [
      'No ads',
      'Priority worker queue',
      '2,000 API / MCP calls / month',
    ],
  },
  {
    id: 'developer',
    name: 'Developer',
    priceLabel: 'Rs 499',
    periodLabel: 'per month',
    description: 'High-volume automation, webhooks, and priority processing.',
    ctaLabel: 'Get API key',
    ctaHref: '/dashboard',
    extras: [
      '5,000+ API / MCP calls / month',
      'Priority queue & webhooks',
      'Paid API keys bypass captchas',
    ],
  },
];

export function getToolLimit(toolId: string, plan: Plan = 'free'): Limit {
  const entry = LIMITS[toolId] ?? DEFAULT_GROUP_LIMITS;
  return entry[plan];
}

export function getMaxPerFileMB(plan: Plan = 'free'): number {
  return Math.max(...TOOL_LIMIT_GROUPS.map((g) => g.limits[plan].perFileMB));
}

export function formatMB(mb: number): string {
  if (mb >= 1000 && mb % 1000 === 0) {
    return `${mb / 1000} GB`;
  }
  return `${mb} MB`;
}

export function formatLimitSummary(toolId: string, plan: Plan = 'free'): string {
  const lim = getToolLimit(toolId, plan);
  return `Up to ${formatMB(lim.perFileMB)} per file, up to ${lim.maxFiles} files.`;
}

export function makeApiError(
  code: ApiErrorCode,
  message: string,
  retryAfterSeconds?: number,
): ApiErrorShape {
  return {
    error: {
      code,
      message,
      ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
    },
  };
}

export interface FileLimitValidationResult {
  ok: boolean;
  code?: 'FILE_TOO_LARGE' | 'JOB_TOTAL_TOO_LARGE' | 'TOO_MANY_FILES';
  title?: string;
  message?: string;
}

export function validateFilesAgainstLimits(
  toolId: string,
  files: { name: string; size: number }[],
  plan: Plan = 'free',
): FileLimitValidationResult {
  const lim = getToolLimit(toolId, plan);
  const perFileMaxBytes = lim.perFileMB * MB;
  const perJobMaxBytes = lim.perJobTotalMB * MB;

  if (files.length > lim.maxFiles) {
    return {
      ok: false,
      code: 'TOO_MANY_FILES',
      title: `Too many files (${files.length} selected)`,
      message: `This tool accepts up to ${lim.maxFiles} files per job on the ${plan} plan. Split into smaller batches or upgrade.`,
    };
  }

  let totalBytes = 0;
  for (const file of files) {
    if (file.size > perFileMaxBytes) {
      return {
        ok: false,
        code: 'FILE_TOO_LARGE',
        title: `${file.name} is over the ${formatMB(lim.perFileMB)} limit`,
        message: `Maximum per-file size for this tool on the ${plan} plan is ${formatMB(lim.perFileMB)}. Compress this file first or upgrade for up to ${formatMB(getToolLimit(toolId, 'pro').perFileMB)}.`,
      };
    }
    totalBytes += file.size;
  }

  if (totalBytes > perJobMaxBytes) {
    return {
      ok: false,
      code: 'JOB_TOTAL_TOO_LARGE',
      title: `Total upload exceeds ${formatMB(lim.perJobTotalMB)}`,
      message: `Combined size for one job on the ${plan} plan is limited to ${formatMB(lim.perJobTotalMB)}. Remove a few files or upgrade.`,
    };
  }

  return { ok: true };
}

export function buildPlanLimitsForApi(plan: Plan = 'free'): Record<string, Limit> {
  return Object.fromEntries(
    Object.entries(LIMITS).map(([toolId, perPlan]) => [toolId, perPlan[plan]]),
  );
}
