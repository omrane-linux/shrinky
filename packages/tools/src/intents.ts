import type { IntentPageDef } from '@shrinkto/types';

export const INTENT_PAGES: IntentPageDef[] = [
  {
    slug: 'ssc-photo-signature',
    title: 'Compress Photo & Signature for SSC Form (Under 50 KB / 20 KB) — ShrinkTo',
    h1: 'Get your photo under 50 KB for the SSC form',
    description:
      'Resize and compress SSC CGL, CHSL, and MTS passport photos (20–50 KB) and signatures (10–20 KB) locally in seconds.',
    toolId: 'compress-image',
    defaultTargetKB: 50,
    maxWidth: 413,
    maxHeight: 531,
    requirements: [
      { label: 'Photo file size', value: '20 KB to 50 KB (JPG)' },
      { label: 'Signature file size', value: '10 KB to 20 KB (JPG)' },
      { label: 'Photo dimensions', value: '3.5 cm × 4.5 cm (~413 × 531 px)' },
      { label: 'Privacy', value: 'Runs locally in your browser' },
    ],
    faq: [
      {
        q: 'Which preset should I tap for an SSC photo?',
        a: 'Drop your photo and tap "Under 50 KB". ShrinkTo searches for the sharpest quality that fits under 50 KB.',
      },
      {
        q: 'What if I need my signature under 20 KB?',
        a: 'Choose Custom and enter 20 KB (or 18 KB for safety margin).',
      },
    ],
  },
  {
    slug: 'neet-form',
    title: 'Compress Photo & Postcard Photo for NEET UG Form — ShrinkTo',
    h1: 'Prepare NEET form photos under 200 KB',
    description:
      'Compress NEET passport photos (10–200 KB), postcard photos, and signatures to exact NTA upload limits.',
    toolId: 'compress-image',
    defaultTargetKB: 100,
    requirements: [
      { label: 'Passport photo', value: '10 KB to 200 KB (JPG)' },
      { label: 'Postcard photo (4"×6")', value: '10 KB to 200 KB (JPG)' },
      { label: 'Signature', value: '4 KB to 30 KB (JPG)' },
      { label: 'Privacy', value: 'Zero server upload' },
    ],
    faq: [
      {
        q: 'Does NTA accept PNG or WebP images?',
        a: 'No, NTA portals require JPEG (.jpg). ShrinkTo converts PNG or WebP inputs to JPG automatically when a KB limit is chosen.',
      },
    ],
  },
  {
    slug: 'passport',
    title: 'Compress Photo & Documents for Indian Passport Seva — ShrinkTo',
    h1: 'Shrink Passport Seva photos and scans to exact limits',
    description:
      'Fit Passport Seva photo and supporting document scans under portal KB caps without losing legibility.',
    toolId: 'compress-image',
    defaultTargetKB: 200,
    requirements: [
      { label: 'Applicant photo', value: 'Under 200 KB (JPG)' },
      { label: 'Supporting scans', value: 'Under 500 KB' },
      { label: 'Privacy', value: 'Stays on your device' },
    ],
    faq: [
      {
        q: 'Are passport photos stored anywhere?',
        a: 'Never. All image processing executes locally inside your browser.',
      },
    ],
  },
  {
    slug: 'upsc-photo',
    title: 'Compress UPSC Photo & Signature (20 KB – 300 KB) — ShrinkTo',
    h1: 'Meet UPSC OTR photo and signature rules',
    description:
      'Compress UPSC CSE/CDS photos between 20 KB and 300 KB at 350–1000 px dimensions directly in your browser.',
    toolId: 'compress-image',
    defaultTargetKB: 200,
    requirements: [
      { label: 'Photo size', value: '20 KB to 300 KB (JPG)' },
      { label: 'Pixel range', value: '350 × 350 px to 1000 × 1000 px' },
      { label: 'Signature size', value: '20 KB to 300 KB (JPG)' },
    ],
    faq: [
      {
        q: 'How do I avoid UPSC rejection for blurry photos?',
        a: 'Use the "Under 200 KB" preset rather than shrinking too aggressively—ShrinkTo keeps the highest JPEG quality that stays under 200 KB.',
      },
    ],
  },
  {
    slug: 'aadhaar-document',
    title: 'Compress Aadhaar Supporting Document Scans — ShrinkTo',
    h1: 'Shrink Aadhaar portal document images under 500 KB',
    description:
      'Reduce phone photos of address or identity documents to crisp, legible files under myAadhaar size caps.',
    toolId: 'compress-image',
    defaultTargetKB: 500,
    requirements: [
      { label: 'Image format', value: 'JPG or PNG' },
      { label: 'Target size', value: 'Under 500 KB (readable text)' },
      { label: 'Privacy', value: '100% browser-side' },
    ],
    faq: [
      {
        q: 'Will printed text on my ID stay readable?',
        a: 'Yes. At 500 KB, ShrinkTo prioritizes preserving original resolution and lowers quality only as much as needed.',
      },
    ],
  },
];
