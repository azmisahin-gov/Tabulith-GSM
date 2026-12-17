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
  "Tarih/saat",
  "Tür",
  "Ham TİP",
  "Yön",
  "Arayan",
  "Aranan",
  "Süre",
  "Kaynak yeri",
  "Tekrar",
  "Not",
] as const;
const COLUMN_WIDTHS = [10, 17, 11, 6, 9, 12, 12, 7, 11, 8, 6];
const HEADER_ROW = 8;
const SUMMARY_WIDTHS = [26, 14, 14, 16, 12, 20];
const SUMMARY_COLUMNS = SUMMARY_WIDTHS.length;
const THIN_BORDER = {
  top: { style: "thin" as const, color: { argb: "FFD0D7E2" } },
  bottom: { style: "thin" as const, color: { argb: "FFD0D7E2" } },
  left: { style: "thin" as const, color: { argb: "FFD0D7E2" } },
  right: { style: "thin" as const, color: { argb: "FFD0D7E2" } },
};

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

function styleCell(
  cell: ExcelJS.Cell,
  options: { bold?: boolean; size?: number; wrap?: boolean } = {},
): void {
  cell.font = { name: FONT, size: options.size ?? 9, bold: options.bold === true };
  cell.alignment = { vertical: "top", wrapText: options.wrap ?? false };
}

