import type { NextConfig } from 'next';

const allowedDevOrigins = ['**.run.app', '*.run.app', '127.0.0.1'];
if (process.env.APP_URL) {
  try {
    const appHost = new URL(process.env.APP_URL).hostname;
    if (appHost && !allowedDevOrigins.includes(appHost)) {
      allowedDevOrigins.push(appHost);
    }
  } catch {
    // ignore malformed APP_URL
  }
}

const nextConfig: NextConfig = {
  reactStrictMode: true,
  output: 'standalone',
  allowedDevOrigins,
  async headers() {
    return [
      {
        source: '/sw.js',
        headers: [
          { key: 'Content-Type', value: 'application/javascript; charset=utf-8' },
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Service-Worker-Allowed', value: '/' },
        ],
      },
      {
        source: '/manifest.webmanifest',
        headers: [
          { key: 'Content-Type', value: 'application/manifest+json; charset=utf-8' },
          { key: 'Cache-Control', value: 'public, max-age=0, must-revalidate' },
        ],
      },
    ];
  },
};

export default nextConfig;
