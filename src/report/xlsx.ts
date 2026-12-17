import { utils, write, type WorkBook, type WorkSheet } from "@e965/xlsx";
import {
  DIRECTION_LABELS,
  RECORD_TYPE_LABELS,
  formatDateTimeOrRaw,
  formatLocalDateTime,
  warningMessage,
} from "../domain/labels";
import { displayNumber } from "../domain/keys";
import type { GsmRecord, Investigation } from "../domain/types";
import type { ReportModel } from "./types";

const HEADERS = [
  "Kayıt ref.",
  "İncelenen hat",
  "Tarih ve saat",
  "Kayıt türü",
  "Ham TİP",
  "Yön",
  "Arayan",
  "Aranan",
  "Süre (sn)",
  "Belgedeki yeri",
  "Tekrar grubu",
  "Açıklama",
] as const;

const COLUMN_WIDTHS = [12, 15, 20, 13, 9, 14, 16, 16, 10, 18, 12, 44];

function sourceLocation(record: GsmRecord): string {
  if (record.pageNumber !== null) {
    const line = record.pageLineNumber === null ? "" : ` / ${record.pageLineNumber}`;
    return `PDF s.${record.pageNumber}${line}`;
  }
  if (record.rowNumber !== null) {
    const sheet =
      record.sheetName ?? (record.sheetIndex === null ? "" : `Sayfa ${record.sheetIndex + 1}`);
    return `${sheet} / ${record.rowNumber}`;
  }
  return "Belirtilmemiş";
}

/**
 * Kayıt bazında gösterilecek açıklama.
 *
 * Saat dilimi gibi tüm dosyayı ilgilendiren bilgi her satıra yazılmaz; sayfa
 * başındaki bilgi satırında bir kez gösterilir.
 */
const SHEET_LEVEL_WARNINGS = new Set(["TIMEZONE_USER_CONFIRMED", "TIMEZONE_ASSUMED"]);

function noteOf(record: GsmRecord): string {
  const codes = record.warnings.filter((code) => !SHEET_LEVEL_WARNINGS.has(code));
  if (codes.length === 0) return "";
  return codes.map((code) => warningMessage(code)).join(" | ");
}

function timezoneNoteOf(records: readonly GsmRecord[]): string | null {
  const hasTimezoneWarning = records.some((record) =>
    record.warnings.some((code) => SHEET_LEVEL_WARNINGS.has(code)),
  );
  return hasTimezoneWarning
    ? "Saat dilimi kaynakta belirtilmemiştir; tarih ve saatler Türkiye saati (UTC+03:00) esas alınarak gösterilmiştir. Saat dilimi ayrıca doğrulanmamıştır."
    : null;
}

function rowOf(record: GsmRecord, lineLabel: string): (string | number)[] {
  return [
    record.ref,
    lineLabel,
    formatDateTimeOrRaw(record.localStart, record.rawStart),
    RECORD_TYPE_LABELS[record.recordType],
    record.rawTypeCode ?? "",
    DIRECTION_LABELS[record.direction],
    record.callerRaw ?? record.callerE164 ?? "",
    record.calleeRaw ?? record.calleeE164 ?? "",
    record.durationSeconds === null ? "" : record.durationSeconds,
    sourceLocation(record),
    record.similarityGroupId ?? "",
    noteOf(record),
  ];
}

function applyWidths(sheet: WorkSheet, widths: number[]): void {
  sheet["!cols"] = widths.map((width) => ({ wch: width }));
}

function forceTextCells(sheet: WorkSheet): void {
  for (const address of Object.keys(sheet)) {
    if (address.startsWith("!")) continue;
    const cell = sheet[address];
    if (cell && typeof cell.v === "string") cell.t = "s";
  }
}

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

function summarySheet(investigation: Investigation, model: ReportModel): WorkSheet {
  const { totals } = investigation;
  const rows: (string | number)[][] = [
    ["GSM HABERLEŞME KAYITLARININ TEKNİK İNCELENMESİ — AYRINTILI KAYIT DÖKÜMÜ"],
    ["Rapor tarihi", model.signature.reportDate],
    ["Dosya numarası", model.meta.caseNumberLabel],
    [],
    ["Gösterge", "Değer"],
    ["İncelenen dosya sayısı", totals.fileCount],
    ["İncelenen GSM hattı sayısı", totals.lineCount],
    ["İncelenen kayıt sayısı", totals.recordCount],
    ["Sesli arama kaydı", totals.voiceCount],
    ["SMS kaydı", totals.smsCount],
    ["MMS kaydı", totals.mmsCount],
    ["Diğer kayıt türleri", totals.otherCount],
    ["Türü belirlenemeyen kayıt", totals.unknownTypeCount],
    ["İlk kayıt", formatLocalDateTime(totals.firstRecordAt) ?? ""],
    ["Son kayıt", formatLocalDateTime(totals.lastRecordAt) ?? ""],
    [],
    ["Dosya", "Operatör", "Biçim", "İncelenen hat", "Kayıt", "Dönem"],
  ];

  for (const file of investigation.files) {
    rows.push([
      file.fileName,
      file.operatorLabel,
      file.format.toUpperCase(),
      displayNumber(file.detection.value, file.detection.e164),
      file.recordCount,
      `${formatLocalDateTime(file.firstRecordAt) ?? "—"} — ${formatLocalDateTime(file.lastRecordAt) ?? "—"}`,
    ]);
  }

  rows.push([], ["İncelenen hat", "Operatör", "Kaynak dosya", "Kayıt", "Sesli", "SMS", "Dönem"]);
  for (const line of investigation.lines) {
    const files = line.fileIds
      .map((fileId) => investigation.files.find((file) => file.fileId === fileId)?.fileName ?? fileId)
      .join(", ");
    rows.push([
      displayNumber(line.display, line.e164),
      line.operatorIds.map((operator) => (operator === "turkcell" ? "Turkcell" : "Vodafone")).join(", "),
      files,
      line.recordCount,
      line.typeCounts["sesli"] ?? 0,
      line.smsCount,
      `${formatLocalDateTime(line.firstRecordAt) ?? "—"} — ${formatLocalDateTime(line.lastRecordAt) ?? "—"}`,
    ]);
  }

  const sheet = utils.aoa_to_sheet(rows);
  applyWidths(sheet, [34, 16, 12, 20, 12, 46]);
  forceTextCells(sheet);
  return sheet;
}

