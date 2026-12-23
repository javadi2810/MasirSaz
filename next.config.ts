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
};

export default nextConfig;