function styleTableHeader(row: ExcelJS.Row, columns: number, size = 9): void {
  for (let column = 1; column <= columns; column += 1) {
    const cell = row.getCell(column);
    cell.font = { name: FONT, size, bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF12224A" } };
    cell.alignment = { vertical: "middle", horizontal: "left", wrapText: true };
    cell.border = THIN_BORDER;
  }
  row.height = 24;
}

function styleTableRow(row: ExcelJS.Row, columns: number, size = 9): void {
  for (let column = 1; column <= columns; column += 1) {
    const cell = row.getCell(column);
    cell.font = { name: FONT, size };
    cell.alignment = { vertical: "top", horizontal: "left", wrapText: true };
    cell.border = THIN_BORDER;
  }
}

function addSectionRow(sheet: ExcelJS.Worksheet, title: string): ExcelJS.Row {
  const row = sheet.addRow([title]);
  for (let column = 1; column <= SUMMARY_COLUMNS; column += 1) {
    const cell = row.getCell(column);
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE6EBF2" } };
    cell.border = THIN_BORDER;
  }
  sheet.mergeCells(row.number, 1, row.number, SUMMARY_COLUMNS);
  const cell = row.getCell(1);
  cell.font = { name: FONT, size: 10, bold: true, color: { argb: "FF12224A" } };
  cell.alignment = { vertical: "middle", horizontal: "left" };
  row.height = 22;
  return row;
}

function addMergedValueRow(
  sheet: ExcelJS.Worksheet,
  label: string,
  value: string,
): ExcelJS.Row {
  const row = sheet.addRow([label, value]);
  sheet.mergeCells(row.number, 2, row.number, SUMMARY_COLUMNS);
  styleCell(row.getCell(1), { bold: true, size: 9 });
  styleCell(row.getCell(2), { size: 9, wrap: true });
  row.height = 18;
  return row;
}

function columnLetter(column: number): string {
  let value = column;
  let result = "";
  while (value > 0) {
    const remainder = (value - 1) % 26;
    result = String.fromCharCode(65 + remainder) + result;
    value = Math.floor((value - 1) / 26);
  }
  return result;
}

function setupPortraitPrint(
  worksheet: ExcelJS.Worksheet,
  lastColumn: number,
  lastRow: number,
  headerRow?: number,
): void {
  const lastColumnLetter = columnLetter(lastColumn);
  worksheet.pageSetup = {
    paperSize: 9,
    orientation: "portrait",
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    margins: { left: 0.5, right: 0.5, top: 0.6, bottom: 0.6, header: 0.3, footer: 0.3 },
    printArea: `A1:${lastColumnLetter}${lastRow}`,
    horizontalCentered: true,
    ...(headerRow === undefined ? {} : { printTitlesRow: `${headerRow}:${headerRow}` }),
  };
  worksheet.headerFooter = {
    oddHeader: "&LGSM Haberleşme Kayıtları&R&A",
    oddFooter: "&LSayfa &P / &N&R" + "A4 dikey",
  };
}

function setupRecordPrint(worksheet: ExcelJS.Worksheet, lastColumn: number, headerRow: number): void {
  setupPortraitPrint(worksheet, lastColumn, worksheet.rowCount, headerRow);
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
  const sheet = workbook.addWorksheet("Özet", { views: [{ showGridLines: false }] });
  sheet.columns = SUMMARY_WIDTHS.map((width) => ({ width }));
  sheet.properties.defaultRowHeight = 16;

  const title = sheet.addRow(["GSM HABERLEŞME KAYITLARININ TEKNİK İNCELENMESİ"]);
  sheet.mergeCells(title.number, 1, title.number, SUMMARY_COLUMNS);
  title.height = 30;
  const titleCell = title.getCell(1);
  titleCell.font = { name: FONT, size: 14, bold: true, color: { argb: "FFFFFFFF" } };
  titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF12224A" } };
  titleCell.alignment = { vertical: "middle", horizontal: "center" };

  const subtitle = sheet.addRow(["AYRINTILI KAYIT DÖKÜMÜ — ÖZET"]);
  sheet.mergeCells(subtitle.number, 1, subtitle.number, SUMMARY_COLUMNS);
  subtitle.height = 20;
  const subtitleCell = subtitle.getCell(1);
  subtitleCell.font = { name: FONT, size: 10, bold: true, color: { argb: "FF344054" } };
  subtitleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F4F9" } };
  subtitleCell.alignment = { vertical: "middle", horizontal: "center" };

  sheet.addRow([]);
  addMergedValueRow(sheet, "Rapor tarihi", model.signature.reportDate);
  addMergedValueRow(sheet, "Dosya numarası", model.meta.caseNumberLabel);
  addMergedValueRow(sheet, "Bilirkişi", model.signature.expertName);
  sheet.addRow([]);

  const { totals } = investigation;
  addSectionRow(sheet, "İNCELEME SAYILARI");
  const metricHeader = sheet.addRow(["Gösterge", "Değer", "Gösterge", "Değer", "Gösterge", "Değer"]);
  styleTableHeader(metricHeader, SUMMARY_COLUMNS);
  const metricRows: [string, string | number][][] = [
    [
      ["Dosya sayısı", totals.fileCount],
      ["GSM hattı", totals.lineCount],
      ["Kayıt sayısı", totals.recordCount],
    ],
    [
      ["Sesli arama", totals.voiceCount],
      ["SMS", totals.smsCount],
      ["MMS", totals.mmsCount],
    ],
    [
      ["Diğer türler", totals.otherCount],
      ["Türü belirsiz", totals.unknownTypeCount],
      ["Veri kalitesi uyarısı", totals.warningCount],
    ],
    [
      ["İlk kayıt", formatLocalDateTime(totals.firstRecordAt) ?? "—"],
      ["Son kayıt", formatLocalDateTime(totals.lastRecordAt) ?? "—"],
      ["Tekrar grubu", totals.duplicateGroupCount],
    ],
  ];
  for (const pairs of metricRows) {
    const row = sheet.addRow(pairs.flatMap(([label, value]) => [label, value]));
    styleTableRow(row, SUMMARY_COLUMNS);
    row.getCell(1).font = { name: FONT, size: 9, bold: true };
    row.getCell(3).font = { name: FONT, size: 9, bold: true };
    row.getCell(5).font = { name: FONT, size: 9, bold: true };
  }
  sheet.addRow([]);

  addSectionRow(sheet, "İNCELENEN BELGELER");
  const fileHeader = sheet.addRow([
    "Dosya",
    "Operatör",
    "Biçim",
    "İncelenen hat",
    "Kayıt",
    "Dönem",
  ]);
  styleTableHeader(fileHeader, SUMMARY_COLUMNS);
  for (const file of investigation.files) {
    const row = sheet.addRow([
      file.fileName,
      file.operatorLabel,
      file.format.toUpperCase(),
      displayNumber(file.detection.value, file.detection.e164),
      file.recordCount,
      `${formatLocalDateTime(file.firstRecordAt) ?? "—"} — ${formatLocalDateTime(file.lastRecordAt) ?? "—"}`,
    ]);
    styleTableRow(row, SUMMARY_COLUMNS);
  }
  sheet.addRow([]);

  addSectionRow(sheet, "GSM HATLARI");
  const lineHeader = sheet.addRow([
    "Hat",
    "Operatör",
    "Kaynak dosya",
    "Kayıt",
    "Sesli",
    "SMS",
  ]);
  styleTableHeader(lineHeader, SUMMARY_COLUMNS);
  for (const line of investigation.lines) {
    const files = line.fileIds
      .map((fileId) => investigation.files.find((file) => file.fileId === fileId)?.fileName ?? fileId)
      .join(", ");
    const row = sheet.addRow([
      displayNumber(line.display, line.e164),
      line.operatorIds
        .map((operator) => (operator === "turkcell" ? "Turkcell" : "Vodafone"))
        .join(", "),
      files,
      line.recordCount,
      line.typeCounts["sesli"] ?? 0,
      line.smsCount,
    ]);
    styleTableRow(row, SUMMARY_COLUMNS);
  }
  sheet.addRow([]);

  addSectionRow(sheet, "VERİ KALİTESİ");
  const qualityHeader = sheet.addRow([
    "Dosya",
    "Kayıt",
    "TİP belirsiz",
    "Yön belirsiz",
    "Tarih eksik",
    "Süre eksik",
  ]);
  styleTableHeader(qualityHeader, SUMMARY_COLUMNS);
  for (const file of investigation.files) {
    const records = investigation.records.filter((record) => record.fileId === file.fileId);
    const row = sheet.addRow([
      file.fileName,
      records.length,
      records.filter((record) => record.warnings.includes("TYPE_CODE_UNKNOWN")).length,
      records.filter((record) => record.direction === "bilinmiyor").length,
      records.filter((record) => record.localStart === null).length,
      records.filter(
        (record) => record.recordType === "sesli" && record.durationSeconds === null,
      ).length,
    ]);
    styleTableRow(row, SUMMARY_COLUMNS);
  }

  if (legend.messageByCode.size > 0) {
    sheet.addRow([]);
    addSectionRow(sheet, "AÇIKLAMA KODLARI");
    const legendHeader = sheet.addRow(["Kod", "Açıklama"]);
    styleTableHeader(legendHeader, SUMMARY_COLUMNS);
    for (const [code, message] of legend.messageByCode) {
      const row = sheet.addRow([code, message]);
      styleTableRow(row, SUMMARY_COLUMNS);
      sheet.mergeCells(row.number, 2, row.number, SUMMARY_COLUMNS);
    }
  }

  sheet.addRow([]);
  const note = sheet.addRow([
    "Not",
    "Kayıtların tamamı, bu dosyadaki dosya sayfalarında kayıt referanslarıyla birlikte yer alır. " +
      "Sayfa düzeni A4 dikey ve tek sayfa genişliğine sığacak biçimde ayarlanmıştır.",
  ]);
  styleTableRow(note, SUMMARY_COLUMNS);
  sheet.mergeCells(note.number, 2, note.number, SUMMARY_COLUMNS);
  note.height = 30;

  setupPortraitPrint(sheet, SUMMARY_COLUMNS, sheet.rowCount, 1);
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
    views: [{ state: "frozen", ySplit: HEADER_ROW, showGridLines: false }],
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
    styleCell(row.getCell(2), { size: 10, wrap: true });
  }
  while (sheet.rowCount < HEADER_ROW - 1) sheet.addRow([]);

  const header = sheet.addRow([...HEADERS]);
  styleTableHeader(header, HEADERS.length, 8);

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
    styleTableRow(row, HEADERS.length, 8);
    row.getCell(1).font = { name: FONT, size: 8, bold: true };
  }

  setupRecordPrint(sheet, HEADERS.length, HEADER_ROW);
}

