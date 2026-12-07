import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { randomUUID, createHmac } from 'node:crypto';
import {
  MB,
  R2_CONFIG,
  RATE_LIMITS,
  buildPlanLimitsForApi,
  getAllTools,
  getToolById,
  getToolLimit,
  makeApiError,
} from '@shrinkto/tools';
import type {
  ApiErrorShape,
  ApiKeySummary,
  JobResultPayload,
  Plan,
  UsageSummary,
} from '@shrinkto/types';
import { runWorkerTool } from '@shrinkto/worker';
import { R2StorageManager } from './r2';
import { SlidingWindowRateLimiter, type ClientIdentity } from './rate-limit';
import {
  fetchSafeFileUrl,
  generateApiKeySecret,
  hashApiKey,
  validateMagicBytes,
} from './security';

interface ApiKeyRecord extends ApiKeySummary {
  keyHash: string;
  userId: string;
  plan: Plan;
}

interface InternalJobRecord {
  id: string;
  tool: string;
  status: 'queued' | 'processing' | 'done' | 'failed';
  inputFileIds: string[];
  outputFileId?: string;
  originalKB?: number;
  finalKB?: number;
  targetMet?: boolean;
  notes?: string[];
  expiresAt?: string;
  error?: ApiErrorShape['error'];
  createdAtMs: number;
}

export interface ApiRequestInput {
  method: string;
  url: string;
  headers: Record<string, string | undefined>;
  bodyBytes?: Uint8Array;
}

export interface ApiResponseOutput {
  status: number;
  headers: Record<string, string>;
  body: string | Uint8Array;
}

export class ShrinkToApiApp {
  public readonly r2: R2StorageManager;
  public readonly limiter: SlidingWindowRateLimiter;
  private readonly jobs = new Map<string, InternalJobRecord>();
  private readonly apiKeys = new Map<string, ApiKeyRecord>();
  private readonly keyHashIndex = new Map<string, string>();
  private readonly userPlans = new Map<string, Plan>();
  private readonly monthlyCredits = new Map<string, number>();
  private readonly baseUrl: string;
  private sweeperTimer: ReturnType<typeof setInterval> | null = null;

  constructor(opts: { baseUrl?: string; nowFn?: () => number } = {}) {
    const nowFn = opts.nowFn ?? (() => Date.now());
    this.r2 = new R2StorageManager(nowFn);
    this.limiter = new SlidingWindowRateLimiter(nowFn);
    this.baseUrl = (opts.baseUrl ?? process.env.PUBLIC_SITE_URL ?? 'http://localhost:3001').replace(
      /\/$/,
      '',
    );
  }

  public startSweeper(): void {
    if (this.sweeperTimer) return;
    this.sweeperTimer = setInterval(() => {
      this.r2.sweepExpired();
    }, R2_CONFIG.sweeperIntervalSeconds * 1000);
    this.sweeperTimer.unref();
  }

  public stopSweeper(): void {
    if (this.sweeperTimer) {
      clearInterval(this.sweeperTimer);
      this.sweeperTimer = null;
    }
  }

  public setUserPlan(userId: string, plan: Plan): void {
    this.userPlans.set(userId, plan);
  }

  private resolveClient(headers: Record<string, string | undefined>): ClientIdentity {
    const ip =
      headers['cf-connecting-ip'] ??
      headers['x-forwarded-for']?.split(',')[0]?.trim() ??
      '127.0.0.1';

    const cookieHeader = headers.cookie ?? '';
    const sessionMatch = /shrinkto_session=([^;]+)/.exec(cookieHeader);
    const sessionId = headers['x-session-id'] ?? sessionMatch?.[1];

    const auth = headers.authorization ?? '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
    let apiKeyRec: ApiKeyRecord | undefined;
    if (token) {
      const id = this.keyHashIndex.get(hashApiKey(token));
      if (id) {
        const found = this.apiKeys.get(id);
        if (found && !found.revokedAt) {
          found.lastUsedAt = new Date().toISOString();
          apiKeyRec = found;
        }
      }
    }

    const plan: Plan = apiKeyRec?.plan ?? 'free';
    return {
      ip,
      sessionId,
      apiKeyId: apiKeyRec?.id,
      plan,
      isDatacenterIp: headers['x-datacenter-ip'] === '1',
      turnstileToken: headers['x-turnstile-token'],
      hasPaidApiKey: Boolean(apiKeyRec && apiKeyRec.plan !== 'free'),
    };
  }

