import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

const base = process.env["VITE_BASE"] ?? "/tabulith-gsm/";

export default defineConfig({
  base,
  define: {
    __APP_VERSION__: JSON.stringify(process.env["npm_package_version"] ?? "1.0.0"),
  },
  plugins: [
    react(),
    VitePWA({
      registerType: "prompt",
      injectRegister: false,
      includeAssets: ["favicon.svg", "icons/*.png"],
      manifest: {
        name: "Tabulith GSM",
        short_name: "Tabulith GSM",
        description:
          "Turkcell PDF ve Vodafone XLSX GSM kayıtlarını cihazınızda inceleyen, bilirkişi raporu taslağı üreten yerel uygulama.",
        lang: "tr-TR",
        dir: "ltr",
        start_url: ".",
        scope: ".",
        id: ".",
        display: "standalone",
        orientation: "any",
        background_color: "#f4f6fa",
        theme_color: "#12224a",
        categories: ["productivity", "utilities"],
        icons: [
          { src: "icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
          { src: "icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
          {
            src: "icons/icon-maskable-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
      },
      workbox: {
        cacheId: "tabulith-gsm",
        // Yalnız uygulama kabuğu (statik dosyalar) önbelleğe alınır. Kaynak PDF/XLSX,
        // çıkarılan kayıtlar ve üretilen raporlar hiçbir zaman Cache Storage'a yazılmaz.
        globPatterns: ["**/*.{js,mjs,css,html,svg,png,ico,webmanifest,json,pfb,ttf,woff2}"],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        navigateFallback: "index.html",
        navigateFallbackDenylist: [/^\/tabulith-gsm\/pdfjs\//],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: false,
        runtimeCaching: [
          {
            // PDF.js standart yazı tipi verileri: aynı origin, yalnız statik varlık.
            urlPattern: /\/pdfjs\/standard_fonts\/.*\.pfb$/,
            handler: "CacheFirst",
            options: {
              cacheName: "tabulith-gsm-pdfjs-v1",
              cacheableResponse: { statuses: [0, 200] },
              expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 365 },
            },
          },
        ],
      },
    }),
  ],
  worker: {
    format: "es",
  },
  build: {
    target: "es2022",
    sourcemap: false,
    chunkSizeWarningLimit: 1500,
  },
  server: {
    allowedHosts: [".all-hands.dev", "localhost", "127.0.0.1"],
    port: 5173,
  },
  preview: {
    allowedHosts: [".all-hands.dev", "localhost", "127.0.0.1"],
    port: 4173,
  },
});
