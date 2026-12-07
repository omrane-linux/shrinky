import { ImageResponse } from 'next/og';

export const dynamic = 'force-static';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const alt = 'ShrinkTo — Free PDF & Image Compression Tools';

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          height: '100%',
          width: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          backgroundColor: '#FAF7F2',
          padding: '64px',
          color: '#16130F',
          fontFamily: 'system-ui, sans-serif',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          <div
            style={{
              width: '52px',
              height: '52px',
              borderRadius: '12px',
              backgroundColor: '#E8481C',
              color: '#FFFFFF',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '26px',
              fontWeight: 700,
            }}
          >
            S→
          </div>
          <span style={{ fontSize: '34px', fontWeight: 700 }}>ShrinkTo</span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', maxWidth: '960px' }}>
          <div style={{ fontSize: '64px', fontWeight: 700, lineHeight: 1.08 }}>
            Every PDF &amp; image tool in one place.
          </div>
          <div style={{ fontSize: '28px', color: '#6B655C', lineHeight: 1.35 }}>
            Compress images to exact KB limits (50 KB, 100 KB, 200 KB) and merge PDFs locally in your browser. Free, no sign-up.
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            gap: '28px',
            fontSize: '22px',
            color: '#16130F',
            borderTop: '2px solid rgba(22,19,15,0.14)',
            paddingTop: '24px',
          }}
        >
          <span>Browser-first privacy</span>
          <span>•</span>
          <span>Exact-KB binary search</span>
          <span>•</span>
          <span>38 PDF &amp; Image tools</span>
        </div>
      </div>
    ),
    { ...size },
  );
}
