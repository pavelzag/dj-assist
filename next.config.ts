import type { NextConfig } from 'next';

const config: NextConfig = {
  reactStrictMode: false,
  output: 'standalone',
  // next/image is not used, and the packaged app ships without sharp.
  images: { unoptimized: true },
};

export default config;
