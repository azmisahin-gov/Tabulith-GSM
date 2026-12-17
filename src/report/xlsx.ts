import ExcelJS from "exceljs";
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

const FONT = "Times New Roman";
const HEADERS = [
  "Kayıt ref.",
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
const COLUMN_WIDTHS = [11, 19, 13, 7, 11, 14, 14, 8, 13, 9, 7];
const HEADER_ROW = 8;

/** Tüm dosyayı ilgilendiren, satırlarda yinelenmeyecek uyarılar. */
const SHEET_LEVEL_WARNINGS = new Set(["TIMEZONE_USER_CONFIRMED", "TIMEZONE_ASSUMED"]);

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

function shortGroupId(record: GsmRecord): string {
  if (record.similarityGroupId === null) return "";
  const index = record.similarityGroupId.indexOf(":");
  return index < 0 ? record.similarityGroupId : record.similarityGroupId.slice(index + 1);
}

function noteCodesOf(record: GsmRecord): string[] {
  return record.warnings
    .filter((code) => !SHEET_LEVEL_WARNINGS.has(code))
    .map((code) => warningMessage(code));
}

interface Legend {
  codeByMessage: Map<string, string>;
  messageByCode: Map<string, string>;
}

function buildLegend(records: readonly GsmRecord[]): Legend {
  const messages = new Set<string>();
  for (const record of records) for (const message of noteCodesOf(record)) messages.add(message);
  const sorted = [...messages].sort((left, right) => left.localeCompare(right, "tr"));
  const codeByMessage = new Map<string, string>();
  const messageByCode = new Map<string, string>();
  sorted.forEach((message, index) => {
    const code = `U${index + 1}`;
    codeByMessage.set(message, code);
    messageByCode.set(code, message);
  });
  return { codeByMessage, messageByCode };
}

function styleCell(cell: ExcelJS.Cell, options: { bold?: boolean; size?: number } = {}): void {
  cell.font = { name: FONT, size: options.size ?? 9, bold: options.bold === true };
  cell.alignment = { vertical: "top", wrapText: false };
}

function styleRow(row: ExcelJS.Row, options: { bold?: boolean; size?: number } = {}): void {
  row.eachCell({ includeEmpty: true }, (cell) => styleCell(cell, options));
}

function setupPrint(worksheet: ExcelJS.Worksheet, lastColumn: number, headerRow: number): void {
  worksheet.pageSetup = {
    paperSize: 9,
    orientation: "landscape",
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 },
  };
  worksheet.autoFilter = {
    from: { row: headerRow, column: 1 },
    to: { row: headerRow, column: lastColumn },
  };
}

