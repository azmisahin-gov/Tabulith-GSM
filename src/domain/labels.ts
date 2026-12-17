import { describeWarning } from "@tabulith/record-schema";
import type { ExportDirection, ExportRecordType, ExportTimezoneSource } from "@tabulith/record-schema";
import type { OperatorId } from "./types";

export const OPERATOR_LABELS: Record<OperatorId, string> = {
  turkcell: "Turkcell",
  vodafone: "Vodafone",
};

export const RECORD_TYPE_LABELS: Record<ExportRecordType, string> = {
  sesli: "Sesli arama",
  sms: "SMS",
  mms: "MMS",
  veri: "Veri",
  diger: "Diğer",
  bilinmiyor: "Bilinmiyor",
};

export const DIRECTION_LABELS: Record<ExportDirection, string> = {
  gelen: "Gelen",
  giden: "Giden",
  yonlendirilen: "Yönlendirilen",
  bilinmiyor: "Bilinmiyor",
  uygulanamaz: "Uygulanamaz",
};

export const TIMEZONE_SOURCE_LABELS: Record<ExportTimezoneSource, string> = {
  kaynak: "Kaynak belge",
  profil: "Profil varsayımı",
  kullanici: "Kullanıcı teyidi",
  bilinmiyor: "Bilinmiyor",
};

export const QUALITY_LABELS: Record<string, string> = {
  kabul: "Kabul",
  inceleme: "İnceleme",
};

/**
 * Raporda kullanılan Türkçe açıklamalar.
 *
 * Bazı kodların SDK açıklaması teknik bir varsayımı (ör. "kullanıcı teyidi")
 * anlatır. Rapor ve döküm aynı olguyu aynı sözcüklerle anlatmalıdır; bu nedenle
 * bu kodlar için rapor dili kullanılır.
 */
const WARNING_OVERRIDES: Record<string, string> = {
  TIMEZONE_USER_CONFIRMED:
    "Saat dilimi kaynakta belirtilmemiştir; tarih ve saatler Türkiye saati (UTC+03:00) esas alınarak gösterilmiştir. Saat dilimi ayrıca doğrulanmamıştır.",
  TIMEZONE_ASSUMED:
    "Saat dilimi kaynakta belirtilmemiştir; tarih ve saatler Türkiye saati (UTC+03:00) esas alınarak gösterilmiştir. Saat dilimi ayrıca doğrulanmamıştır.",
  PHONE_INTERNATIONAL:
    "Numara uluslararası biçimde (00/+ ile) yazılmıştır; ham değer korunmuştur.",
  PHONE_SERVICE_NUMBER:
    "Numara 444/850 servis numarasıdır; abone hattı değildir, ham değer korunmuştur.",
  PHONE_SHORT_CODE: "Kısa numara (servis kodu); abone hattı olarak yorumlanmamıştır.",
  DUPLICATE_ROW:
    "Aynı bilgileri taşıyan satır dosyada birden fazla kez yer almaktadır; kayıt silinmemiş, ayrı satır olarak bırakılmıştır.",
  TYPE_CODE_UNKNOWN: "TİP kodu, dökümde tanımlı kodlar arasında yer almamaktadır.",
  DIRECTION_CODE_UNKNOWN: "Yön, kullanılan kod karşılıklarına göre belirlenememiştir.",
};

const WARNING_MESSAGES = new Map<string, string>();

/** Uyarı kodunun rapor dilindeki Türkçe açıklaması. */
export function warningMessage(code: string): string {
  const cached = WARNING_MESSAGES.get(code);
  if (cached !== undefined) return cached;
  const override = WARNING_OVERRIDES[code];
  let message = override ?? code;
  if (override === undefined) {
    try {
      const described = describeWarning(code);
      if (described.message !== "") message = described.message;
    } catch {
      message = code;
    }
  }
  WARNING_MESSAGES.set(code, message);
  return message;
}

/** Binlik ayırıcı olarak nokta kullanan sabit Türkçe sayı biçimi. */
export function formatNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  const negative = value < 0;
  const digits = Math.trunc(Math.abs(value)).toString();
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return negative ? `-${grouped}` : grouped;
}

export function formatDecimal(value: number, digits = 1): string {
  const fixed = value.toFixed(digits);
  return fixed.replace(".", ",");
}

const LOCAL_ISO = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/;

/**
 * Yerel ISO zaman damgasını `gg.aa.yyyy ss:dd:ss` biçimine çevirir.
 *
 * Dönüşüm saat dilimini değiştirmez: değerin kendi yerel bileşenleri okunur,
 * `Date` nesnesine çevrilip yeniden biçimlendirilmez.
 */
export function formatLocalDateTime(value: string | null): string | null {
  if (value === null || value === "") return null;
  const match = LOCAL_ISO.exec(value);
  if (!match) return null;
  const [, year, month, day, hour, minute, second] = match;
  return `${day}.${month}.${year} ${hour}:${minute}:${second ?? "00"}`;
}

/** Tarih bölümü (gg.aa.yyyy) veya null. */
export function formatLocalDate(value: string | null): string | null {
  const formatted = formatLocalDateTime(value);
  return formatted === null ? null : formatted.slice(0, 10);
}

export function formatDateTimeOrRaw(local: string | null, raw: string | null): string {
  return formatLocalDateTime(local) ?? raw ?? "—";
}

export function formatDuration(seconds: number | null, raw: string | null): string {
  if (seconds === null) return raw !== null && raw !== "" ? `${raw} (çözümlenemedi)` : "—";
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = seconds % 60;
  const clock =
    hours > 0
      ? `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`
      : `${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
  return `${formatNumber(seconds)} sn (${clock})`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "—";
  if (bytes < 1024) return `${bytes} bayt`;
  if (bytes < 1024 * 1024) return `${formatDecimal(bytes / 1024, 1)} KB`;
  return `${formatDecimal(bytes / (1024 * 1024), 2)} MB`;
}

export function formatMonth(monthKey: string): string {
  const [year, month] = monthKey.split("-");
  const names = [
    "Ocak",
    "Şubat",
    "Mart",
    "Nisan",
    "Mayıs",
    "Haziran",
    "Temmuz",
    "Ağustos",
    "Eylül",
    "Ekim",
    "Kasım",
    "Aralık",
  ];
  const index = Number(month) - 1;
  if (!Number.isInteger(index) || index < 0 || index > 11) return monthKey;
  return `${names[index]} ${year}`;
}

/** ISO yerel damgasından `YYYY-MM` anahtarı; yoksa null. */
export function monthKeyOf(local: string | null): string | null {
  if (local === null) return null;
  const match = /^(\d{4})-(\d{2})/.exec(local);
  return match ? `${match[1]}-${match[2]}` : null;
}

export function sortDateKeys(values: (string | null)[]): string[] {
  return values.filter((value): value is string => value !== null).sort();
}
