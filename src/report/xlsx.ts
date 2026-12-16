import { utils, write, type WorkBook, type WorkSheet } from "@e965/xlsx";
import {
  DIRECTION_LABELS,
  OPERATOR_LABELS,
  QUALITY_LABELS,
  RECORD_TYPE_LABELS,
  formatDateTimeOrRaw,
  formatLocalDateTime,
  warningMessage,
} from "../domain/labels";
import { displayNumber } from "../domain/keys";
import type { GsmRecord, Investigation } from "../domain/types";
import type { ReportModel } from "./types";

const RECORD_HEADERS = [
  "Kayıt referansı",
  "İncelenen hat",
  "Operatör",
  "Tarih ve saat",
  "Kayıt türü",
  "Ham TİP kodu",
  "Ham yön kodu",
  "Yön",
  "Arayan",
  "Aranan",
  "Süre (sn)",
  "Süre (ham)",
  "Kaynak dosya",
  "PDF sayfası",
  "PDF satırı",
  "Çalışma sayfası",
  "Excel satırı",
  "Kayıt durumu",
  "Sınıflandırma uyarıları",
  "Uyarı açıklaması",
  "Aynı dosyada tekrar grubu",
  "Dosyalar arası olası eşleşme",
] as const;

function sanitizeSheetName(name: string, used: Set<string>): string {
  const base = name.replace(/[\\/?*[\]:]/g, " ").replace(/\s+/g, " ").trim().slice(0, 31) || "Sayfa";
  let candidate = base;
  let index = 2;
  while (used.has(candidate)) {
    const suffix = ` (${index})`;
    candidate = `${base.slice(0, 31 - suffix.length)}${suffix}`;
    index += 1;
  }
  used.add(candidate);
  return candidate;
}

function recordRow(record: GsmRecord, index: number, lineLabel: string, fileName: string): (string | number)[] {
  return [
    record.ref,
    lineLabel,
    OPERATOR_LABELS[record.operator],
    formatDateTimeOrRaw(record.localStart, record.rawStart),
    RECORD_TYPE_LABELS[record.recordType],
    record.rawTypeCode ?? "",
    record.rawDirectionCode ?? "",
    DIRECTION_LABELS[record.direction],
    record.callerRaw ?? record.callerE164 ?? "",
    record.calleeRaw ?? record.calleeE164 ?? "",
    record.durationSeconds === null ? "" : record.durationSeconds,
    record.durationRaw ?? "",
    fileName,
    record.pageNumber ?? "",
    record.pageLineNumber ?? "",
    record.sheetName ?? "",
    record.rowNumber ?? "",
    QUALITY_LABELS[record.status] ?? record.status,
    record.warnings.join(", "),
    record.warnings.map((code) => warningMessage(code)).join(" | "),
    record.similarityGroupId ?? "",
    record.crossFileGroupId ?? "",
  ];
}

function buildRecordSheet(
  records: readonly GsmRecord[],
  lineLabelOf: (record: GsmRecord) => string,
  fileNameOf: (record: GsmRecord) => string,
): WorkSheet {
  const rows: (string | number)[][] = [RECORD_HEADERS.map((header) => header)];
  records.forEach((record, index) => {
    rows.push(recordRow(record, index, lineLabelOf(record), fileNameOf(record)));
  });
  const sheet = utils.aoa_to_sheet(rows);
  sheet["!cols"] = [
    { wch: 14 },
    { wch: 15 },
    { wch: 10 },
    { wch: 20 },
    { wch: 13 },
    { wch: 10 },
    { wch: 10 },
    { wch: 14 },
    { wch: 16 },
    { wch: 16 },
    { wch: 10 },
    { wch: 12 },
    { wch: 26 },
    { wch: 10 },
    { wch: 9 },
    { wch: 14 },
    { wch: 11 },
    { wch: 12 },
    { wch: 34 },
    { wch: 60 },
    { wch: 14 },
    { wch: 18 },
  ];
  if (rows.length > 1) {
    sheet["!autofilter"] = {
      ref: `A1:${utils.encode_col(RECORD_HEADERS.length - 1)}${rows.length}`,
    };
  }
  // Bütün numara ve kod hücreleri metin olarak korunur; baştaki sıfırlar kaybolmaz.
  for (const address of Object.keys(sheet)) {
    if (address.startsWith("!")) continue;
    const cell = sheet[address];
    if (cell && typeof cell.v === "string") cell.t = "s";
  }
  return sheet;
}

