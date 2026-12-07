# Limits, Rate Limiting and Storage Spec (Cloudflare R2 free tier)

## Philosophy
- File limits are generous but sized for one worker and the R2 free tier.
- **Files are deleted immediately.** We never keep user files. Less storage, less load, better privacy.
- Rate limiting protects the service from abusers so normal users are never blocked.
- No separate anonymous plan: visitors without an account are on `free`. Plans: `free`, `pro`, `developer`.
- All numbers live in ONE config and can be tuned without code changes.

## Cloudflare R2 free tier (verified Dec 2026, resets monthly)
| Resource | Free per month | Notes |
|---|---|---|
| Storage (Standard) | 10 GB-month | Billed as average over the month, so files that live minutes cost almost nothing |
| Class A ops (writes, list) | 1,000,000 | PutObject, each multipart part, CreateMultipartUpload, CompleteMultipartUpload, ListObjects |
| Class B ops (reads) | 10,000,000 | GetObject, HeadObject |
| Egress | Free | No bandwidth charge |
| DeleteObject / AbortMultipartUpload | Free | Delete as much as needed |

Free tier applies to Standard storage only. Use Standard, not Infrequent Access.

## Deletion rules (mandatory)
1. **Input file:** delete from R2 and from worker disk the moment processing finishes, on success AND on failure (use `finally`).
2. **Output file:** delete right after the download completes (or after the user presses Download and the signed URL is used once). Hard maximum lifetime: **10 minutes** after the job is done.
3. **Sweeper:** a repeating job every 2 minutes deletes any object older than its TTL. Track every object in Redis with a TTL key so we never need `ListObjects` (it is a Class A op).
4. **Lifecycle rule (backstop only):** set a bucket lifecycle rule to expire all objects after 1 day. R2 lifecycle works in day granularity, so it cannot enforce short TTLs. The app does the real deletion.
5. **Worker disk:** use a per-job temp dir (ideally tmpfs or a small ephemeral disk). Delete it in `finally`. A startup cleanup removes any leftovers.
6. Cancelled or abandoned uploads: call `AbortMultipartUpload` and delete partials after 10 minutes.
7. Logs and the database never contain file names or contents beyond the job lifetime.

UI promise (use this exact meaning in copy): "Your files are deleted from our servers right after you download them (never kept longer than 10 minutes)."

## File limits (starting values, config-driven)
```ts
export type Plan = 'free' | 'pro' | 'developer';
export type Limit = { perFileMB: number; perJobTotalMB: number; maxFiles: number };
export const LIMITS: Record<string, Record<Plan, Limit>> = {
  'compress-pdf': {
    free: { perFileMB: 120, perJobTotalMB: 1000, maxFiles: 100 },
    pro:  { perFileMB: 500, perJobTotalMB: 5000, maxFiles: 500 },
    developer: { perFileMB: 500, perJobTotalMB: 5000, maxFiles: 500 },
  },
  // same shape for every tool
};
```
| Tool group | Free per-file | Free files | Free job total | Pro per-file | Pro files |
|---|---|---|---|---|---|
| Compress image / PDF / DOCX | 120 MB | 100 | 1 GB | 500 MB | 500 |
| Merge PDF, Image to PDF | 120 MB | 200 | 1 GB | 500 MB | 1000 |
| Split, rotate, crop, watermark, page numbers, protect, unlock | 120 MB | 50 | 1 GB | 500 MB | 500 |
| PDF to JPG, PDF/A, repair | 120 MB | 50 | 1 GB | 500 MB | 500 |
| Office to PDF, PDF to Office, OCR (heavy) | 60 MB | 20 | 300 MB | 250 MB | 100 |

Client-side (WASM) tools run in the browser and never touch R2; limit only by device memory (warn above ~120 MB on phones).

## Protecting the free tier (circuit breakers)
Budget at average ~4 Class A ops per job (upload, result write, small overhead): about 250,000 jobs per month fits in the free 1M Class A ops.
- **Fewer R2 writes:** use a multipart part size of 32 MB (a 120 MB file = 4 parts + 2 control calls). Do NOT use small part sizes. Files under 10 MB skip R2: stream them straight through the API to the worker and return the result directly (zero R2 ops).
- **Never call ListObjects.** Use Redis for tracking.
- **Ops counter:** count every Class A and Class B call in Redis (`r2ops:{month}`). At 70% of free ops, show a warning to admins. At 90%, large files (>10 MB) get a friendly "busy, try again later" while small files keep working via direct streaming. Never silently run past the free tier into charges.
- **Storage counter:** track total bytes currently in R2. Hard cap on in-flight bytes: 4 GB. Above it, queue new large uploads until space frees up (it frees within minutes thanks to immediate deletion).
- Optional later: set a Cloudflare billing alert and move to paid R2 only when traffic justifies it (paid is cheap: $0.015/GB-month, $4.50 per million Class A).

