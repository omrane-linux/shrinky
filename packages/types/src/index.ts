import { z } from 'zod';

export type ToolCategory = 'compress' | 'convert' | 'edit' | 'organize' | 'security';

export type ToolSection = 'pdf' | 'image';

export type ToolGroup =
  | 'Organize PDF'
  | 'Optimize PDF'
  | 'Convert PDF'
  | 'Edit PDF'
  | 'PDF Security'
  | 'Optimize Image'
  | 'Resize & Crop'
  | 'Convert Image'
  | 'Edit Image';

export type FileKind = 'image' | 'pdf' | 'docx' | 'unknown';

export type OutputImageFormat = 'jpeg' | 'webp' | 'png' | 'auto';

export const CompressOptionsSchema = z.object({
  targetKB: z.number().positive().max(50_000).optional(),
  quality: z.number().min(10).max(100).optional(),
  format: z.enum(['jpeg', 'webp', 'png', 'auto']).optional(),
  maxWidth: z.number().int().positive().max(16_000).optional(),
  maxHeight: z.number().int().positive().max(16_000).optional(),
});

export type CompressOptions = z.infer<typeof CompressOptionsSchema>;

export const ResizeOptionsSchema = z.object({
  width: z.number().int().positive().max(16_000).optional(),
  height: z.number().int().positive().max(16_000).optional(),
  percent: z.number().positive().max(1000).optional(),
  maintainAspect: z.boolean().default(true),
  doNotEnlarge: z.boolean().default(false),
  targetKB: z.number().positive().max(50_000).optional(),
  format: z.enum(['jpeg', 'webp', 'png', 'auto']).optional(),
});

export type ResizeOptions = z.infer<typeof ResizeOptionsSchema>;

export const ConvertOptionsSchema = z.object({
  targetFormat: z.enum(['jpeg', 'webp', 'png', 'pdf', 'docx']),
  quality: z.number().min(10).max(100).optional(),
});

export type ConvertOptions = z.infer<typeof ConvertOptionsSchema>;

export const MergeSplitOptionsSchema = z.object({
  pageRanges: z.string().optional(),
});

export type MergeSplitOptions = z.infer<typeof MergeSplitOptionsSchema>;

export interface ToolPreset {
  id: string;
  label: string;
  hint?: string;
  options: Record<string, unknown>;
  defaultSelected?: boolean;
}

export interface ToolFaq {
  q: string;
  a: string;
}

export interface ToolSeo {
  title: string;
  h1: string;
  description: string;
  slugPatterns: string[];
  sizes?: number[];
  faq: ToolFaq[];
}

export interface ToolDef {
  id: 'compress-image' | 'compress-pdf' | 'compress-docx' | string;
  name: string;
  benefit: string;
  category: ToolCategory;
  section: ToolSection;
  group: ToolGroup;
  badgeTone?: 'vermilion' | 'emerald' | 'cobalt' | 'amber' | 'plum' | 'slate';
  fileKinds: FileKind[];
  accepts: string[];
  acceptLabel: string;
  clientSide: boolean;
  status: 'live' | 'coming-soon';
  creditCost: number;
  options: z.ZodTypeAny;
  presets: ToolPreset[];
  handler: string;
  seo: ToolSeo;
}

export interface IntentPageDef {
  slug: string;
  title: string;
  h1: string;
  description: string;
  toolId: string;
  defaultTargetKB: number;
  maxWidth?: number;
  maxHeight?: number;
  requirements: { label: string; value: string }[];
  faq: ToolFaq[];
}

/**
 * Standard tool return contract required across handlers and API responses.
 */
export interface ToolResult {
  originalKB: number;
  finalKB: number;
  targetMet: boolean;
  url: string;
  notes?: string[];
  width?: number;
  height?: number;
  mimeType?: string;
}

export interface CoreHandlerResult {
  buffer: Uint8Array;
  originalKB: number;
  finalKB: number;
  targetMet: boolean;
  notes: string[];
  width?: number;
  height?: number;
  mimeType: string;
}

