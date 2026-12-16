/**
 * Numara karşılaştırma anahtarı.
 *
 * Ham değer hiçbir zaman değiştirilmez; yalnız iki numaranın aynı hat olup
 * olmadığını anlamak için rakamlardan oluşan bir anahtar üretilir.
 */
export function lineKeyOf(raw: string | null, e164: string | null): string | null {
  if (e164 !== null && e164 !== "") return e164.replace(/\D/g, "");
  if (raw === null) return null;
  const digits = raw.replace(/\D/g, "");
  return digits === "" ? null : digits;
}

/** Görüntüleme için numarayı kaynaktaki biçimiyle korur; boşsa tire döner. */
export function displayNumber(raw: string | null, e164: string | null): string {
  if (raw !== null && raw.trim() !== "") return raw.trim();
  if (e164 !== null && e164 !== "") return e164;
  return "—";
}
