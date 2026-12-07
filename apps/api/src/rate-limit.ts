import { RATE_LIMITS, makeApiError } from '@shrinkto/tools';
import type { ApiErrorShape, Plan } from '@shrinkto/types';

export interface ClientIdentity {
  sessionId?: string;
  ip: string;
  apiKeyId?: string;
  plan: Plan;
  isDatacenterIp?: boolean;
  turnstileToken?: string;
  hasPaidApiKey?: boolean;
}

export interface RateCheckResult {
  allowed: boolean;
  status: number;
  retryAfterSeconds?: number;
  error?: ApiErrorShape;
}

interface DailyCounters {
  dayKey: string;
  jobs: number;
  dataBytes: number;
  cpuSeconds: number;
}

interface EscalationState {
  recent429Timestamps: number[];
  blockedUntilMs: number;
  blockCount: number;
  requiresTurnstile: boolean;
}

function dayKeyUtc(nowMs: number): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

/**
 * Sliding-window rate limiter + daily quotas + Turnstile/block escalation (04-LIMITS-AND-QUOTAS.md).
 * Limits per session cookie (or API key) first; IP uses a looser 5x backstop for CGNAT safety.
 */
export class SlidingWindowRateLimiter {
  private readonly windows = new Map<string, number[]>();
  private readonly daily = new Map<string, DailyCounters>();
  private readonly escalation = new Map<string, EscalationState>();
  private readonly activeJobs = new Map<string, number>();
  private readonly nowFn: () => number;

  constructor(nowFn: () => number = () => Date.now()) {
    this.nowFn = nowFn;
  }

  private primarySubject(client: ClientIdentity): string {
    if (client.apiKeyId) return `key:${client.apiKeyId}`;
    if (client.sessionId) return `sess:${client.sessionId}`;
    return `ip-anon:${client.ip}`;
  }

  private multiplier(client: ClientIdentity): number {
    if (!client.sessionId && !client.apiKeyId && client.isDatacenterIp) {
      return 0.5;
    }
    return 1;
  }

  private pruneAndCheck(bucketKey: string, limit: number, windowMs: number, now: number): {
    ok: boolean;
    retryAfterSeconds: number;
  } {
    const timestamps = this.windows.get(bucketKey) ?? [];
    const cutoff = now - windowMs;
    const active = timestamps.filter((t) => t > cutoff);
    if (active.length >= limit) {
      this.windows.set(bucketKey, active);
      const oldest = active[0] ?? now;
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
      return { ok: false, retryAfterSeconds };
    }
    active.push(now);
    this.windows.set(bucketKey, active);
    return { ok: true, retryAfterSeconds: 0 };
  }

  private getOrInitEscalation(subject: string): EscalationState {
    let state = this.escalation.get(subject);
    if (!state) {
      state = {
        recent429Timestamps: [],
        blockedUntilMs: 0,
        blockCount: 0,
        requiresTurnstile: false,
      };
      this.escalation.set(subject, state);
    }
    return state;
  }

  private record429(subject: string, now: number): void {
    const st = this.getOrInitEscalation(subject);
    st.recent429Timestamps = st.recent429Timestamps.filter((t) => t > now - 10 * 60_000);
    st.recent429Timestamps.push(now);

    if (st.recent429Timestamps.length >= 3) {
      st.requiresTurnstile = true;
    }
    if (st.recent429Timestamps.length >= 8) {
      st.blockCount += 1;
      const blockDurationMs = st.blockCount >= 2 ? 24 * 60 * 60_000 : 60 * 60_000;
      st.blockedUntilMs = now + blockDurationMs;
    }
  }

  public checkRequest(
    client: ClientIdentity,
    kind: 'api' | 'upload' | 'job' | 'unlock',
  ): RateCheckResult {
    const now = this.nowFn();
    const subject = this.primarySubject(client);
    const esc = this.getOrInitEscalation(subject);

    if (esc.blockedUntilMs > now) {
      const retry = Math.max(1, Math.ceil((esc.blockedUntilMs - now) / 1000));
      return {
        allowed: false,
        status: 429,
        retryAfterSeconds: retry,
        error: makeApiError(
          'RATE_LIMITED',
          `Too many requests. Try again in ${retry} seconds.`,
          retry,
        ),
      };
    }

    if (kind === 'upload' && esc.requiresTurnstile && !client.hasPaidApiKey && !client.turnstileToken) {
      return {
        allowed: false,
        status: 403,
        error: makeApiError(
          'CAPTCHA_REQUIRED',
          'Please complete the Turnstile verification check before uploading.',
        ),
      };
    }

    const cfg = RATE_LIMITS[client.plan];
    const mult = this.multiplier(client);

    const windowMs = kind === 'unlock' ? 60 * 60_000 : 60_000;
    const baseLimit =
      kind === 'api'
        ? cfg.requestsPerMin
        : kind === 'upload'
          ? cfg.uploadsPerMin
          : kind === 'job'
            ? cfg.jobsPerMin
            : cfg.passwordAttemptsPerHour;

    const sessionLimit = Math.max(1, Math.floor(baseLimit * mult));
    const sessionRes = this.pruneAndCheck(`${subject}:${kind}`, sessionLimit, windowMs, now);
    if (!sessionRes.ok) {
      this.record429(subject, now);
      const retry = Math.max(30, sessionRes.retryAfterSeconds);
      return {
        allowed: false,
        status: 429,
        retryAfterSeconds: retry,
        error: makeApiError(
          'RATE_LIMITED',
          `You're going a bit fast, wait ${retry} seconds.`,
          retry,
        ),
      };
    }

    // Looser per-IP backstop (5x) so shared mobile CGNAT IPs never false-block distinct sessions
    const ipLimit = Math.max(1, Math.floor(baseLimit * cfg.ipBackstopMultiplier));
    const ipRes = this.pruneAndCheck(`ip:${client.ip}:${kind}`, ipLimit, windowMs, now);
    if (!ipRes.ok) {
      this.record429(`ip:${client.ip}`, now);
      return {
        allowed: false,
        status: 429,
        retryAfterSeconds: ipRes.retryAfterSeconds,
        error: makeApiError(
          'RATE_LIMITED',
          `Too many requests from this network. Try again in ${ipRes.retryAfterSeconds} seconds.`,
          ipRes.retryAfterSeconds,
        ),
      };
    }

    return { allowed: true, status: 200 };
  }

