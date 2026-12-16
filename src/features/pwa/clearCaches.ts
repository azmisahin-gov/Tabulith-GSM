/**
 * Yalnız bu uygulamanın kendi önbelleklerini temizler.
 *
 * Aynı `github.io` alanında barındırılan başka uygulamaların Cache Storage
 * kayıtlarına dokunulmaz; temizlik yalnız `tabulith-gsm` önekiyle sınırlıdır.
 */
export const APP_CACHE_PREFIX = "tabulith-gsm";

export async function clearAppCaches(): Promise<string[]> {
  if (typeof caches === "undefined") return [];
  const names = await caches.keys();
  const own = names.filter((name) => name.startsWith(APP_CACHE_PREFIX));
  await Promise.all(own.map((name) => caches.delete(name)));
  return own;
}

export async function listAppCaches(): Promise<string[]> {
  if (typeof caches === "undefined") return [];
  const names = await caches.keys();
  return names.filter((name) => name.startsWith(APP_CACHE_PREFIX));
}
