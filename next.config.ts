import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Dinamik, veritabanına bağlı bir yönetim paneli: her istek taze veri.
  // Cache Components kapalı tutuluyor; gerektiğinde tek tek açılır.
  cacheComponents: false,
  // WhatsApp sayfası 16 MB'a kadar fotoğraf/video/belge yükler; proxy gövdeyi bu sınıra kadar tamponlar (varsayılan 10 MB)
  experimental: { proxyClientMaxBodySize: "20mb" },
  // iMac'teki kendini güncelleme yeni sürümü ayrı klasörde derler, başarılıysa .next ile değiştirir
  distDir: process.env.BAMBOO_DIST_DIR || ".next",
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  images: {
    remotePatterns: [{ protocol: "https", hostname: "*.supabase.co" }],
  },
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }],
      },
    ];
  },
};

export default nextConfig;