function qualitySheet(workbook: ExcelJS.Workbook, investigation: Investigation): void {
  const sheet = workbook.addWorksheet("Veri Kalitesi", { views: [{ showGridLines: false }] });
  sheet.columns = [30, 14, 18, 18, 14, 14].map((width) => ({ width }));
  sheet.properties.defaultRowHeight = 16;

  const title = sheet.addRow(["VERİ KALİTESİ ÖZETİ"]);
  sheet.mergeCells(title.number, 1, title.number, 6);
  title.height = 28;
  const titleCell = title.getCell(1);
  titleCell.font = { name: FONT, size: 14, bold: true, color: { argb: "FFFFFFFF" } };
  titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF12224A" } };
  titleCell.alignment = { vertical: "middle", horizontal: "center" };

  const subtitle = sheet.addRow(["Dosya bazında inceleme göstergeleri"]);
  sheet.mergeCells(subtitle.number, 1, subtitle.number, 6);
  subtitle.height = 18;
  const subtitleCell = subtitle.getCell(1);
  subtitleCell.font = { name: FONT, size: 9, color: { argb: "FF344054" } };
  subtitleCell.alignment = { vertical: "middle", horizontal: "center" };

  sheet.addRow([]);
  const header = sheet.addRow([
    "Dosya",
    "Kayıt",
    "TİP belirsiz",
    "Yön belirsiz",
    "Tarih eksik",
    "Süre eksik",
  ]);
  styleTableHeader(header, 6);

  for (const file of investigation.files) {
    const records = investigation.records.filter((record) => record.fileId === file.fileId);
    const row = sheet.addRow([
      file.fileName,
      records.length,
      records.filter((record) => record.warnings.includes("TYPE_CODE_UNKNOWN")).length,
      records.filter((record) => record.direction === "bilinmiyor").length,
      records.filter((record) => record.localStart === null).length,
      records.filter(
        (record) => record.recordType === "sesli" && record.durationSeconds === null,
      ).length,
    ]);
    styleTableRow(row, 6);
  }

  sheet.addRow([]);
  const note = sheet.addRow([
    "Not",
    "Ayrıntılı kayıtlar ve kayıt referansları, dosya sayfalarında yer alır. Bu özet A4 dikey " +
      "sayfa düzenine göre hazırlanmıştır.",
  ]);
  styleTableRow(note, 6);
  sheet.mergeCells(note.number, 2, note.number, 6);
  note.height = 30;

  setupPortraitPrint(sheet, 6, sheet.rowCount);
}

/**
 * Ayrıntılı kayıt dökümünü XLSX olarak üretir.
 *
 * Sayfalar: Özet, her kaynak dosya için bir sayfa ve veri kalitesi özeti.
 * Bütün sayfalar A4 dikey ve tek sayfa genişliğine sığacak biçimde ayarlanır;
 * kayıt sayfalarında başlık satırı her sayfada yinelenir.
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