  private json(status: number, payload: unknown, extraHeaders: Record<string, string> = {}): ApiResponseOutput {
    return {
      status,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        ...extraHeaders,
      },
      body: JSON.stringify(payload),
    };
  }

  private parseJsonBody<T>(bytes: Uint8Array | undefined): T {
    if (!bytes || bytes.byteLength === 0) return {} as T;
    return JSON.parse(Buffer.from(bytes).toString('utf8')) as T;
  }

  public async handleRequest(req: ApiRequestInput): Promise<ApiResponseOutput> {
    const parsedUrl = new URL(req.url, this.baseUrl);
    const path = parsedUrl.pathname;
    const method = req.method.toUpperCase();
    const client = this.resolveClient(req.headers);

    if (method === 'GET' && path === '/health') {
      return this.json(200, {
        ok: true,
        r2: this.r2.getStatus(),
      });
    }

    // Apply API-level rate limit on /v1/*
    if (path.startsWith('/v1/')) {
      const apiCheck = this.limiter.checkRequest(client, 'api');
      if (!apiCheck.allowed) {
        return this.json(
          apiCheck.status,
          apiCheck.error,
          apiCheck.retryAfterSeconds ? { 'retry-after': String(apiCheck.retryAfterSeconds) } : {},
        );
      }
    }

    // GET /v1/tools
    if (method === 'GET' && path === '/v1/tools') {
      const tools = getAllTools().map((t) => ({
        id: t.id,
        name: t.name,
        category: t.category,
        section: t.section,
        accepts: t.accepts,
        clientSide: t.clientSide,
        status: t.status,
        creditCost: t.creditCost,
        presets: t.presets,
        limits: getToolLimit(t.id, client.plan),
      }));
      return this.json(200, { tools });
    }

    // GET /v1/usage
    if (method === 'GET' && path === '/v1/usage') {
      const rate = RATE_LIMITS[client.plan];
      const daily = this.limiter.getDailySnapshot(client);
      const subjectKey = client.apiKeyId ?? client.sessionId ?? client.ip;
      const summary: UsageSummary = {
        plan: client.plan,
        dailyJobsUsed: daily.jobs,
        dailyJobsLimit: rate.jobsPerDay,
        dailyDataUsedMB: Math.round((daily.dataBytes / MB) * 100) / 100,
        dailyDataLimitGB: rate.dataPerDayGB,
        dailyCpuSecondsUsed: Math.round(daily.cpuSeconds * 100) / 100,
        dailyCpuSecondsLimit: rate.cpuSecondsPerDay,
        monthlyCreditsUsed: this.monthlyCredits.get(subjectKey) ?? 0,
        limits: buildPlanLimitsForApi(client.plan),
      };
      return this.json(200, summary);
    }

    // POST /v1/keys
    if (method === 'POST' && path === '/v1/keys') {
      let body: { label?: string; userId?: string; plan?: Plan };
      try {
        body = this.parseJsonBody(req.bodyBytes);
      } catch {
        return this.json(400, makeApiError('INVALID_INPUT', 'Invalid JSON body.'));
      }
      const userId = body.userId ?? client.sessionId ?? 'anonymous';
      const plan = this.userPlans.get(userId) ?? body.plan ?? 'free';
      const generated = generateApiKeySecret();
      const id = randomUUID();
      const record: ApiKeyRecord = {
        id,
        label: (body.label ?? 'Default key').slice(0, 64),
        prefix: generated.prefix,
        createdAt: new Date().toISOString(),
        lastUsedAt: null,
        revokedAt: null,
        keyHash: generated.hash,
        userId,
        plan,
      };
      this.apiKeys.set(id, record);
      this.keyHashIndex.set(generated.hash, id);
      return this.json(201, {
        id: record.id,
        label: record.label,
        prefix: record.prefix,
        secret: generated.secret,
        createdAt: record.createdAt,
      });
    }

    // DELETE /v1/keys/:id
    if (method === 'DELETE' && path.startsWith('/v1/keys/')) {
      const id = path.slice('/v1/keys/'.length);
      const rec = this.apiKeys.get(id);
      if (!rec) {
        return this.json(404, makeApiError('NOT_FOUND', 'API key not found.'));
      }
      rec.revokedAt = new Date().toISOString();
      return this.json(200, { revoked: true, id });
    }

    // POST /v1/uploads
    if (method === 'POST' && path === '/v1/uploads') {
      const uploadRate = this.limiter.checkRequest(client, 'upload');
      if (!uploadRate.allowed) {
        return this.json(
          uploadRate.status,
          uploadRate.error,
          uploadRate.retryAfterSeconds
            ? { 'retry-after': String(uploadRate.retryAfterSeconds) }
            : {},
        );
      }

      let body: { tool?: string; sizeBytes?: number; mimeType?: string; fileCount?: number };
      try {
        body = this.parseJsonBody(req.bodyBytes);
      } catch {
        return this.json(400, makeApiError('INVALID_INPUT', 'Invalid JSON body.'));
      }

      const toolId = body.tool ?? 'compress-image';
      const sizeBytes = Number(body.sizeBytes ?? 0);
      const fileCount = Number(body.fileCount ?? 1);
      const limit = getToolLimit(toolId, client.plan);

      if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
        return this.json(400, makeApiError('INVALID_INPUT', 'sizeBytes must be greater than 0.'));
      }
      if (fileCount > limit.maxFiles) {
        return this.json(
          413,
          makeApiError(
            'TOO_MANY_FILES',
            `Too many files (${fileCount}). Max ${limit.maxFiles} files allowed on ${client.plan} plan.`,
          ),
        );
      }
      if (sizeBytes > limit.perFileMB * MB) {
        return this.json(
          413,
          makeApiError(
            'FILE_TOO_LARGE',
            `File exceeds the ${limit.perFileMB} MB limit for ${toolId} on the ${client.plan} plan.`,
          ),
        );
      }

      const planRes = this.r2.createUploadPlan({
        sizeBytes,
        mimeType: body.mimeType ?? 'application/octet-stream',
        baseUrl: this.baseUrl,
      });
      if (!planRes.ok) {
        return this.json(planRes.status, planRes.error);
      }
      return this.json(200, planRes.plan);
    }

    // PUT /v1/uploads/:id/direct or /v1/uploads/:id/put
    if (method === 'PUT' && path.startsWith('/v1/uploads/')) {
      const parts = path.split('/').filter(Boolean); // ['v1','uploads',id,action]
      const fileId = parts[2];
      const action = parts[3];
      if (!fileId || !req.bodyBytes) {
        return this.json(400, makeApiError('INVALID_INPUT', 'Upload payload is required.'));
      }
      const magic = validateMagicBytes(req.bodyBytes, req.headers['x-file-name']);
      if (!magic.ok) {
        this.r2.deleteObject(fileId);
        return this.json(400, magic.error);
      }
      if (action === 'part') {
        this.r2.putMultipartPart(fileId, req.bodyBytes);
        return this.json(200, { ok: true });
      }
      this.r2.storeDirectInput(fileId, req.bodyBytes, magic.mimeType ?? 'application/octet-stream');
      return this.json(200, { ok: true, fileId });
    }

    // POST /v1/uploads/:id/complete or /abort
    if (method === 'POST' && path.startsWith('/v1/uploads/')) {
      const parts = path.split('/').filter(Boolean);
      const fileId = parts[2];
      const action = parts[3];
      if (!fileId) return this.json(400, makeApiError('INVALID_INPUT', 'Missing fileId.'));
      if (action === 'complete') {
        this.r2.completeMultipartUpload(fileId);
        return this.json(200, { ok: true, fileId });
      }
      if (action === 'abort') {
        this.r2.deleteObject(fileId);
        return this.json(200, { aborted: true, fileId });
      }
    }

    // POST /v1/jobs (supports ?wait=true and direct inline <10 MB zero-R2 execution)
    if (method === 'POST' && path === '/v1/jobs') {
      const jobRate = this.limiter.checkRequest(client, 'job');
      if (!jobRate.allowed) {
        return this.json(
          jobRate.status,
          jobRate.error,
          jobRate.retryAfterSeconds ? { 'retry-after': String(jobRate.retryAfterSeconds) } : {},
        );
      }

      let body: {
        tool?: string;
        fileId?: string;
        fileIds?: string[];
        fileUrl?: string;
        inlineBase64?: string;
        mimeType?: string;
        options?: Record<string, unknown>;
      };
      try {
        body = this.parseJsonBody(req.bodyBytes);
      } catch {
        return this.json(400, makeApiError('INVALID_INPUT', 'Invalid JSON body.'));
      }

      const toolId = body.tool ?? '';
      const toolDef = getToolById(toolId);
      if (!toolDef) {
        return this.json(400, makeApiError('INVALID_INPUT', `Unknown tool "${toolId}".`));
      }

      if (toolId === 'unlock-pdf') {
        const pwCheck = this.limiter.checkRequest(client, 'unlock');
        if (!pwCheck.allowed) {
          return this.json(
            pwCheck.status,
            pwCheck.error,
            pwCheck.retryAfterSeconds ? { 'retry-after': String(pwCheck.retryAfterSeconds) } : {},
          );
        }
      }

      const limit = getToolLimit(toolId, client.plan);
      const inputs: { bytes: Uint8Array; mimeType: string }[] = [];
      const inputIdsToDelete: string[] = [];

      if (body.inlineBase64) {
        const decoded = new Uint8Array(Buffer.from(body.inlineBase64, 'base64'));
        if (decoded.byteLength > limit.perFileMB * MB) {
          return this.json(
            413,
            makeApiError('FILE_TOO_LARGE', `File exceeds the ${limit.perFileMB} MB limit.`),
          );
        }
        const magic = validateMagicBytes(decoded);
        if (!magic.ok) {
          return this.json(400, magic.error);
        }
        inputs.push({ bytes: decoded, mimeType: magic.mimeType! });
      } else if (body.fileUrl) {
        try {
          const fetched = await fetchSafeFileUrl(body.fileUrl, limit.perFileMB * MB);
          const magic = validateMagicBytes(fetched.bytes);
          if (!magic.ok) {
            return this.json(400, magic.error);
          }
          inputs.push({ bytes: fetched.bytes, mimeType: magic.mimeType! });
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Could not fetch remote fileUrl.';
          const isSize = msg.includes('exceeds');
          return this.json(
            isSize ? 413 : 400,
            makeApiError(isSize ? 'FILE_TOO_LARGE' : 'SSRF_BLOCKED', msg),
          );
        }
      } else {
        const ids = body.fileIds ?? (body.fileId ? [body.fileId] : []);
        if (ids.length === 0) {
          return this.json(
            400,
            makeApiError('INVALID_INPUT', 'Provide fileId, fileIds, fileUrl, or inlineBase64.'),
          );
        }
        if (ids.length > limit.maxFiles) {
          return this.json(
            413,
            makeApiError(
              'TOO_MANY_FILES',
              `Too many files (${ids.length}). Max ${limit.maxFiles} files allowed.`,
            ),
          );
        }
        for (const id of ids) {
          const stored = this.r2.readInput(id);
          if (!stored) {
            return this.json(404, makeApiError('NOT_FOUND', `Uploaded file ${id} not found or expired.`));
          }
          inputIdsToDelete.push(id);
          inputs.push({ bytes: stored.bytes, mimeType: stored.meta.mimeType });
        }
      }

      const totalBytes = inputs.reduce((sum, item) => sum + item.bytes.byteLength, 0);
      if (totalBytes > limit.perJobTotalMB * MB) {
        for (const id of inputIdsToDelete) this.r2.deleteObject(id);
        return this.json(
          413,
          makeApiError(
            'JOB_TOTAL_TOO_LARGE',
            `Combined job size exceeds ${limit.perJobTotalMB} MB.`,
          ),
        );
      }

      const dailyCheck = this.limiter.checkDailyAndConcurrency(client, totalBytes);
      if (!dailyCheck.allowed) {
        for (const id of inputIdsToDelete) this.r2.deleteObject(id);
        return this.json(
          dailyCheck.status,
          dailyCheck.error,
          dailyCheck.retryAfterSeconds
            ? { 'retry-after': String(dailyCheck.retryAfterSeconds) }
            : {},
        );
      }

      const jobId = randomUUID();
      const job: InternalJobRecord = {
        id: jobId,
        tool: toolId,
        status: 'processing',
        inputFileIds: inputIdsToDelete,
        createdAtMs: Date.now(),
      };
      this.jobs.set(jobId, job);

      this.limiter.acquireJobSlot(client);
      const startMs = Date.now();
      let failedByUs = false;
      try {
        const result = await runWorkerTool({
          toolId,
          inputs,
          options: body.options ?? {},
          timeoutMs: RATE_LIMITS[client.plan].jobTimeoutSec * 1000,
        });
        const outMeta = this.r2.storeOutput(result.buffer, result.mimeType);
        job.status = 'done';
        job.outputFileId = outMeta.fileId;
        job.originalKB = result.originalKB;
        job.finalKB = result.finalKB;
        job.targetMet = result.targetMet;
        job.notes = result.notes;
        job.expiresAt = new Date(outMeta.expiresAtMs).toISOString();

        const subjectKey = client.apiKeyId ?? client.sessionId ?? client.ip;
        this.monthlyCredits.set(
          subjectKey,
          (this.monthlyCredits.get(subjectKey) ?? 0) + toolDef.creditCost,
        );
      } catch (err) {
        failedByUs = true;
        job.status = 'failed';
        job.error = makeApiError(
          'INTERNAL_ERROR',
          err instanceof Error ? err.message : 'Worker processing failed.',
        ).error;
      } finally {
        // Mandatory rule 1: delete input files from R2 immediately on success AND failure
        for (const id of inputIdsToDelete) {
          this.r2.deleteObject(id);
        }
        const elapsedSec = Math.max(0.01, (Date.now() - startMs) / 1000);
        this.limiter.releaseJobSlot(client);
        this.limiter.recordJobUsage(client, totalBytes, elapsedSec, failedByUs);
      }

      const waitSync = parsedUrl.searchParams.get('wait') === 'true';
      if (waitSync || totalBytes < R2_CONFIG.directStreamThresholdBytes) {
        return this.json(job.status === 'failed' ? 500 : 200, this.toJobPayload(job));
      }
      return this.json(202, { jobId: job.id, status: job.status });
    }

    // GET /v1/jobs/:id
    if (method === 'GET' && path.startsWith('/v1/jobs/')) {
      const jobId = path.slice('/v1/jobs/'.length);
      const job = this.jobs.get(jobId);
      if (!job) {
        return this.json(404, makeApiError('NOT_FOUND', 'Job not found or expired.'));
      }
      return this.json(200, this.toJobPayload(job));
    }

    // GET /v1/files/:id/download — reads output and deletes immediately (04-LIMITS-AND-QUOTAS.md)
    if (method === 'GET' && path.startsWith('/v1/files/') && path.endsWith('/download')) {
      const fileId = path.slice('/v1/files/'.length, -'/download'.length);
      const out = this.r2.downloadAndDeleteOutput(fileId);
      if (!out) {
        return this.json(404, makeApiError('NOT_FOUND', 'File already deleted or expired.'));
      }
      return {
        status: 200,
        headers: {
          'content-type': out.meta.mimeType,
          'content-length': String(out.bytes.byteLength),
          'x-shrinkto-deleted': 'true',
        },
        body: out.bytes,
      };
    }

    // POST /v1/webhooks/razorpay
    if (method === 'POST' && path === '/v1/webhooks/razorpay') {
      const secret = process.env.RAZORPAY_KEY_SECRET ?? '';
      const sig = req.headers['x-razorpay-signature'] ?? '';
      if (secret && req.bodyBytes) {
        const expected = createHmac('sha256', secret).update(req.bodyBytes).digest('hex');
        if (sig !== expected) {
          return this.json(401, makeApiError('UNAUTHORIZED', 'Invalid webhook signature.'));
        }
      }
      let event: { userId?: string; plan?: Plan };
      try {
        event = this.parseJsonBody(req.bodyBytes);
      } catch {
        return this.json(400, makeApiError('INVALID_INPUT', 'Invalid webhook JSON.'));
      }
      if (event.userId && (event.plan === 'free' || event.plan === 'pro' || event.plan === 'developer')) {
        this.setUserPlan(event.userId, event.plan);
      }
      return this.json(200, { received: true });
    }

    return this.json(404, makeApiError('NOT_FOUND', `Route ${method} ${path} not found.`));
  }

  private toJobPayload(job: InternalJobRecord): JobResultPayload & { jobId: string } {
    return {
      jobId: job.id,
      status: job.status,
      originalKB: job.originalKB,
      finalKB: job.finalKB,
      targetMet: job.targetMet,
      notes: job.notes,
      downloadUrl: job.outputFileId
        ? `${this.baseUrl}/v1/files/${job.outputFileId}/download`
        : undefined,
      expiresAt: job.expiresAt,
      error: job.error,
    };
  }
}

async function readNodeRequestBody(req: IncomingMessage): Promise<Uint8Array> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return new Uint8Array(Buffer.concat(chunks));
}

export function createApiHttpServer(app: ShrinkToApiApp = new ShrinkToApiApp()): Server {
  return createServer(async (req: IncomingMessage, res: ServerResponse) => {
    try {
      const bodyBytes = await readNodeRequestBody(req);
      const headers: Record<string, string | undefined> = {};
      for (const [k, v] of Object.entries(req.headers)) {
        headers[k.toLowerCase()] = Array.isArray(v) ? v.join(',') : v;
      }
      const out = await app.handleRequest({
        method: req.method ?? 'GET',
        url: req.url ?? '/',
        headers,
        bodyBytes,
      });
      res.writeHead(out.status, out.headers);
      res.end(out.body);
    } catch {
      res.writeHead(500, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(makeApiError('INTERNAL_ERROR', 'Unexpected server error.')));
    }
  });
}