function buildSummarySheet(investigation: Investigation, model: ReportModel): WorkSheet {
  const { totals } = investigation;
  const rows: (string | number)[][] = [
    ["TABULITH GSM — AYRINTILI GSM KAYIT DÖKÜMÜ"],
    ["Rapor durumu", model.meta.statusLabel],
    ["Üretim zamanı", model.meta.generatedAtDisplay],
    ["Tabulith SDK sürümü", investigation.sdkRelease],
    ["Uygulama sürümü", investigation.appVersion],
    [],
    ["Gösterge", "Değer"],
    ["İncelenen dosya sayısı", totals.fileCount],
    ["İncelenen GSM hattı sayısı", totals.lineCount],
    ["Okunan toplam kayıt", totals.recordCount],
    ["Kabul edilen kayıt", totals.acceptedCount],
    ["İncelemeye ayrılan kayıt", totals.reviewCount],
    ["Sesli arama kaydı", totals.voiceCount],
    ["SMS kaydı", totals.smsCount],
    ["MMS kaydı", totals.mmsCount],
    ["Diğer tanımlı türler", totals.otherCount],
    ["Tanımlanamayan tür", totals.unknownTypeCount],
    ["Gelen kayıt", totals.incomingCount],
    ["Giden kayıt", totals.outgoingCount],
    ["Yönlendirilen kayıt", totals.redirectedCount],
    ["Yönü belirlenemeyen kayıt", totals.unknownDirectionCount],
    ["Veri kalitesi uyarı toplamı", totals.warningCount],
    ["Dosyalar arası olası eşleşme", totals.crossFileMatchCount],
    ["İlk kayıt", formatLocalDateTime(totals.firstRecordAt) ?? ""],
    ["Son kayıt", formatLocalDateTime(totals.lastRecordAt) ?? ""],
    [],
    ["Dosya", "Operatör", "Biçim", "Boyut (bayt)", "SHA-256", "Tespit edilen hat", "Okunan kayıt", "Kabul", "İnceleme", "Bildirilen sayı", "Karşılaştırma"],
  ];

  for (const file of investigation.files) {
    rows.push([
      file.fileName,
      file.operatorLabel,
      file.format.toUpperCase(),
      file.sizeBytes,
      file.sha256,
      displayNumber(file.detection.value, file.detection.e164),
      file.recordCount,
      file.acceptedCount,
      file.reviewCount,
      file.reportedCount === null ? "" : file.reportedCount,
      file.reconciliation,
    ]);
  }

  rows.push([], ["Hat", "Operatör", "Kaynak dosya", "Toplam kayıt", "Sesli", "SMS", "MMS", "İlk kayıt", "Son kayıt"]);
  for (const line of investigation.lines) {
    const files = line.fileIds
      .map((fileId) => investigation.files.find((file) => file.fileId === fileId)?.fileName ?? fileId)
      .join(", ");
    rows.push([
      displayNumber(line.display, line.e164),
      line.operatorIds.map((operator) => OPERATOR_LABELS[operator]).join(", "),
      files,
      line.recordCount,
      line.typeCounts["sesli"] ?? 0,
      line.smsCount,
      line.mmsCount,
      formatLocalDateTime(line.firstRecordAt) ?? "",
      formatLocalDateTime(line.lastRecordAt) ?? "",
    ]);
  }

  rows.push(
    [],
    ["Uyarı kodu", "Açıklama", "Adet"],
    ...investigation.warnings.map((warning) => [warning.code, warning.message, warning.count] as (string | number)[]),
  );

  const sheet = utils.aoa_to_sheet(rows);
  sheet["!cols"] = [
    { wch: 34 },
    { wch: 18 },
    { wch: 12 },
    { wch: 14 },
    { wch: 66 },
    { wch: 18 },
    { wch: 12 },
    { wch: 10 },
    { wch: 10 },
    { wch: 14 },
    { wch: 16 },
  ];
  for (const address of Object.keys(sheet)) {
    if (address.startsWith("!")) continue;
    const cell = sheet[address];
    if (cell && typeof cell.v === "string") cell.t = "s";
  }
  return sheet;
}

