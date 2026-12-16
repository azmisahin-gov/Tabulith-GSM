import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = new URL("..", import.meta.url).pathname;

function walk(directory: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(directory)) {
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) files.push(...walk(path));
    else files.push(path);
  }
  return files;
}

const SOURCE_FILES = walk(join(ROOT, "src")).filter(
  (file) => file.endsWith(".ts") || file.endsWith(".tsx") || file.endsWith(".css"),
);

function sourceOf(path: string): string {
  return readFileSync(path, "utf8");
}

describe("Gizlilik ve ağ güvenliği (kaynak taraması)", () => {
  it("kaynak dosyalarda izleme, analitik veya hata izleme servisi yoktur", () => {
    const forbidden = [
      "google-analytics",
      "googletagmanager",
      "gtag(",
      "sentry",
      "mixpanel",
      "hotjar",
      "datadog",
      "amplitude",
      "posthog",
      "segment.io",
    ];
    for (const file of SOURCE_FILES) {
      const content = sourceOf(file).toLowerCase();
      for (const marker of forbidden) {
        expect(content, `${relative(ROOT, file)} içinde ${marker}`).not.toContain(marker);
      }
    }
  });

  it("kaynak dosyalarda harici URL sabiti yoktur", () => {
    for (const file of SOURCE_FILES) {
      const content = sourceOf(file);
      const matches = content.match(/https?:\/\/[^\s"'`)]+/g) ?? [];
      expect(matches, `${relative(ROOT, file)}: ${matches.join(", ")}`).toEqual([]);
    }
  });

  it("kayıt verisi hiçbir günlüğe yazılmaz", () => {
    for (const file of SOURCE_FILES) {
      expect(sourceOf(file), `${relative(ROOT, file)} console kullanıyor`).not.toMatch(/console\./);
    }
  });

  it("dosya içeriği hiçbir ağ API'siyle gönderilmez", () => {
    for (const file of SOURCE_FILES) {
      const content = sourceOf(file);
      expect(content).not.toContain("XMLHttpRequest");
      expect(content).not.toContain("sendBeacon");
      expect(content).not.toContain("WebSocket");
      expect(content).not.toContain("EventSource");
    }
  });

  it("tek fetch çağrısı aynı origin'deki yazı tipi varlığını okur", () => {
    const withFetch = SOURCE_FILES.filter((file) => sourceOf(file).includes("fetch("));
    expect(withFetch.map((file) => relative(ROOT, file))).toEqual(["src/workers/report.worker.ts"]);
    const content = sourceOf(join(ROOT, "src/workers/report.worker.ts"));
    expect(content).toContain("loadFont");
    expect(content).toMatch(/fetch\(url\)/);
  });

  it("Service Worker yalnız uygulama kabuğunu önbelleğe alır ve kendi ad alanını kullanır", () => {
    const vite = sourceOf(join(ROOT, "vite.config.ts"));
    expect(vite).toContain('base = process.env["VITE_BASE"] ?? "/Tabulith-GSM/"');
    expect(vite).toContain('start_url: "."');
    expect(vite).toContain('scope: "."');
    expect(vite).toContain('cacheId: "tabulith-gsm"');
    // Kaynak dosya, kayıt veya rapor önbelleğe alınmaz: runtime caching yalnız
    // PDF.js standart yazı tipi varlıkları için tanımlıdır.
    const runtimeCacheNames = [...vite.matchAll(/cacheName: "([^"]+)"/g)].map((match) => match[1]);
    for (const name of runtimeCacheNames) {
      expect(name).toMatch(/^tabulith-gsm-/);
    }
  });

  it("önbellek temizliği yalnız kendi önekine dokunur", () => {
    const content = sourceOf(join(ROOT, "src/features/pwa/clearCaches.ts"));
    expect(content).toContain('APP_CACHE_PREFIX = "tabulith-gsm"');
    expect(content).toContain("startsWith(APP_CACHE_PREFIX)");
    expect(content).not.toMatch(/caches\.delete\(name\);\s*$/m);
  });

  it("depoda gerçek kayıt veya kaynak dosya tutulmaz", () => {
    const ignore = sourceOf(join(ROOT, ".gitignore"));
    expect(ignore).toContain("vendor/");
    expect(ignore).toContain("dist/");
    const fixtureFiles = walk(join(ROOT, "tests/fixtures")).map((file) => relative(ROOT, file));
    for (const file of fixtureFiles) {
      expect(file.endsWith(".ts"), `${file} veri dosyası olmamalı`).toBe(true);
    }
  });
});
