import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@altananetwork/sdk', '@celo/attribution-tags'],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
