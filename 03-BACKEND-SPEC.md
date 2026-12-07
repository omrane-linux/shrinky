# Backend Spec

## Tool registry (single source of truth)
`/packages/tools/registry.ts`
```ts
export type ToolDef = {
  id: 'compress-pdf' | 'compress-image' | 'compress-docx' | string;
  name: string;
  category: 'compress' | 'convert' | 'edit';
  accepts: string[];            // mime types
  clientSide: boolean;          // run in browser via WASM?
  creditCost: number;           // API/MCP credits
  options: z.ZodSchema;         // e.g. { targetKB?: number, quality?: number }
  presets: { label: string; options: object }[];
  handler: string;              // path in /packages/core
  seo: { slugPatterns: string[]; sizes?: number[]; faq: {q:string;a:string}[] };
};
```
The web app, REST routes, sitemap and MCP tools are all generated from this list.

## Compression core (`/packages/core`)
All handlers: `(buffer, { targetKB }) => { buffer, originalKB, finalKB, targetMet, notes }`

**Images (sharp):**
1. If already under target, return as is.
2. Binary search JPEG/WebP quality 95 -> 10 (max 8 iterations).
3. If still above target, downscale dimensions by 10% steps, then re-run search.
4. Stop at floor (min 200px longest side or quality 10). Return best result with `targetMet=false`.

**PDF (Ghostscript):**
1. Try presets in order: `/printer` -> `/ebook` -> `/screen`.
2. Then custom: `-dColorImageResolution` 150 -> 110 -> 72 -> 50, JPEG quality down.
3. Grayscale as last resort (flag in `notes`).
4. Return smallest achieved if target not reachable.

**DOCX (JSZip + sharp):**
1. Unzip, recompress `word/media/*` images with the image routine, rezip with max deflate.
2. Strip thumbnails and unused media.

**Converters (later):** LibreOffice headless for DOCX<->PDF, `pdftoppm` for PDF->JPG, `pdf-lib` for image->PDF, merge, split.

## REST API (`/apps/api`)
Base: `/v1`. Auth: `Authorization: Bearer <api_key>` (free web usage uses an anonymous session + IP rate limit).

| Method | Route | Purpose |
|---|---|---|
| POST | `/v1/uploads` | Get a signed R2 upload URL `{ uploadUrl, fileId }` |
| POST | `/v1/jobs` | `{ tool, fileId or fileUrl, options }` -> `{ jobId }` |
| GET | `/v1/jobs/:id` | Status `queued/processing/done/failed` + result |
| GET | `/v1/files/:id/download` | Redirect to a signed download URL |
| GET | `/v1/tools` | List tools from registry |
| GET | `/v1/usage` | Credits used / remaining |
| POST | `/v1/keys` | Create API key |
| DELETE | `/v1/keys/:id` | Revoke |
| POST | `/v1/webhooks/razorpay` | Billing events |

Job result:
```json
{ "status": "done", "originalKB": 2410, "finalKB": 187, "targetMet": true,
  "downloadUrl": "https://...", "expiresAt": "2026-12-06T19:30:00Z" }
```
Small files (< 5 MB) may be processed synchronously with `?wait=true`.

## Job pipeline
```
client -> /uploads (signed URL) -> R2
client -> /jobs -> Postgres row + BullMQ job
worker: fetch from R2 -> run core handler -> write result to R2 -> update job
client polls /jobs/:id (or SSE) -> download
input deleted right after processing; output deleted right after download or after 10 min max (see 04-LIMITS-AND-QUOTAS.md); a 1-day R2 lifecycle rule is only a backstop
```

## Database (Postgres)
```
users(id, email, plan, created_at)
api_keys(id, user_id, key_hash, label, last_used_at, revoked_at)
jobs(id, user_id null, session_id, tool, status, original_kb, final_kb, target_met, error, created_at)
usage(id, user_id, month, credits_used)
subscriptions(id, user_id, provider, plan, status, renews_at)
```
Never store file contents or file names beyond the job lifetime.

## Limits and plans
| Plan | Price | Limits |
|---|---|---|
| Free (no account needed) | Free | Same limits with or without an account. Generous file sizes, protected by rate limiting; see 04-LIMITS-AND-QUOTAS.md. API: free key allowed, same rate limits |
| Pro | Rs 99-199/mo | 200 MB, batch, no ads, 2k API calls/mo |
| Developer | Rs 499/mo+ | 5k+ calls, priority queue, webhooks |

Credits: light tool = 1, PDF compress = 2, conversion/OCR = 3-5.

## MCP server (`/apps/mcp`)
Remote, streamable HTTP, auth via API key header. Tools generated from the registry:
- `compress_image { file_url, target_kb, format? }`
- `compress_pdf { file_url, target_kb }`
- `compress_docx { file_url, target_kb }`
- `get_upload_url { filename }` (returns URL the user can upload a local file to)
- `get_usage {}`

Each returns `{ download_url, original_kb, final_kb, target_met, notes }`.
Prefer URL input; accept base64 only below 2 MB. Keep tool descriptions short and precise so the AI picks the right tool.

## Security
- Validate mime by magic bytes, not extension. Reject archives and executables.
- Run Ghostscript/LibreOffice in a sandbox (container, no network, CPU/memory/time limits, 60s timeout).
- Block SSRF on `file_url` (deny private IP ranges, max 50 MB, follow max 3 redirects).
- Rate limit by IP, session and API key. Signed URLs expire in 10 minutes.
- Hash API keys; show the key once.
- No file contents in logs or analytics.

## Deployment
- Web: Vercel or Cloudflare Pages.
- API + MCP: one container (Railway/Fly.io).
- Worker: separate container with Ghostscript, LibreOffice, sharp (scale horizontally).
- Redis (Upstash), Postgres (Supabase), R2 bucket (free tier, 1-day lifecycle backstop, app-level immediate deletion).
- CI: lint, typecheck, unit tests for handlers, deploy on main.

## Testing
- Fixture set: 5 PDFs (text, scanned, image heavy), 5 images, 3 DOCX.
- Assert `finalKB <= targetKB` when reachable, `targetMet=false` otherwise.
- Load test: 50 concurrent 10 MB PDFs, p95 under 30s.
