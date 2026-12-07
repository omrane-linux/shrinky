import { describe, expect, it } from 'vitest';
import { GB, MB, R2_CONFIG } from '@shrinkto/tools';
import { createSampleJpegBytes } from '@shrinkto/worker';
import {
  R2StorageManager,
  ShrinkToApiApp,
  SlidingWindowRateLimiter,
  assertSafeRemoteUrl,
  validateMagicBytes,
} from './index';

async function makeTinyJpeg(): Promise<Uint8Array> {
  return createSampleJpegBytes(64, 64);
}

describe('@shrinkto/api limits, deletion, rate limiter & circuit breakers', () => {
  it('120 MB multipart upload makes at most 6 Class A calls and never calls ListObjects', () => {
    let now = 1_700_000_000_000;
    const r2 = new R2StorageManager(() => now);

    const planRes = r2.createUploadPlan({
      sizeBytes: 120 * MB,
      mimeType: 'application/pdf',
    });
    expect(planRes.ok).toBe(true);
    if (!planRes.ok) return;

    expect(planRes.plan.mode).toBe('multipart');
    expect(planRes.plan.partSizeBytes).toBe(32 * MB);
    expect(planRes.plan.expectedParts).toBe(4);
    expect(planRes.plan.maxClassAOps).toBeLessThanOrEqual(6);

    for (let i = 0; i < 4; i += 1) {
      r2.putMultipartPart(planRes.plan.fileId, new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]));
    }
    r2.completeMultipartUpload(planRes.plan.fileId);

    const counters = r2.getCountersSnapshot();
    expect(counters.classAOps).toBeLessThanOrEqual(6);
    expect(counters.listObjectsCalls).toBe(0);

    // Sweeper deletes expired abandoned objects after 10 minutes
    now += R2_CONFIG.outputMaxTtlSeconds * 1000 + 1;
    const swept = r2.sweepExpired(now);
    expect(swept.deletedIds).toContain(planRes.plan.fileId);
    expect(r2.getObjectCount()).toBe(0);
  });

  it('deletes input on success/failure and deletes output immediately on download or TTL expiry', async () => {
    let now = 1_700_000_000_000;
    const app = new ShrinkToApiApp({ nowFn: () => now, baseUrl: 'http://localhost:3001' });
    const jpg = await makeTinyJpeg();

    // 1. Upload (<10 MB uses zero R2 ops) + process + download -> immediate deletion
    const upRes = await app.handleRequest({
      method: 'POST',
      url: '/v1/uploads',
      headers: { 'cf-connecting-ip': '1.2.3.4', 'x-session-id': 'sess-a' },
      bodyBytes: Buffer.from(JSON.stringify({ tool: 'compress-image', sizeBytes: jpg.byteLength })),
    });
    expect(upRes.status).toBe(200);
    const plan = JSON.parse(String(upRes.body));
    expect(plan.maxClassAOps).toBe(0);

    const putRes = await app.handleRequest({
      method: 'PUT',
      url: `/v1/uploads/${plan.fileId}/direct`,
      headers: { 'cf-connecting-ip': '1.2.3.4', 'x-session-id': 'sess-a' },
      bodyBytes: jpg,
    });
    expect(putRes.status).toBe(200);

    const jobRes = await app.handleRequest({
      method: 'POST',
      url: '/v1/jobs?wait=true',
      headers: { 'cf-connecting-ip': '1.2.3.4', 'x-session-id': 'sess-a' },
      bodyBytes: Buffer.from(
        JSON.stringify({ tool: 'compress-image', fileId: plan.fileId, options: { targetKB: 10 } }),
      ),
    });
    expect(jobRes.status).toBe(200);
    const jobPayload = JSON.parse(String(jobRes.body));
    expect(jobPayload.status).toBe('done');
    expect(app.r2.hasObject(plan.fileId)).toBe(false); // input deleted immediately

    const dlPath = new URL(jobPayload.downloadUrl).pathname;
    const dlRes = await app.handleRequest({
      method: 'GET',
      url: dlPath,
      headers: { 'cf-connecting-ip': '1.2.3.4', 'x-session-id': 'sess-a' },
    });
    expect(dlRes.status).toBe(200);
    expect(dlRes.headers['x-shrinkto-deleted']).toBe('true');
    expect(app.r2.getObjectCount()).toBe(0); // output deleted immediately after download

    // Second download fails because file was deleted
    const dlAgain = await app.handleRequest({
      method: 'GET',
      url: dlPath,
      headers: { 'cf-connecting-ip': '1.2.3.4', 'x-session-id': 'sess-a' },
    });
    expect(dlAgain.status).toBe(404);

    // 2. Failure path still deletes input in finally and does not count against daily jobs
    const failUp = await app.handleRequest({
      method: 'POST',
      url: '/v1/uploads',
      headers: { 'cf-connecting-ip': '1.2.3.4', 'x-session-id': 'sess-b' },
      bodyBytes: Buffer.from(JSON.stringify({ tool: 'pdf-to-word', sizeBytes: jpg.byteLength })),
    });
    const failPlan = JSON.parse(String(failUp.body));
    await app.handleRequest({
      method: 'PUT',
      url: `/v1/uploads/${failPlan.fileId}/direct`,
      headers: { 'cf-connecting-ip': '1.2.3.4', 'x-session-id': 'sess-b' },
      bodyBytes: jpg,
    });
    const failJob = await app.handleRequest({
      method: 'POST',
      url: '/v1/jobs?wait=true',
      headers: { 'cf-connecting-ip': '1.2.3.4', 'x-session-id': 'sess-b' },
      bodyBytes: Buffer.from(JSON.stringify({ tool: 'pdf-to-word', fileId: failPlan.fileId })),
    });
    expect(failJob.status).toBe(500);
    expect(app.r2.hasObject(failPlan.fileId)).toBe(false);
    expect(app.limiter.getDailySnapshot({ ip: '1.2.3.4', sessionId: 'sess-b', plan: 'free' }).jobs).toBe(0);
  });

  it('rate limiter blocks a 200-request burst with 429 Retry-After while isolating shared CGNAT IPs', () => {
    const now = 1_700_000_000_000;
    const limiter = new SlidingWindowRateLimiter(() => now);
    const alice = { ip: '103.50.10.20', sessionId: 'alice', plan: 'free' as const };
    const bob = { ip: '103.50.10.20', sessionId: 'bob', plan: 'free' as const };

    let saw429 = false;
    let retryAfter = 0;
    for (let i = 0; i < 200; i += 1) {
      const res = limiter.checkRequest(alice, 'api');
      if (!res.allowed) {
        saw429 = true;
        retryAfter = res.retryAfterSeconds ?? 0;
        expect(res.status).toBe(429);
        expect(res.error?.error.code).toBe('RATE_LIMITED');
      }
    }
    expect(saw429).toBe(true);
    expect(retryAfter).toBeGreaterThanOrEqual(30);

    // Bob behind the same mobile CGNAT IP is NOT blocked under normal load
    const bobCheck = limiter.checkRequest(bob, 'api');
    expect(bobCheck.allowed).toBe(true);
  });

  it('circuit breakers reject >10 MB uploads at 90% ops and 4 GB in-flight while <10 MB keeps working', () => {
    const r2 = new R2StorageManager();
    r2.seedMonthlyOps(900_000, 0); // 90% of 1,000,000 Class A ops

    expect(r2.getStatus().warn70Triggered).toBe(true);
    expect(r2.getStatus().circuitBreaker90Triggered).toBe(true);

    // >10 MB rejected politely
    const big = r2.createUploadPlan({ sizeBytes: 15 * MB, mimeType: 'application/pdf' });
    expect(big.ok).toBe(false);
    if (!big.ok) {
      expect(big.status).toBe(503);
      expect(big.error.error.code).toBe('QUEUE_BUSY');
    }

    // <10 MB still works with zero R2 ops
    const small = r2.createUploadPlan({ sizeBytes: 2 * MB, mimeType: 'image/jpeg' });
    expect(small.ok).toBe(true);
    if (small.ok) {
      expect(small.plan.mode).toBe('direct-stream');
      expect(small.plan.maxClassAOps).toBe(0);
    }

    // 4 GB in-flight cap test
    const r2Cap = new R2StorageManager();
    r2Cap.storeOutput(new Uint8Array(0), 'application/pdf');
    // Seed 3.95 GB in-flight via upload plans
    for (let i = 0; i < 8; i += 1) {
      const slot = r2Cap.createUploadPlan({ sizeBytes: 500 * MB, mimeType: 'application/pdf' });
      expect(slot.ok).toBe(true);
    }
    expect(r2Cap.getInFlightBytes()).toBe(4000 * MB);
    const overCap = r2Cap.createUploadPlan({ sizeBytes: 200 * MB, mimeType: 'application/pdf' });
    expect(overCap.ok).toBe(false);
    if (!overCap.ok) {
      expect(overCap.status).toBe(503);
      expect(overCap.error.error.code).toBe('QUEUE_BUSY');
    }
    expect(R2_CONFIG.inFlightCapBytes).toBe(4 * GB);
  });

  it('rejects executables, plain zip archives, and SSRF private URLs', async () => {
    expect(validateMagicBytes(new Uint8Array([0x4d, 0x5a, 0x90, 0x00])).ok).toBe(false);
    expect(validateMagicBytes(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]), 'bad.zip').ok).toBe(
      false,
    );
    expect(validateMagicBytes(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d])).mimeType).toBe(
      'application/pdf',
    );

    await expect(assertSafeRemoteUrl('http://127.0.0.1/secret.pdf')).rejects.toThrow();
    await expect(assertSafeRemoteUrl('http://169.254.169.254/latest/meta-data')).rejects.toThrow();
    await expect(assertSafeRemoteUrl('http://192.168.1.1/file.pdf')).rejects.toThrow();
  });
});
