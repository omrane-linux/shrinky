import { randomUUID } from 'node:crypto';
import { R2_CONFIG, makeApiError } from '@shrinkto/tools';
import type { ApiErrorShape } from '@shrinkto/types';

export interface StoredObjectMeta {
  fileId: string;
  kind: 'input' | 'output' | 'multipart';
  sizeBytes: number;
  mimeType: string;
  createdAtMs: number;
  expiresAtMs: number;
  partsUploaded?: number;
  aborted?: boolean;
}

export interface R2MonthlyCounters {
  monthKey: string;
  classAOps: number;
  classBOps: number;
  listObjectsCalls: number;
  deleteCalls: number;
  abortCalls: number;
}

export interface R2OpsStatus {
  monthKey: string;
  classAOps: number;
  classBOps: number;
  classARatio: number;
  classBRatio: number;
  inFlightBytes: number;
  warn70Triggered: boolean;
  circuitBreaker90Triggered: boolean;
  inFlightAlert3GB: boolean;
  inFlightCap4GBReached: boolean;
}

export interface SignedUploadPlan {
  fileId: string;
  uploadUrl: string;
  mode: 'direct-stream' | 'single-put' | 'multipart';
  partSizeBytes: number;
  expectedParts: number;
  maxClassAOps: number;
  expiresAt: string;
  contentLengthRange: [number, number];
}

export function currentMonthKey(nowMs: number = Date.now()): string {
  const d = new Date(nowMs);
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `r2ops:${year}-${month}`;
}

/**
 * Tracks R2 objects, TTL keys, Class A/B ops, and circuit breakers without ever calling ListObjects.
 */
export class R2StorageManager {
  private readonly objects = new Map<string, StoredObjectMeta>();
  private readonly payloads = new Map<string, Uint8Array>();
  private readonly counters = new Map<string, R2MonthlyCounters>();
  private readonly nowFn: () => number;
  public readonly adminWarnings: string[] = [];

  constructor(nowFn: () => number = () => Date.now()) {
    this.nowFn = nowFn;
  }

  private getMonthCounters(): R2MonthlyCounters {
    const key = currentMonthKey(this.nowFn());
    let entry = this.counters.get(key);
    if (!entry) {
      entry = {
        monthKey: key,
        classAOps: 0,
        classBOps: 0,
        listObjectsCalls: 0,
        deleteCalls: 0,
        abortCalls: 0,
      };
      this.counters.set(key, entry);
    }
    return entry;
  }

  public getInFlightBytes(): number {
    let total = 0;
    for (const meta of this.objects.values()) {
      total += meta.sizeBytes;
    }
    return total;
  }

  public getObjectCount(): number {
    return this.objects.size;
  }

  public getStatus(): R2OpsStatus {
    const c = this.getMonthCounters();
    const classARatio = c.classAOps / R2_CONFIG.freeClassAOpsPerMonth;
    const classBRatio = c.classBOps / R2_CONFIG.freeClassBOpsPerMonth;
    const inFlightBytes = this.getInFlightBytes();
    return {
      monthKey: c.monthKey,
      classAOps: c.classAOps,
      classBOps: c.classBOps,
      classARatio,
      classBRatio,
      inFlightBytes,
      warn70Triggered:
        classARatio >= R2_CONFIG.opsWarnRatio || classBRatio >= R2_CONFIG.opsWarnRatio,
      circuitBreaker90Triggered:
        classARatio >= R2_CONFIG.opsCircuitBreakerRatio ||
        classBRatio >= R2_CONFIG.opsCircuitBreakerRatio,
      inFlightAlert3GB: inFlightBytes >= R2_CONFIG.inFlightAlertBytes,
      inFlightCap4GBReached: inFlightBytes >= R2_CONFIG.inFlightCapBytes,
    };
  }

  /**
   * Test/admin helper for simulating monthly Class A/B usage.
   */
  public seedMonthlyOps(classAOps: number, classBOps = 0): void {
    const c = this.getMonthCounters();
    c.classAOps = classAOps;
    c.classBOps = classBOps;
    this.evaluateAlerts();
  }

  private recordClassA(count = 1): void {
    const c = this.getMonthCounters();
    c.classAOps += count;
    this.evaluateAlerts();
  }

  private recordClassB(count = 1): void {
    const c = this.getMonthCounters();
    c.classBOps += count;
    this.evaluateAlerts();
  }

