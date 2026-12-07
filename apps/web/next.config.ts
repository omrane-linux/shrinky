import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  output: 'export',
  images: {
    unoptimized: true,
  },
  devIndicators: false,
  poweredByHeader: false,
  transpilePackages: ['@shrinkto/ui', '@shrinkto/core', '@shrinkto/tools', '@shrinkto/types'],
};

export default nextConfig;
