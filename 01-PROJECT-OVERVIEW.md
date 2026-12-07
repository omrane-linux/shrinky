# Project Overview: File Tools Platform (working name: ShrinkTo)

## One-liner
A free, zero-learning-curve website where anyone uploads a file and gets it compressed, converted or edited. A paid API and MCP server let AI agents do the same.

## Principles
1. **Upload first, choose later.** The user never hunts for a tool. Drop a file, the site offers the right actions.
2. **Exact-size compression** ("under 200 KB") is the signature feature.
3. **Privacy:** light tools run in the browser (WASM). Server tools delete files immediately after processing and download (10 minutes max). Say so on the page.
4. **Everything is a tool plugin.** Adding a tool = one handler + one registry entry. Web page, SEO pages, REST route and MCP tool are generated from the registry.
5. **Mobile first.** Most Indian users are on phones.

## Stack
| Layer | Choice |
|---|---|
| Web | Next.js (App Router) + TypeScript + Tailwind + shadcn/ui |
| Client compression | browser-image-compression, pdf-lib, Ghostscript WASM |
| API | Node + Fastify + TypeScript |
| Workers | BullMQ + Redis; Ghostscript, sharp, LibreOffice (converters), JSZip |
| Storage | Cloudflare R2 free tier (signed URLs, immediate app-level deletion, 1-day lifecycle backstop) |
| DB/Auth | Postgres (Supabase) + Supabase Auth |
| Payments | Razorpay (India), Lemon Squeezy (global) |
| MCP | Official TypeScript MCP SDK, streamable HTTP |
| Analytics | Plausible, Google Search Console |
| Hosting | Vercel/Cloudflare Pages (web), Railway/Fly.io/VPS (api + workers) |

## Monorepo structure
```
/apps
  /web            Next.js site
  /api            Fastify REST API
  /worker         BullMQ job processors
  /mcp            MCP server (thin wrapper over api)
/packages
  /tools          tool registry (single source of truth)
  /core           compression/conversion handlers (pure functions)
  /ui             shared components + design tokens
  /types          shared TS types and zod schemas
/docs             these md files
```

## Build order
1. **Phase 1 (wk 2-3):** web + client-side image compressor to target KB + 20 SEO pages.
2. **Phase 2 (wk 4-5):** api + worker + R2; server PDF + DOCX compression.
3. **Phase 3 (wk 6-7):** API keys, rate limits, MCP server.
4. **Phase 4 (wk 8-9):** accounts, billing, usage dashboard.
5. **Phase 5 (wk 10+):** converters, merge/split, more tools, scale SEO pages.

## Environment variables
```
DATABASE_URL=
REDIS_URL=
R2_ACCOUNT_ID= R2_ACCESS_KEY= R2_SECRET_KEY= R2_BUCKET=
SUPABASE_URL= SUPABASE_ANON_KEY= SUPABASE_SERVICE_KEY=
RAZORPAY_KEY_ID= RAZORPAY_KEY_SECRET=
LEMONSQUEEZY_API_KEY=
PUBLIC_SITE_URL=
```

## Rules for the coding agent
- Read 02-FRONTEND-SPEC.md and 03-BACKEND-SPEC.md before writing code.
- Never hardcode a tool in a page. Read from `/packages/tools`.
- Handlers in `/packages/core` are pure and testable: `(input, options) => result`.
- Every tool returns `{ originalKB, finalKB, targetMet, url }`.
- Add tests for the target-size search (binary search must converge within 8 iterations).
- Keep files in memory or temp storage only; never log file contents.