  private evaluateAlerts(): void {
    const st = this.getStatus();
    if (st.warn70Triggered && !this.adminWarnings.includes('R2_OPS_70_PERCENT')) {
      this.adminWarnings.push('R2_OPS_70_PERCENT');
    }
    if (st.circuitBreaker90Triggered && !this.adminWarnings.includes('R2_OPS_90_PERCENT')) {
      this.adminWarnings.push('R2_OPS_90_PERCENT');
    }
    if (st.inFlightAlert3GB && !this.adminWarnings.includes('R2_INFLIGHT_3GB')) {
      this.adminWarnings.push('R2_INFLIGHT_3GB');
    }
  }

  public shouldUseDirectStreaming(sizeBytes: number): boolean {
    return sizeBytes < R2_CONFIG.directStreamThresholdBytes;
  }

  /**
   * Checks whether a new upload of `sizeBytes` can enter R2 right now.
   * Files under 10 MB skip R2 completely (zero R2 ops) and always stay allowed even at 90% ops.
   */
  public checkUploadAdmission(sizeBytes: number): { ok: true } | { ok: false; status: number; error: ApiErrorShape } {
    if (this.shouldUseDirectStreaming(sizeBytes)) {
      return { ok: true };
    }

    const status = this.getStatus();
    if (status.circuitBreaker90Triggered) {
      return {
        ok: false,
        status: 503,
        error: makeApiError(
          'QUEUE_BUSY',
          'Large file storage is busy right now. Try again later or process files under 10 MB.',
          60,
        ),
      };
    }

    if (status.inFlightBytes + sizeBytes > R2_CONFIG.inFlightCapBytes) {
      return {
        ok: false,
        status: 503,
        error: makeApiError(
          'QUEUE_BUSY',
          'Temporary upload queue is full (4 GB in-flight cap). Please try again in a minute.',
          30,
        ),
      };
    }

    return { ok: true };
  }

  /**
   * Allocates an upload slot. Files <10 MB use zero R2 ops; larger files use 32 MB multipart parts.
   */
  public createUploadPlan(params: {
    sizeBytes: number;
    mimeType: string;
    baseUrl?: string;
  }): { ok: true; plan: SignedUploadPlan } | { ok: false; status: number; error: ApiErrorShape } {
    const admission = this.checkUploadAdmission(params.sizeBytes);
    if (!admission.ok) return admission;

    const fileId = randomUUID();
    const now = this.nowFn();
    const expiresAtMs = now + R2_CONFIG.abandonedUploadTtlSeconds * 1000;
    const baseUrl = params.baseUrl ?? 'https://r2.shrinkto.internal';

    if (this.shouldUseDirectStreaming(params.sizeBytes)) {
      return {
        ok: true,
        plan: {
          fileId,
          uploadUrl: `${baseUrl}/v1/uploads/${fileId}/direct`,
          mode: 'direct-stream',
          partSizeBytes: R2_CONFIG.multipartPartSizeBytes,
          expectedParts: 0,
          maxClassAOps: 0,
          expiresAt: new Date(expiresAtMs).toISOString(),
          contentLengthRange: [1, R2_CONFIG.directStreamThresholdBytes - 1],
        },
      };
    }

    const useMultipart = params.sizeBytes > R2_CONFIG.multipartPartSizeBytes;
    const expectedParts = useMultipart
      ? Math.ceil(params.sizeBytes / R2_CONFIG.multipartPartSizeBytes)
      : 1;
    // CreateMultipartUpload (1) + N parts + CompleteMultipartUpload (1) OR single PutObject (1)
    const maxClassAOps = useMultipart ? expectedParts + 2 : 1;

    if (useMultipart) {
      this.recordClassA(1); // CreateMultipartUpload
    }

    this.objects.set(fileId, {
      fileId,
      kind: useMultipart ? 'multipart' : 'input',
      sizeBytes: params.sizeBytes,
      mimeType: params.mimeType,
      createdAtMs: now,
      expiresAtMs,
      partsUploaded: 0,
    });

    return {
      ok: true,
      plan: {
        fileId,
        uploadUrl: `${baseUrl}/v1/uploads/${fileId}/put`,
        mode: useMultipart ? 'multipart' : 'single-put',
        partSizeBytes: R2_CONFIG.multipartPartSizeBytes,
        expectedParts,
        maxClassAOps,
        expiresAt: new Date(expiresAtMs).toISOString(),
        contentLengthRange: [1, params.sizeBytes],
      },
    };
  }

