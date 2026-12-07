# Frontend Spec

## Goal
A first-time visitor must finish a task in **under 15 seconds, 3 clicks, no reading**.

## Anti-slop rules (mandatory, overrides any default habit)
The site must look designed by a person with taste, not generated. A utility tool should feel like a sharp, trustworthy instrument.

**Never:**
- Purple/indigo-to-blue gradients, glowing orbs, blurred blobs, or gradient text
- Glassmorphism, neon shadows, or heavy drop shadows on everything
- Emoji or generic stock icons as decoration; robot/brain/sparkle illustrations
- A hero with a floating mockup, or the identical "3 cards with icon + title + text" grid repeated down the page
- Buzzwords in copy: "revolutionize", "supercharge", "seamless", "unleash", "next-gen", "powered by AI"
- Fake testimonials, fake user counts, fake logos, lorem ipsum, "Trusted by 10,000+" without real data
- Everything rounded the same large radius, everything centered, everything the same size
- Default Inter + default Tailwind indigo, and unmodified shadcn look

**Always:**
- Commit to one clear visual direction: warm, editorial-utilitarian (paper background, ink text, one sharp accent). Strong typographic hierarchy does the work, not effects.
- Use real, specific, plain copy written like a human ("Get your photo under 50 KB for the SSC form").
- Show real numbers where it matters (file sizes in monospace) and real examples.
- Use a strict spacing scale (4/8/12/16/24/40/64) and a consistent grid; vary section layout and rhythm so the page doesn't look templated.
- Give the dropzone character (a distinct shape, texture or illustration style made for this product), since it is the hero.
- Keep decoration minimal and purposeful; every element must help the user finish the task.
- Review each page against this list before marking it done, and remove anything that looks like a template default.

## Core flow (the whole product)
```
Drop file  ->  Choose size/option (presets)  ->  Auto-process  ->  Download
```
1. **Upload:** one huge dropzone. Also paste (Ctrl+V), click, or drag from desktop. On mobile: "Choose file / Take photo".
2. **Smart detect:** file type read automatically. The page shows only relevant actions.
   - PDF -> Compress, Convert to Word, Convert to JPG, Merge, Split
   - Image -> Compress, Resize, Convert, Make PDF
   - DOCX -> Compress, Convert to PDF
3. **Options:** big preset chips, not forms. Example for compress: `Under 50 KB | 100 KB | 200 KB | 500 KB | 1 MB | Custom`. Default preselected is "Smallest good quality".
4. **Process:** starts automatically after the chip is tapped. Progress bar, no spinner-only states.
5. **Result:** before/after size, big green **Download** button, preview thumbnail, "Compress another" and "Send to email/WhatsApp" links.

## Pages
| Route | Purpose |
|---|---|
| `/` | Universal dropzone + tool grid |
| `/[tool]` | Tool page (generated from registry) e.g. `/compress-pdf` |
| `/[tool]-to-[size]` | SEO pages e.g. `/compress-pdf-to-200kb`, `/compress-image-to-50kb` |
| `/for/[exam-or-form]` | Intent pages: `/for/ssc-photo-signature`, `/for/neet-form`, `/for/passport` |
| `/pricing` | Free / Pro / API |
| `/mcp` | "Use in Claude/Cursor" setup guide with copy-paste config |
| `/dashboard` | Usage, API keys, billing |
| `/privacy`, `/terms`, `/blog` | Trust + SEO |

All tool and SEO pages share ONE template filled from the registry (title, H1, description, accepted types, presets, FAQ, schema.org markup).

