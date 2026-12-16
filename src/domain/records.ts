import type { ExportRecord } from "@tabulith/record-schema";
import { lineKeyOf } from "./keys";
import type { GsmRecord, OperatorId } from "./types";

export interface RecordMappingContext {
  fileId: string;
  lineKey: string;
  operator: OperatorId;
}

/**
 * SDK'nın dışa aktarma kaydını uygulama modeline çevirir.
 *
 * Ham veri bloğu (hücreler / çıkarılan satır) rapora taşınmaz: raporda kaynak
 * dosya, sayfa ve satır konumu yeterlidir. Böylece hassas satır metni gereksiz
 * yere kopyalanmaz.
 */
export function toGsmRecord(record: ExportRecord, context: RecordMappingContext): GsmRecord {
  const callerKey = lineKeyOf(record.taraflar.arayan_ham, record.taraflar.arayan_e164);
  return {
    id: record.kayit_id,
    // Referans, inceleme oluşturulurken kaynak konumuna göre atanır.
    ref: "",
    fileId: context.fileId,
    lineKey: context.lineKey,
    operator: context.operator,
    recordType: record.siniflandirma.kayit_turu,
    rawTypeCode: record.siniflandirma.ham_tip_kodu,
    direction: record.siniflandirma.yon,
    rawDirectionCode: record.siniflandirma.ham_yon_kodu,
    rawStart: record.zaman.baslangic_ham,
    localStart: record.zaman.baslangic_yerel,
    utcStart: record.zaman.baslangic_utc,
    timezone: record.zaman.saat_dilimi,
    timezoneSource: record.zaman.saat_dilimi_kaynagi,
    callerRaw: record.taraflar.arayan_ham,
    calleeRaw: record.taraflar.aranan_ham,
    callerE164: record.taraflar.arayan_e164,
    calleeE164: record.taraflar.aranan_e164,
    durationRaw: record.sure.ham,
    durationSeconds: record.sure.saniye,
    pageNumber: record.kaynak.sayfa_no,
    pageLineNumber: record.kaynak.sayfa_satir_no,
    sheetName: record.kaynak.sayfa_adi,
    sheetIndex: record.kaynak.sayfa_sirasi,
    rowNumber: record.kaynak.satir_no,
    logicalRecordNumber: record.kaynak.mantiksal_kayit_no,
    status: record.kalite.durum,
    warnings: record.kalite.uyari_kodlari,
    similarityGroupId: record.tekrar_grubu_id,
    callerMatchesLine: callerKey !== null && callerKey === context.lineKey,
    crossFileGroupId: null,
  };
}

/**
 * Farklı kaynak dosyalardaki olası eşleşmeleri işaretler.
 *
 * Aynı hat, tür, yön, zaman, taraflar ve süre taşıyan kayıtlar tek grupta
 * toplanır; ancak yalnız farklı dosyalarda görülenler işaretlenir. Hiçbir kayıt
 * silinmez, birleştirilmez veya düzeltilmez.
 */
export function markCrossFileMatches(records: GsmRecord[]): {
  records: GsmRecord[];
  matches: { groupId: string; recordIds: string[]; fileNames: string[]; description: string }[];
} {
  const groups = new Map<string, GsmRecord[]>();
  for (const record of records) {
    const fingerprint = [
      record.lineKey,
      record.recordType,
      record.direction,
      record.localStart ?? record.rawStart ?? "",
      record.callerE164 ?? record.callerRaw ?? "",
      record.calleeE164 ?? record.calleeRaw ?? "",
      record.durationSeconds ?? record.durationRaw ?? "",
    ].join("|");
    const existing = groups.get(fingerprint);
    if (existing) existing.push(record);
    else groups.set(fingerprint, [record]);
  }

  const matches: {
    groupId: string;
    recordIds: string[];
    fileNames: string[];
    description: string;
  }[] = [];
  const groupIdByRecord = new Map<string, string>();
  let index = 0;

  for (const members of groups.values()) {
    if (members.length < 2) continue;
    const fileIds = new Set(members.map((member) => member.fileId));
    if (fileIds.size < 2) continue;
    index += 1;
    const groupId = `CF-${String(index).padStart(4, "0")}`;
    const sorted = [...members].sort((left, right) => left.id.localeCompare(right.id));
    for (const member of sorted) groupIdByRecord.set(member.id, groupId);
    matches.push({
      groupId,
      recordIds: sorted.map((member) => member.id),
      fileNames: [...fileIds],
      description:
        "Aynı hat, kayıt türü, yön, zaman, taraf ve süre bilgilerini taşıyan kayıtlar birden fazla kaynak dosyada bulunuyor.",
    });
  }

  return {
    records: records.map((record) => ({
      ...record,
      crossFileGroupId: groupIdByRecord.get(record.id) ?? null,
    })),
    matches,
  };
}
