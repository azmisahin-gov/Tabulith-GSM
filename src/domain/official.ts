import {
  EMPTY_OFFICIAL_INFO,
  EMPTY_EXPERT_REVIEW,
  EXPERT_REVIEW_ITEMS,
  OFFICIAL_INFO_FIELDS,
  type ExpertReview,
  type OfficialInfo,
  type ReportStage,
  type ScopeAssessment,
} from "./types";

/** Zorunlu resmî alanlardan doldurulmamış olanlar. */
export function missingOfficialFields(info: OfficialInfo): { key: keyof OfficialInfo; label: string }[] {
  return OFFICIAL_INFO_FIELDS.filter((field) => {
    if (!field.required) return false;
    const value = info[field.key];
    return value === null || value.trim() === "";
  }).map((field) => ({ key: field.key, label: field.label }));
}

export function normalizeOfficialInfo(partial: Partial<OfficialInfo>): OfficialInfo {
  const result: OfficialInfo = { ...EMPTY_OFFICIAL_INFO };
  for (const field of OFFICIAL_INFO_FIELDS) {
    const value = partial[field.key];
    result[field.key] =
      value === undefined || value === null || value.trim() === "" ? null : value.trim();
  }
  return result;
}

/** Eksik kalan bilirkişi son kontrol onayları. */
export function missingReviewItems(review: ExpertReview): { key: keyof ExpertReview; label: string }[] {
  return EXPERT_REVIEW_ITEMS.filter((item) => review[item.key] !== true).map((item) => ({
    key: item.key,
    label: item.label,
  }));
}

export function isReviewComplete(review: ExpertReview): boolean {
  return EXPERT_REVIEW_ITEMS.every((item) => review[item.key] === true);
}

export interface AccountingHealth {
  /** Bütün dosyalarda SDK muhasebesi tutarlı mı. */
  accountingOk: boolean;
  /** Kaynak konumu bulunmayan kayıt sayısı. */
  sourceLocationMissing: number;
  /** Dosya adı ve sorun açıklaması. */
  issues: { fileName: string; message: string }[];
}

export interface FinalityInput {
  info: OfficialInfo;
  scope: ScopeAssessment;
  scopeJustification: string | null;
  linesConfirmed: boolean;
  review: ExpertReview;
  accounting: AccountingHealth;
  /** Yüklenen ancak ayrıştırılamayan dosya sayısı. */
  failedFileCount?: number;
  /** Ayrıştırma sırasında oluşan ölümcül hata sayısı. */
  fatalErrorCount?: number;
  /** İncelemeye giren toplam kayıt sayısı. */
  recordCount?: number;
}

export interface Finality {
  /** Rapor nihai olarak işaretlenebilir mi. */
  canBeFinal: boolean;
  /** Çalışma durumu. */
  stage: ReportStage;
  /** Eksik resmî alanlar. */
  missingFields: { key: keyof OfficialInfo; label: string }[];
  /** Eksik bilirkişi onayları. */
  missingReview: { key: keyof ExpertReview; label: string }[];
  /** Nihai işaretlemeyi engelleyen nedenler (Türkçe). */
  blockers: string[];
  /** Rapora basılacak durum etiketi. */
  statusLabel: string;
}

export const DRAFT_STATUS_LABEL = "TEKNİK İNCELEME TASLAĞI — NİHAİ DEĞİL";
export const FINAL_STATUS_LABEL = "BİLİRKİŞİ RAPORU";

/**
 * Raporun nihai sayılıp sayılamayacağını belirler.
 *
 * Nihai etiket yalnız şu koşullarda verilir: bütün resmî alanlar dolu, her
 * dosyanın incelenen hattı bilirkişi tarafından doğrulanmış, görev kapsamı
 * gerekçesiyle birlikte yeterli bulunmuş, bilirkişi son kontrol onaylarının
 * tamamı verilmiş, kaynak muhasebesi tutarlı ve kayıtların kaynak konumu tam.
 */
export function evaluateFinality(input: FinalityInput): Finality {
  const missingFields = missingOfficialFields(input.info);
  const missingReview = missingReviewItems(input.review);
  const blockers: string[] = [];

  if ((input.failedFileCount ?? 0) > 0) {
    blockers.push(
      `${input.failedFileCount} kaynak dosya işlenemedi. Bütün dosyalar başarıyla okunmadan rapor nihai işaretlenemez.`,
    );
  }
  if ((input.fatalErrorCount ?? 0) > 0) {
    blockers.push(
      "Ayrıştırma sırasında ölümcül hata oluştu. Kayıtların tamamı doğrulanmadan rapor nihai işaretlenemez.",
    );
  }
  if (input.recordCount === 0) {
    blockers.push("İncelemeye giren kayıt bulunmuyor. Kayıt okunmadan rapor nihai işaretlenemez.");
  }
  if (missingFields.length > 0) {
    blockers.push(
      `Resmî bilgi alanları eksik: ${missingFields.map((field) => field.label).join(", ")}.`,
    );
  }
  if (!input.linesConfirmed) {
    blockers.push("Bir veya daha fazla dosyada incelenen GSM hattı bilirkişi tarafından doğrulanmadı.");
  }
  if (input.scope !== "yeterli") {
    blockers.push(
      "Görevlendirme kapsamı bilirkişi tarafından yeterli bulunmadı; kapsam açıklaması ihtiyacı giderilmedi.",
    );
  } else if (input.scopeJustification === null || input.scopeJustification.trim() === "") {
    blockers.push("Görev kapsamının yeterli bulunma gerekçesi yazılmadı.");
  }
  if (missingReview.length > 0) {
    blockers.push("Bilirkişi son kontrolü ve benimseme onayları tamamlanmadı.");
  }
  if (!input.accounting.accountingOk) {
    blockers.push("Kaynak muhasebesi tutarsız; sayımlar doğrulanmadan rapor nihai işaretlenemez.");
  }
  if (input.accounting.sourceLocationMissing > 0) {
    blockers.push(
      `${input.accounting.sourceLocationMissing} kayıt için kaynak konumu (sayfa/satır) bulunmuyor.`,
    );
  }

  const canBeFinal = blockers.length === 0;
  const stage: ReportStage = canBeFinal
    ? "nihai"
    : missingReview.length === EXPERT_REVIEW_ITEMS.length
      ? "teknik-tamamlandi"
      : missingReview.length === 0
        ? "benimsendi"
        : "kontrol-bekliyor";

  return {
    canBeFinal,
    stage,
    missingFields,
    missingReview,
    blockers,
    statusLabel: canBeFinal ? FINAL_STATUS_LABEL : DRAFT_STATUS_LABEL,
  };
}

export function emptyReview(): ExpertReview {
  return { ...EMPTY_EXPERT_REVIEW };
}

/** Arayüzde gösterilecek kısa durum açıklamaları. */
export const REPORT_STAGE_LABELS: Record<ReportStage, string> = {
  isleniyor: "Dosyalar işleniyor",
  "teknik-tamamlandi": "Teknik inceleme tamamlandı",
  "kontrol-bekliyor": "Bilirkişi kontrolü bekleniyor",
  benimsendi: "Bilirkişi tarafından kontrol edildi",
  nihai: "Nihai rapor",
};
