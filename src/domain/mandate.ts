import type { OfficialInfo } from "./types";

/**
 * Türkçe karakterleri ASCII karşılıklarıyla değiştirir.
 *
 * Her değişiklik tek karakterden oluşur; böylece eşleşme konumları özgün
 * metindeki konumlarla birebir örtüşür ve değerler özgün yazımıyla alınabilir.
 */
function fold(value: string): string {
  return value
    .replace(/İ/g, "I")
    .replace(/ı/g, "i")
    .replace(/Ş/g, "S")
    .replace(/ş/g, "s")
    .replace(/Ğ/g, "G")
    .replace(/ğ/g, "g")
    .replace(/Ü/g, "U")
    .replace(/ü/g, "u")
    .replace(/Ö/g, "O")
    .replace(/ö/g, "o")
    .replace(/Ç/g, "C")
    .replace(/ç/g, "c");
}

function clean(value: string): string {
  return value.replace(/\s+/g, " ").trim().replace(/[;,]+$/, "");
}

interface Capture {
  value: string;
  index: number;
}

/** ASCII'ye indirgenmiş metinde arar, değeri özgün metinden keser. */
function capture(text: string, folded: string, pattern: RegExp): Capture | null {
  const match = pattern.exec(folded);
  const indices = match?.indices?.[1];
  if (!match || indices === undefined) return null;
  const value = clean(text.slice(indices[0], indices[1]));
  return value === "" ? null : { value, index: indices[0] };
}

const PATTERNS = {
  authority: /T\.?\s?C\.?\s*\n?\s*([A-Z][^\n]{2,70}?(?:MAHKEMESI|BASSAVCILIGI|MUDURLUGU))/di,
  caseNumber: /(?:DOSYA|ESAS)\s*(?:NO|NUMARASI)\s*[:-]?\s*(\d{4}\s*\/\s*\d{1,6})/di,
  parties: /(?:SUPHELI|SANIK|MUSTEKI|MAGDUR|KATILAN)\s*(?:LER|LAR)?\s*:\s*([^\n]{3,120})/di,
  deadline: /(\d{1,3}\s*(?:GUN|HAFTA|AY)\s*(?:ICINDE|SURE ILE|SUREYLE|ZARFINDA))/di,
  expert: /BILIRKISI\s*(?:OLARAK)?\s*[:-]?\s*([A-Z][^\n]{3,60})/di,
  registry: /SICIL\s*(?:NO|NUMARASI)\s*[:-]?\s*(\d{3,12})/di,
};

const DATE_PATTERN = /\b(\d{2})[./](\d{2})[./](\d{4})\b/g;

/** "GSM" ifadesini içeren cümleyi özgün metinden keser. */
function gsmSentence(text: string, folded: string): string | null {
  const index = folded.indexOf("GSM");
  if (index < 0) return null;
  const startLimit = Math.max(0, index - 220);
  const endLimit = Math.min(text.length, index + 260);
  const window = text.slice(startLimit, endLimit);
  const sentenceMatch = /([^.!?\n]{0,200}GSM[^.!?\n]{0,200}[.!?]?)/.exec(window);
  if (!sentenceMatch?.[1]) return null;
  const value = clean(sentenceMatch[1]);
  return value === "" ? null : value;
}

/**
 * Görevlendirme yazısı metninden resmî bilgi önerileri çıkarır.
 *
 * Sonuç yalnız **öneri**dir: hiçbir alan doğrudan rapora yazılmaz, kullanıcı
 * her değeri görüp onaylamalıdır. Metinde bulunmayan bilgi üretilmez.
 */
export function extractMandateSuggestions(rawText: string): {
  suggestions: Partial<OfficialInfo>;
  notes: string[];
} {
  const text = rawText.replace(/\r/g, "");
  const folded = fold(text);
  const suggestions: Partial<OfficialInfo> = {};
  const notes: string[] = [];

  const authority = capture(text, folded, PATTERNS.authority);
  if (authority) {
    suggestions.issuingAuthority = authority.value;
    notes.push("Görevlendiren merci, belge başlığındaki kurum adından önerildi.");
  }

  const caseNumber = capture(text, folded, PATTERNS.caseNumber);
  if (caseNumber) {
    suggestions.caseNumber = caseNumber.value.replace(/\s+/g, "");
    notes.push("Dosya numarası, 'Dosya No/Esas' etiketinden önerildi.");
  }

  const parties = capture(text, folded, PATTERNS.parties);
  if (parties) {
    suggestions.parties = parties.value;
    notes.push("Taraf bilgisi, belgedeki taraf etiketinden önerildi; belgede yazdığı gibi kontrol edin.");
  }

  const dates = [...text.matchAll(DATE_PATTERN)].map(
    (match) => `${match[1]}.${match[2]}.${match[3]}`,
  );
  const firstDate = dates[0];
  if (firstDate !== undefined) {
    suggestions.assignmentDate = firstDate;
    notes.push("Görevlendirme tarihi, metindeki ilk tarih olarak önerildi.");
  }

  const deadline = capture(text, folded, PATTERNS.deadline);
  if (deadline) {
    suggestions.assignmentDeadline = deadline.value;
    notes.push("Görevlendirme süresi, metindeki süre ifadesinden önerildi.");
  }

  const expert = capture(text, folded, PATTERNS.expert);
  if (expert) {
    suggestions.expertName = expert.value;
    notes.push("Bilirkişi adı, 'Bilirkişi' etiketinden önerildi.");
  }

  const registry = capture(text, folded, PATTERNS.registry);
  if (registry) {
    suggestions.expertRegistryNumber = registry.value;
    notes.push("Sicil numarası, 'Sicil No' etiketinden önerildi.");
  }

  const mandate = gsmSentence(text, folded);
  if (mandate !== null) {
    suggestions.mandateText = mandate;
    notes.push(
      "Görevlendirme metni, GSM ifadesinin bulunduğu cümleden önerildi; aynen aktarım için kontrol edin.",
    );
  }

  if (notes.length === 0) {
    notes.push("Metinde tanınabilir resmî bilgi etiketi bulunamadı; alanları elle doldurun.");
  }

  return { suggestions, notes };
}
