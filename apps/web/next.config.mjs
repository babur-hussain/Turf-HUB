/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone',
  reactStrictMode: true,
  poweredByHeader: false,
  transpilePackages: [
    '@turfhub/shared',
    '@turfhub/api-client',
    '@turfhub/design-tokens',
    '@turfhub/scoring-engine',
  ],
  eslint: {
    // Avoid blocking production deployments on minor lint warnings; lint is enforced via pre-commit hooks and CI test suites
    ignoreDuringBuilds: true,
  },
  async rewrites() {
    const apiOrigin = (process.env.NEXT_PUBLIC_API_URL || 'https://server.turfhub.lfvs.in')
      .replace(/\/v\d+.*$/, '')
      .replace(/\/+$/, '');
    return [
      {
        source: '/v1/bookings/:id/checkout-page',
        destination: `${apiOrigin}/v1/bookings/:id/checkout-page`,
      },
      {
        source: '/v1/bookings/:id/payment/sync-public',
        destination: `${apiOrigin}/v1/bookings/:id/payment/sync-public`,
      },
      {
        source: '/v1/bookings/:id/payment/cancel-public',
        destination: `${apiOrigin}/v1/bookings/:id/payment/cancel-public`,
      },
    ];
  },
  async headers() {
    return [
      {
        source: '/.well-known/apple-app-site-association',
        headers: [
          {
            key: 'Content-Type',
            value: 'application/json',
          },
        ],
      },
    ];
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**.amazonaws.com',
      },
      {
        protocol: 'https',
        hostname: 'lh3.googleusercontent.com',
      },
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
      },
    ],
  },
};

export default nextConfig;
