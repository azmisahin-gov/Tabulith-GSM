import {
  EMPTY_OFFICIAL_INFO,
  OFFICIAL_INFO_FIELDS,
  type OfficialInfo,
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
    result[field.key] = value === undefined || value === null || value.trim() === "" ? null : value.trim();
  }
  return result;
}

export interface FinalityInput {
  info: OfficialInfo;
  scope: ScopeAssessment;
  linesConfirmed: boolean;
}

export interface Finality {
  /** Rapor nihai olarak işaretlenebilir mi. */
  canBeFinal: boolean;
  /** Eksik resmî alanlar. */
  missingFields: { key: keyof OfficialInfo; label: string }[];
  /** Nihai işaretlemeyi engelleyen nedenler (Türkçe). */
  blockers: string[];
  /** Rapora basılacak durum etiketi. */
  statusLabel: string;
}

/**
 * Raporun nihai sayılıp sayılamayacağını belirler.
 *
 * Eksik resmî bilgi, onaylanmamış hat tespiti veya kapsam tereddüdü varsa rapor
 * taslak olarak kalır; uygulama kullanıcı adına varsayım yapmaz.
 */
export function evaluateFinality(input: FinalityInput): Finality {
  const missingFields = missingOfficialFields(input.info);
  const blockers: string[] = [];
  if (missingFields.length > 0) {
    blockers.push(
      `Resmî bilgi alanları eksik: ${missingFields.map((field) => field.label).join(", ")}.`,
    );
  }
  if (!input.linesConfirmed) {
    blockers.push("Bir veya daha fazla dosyada incelenen GSM hattı kullanıcı tarafından doğrulanmadı.");
  }
  if (input.scope !== "yeterli") {
    blockers.push(
      "Görevlendirme kapsamına ilişkin bilirkişi değerlendirmesi yapılmadı; kapsam açıklaması ihtiyacı giderilmedi.",
    );
  }
  return {
    canBeFinal: blockers.length === 0,
    missingFields,
    blockers,
    statusLabel: blockers.length === 0 ? "NİHAİ RAPOR" : "TEKNİK İNCELEME TASLAĞI — NİHAİ DEĞİL",
  };
}