export type CoreHandler<TOptions = Record<string, unknown>> = (
  input: Uint8Array,
  options: TOptions,
) => Promise<CoreHandlerResult>;

export interface SeoSizePageParams {
  slug: string;
  tool: ToolDef;
  targetKB: number;
}

export const EnterpriseInquirySchema = z.object({
  firstName: z.string().trim().min(1, 'First name is required').max(80),
  lastName: z.string().trim().min(1, 'Last name is required').max(80),
  workEmail: z.string().trim().email('Enter a valid work email').max(160),
  companyName: z.string().trim().min(1, 'Company name is required').max(120),
  licenseCount: z.enum(['10-25', '26-100', '101-500', '500+']),
  platform: z.enum(['web', 'api', 'mcp', 'all']),
  notes: z.string().trim().min(5, 'Tell us briefly what your team needs').max(2000),
  marketingConsent: z.boolean().default(false),
});

export type EnterpriseInquiry = z.infer<typeof EnterpriseInquirySchema>;

// =============================================================================
// Limits, Quotas, Plans & API Contracts (04-LIMITS-AND-QUOTAS.md)
// =============================================================================

export type Plan = 'free' | 'pro' | 'developer';

export interface Limit {
  perFileMB: number;
  perJobTotalMB: number;
  maxFiles: number;
}

export interface RateLimitConfig {
  requestsPerMin: number;
  ipBackstopMultiplier: number;
  uploadsPerMin: number;
  jobsPerMin: number;
  concurrentJobs: number;
  jobsPerDay: number;
  dataPerDayGB: number;
  cpuSecondsPerDay: number;
  jobTimeoutSec: number;
  passwordAttemptsPerHour: number;
  apiCallsPerMonth: number | null;
}

export interface R2StorageConfig {
  freeStorageGBMonth: number;
  freeClassAOpsPerMonth: number;
  freeClassBOpsPerMonth: number;
  multipartPartSizeBytes: number;
  directStreamThresholdBytes: number;
  opsWarnRatio: number;
  opsCircuitBreakerRatio: number;
  inFlightCapBytes: number;
  inFlightAlertBytes: number;
  outputMaxTtlSeconds: number;
  abandonedUploadTtlSeconds: number;
  sweeperIntervalSeconds: number;
  lifecycleBackstopDays: number;
}

export interface PlanDefinition {
  id: Plan;
  name: string;
  priceLabel: string;
  periodLabel: string;
  description: string;
  highlight?: boolean;
  ctaLabel: string;
  ctaHref: string;
  extras: string[];
}

export type ApiErrorCode =
  | 'FILE_TOO_LARGE'
  | 'JOB_TOTAL_TOO_LARGE'
  | 'TOO_MANY_FILES'
  | 'RATE_LIMITED'
  | 'DAILY_LIMIT_REACHED'
  | 'QUEUE_BUSY'
  | 'CAPTCHA_REQUIRED'
  | 'UNSUPPORTED_TYPE'
  | 'UNAUTHORIZED'
  | 'NOT_FOUND'
  | 'INVALID_INPUT'
  | 'SSRF_BLOCKED'
  | 'INTERNAL_ERROR';

export interface ApiErrorShape {
  error: {
    code: ApiErrorCode;
    message: string;
    retryAfterSeconds?: number;
  };
}

export type JobStatus = 'queued' | 'processing' | 'done' | 'failed';

export interface JobResultPayload {
  status: JobStatus;
  originalKB?: number;
  finalKB?: number;
  targetMet?: boolean;
  notes?: string[];
  downloadUrl?: string;
  expiresAt?: string;
  error?: ApiErrorShape['error'];
}

export interface UsageSummary {
  plan: Plan;
  dailyJobsUsed: number;
  dailyJobsLimit: number;
  dailyDataUsedMB: number;
  dailyDataLimitGB: number;
  dailyCpuSecondsUsed: number;
  dailyCpuSecondsLimit: number;
  monthlyCreditsUsed: number;
  limits: Record<string, Limit>;
}

export interface ApiKeySummary {
  id: string;
  label: string;
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}