/**
 * Ayrıntılı kayıt dökümünü XLSX olarak üretir.
 *
 * Sayfalar: Özet, tüm kayıtlar, hat bazında kayıtlar ve veri kalitesi.
 * Bütün numara ve kod alanları metin olarak yazılır; böylece baştaki sıfırlar
 * ve kaynak biçimi korunur.
 */
export function generateXlsx(investigation: Investigation, model: ReportModel): Uint8Array {
  const workbook: WorkBook = utils.book_new();
  const used = new Set<string>();
  const fileNameOf = (record: GsmRecord): string =>
    investigation.files.find((file) => file.fileId === record.fileId)?.fileName ?? record.fileId;
  const lineLabelOf = (record: GsmRecord): string => {
    const line = investigation.lines.find((entry) => entry.key === record.lineKey);
    return line === undefined ? record.lineKey : displayNumber(line.display, line.e164);
  };

  utils.book_append_sheet(workbook, buildSummarySheet(investigation, model), sanitizeSheetName("Özet", used));
  utils.book_append_sheet(
    workbook,
    buildRecordSheet(investigation.records, lineLabelOf, fileNameOf),
    sanitizeSheetName("Tüm Kayıtlar", used),
  );

  investigation.lines.forEach((line, index) => {
    const records = investigation.records.filter((record) => record.lineKey === line.key);
    const label = displayNumber(line.display, line.e164);
    const name = sanitizeSheetName(`Hat ${index + 1} ${label}`, used);
    utils.book_append_sheet(workbook, buildRecordSheet(records, lineLabelOf, fileNameOf), name);
  });

  const qualityRows: (string | number)[][] = [
    ["Veri kalitesi ve kaynak muhasebesi"],
    [],
    ["Dosya", "Aday kayıt", "Kabul", "İnceleme", "Reddedilen", "Atlanan satır", "Açık hata", "Bildirilen sayı", "Karşılaştırma"],
  ];
  for (const file of investigation.files) {
    qualityRows.push([
      file.fileName,
      file.manifest.ozet.aday_kayit_sayisi,
      file.manifest.ozet.kabul_edilen_kayit_sayisi,
      file.manifest.ozet.inceleme_gerektiren_kayit_sayisi,
      file.manifest.ozet.reddedilen_aday_sayisi,
      file.manifest.ozet.atlanan_satir_sayisi,
      file.errors.length,
      file.reportedCount === null ? "" : file.reportedCount,
      file.reconciliation,
    ]);
  }
  qualityRows.push([], ["Dosya", "Uyarı kodu", "Açıklama", "Adet"]);
  for (const file of investigation.files) {
    for (const warning of file.warnings) {
      qualityRows.push([file.fileName, warning.code, warning.message, warning.count]);
    }
  }
  const qualitySheet = utils.aoa_to_sheet(qualityRows);
  qualitySheet["!cols"] = [{ wch: 30 }, { wch: 22 }, { wch: 60 }, { wch: 10 }, { wch: 12 }, { wch: 12 }, { wch: 10 }, { wch: 14 }, { wch: 16 }];
  utils.book_append_sheet(workbook, qualitySheet, sanitizeSheetName("Veri Kalitesi", used));

  const output = write(workbook, { type: "array", bookType: "xlsx", compression: true });
  return new Uint8Array(output as ArrayBuffer);
}

export const XLSX_FILE_NAME = "Ek_GSM_Kayitlari.xlsx";