## Rate limits (the main protection)
| Limit | Free | Pro | Developer |
|---|---|---|---|
| API requests per minute (per session; IP backstop is 5x) | 120 | 300 | per key: 600 |
| Uploads per minute | 20 | 60 | 200 |
| Jobs created per minute | 10 | 40 | 150 |
| Concurrent jobs running | 2 | 6 | 20 |
| Jobs per day | 500 | 10000 | 50000 |
| Data processed per day | 5 GB | 100 GB | 500 GB |
| Worker compute budget per day (CPU-seconds) | 2400 | 48000 | 240000 |
| Job timeout | 120 s | 300 s | 600 s |
| Password attempts (unlock) | 5 / hour | 20 / hour | 20 / hour |

Daily numbers are high on purpose: they stop scripts, not humans.

## How to identify a client
- Use IP (`CF-Connecting-IP`), a session cookie, and the account or API key when present.
- **India note:** mobile carriers put many users behind one shared IP (CGNAT). Never rely on IP alone. Limit per session cookie first; the per-IP limit is a looser backstop.

## Layers of protection
1. **Edge (Cloudflare):** WAF rate-limiting rules on `/v1/*`, bot fight mode, block abusive ASNs or Tor on upload routes if abuse appears.
2. **API (Redis):** sliding-window limiter (e.g. `rate-limiter-flexible`) per session, IP and key. Return `429` with `Retry-After`.
3. **Queue (BullMQ):** per-client concurrency cap and fair round-robin so one client cannot starve others. Reject new jobs when queue depth is above a safety threshold with "busy, try again in a minute".
4. **Worker:** sandbox (no network, CPU/memory/time limits). Kill at timeout. Count CPU-seconds against the client's daily budget. Limit concurrent jobs per worker by disk space (rule: concurrent jobs x 3 x max file size must fit on the disk).

## Escalation for suspicious clients
1. First 429s: "You're going a bit fast, wait 30 seconds."
2. Repeated 429s: require Cloudflare Turnstile before the next upload.
3. Continued abuse: block 1 hour, then 24 hours. Log and alert.
4. Datacenter/VPS IPs without a session cookie get about half the limits.
5. A valid paid API key bypasses captchas.

## Enforcement details
- **Client:** check size and file count on selection for instant feedback (never trusted). Dropzone subtext: "Up to 120 MB per file, up to 100 files."
- **Server:** `POST /v1/uploads` rejects declared sizes over limits (HTTP 413). Signed R2 upload URLs include `content-length-range` so oversized uploads fail at storage too. Re-check real size from the upload when creating the job.
- **MCP / `file_url`:** HEAD request first for `Content-Length`; stream with a byte counter and abort at the limit. Block SSRF (private IP ranges), max 3 redirects.
- Failed jobs (our fault) do not count toward daily limits or compute budget.

## Error shape
```json
{ "error": { "code": "RATE_LIMITED", "message": "Too many requests. Try again in 30 seconds.",
  "retryAfterSeconds": 30 } }
```
Codes: `FILE_TOO_LARGE`, `JOB_TOTAL_TOO_LARGE`, `TOO_MANY_FILES`, `RATE_LIMITED`, `DAILY_LIMIT_REACHED`, `QUEUE_BUSY`, `CAPTCHA_REQUIRED`, `UNSUPPORTED_TYPE`.
Messages are plain, name the file or limit, and say what to do next. MCP errors are short and tell the AI the next step.

## UI behavior
- Users rarely see limits. When they do, the message is specific and offers a fix ("Compress this file first", "Try again in 30 seconds").
- Show the Pro prompt only after a limit is hit or after a successful job, never as a popup before use.
- The pricing page limits table is generated from the config, never hand-typed.
- Download button: after the file is downloaded, show "File deleted from our servers." and trigger deletion immediately.
- `get_usage` (API/MCP) returns plan, daily jobs used, data processed and the file limits.

## Monitoring
- Track: requests/min, 429 rate, queue depth, bytes in R2 right now, Class A/B ops this month vs free tier, CPU-seconds per client, top 20 clients by data processed.
- Alert when R2 ops pass 70% and 90% of the free tier, when bytes in R2 exceed 3 GB, or when leftover objects older than 15 minutes exist.

## Tests
- Each file limit: just under, exactly at, just over (per-file, per-job total, file count).
- Deletion: after success, after failure, after download, after abandonment. R2 and disk must be empty within the TTL.
- Rate limiter: a burst of 200 requests from one session returns 429s with `Retry-After`; two sessions behind one IP are not blocked together under normal load.
- Circuit breakers: simulate 90% ops used (large files rejected politely, small files still work) and 4 GB in-flight (large uploads queue).
- A 120 MB multipart upload makes at most 6 Class A calls.
- Client and server limits read from the same config.

## Acceptance checklist
- [ ] No user file survives longer than 10 minutes anywhere (R2, disk, logs)
- [ ] Monthly R2 usage stays inside the free tier at expected traffic, with automatic protection if it doesn't
- [ ] Files under 10 MB use zero R2 operations
- [ ] A script hammering the API is slowed or blocked within seconds
- [ ] Shared mobile IPs do not cause false blocks
- [ ] All limits come from one config; changing a number needs no other edits