  private getDailyRecord(subject: string, now: number): DailyCounters {
    const today = dayKeyUtc(now);
    let rec = this.daily.get(subject);
    if (!rec || rec.dayKey !== today) {
      rec = { dayKey: today, jobs: 0, dataBytes: 0, cpuSeconds: 0 };
      this.daily.set(subject, rec);
    }
    return rec;
  }

  public checkDailyAndConcurrency(
    client: ClientIdentity,
    incomingBytes: number,
  ): RateCheckResult {
    const now = this.nowFn();
    const subject = this.primarySubject(client);
    const cfg = RATE_LIMITS[client.plan];
    const mult = this.multiplier(client);

    const running = this.activeJobs.get(subject) ?? 0;
    const maxConcurrent = Math.max(1, Math.floor(cfg.concurrentJobs * mult));
    if (running >= maxConcurrent) {
      return {
        allowed: false,
        status: 429,
        retryAfterSeconds: 10,
        error: makeApiError(
          'QUEUE_BUSY',
          `You have ${running} jobs already running (limit ${maxConcurrent}). Wait a moment and try again.`,
          10,
        ),
      };
    }

    const rec = this.getDailyRecord(subject, now);
    const maxJobs = Math.max(1, Math.floor(cfg.jobsPerDay * mult));
    const maxDataBytes = cfg.dataPerDayGB * 1024 * 1024 * 1024 * mult;
    const maxCpu = cfg.cpuSecondsPerDay * mult;

    if (rec.jobs >= maxJobs) {
      return {
        allowed: false,
        status: 429,
        error: makeApiError(
          'DAILY_LIMIT_REACHED',
          `Daily job limit (${maxJobs}) reached for today. Try again tomorrow or upgrade your plan.`,
        ),
      };
    }
    if (rec.dataBytes + incomingBytes > maxDataBytes) {
      return {
        allowed: false,
        status: 429,
        error: makeApiError(
          'DAILY_LIMIT_REACHED',
          `Daily data budget (${cfg.dataPerDayGB} GB) reached. Try again tomorrow or upgrade your plan.`,
        ),
      };
    }
    if (rec.cpuSeconds >= maxCpu) {
      return {
        allowed: false,
        status: 429,
        error: makeApiError(
          'DAILY_LIMIT_REACHED',
          'Daily worker compute budget reached. Try again tomorrow or upgrade your plan.',
        ),
      };
    }

    return { allowed: true, status: 200 };
  }

  public acquireJobSlot(client: ClientIdentity): void {
    const subject = this.primarySubject(client);
    this.activeJobs.set(subject, (this.activeJobs.get(subject) ?? 0) + 1);
  }

  public releaseJobSlot(client: ClientIdentity): void {
    const subject = this.primarySubject(client);
    const cur = this.activeJobs.get(subject) ?? 0;
    this.activeJobs.set(subject, Math.max(0, cur - 1));
  }

  /**
   * Records daily usage only when a job succeeds (or fails due to user input).
   * Failures caused by ShrinkTo do NOT count toward daily limits or compute budget.
   */
  public recordJobUsage(
    client: ClientIdentity,
    bytesProcessed: number,
    cpuSeconds: number,
    failedByUs: boolean,
  ): void {
    if (failedByUs) return;
    const now = this.nowFn();
    const subject = this.primarySubject(client);
    const rec = this.getDailyRecord(subject, now);
    rec.jobs += 1;
    rec.dataBytes += Math.max(0, bytesProcessed);
    rec.cpuSeconds += Math.max(0, cpuSeconds);
  }

  public getDailySnapshot(client: ClientIdentity): DailyCounters {
    return { ...this.getDailyRecord(this.primarySubject(client), this.nowFn()) };
  }
}