function summarySheet(
  workbook: ExcelJS.Workbook,
  investigation: Investigation,
  model: ReportModel,
  legend: Legend,
): void {
  const sheet = workbook.addWorksheet("Özet");
  sheet.columns = [{ width: 34 }, { width: 16 }, { width: 14 }, { width: 20 }, { width: 12 }, { width: 40 }];

  const title = sheet.addRow(["GSM HABERLEŞME KAYITLARININ TEKNİK İNCELENMESİ — AYRINTILI KAYIT DÖKÜMÜ"]);
  title.getCell(1).font = { name: FONT, size: 14, bold: true };
  sheet.addRow(["Rapor tarihi", model.signature.reportDate]);
  sheet.addRow(["Dosya numarası", model.meta.caseNumberLabel]);
  sheet.addRow([]);

  const { totals } = investigation;
  sheet.addRow(["Gösterge", "Değer"]).font = { name: FONT, size: 10, bold: true };
  const summary: [string, string | number][] = [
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
  ];
  for (const [label, value] of summary) sheet.addRow([label, value]);
  sheet.addRow([]);

  sheet.addRow(["Dosya", "Operatör", "Biçim", "İncelenen hat", "Kayıt", "Dönem"]).font = {
    name: FONT,
    size: 10,
    bold: true,
  };
  for (const file of investigation.files) {
    sheet.addRow([
      file.fileName,
      file.operatorLabel,
      file.format.toUpperCase(),
      displayNumber(file.detection.value, file.detection.e164),
      file.recordCount,
      `${formatLocalDateTime(file.firstRecordAt) ?? "—"} — ${formatLocalDateTime(file.lastRecordAt) ?? "—"}`,
    ]);
  }
  sheet.addRow([]);

  sheet.addRow(["İncelenen hat", "Operatör", "Kaynak dosya", "Kayıt", "Sesli", "SMS"]).font = {
    name: FONT,
    size: 10,
    bold: true,
  };
  for (const line of investigation.lines) {
    const files = line.fileIds
      .map((fileId) => investigation.files.find((file) => file.fileId === fileId)?.fileName ?? fileId)
      .join(", ");
    sheet.addRow([
      displayNumber(line.display, line.e164),
      line.operatorIds
        .map((operator) => (operator === "turkcell" ? "Turkcell" : "Vodafone"))
        .join(", "),
      files,
      line.recordCount,
      line.typeCounts["sesli"] ?? 0,
      line.smsCount,
    ]);
  }

  if (legend.messageByCode.size > 0) {
    sheet.addRow([]);
    sheet.addRow(["Açıklama kodları", "Açıklama"]).font = { name: FONT, size: 10, bold: true };
    for (const [code, message] of legend.messageByCode) sheet.addRow([code, message]);
  }

  sheet.addRow([]);
  sheet.addRow([
    "Yazdırma",
    "Kayıt sayfaları A4 yatay ve tek sayfa genişliğine sığacak biçimde ayarlanmıştır.",
  ]);

  sheet.eachRow({ includeEmpty: true }, (row) => styleRow(row));
  const header = sheet.getRow(5);
  header.eachCell((cell) => styleCell(cell, { bold: true, size: 10 }));
}

function safeSheetName(raw: string, used: Set<string>): string {
  const cleaned = raw.replace(/[\\/?*[\]:]/g, "_").replace(/^'+|'+$/g, "").trim() || "Sayfa";
  const base = cleaned.slice(0, 31);
  let name = base;
  let index = 2;
  while (used.has(name)) {
    const suffix = ` (${index})`;
    name = `${base.slice(0, 31 - suffix.length)}${suffix}`;
    index += 1;
  }
  used.add(name);
  return name;
}

function fileSheet(
  workbook: ExcelJS.Workbook,
  investigation: Investigation,
  fileId: string,
  legend: Legend,
  usedSheetNames: Set<string>,
): void {
  const file = investigation.files.find((entry) => entry.fileId === fileId);
  const records = investigation.records.filter((record) => record.fileId === fileId);
  const sheetName = safeSheetName(
    `${investigation.files.findIndex((entry) => entry.fileId === fileId) + 1} - ${file?.fileName ?? fileId}`,
    usedSheetNames,
  );
  const sheet = workbook.addWorksheet(sheetName, {
    views: [{ state: "frozen", ySplit: HEADER_ROW }],
  });
  sheet.columns = COLUMN_WIDTHS.map((width) => ({ width }));

  const infoRows: [string, string | number][] = [
    ["Dosya", file?.fileName ?? fileId],
    ["Operatör", file?.operatorLabel ?? ""],
    ["Biçim", file?.format.toUpperCase() ?? ""],
    ["İncelenen hat", file === undefined ? "" : displayNumber(file.detection.value, file.detection.e164)],
    [
      "İncelenen dönem",
      `${formatLocalDateTime(file?.firstRecordAt ?? null) ?? "—"} — ${formatLocalDateTime(file?.lastRecordAt ?? null) ?? "—"}`,
    ],
    ["Kayıt sayısı", records.length],
  ];
  const hasTimezoneWarning = records.some((record) =>
    record.warnings.some((code) => SHEET_LEVEL_WARNINGS.has(code)),
  );
  if (hasTimezoneWarning) {
    infoRows.push([
      "Saat dilimi",
      "Saat dilimi kaynakta belirtilmemiştir; tarih ve saatler Türkiye saati (UTC+03:00) esas alınarak gösterilmiştir. Saat dilimi ayrıca doğrulanmamıştır.",
    ]);
  }
  for (const [label, value] of infoRows) {
    const row = sheet.addRow([label, value]);
    styleCell(row.getCell(1), { bold: true, size: 10 });
    styleCell(row.getCell(2), { size: 10 });
  }
  while (sheet.rowCount < HEADER_ROW - 1) sheet.addRow([]);

  const header = sheet.addRow([...HEADERS]);
  header.eachCell((cell) => {
    styleCell(cell, { bold: true, size: 9 });
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE6EBF2" } };
  });

  for (const record of records) {
    const codes = noteCodesOf(record)
      .map((message) => legend.codeByMessage.get(message) ?? "")
      .filter((code) => code !== "")
      .join(", ");
    const row = sheet.addRow([
      record.ref,
      formatDateTimeOrRaw(record.localStart, record.rawStart),
      RECORD_TYPE_LABELS[record.recordType],
      record.rawTypeCode ?? "",
      DIRECTION_LABELS[record.direction],
      record.callerRaw ?? record.callerE164 ?? "",
      record.calleeRaw ?? record.calleeE164 ?? "",
      record.durationSeconds === null ? "" : record.durationSeconds,
      sourceLocation(record),
      shortGroupId(record),
      codes,
    ]);
    styleRow(row);
    row.getCell(1).font = { name: FONT, size: 9 };
  }

  setupPrint(sheet, HEADERS.length, HEADER_ROW);
}