function fileSheet(
  investigation: Investigation,
  fileId: string,
  lineLabelOf: (record: GsmRecord) => string,
): WorkSheet {
  const file = investigation.files.find((entry) => entry.fileId === fileId);
  const records = investigation.records.filter((record) => record.fileId === fileId);
  const rows: (string | number)[][] = [
    ["Dosya", file?.fileName ?? fileId],
    ["Operatör", file?.operatorLabel ?? ""],
    ["Biçim", file?.format.toUpperCase() ?? ""],
    [
      "İncelenen dönem",
      `${formatLocalDateTime(file?.firstRecordAt ?? null) ?? "—"} — ${formatLocalDateTime(file?.lastRecordAt ?? null) ?? "—"}`,
    ],
    ["Kayıt sayısı", records.length],
  ];
  const timezoneNote = timezoneNoteOf(records);
  if (timezoneNote !== null) rows.push(["Saat dilimi", timezoneNote]);
  rows.push([], [...HEADERS]);
  for (const record of records) rows.push(rowOf(record, lineLabelOf(record)));

  const sheet = utils.aoa_to_sheet(rows);
  applyWidths(sheet, COLUMN_WIDTHS);
  const firstDataRow = rows.length;
  if (records.length > 0) {
    sheet["!autofilter"] = {
      ref: `A${firstDataRow}:${utils.encode_col(HEADERS.length - 1)}${firstDataRow + records.length - 1}`,
    };
  }
  forceTextCells(sheet);
  return sheet;
}

function qualitySheet(investigation: Investigation): WorkSheet {
  const rows: (string | number)[][] = [
    ["VERİ KALİTESİ ÖZETİ"],
    [],
    ["Dosya", "Kayıt", "TİP kodu belirlenemeyen", "Yönü belirlenemeyen", "Tarih/saat eksik", "Süre eksik"],
  ];
  for (const file of investigation.files) {
    const records = investigation.records.filter((record) => record.fileId === file.fileId);
    rows.push([
      file.fileName,
      records.length,
      records.filter((record) => record.warnings.includes("TYPE_CODE_UNKNOWN")).length,
      records.filter((record) => record.direction === "bilinmiyor").length,
      records.filter((record) => record.localStart === null).length,
      records.filter((record) => record.durationSeconds === null).length,
    ]);
  }
  rows.push([], ["Uyarı", "Açıklama", "Adet"]);
  for (const warning of investigation.warnings) {
    rows.push([warning.code, warning.message || warningMessage(warning.code), warning.count]);
  }
  const sheet = utils.aoa_to_sheet(rows);
  applyWidths(sheet, [30, 12, 22, 22, 16, 12]);
  forceTextCells(sheet);
  return sheet;
}

/**
 * Ayrıntılı kayıt dökümünü XLSX olarak üretir.
 *
 * Sayfalar: Özet, her kaynak dosya için bir sayfa ve veri kalitesi özeti.
 * Operatör ve dosya bilgisi sütunlarda tekrarlanmaz; her dosyanın başında bir kez
 * gösterilir. Numara ve kod alanları metin olarak yazılır.
 */
export function generateXlsx(investigation: Investigation, model: ReportModel): Uint8Array {
  const workbook: WorkBook = utils.book_new();
  const used = new Set<string>();
  const lineLabelOf = (record: GsmRecord): string => {
    const line = investigation.lines.find((entry) => entry.key === record.lineKey);
    return line === undefined ? record.lineKey : displayNumber(line.display, line.e164);
  };

  utils.book_append_sheet(workbook, summarySheet(investigation, model), sanitizeSheetName("Özet", used));
  investigation.files.forEach((file, index) => {
    utils.book_append_sheet(
      workbook,
      fileSheet(investigation, file.fileId, lineLabelOf),
      sanitizeSheetName(`${index + 1} - ${file.fileName}`, used),
    );
  });
  utils.book_append_sheet(workbook, qualitySheet(investigation), sanitizeSheetName("Veri Kalitesi", used));

  const output = write(workbook, { type: "array", bookType: "xlsx", compression: true });
  return new Uint8Array(output as ArrayBuffer);
}

export const XLSX_FILE_NAME = "Ek_GSM_Kayitlari.xlsx";