  /**
   * Simulates uploading a multipart part (32 MB chunks) and completing multipart upload.
   */
  public putMultipartPart(fileId: string, partBytes: Uint8Array): void {
    const meta = this.objects.get(fileId);
    if (!meta) throw new Error(`Upload ${fileId} not found`);
    meta.partsUploaded = (meta.partsUploaded ?? 0) + 1;
    this.recordClassA(1);
    const existing = this.payloads.get(fileId);
    if (!existing) {
      this.payloads.set(fileId, partBytes);
    } else {
      const merged = new Uint8Array(existing.byteLength + partBytes.byteLength);
      merged.set(existing, 0);
      merged.set(partBytes, existing.byteLength);
      this.payloads.set(fileId, merged);
    }
  }

  public completeMultipartUpload(fileId: string): void {
    const meta = this.objects.get(fileId);
    if (!meta) throw new Error(`Upload ${fileId} not found`);
    meta.kind = 'input';
    this.recordClassA(1); // CompleteMultipartUpload
  }

  public storeDirectInput(fileId: string, bytes: Uint8Array, mimeType: string): void {
    const now = this.nowFn();
    this.objects.set(fileId, {
      fileId,
      kind: 'input',
      sizeBytes: bytes.byteLength,
      mimeType,
      createdAtMs: now,
      expiresAtMs: now + R2_CONFIG.abandonedUploadTtlSeconds * 1000,
    });
    this.payloads.set(fileId, bytes);
    if (!this.shouldUseDirectStreaming(bytes.byteLength)) {
      this.recordClassA(1);
    }
  }

  public readInput(fileId: string): { bytes: Uint8Array; meta: StoredObjectMeta } | null {
    const meta = this.objects.get(fileId);
    const bytes = this.payloads.get(fileId);
    if (!meta || !bytes) return null;
    if (!this.shouldUseDirectStreaming(meta.sizeBytes)) {
      this.recordClassB(1); // GetObject
    }
    return { bytes, meta };
  }

  public storeOutput(bytes: Uint8Array, mimeType: string): StoredObjectMeta {
    const fileId = randomUUID();
    const now = this.nowFn();
    const meta: StoredObjectMeta = {
      fileId,
      kind: 'output',
      sizeBytes: bytes.byteLength,
      mimeType,
      createdAtMs: now,
      expiresAtMs: now + R2_CONFIG.outputMaxTtlSeconds * 1000,
    };
    this.objects.set(fileId, meta);
    this.payloads.set(fileId, bytes);
    if (!this.shouldUseDirectStreaming(bytes.byteLength)) {
      this.recordClassA(1);
    }
    return meta;
  }

  /**
   * Reads output once and deletes it immediately after download completes (04-LIMITS-AND-QUOTAS.md).
   */
  public downloadAndDeleteOutput(fileId: string): { bytes: Uint8Array; meta: StoredObjectMeta } | null {
    const meta = this.objects.get(fileId);
    const bytes = this.payloads.get(fileId);
    if (!meta || !bytes || meta.kind !== 'output') return null;

    if (!this.shouldUseDirectStreaming(meta.sizeBytes)) {
      this.recordClassB(1); // GetObject
    }
    this.deleteObject(fileId);
    return { bytes, meta };
  }

  public deleteObject(fileId: string): boolean {
    const meta = this.objects.get(fileId);
    if (!meta) return false;
    const c = this.getMonthCounters();
    if (meta.kind === 'multipart') {
      c.abortCalls += 1;
      meta.aborted = true;
    } else {
      c.deleteCalls += 1;
    }
    this.objects.delete(fileId);
    this.payloads.delete(fileId);
    return true;
  }

  /**
   * Sweeper job (runs every 2 minutes) deletes expired outputs and abandoned uploads via Redis-style TTL map.
   * Never calls ListObjects.
   */
  public sweepExpired(nowMs: number = this.nowFn()): { deletedIds: string[] } {
    const deletedIds: string[] = [];
    for (const [fileId, meta] of this.objects.entries()) {
      if (nowMs >= meta.expiresAtMs) {
        this.deleteObject(fileId);
        deletedIds.push(fileId);
      }
    }
    return { deletedIds };
  }

  public getCountersSnapshot(): R2MonthlyCounters {
    return { ...this.getMonthCounters() };
  }

  public hasObject(fileId: string): boolean {
    return this.objects.has(fileId);
  }
}
