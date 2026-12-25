import type { NextConfig } from "next";

const config: NextConfig = {
  poweredByHeader: false,
  images: { qualities: [75, 84] },
  turbopack: { root: import.meta.dirname },
  async headers() {
    const longLived = [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }];
    return [
      { source: "/flats/:path*", headers: longLived },
      { source: "/tex/:path*", headers: longLived },
      { source: "/skyline/:path*", headers: longLived },
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
};
export default config;
