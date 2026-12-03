import type { NextConfig } from "next";
import { HTML_METADATA_BOTS } from './lib/crawler-policy';
import { APP_HOST_PATTERN, APP_PRIVATE_HEADERS } from './lib/app-origin';

const nextConfig: NextConfig = {
  // The music worker loads TS in Node; bundling its native esbuild loader
  // makes Turbopack try to compile esbuild's platform binaries and README.
  serverExternalPackages: ["tsx", "esbuild"],
  // Loopback aliases used by local browser tests; never allow arbitrary origins.
  allowedDevOrigins: ["localhost", "127.0.0.1"],
  poweredByHeader: false,
  compress: true,
  // AI/search fetchers receive complete <head> metadata without executing JS;
  // ordinary visitors retain streaming metadata and fast initial rendering.
  htmlLimitedBots: HTML_METADATA_BOTS,
  async rewrites() {
    return [{ source: '/sitemap-:id(\\d+).xml', destination: '/sitemap/:id.xml' }];
  },
  async headers() {
    return [
      {
        source: "/apps/releases/:path*",
        headers: [
          { key: "Content-Type", value: "application/vnd.android.package-archive" },
          { key: "Content-Disposition", value: "attachment" },
          { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }, { key: "Content-Type", value: "application/javascript; charset=utf-8" }] },
      {
        source: "/fonts/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
      {
        source: "/brand/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=()" },
        ],
      },
      { source: '/:path*', has: [{ type: 'host', value: APP_HOST_PATTERN }], headers: APP_PRIVATE_HEADERS },
    ];
  },
};

export default nextConfig;
