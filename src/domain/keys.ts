/**
 * Numara karşılaştırma anahtarı.
 *
 * Ham değer hiçbir zaman değiştirilmez. Yalnız iki numaranın aynı abone hattını
 * gösterip göstermediğini anlamak için numara planına göre sadeleştirilmiş bir
 * anahtar üretilir: ülke kodu (90) ve baştaki sıfır kaldırılır. Böylece
 * "0532…", "532…" ve "+90532…" aynı hattı gösterir.
 */
export function lineKeyOf(raw: string | null, e164: string | null): string | null {
  const source = e164 !== null && e164 !== "" ? e164 : raw;
  if (source === null) return null;
  let digits = source.replace(/\D/g, "");
  if (digits === "") return null;
  if (digits.length > 11 && digits.startsWith("90")) digits = digits.slice(2);
  if (digits.length >= 11 && digits.startsWith("0")) digits = digits.slice(1);
  return digits;
}

/**
 * Karşılaştırma anahtarından E.164 biçimi üretir.
 *
 * Desteklenen profiller Türkiye numaralarını 10 haneli ulusal biçimde
 * sakladığı için 10 haneli anahtarlar +90 ile ülke koduna tamamlanır.
 */
export function e164OfLineKey(key: string): string | null {
  if (!/^\d{10,15}$/.test(key)) return null;
  return key.length === 10 ? `+90${key}` : `+${key}`;
}

/** Görüntüleme için numarayı kaynaktaki biçimiyle korur; boşsa tire döner. */
export function displayNumber(raw: string | null, e164: string | null): string {
  if (raw !== null && raw.trim() !== "") return raw.trim();
  if (e164 !== null && e164 !== "") return e164;
  return "—";
}
