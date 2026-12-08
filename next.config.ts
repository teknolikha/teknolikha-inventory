import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // A restored build cache served a stale compiled globals.css, so new
    // Tailwind classes were missing in production. Always build CSS fresh.
    turbopackFileSystemCacheForBuild: false,
  },
};

export default nextConfig;