function qualitySheet(workbook: ExcelJS.Workbook, investigation: Investigation): void {
  const sheet = workbook.addWorksheet("Veri Kalitesi");
  sheet.columns = [{ width: 30 }, { width: 12 }, { width: 20 }, { width: 20 }, { width: 14 }, { width: 14 }];
  const title = sheet.addRow(["VERİ KALİTESİ ÖZETİ"]);
  title.getCell(1).font = { name: FONT, size: 14, bold: true };
  sheet.addRow([]);
  sheet.addRow(["Dosya", "Kayıt", "TİP kodu belirlenemeyen", "Yönü belirlenemeyen", "Tarih/saat eksik", "Süre eksik"]).font = {
    name: FONT,
    size: 10,
    bold: true,
  };
  for (const file of investigation.files) {
    const records = investigation.records.filter((record) => record.fileId === file.fileId);
    sheet.addRow([
      file.fileName,
      records.length,
      records.filter((record) => record.warnings.includes("TYPE_CODE_UNKNOWN")).length,
      records.filter((record) => record.direction === "bilinmiyor").length,
      records.filter((record) => record.localStart === null).length,
      records.filter((record) => record.durationSeconds === null).length,
    ]);
  }
  sheet.eachRow({ includeEmpty: true }, (row) => styleRow(row));
  sheet.getRow(3).eachCell((cell) => styleCell(cell, { bold: true, size: 10 }));
}

/**
 * Ayrıntılı kayıt dökümünü XLSX olarak üretir.
 *
 * Sayfalar: Özet, her kaynak dosya için bir sayfa ve veri kalitesi özeti.
 * Operatör ve dosya bilgisi sütunlarda tekrarlanmaz. Kayıt sayfaları A4 yatay,
 * tek sayfa genişliğine sığacak biçimde ayarlanır; başlık satırı her sayfada
 * yinelenir.
 */
export async function generateXlsx(
  investigation: Investigation,
  model: ReportModel,
): Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = model.meta.authorName ?? "";
  const legend = buildLegend(investigation.records);
  const usedSheetNames = new Set<string>(["Özet", "Veri Kalitesi"]);

  summarySheet(workbook, investigation, model, legend);
  for (const file of investigation.files) {
    fileSheet(workbook, investigation, file.fileId, legend, usedSheetNames);
  }
  qualitySheet(workbook, investigation);

  const buffer = await workbook.xlsx.writeBuffer();
  return new Uint8Array(buffer as ArrayBuffer);
}

export const XLSX_FILE_NAME = "Ek_GSM_Kayitlari.xlsx";
