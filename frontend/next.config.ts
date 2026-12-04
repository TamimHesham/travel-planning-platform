import type { NextConfig } from "next";

// The browser always talks to the frontend's own origin (/api/*). Next.js
// forwards those requests to the NestJS backend, so the backend's httpOnly
// auth cookies are first-party and never readable from JavaScript (ACC-19).
const API_URL = process.env.API_URL ?? "http://localhost:3000";

const nextConfig: NextConfig = {
  // We use the classic rendering model (route segment config: `dynamic`,
  // `revalidate`) so every page states its strategy explicitly — see README.
  cacheComponents: false,
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${API_URL}/api/:path*` }];
  },
  images: { unoptimized: true },
  turbopack: {
    rules: {
      '*.css': { loaders: ['@tailwindcss/turbopack'], as: '*.css' },
    },
  },
};

export default nextConfig;