## Homepage layout (top to bottom)
1. Header: logo, All tools menu, Pricing, MCP, Login. Minimal.
2. Hero: H1 "Compress, convert and edit files. Free." Subtext one line. **Giant dropzone** (min 320px tall desktop, full width mobile).
3. Chips under dropzone: `Compress PDF` `Compress Image` `PDF to Word` `Image to PDF` `Merge PDF` (clicking one pre-selects the tool, then asks for file).
4. Trust strip: "Files never leave your browser" (for client tools) / "Deleted right after you download" (server tools), no sign-up needed.
5. Tool grid (cards with icon, name, one-line benefit).
6. "Popular for forms": links to intent pages (exam photo, signature, Aadhaar etc.).
7. How it works: 3 steps with icons.
8. FAQ + footer.

## Components (build in `/packages/ui`)
`Dropzone`, `FileCard`, `PresetChips`, `ProgressBar`, `ResultPanel`, `BeforeAfterSize`, `ToolGrid`, `ToolCard`, `SeoPageTemplate`, `FaqAccordion`, `AdSlot`, `PricingTable`, `ApiKeyManager`, `UsageChart`, `Toast`, `ErrorState`.

## States to design (do not skip)
- Empty, drag-over, uploading, processing (with %), success, target-not-reachable ("Smallest we could reach is 83 KB. Download it or try a different option"), unsupported file, file too large (suggest Pro), network error with Retry, password-protected PDF (ask for password).

## Design system
- **Style:** editorial-utilitarian. Warm paper background, ink text, one sharp accent, thin ink borders, flat surfaces. No clutter, no popups.
- **Colors:** Background `#FAF7F2` (paper), Surface `#FFFFFF`, Text `#16130F` (ink), Muted `#6B655C`, Border `#16130F` at 12-20% opacity, Accent `#E8481C` (vermilion, used only for primary action and key highlights), Success `#1F8A4C`, Warning `#B7791F`, Error `#B42318`. Dark mode via CSS variables (ink background, paper text, same accent).
- **Fonts:** Headings Bricolage Grotesque, body Instrument Sans, file sizes/numbers JetBrains Mono. Base 16px, H1 44px desktop / 32px mobile, tight letter-spacing on headings.
- **Radius:** 12px cards, 16px dropzone. Dashed 2px border on dropzone.
- **Buttons:** min height 48px (touch friendly). One primary button per screen.
- **Motion:** subtle only (150-200ms). Dropzone pulses on drag-over. Progress bar animates.
- **Icons:** lucide-react.

## UX rules
- No sign-up wall for free tools. Ever.
- No more than one decision per screen.
- Large tap targets; works one-handed on mobile.
- Show real file name and size on the card so the user trusts it got the right file.
- Result page keeps the user's file name: `report-compressed.pdf`.
- Support multiple files with a queue; show a "Download all (zip)" option.
- Keyboard accessible, labelled inputs, 4.5:1 contrast, `prefers-reduced-motion` respected.
- Languages: English first; structure copy for i18n so Hindi can be added.

## Microcopy
- Dropzone: "Drop your file here, or tap to choose"
- Subtext: "PDF, JPG, PNG, Word. Up to 25 MB free."
- Processing: "Shrinking your file..."
- Success: "Done! Your file is 187 KB (was 2.4 MB)."
- Failure: "We couldn't reach 10 KB, but got it down to 83 KB."

## Performance and SEO
- Core Web Vitals: LCP < 2s. Lazy-load WASM only when a file is dropped.
- SSG for all tool/SEO pages. Sitemap generated from the registry. Canonical URLs.
- JSON-LD: `SoftwareApplication` + `FAQPage`.
- Ad slots reserved with fixed height (no layout shift), never above the dropzone.

## Monetization UI
- Free: 25 MB limit, 1 file at a time (3 in queue), small ads.
- Pro nudge appears only after success ("Need batch or bigger files? Go Pro").
- `/mcp` page: copy button for config + "Get API key" CTA.

## Acceptance checklist
- [ ] Task finished in <= 3 clicks from homepage
- [ ] Works on a 360px wide phone
- [ ] All states above implemented
- [ ] Lighthouse: Performance >= 90, SEO >= 95, Accessibility >= 95
- [ ] New tool appears on site automatically after adding it to the registry
