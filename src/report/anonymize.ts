import { lineKeyOf } from "../domain/keys";
import type { GsmRecord, Investigation, LineSummary, ParsedFile } from "../domain/types";
import type { Block, ReportModel, ReportSection, ReportTable, TocEntry } from "./types";

/**
 * Anonim değerlendirme nüshası.
 *
 * Amaç: bilirkişinin kendi gerçek raporunu, girdiği künye bilgileri ve iletişim
 * numaraları olmadan dış değerlendirmeye verebilmesi. Dönüşüm yalnız tanımlayıcı
 * metinleri değiştirir; sayımlar, tablolar, ek satırları ve kayıt referansları
 * birebir korunur. Böylece nüsha, gerçek raporla aynı yapıyı ve tutarlılığı taşır.
 */
export interface Anonymizer {
  replace(text: string): string;
  fileCount: number;
  numberCount: number;
}

/** Kimliği belirten metinlerin yerine kullanılan işaret. */
const WITHHELD = "…";

function extensionOf(fileName: string): string {
  const index = fileName.lastIndexOf(".");
  return index < 0 ? "" : fileName.slice(index).toLowerCase();
}

/**
 * Kanonik numara anahtarını, ilk dört hanesini ve uzunluğunu koruyarak sıra
 * numarasıyla değiştirir. Aynı abone numarası farklı yazımlarda da aynı
 * kanonik anahtara indiği için aynı maskeyi alır.
 */
function maskNumber(digits: string, index: number): string {
  if (digits.length < 7) return digits;
  const prefix = digits.slice(0, 4);
  const width = digits.length - prefix.length;
  const suffix = String(index).padStart(width, "0").slice(-width);
  return `${prefix}${suffix}`;
}

function maskAuthority(value: string): string {
  if (/başsavcılığı/i.test(value)) return `… Cumhuriyet Başsavcılığı`;
  if (/mahkemesi/i.test(value)) return `… Mahkemesi`;
  if (/müdürlüğü/i.test(value)) return `… Müdürlüğü`;
  if (/kurumu/i.test(value)) return `… Kurumu`;
  return WITHHELD;
}

function maskCaseNumber(value: string): string {
  const match = /^(\d{4})\s*\//.exec(value.trim());
  return match?.[1] !== undefined ? `${match[1]}/…` : WITHHELD;
}

export function createAnonymizer(
  investigation: Investigation,
  sensitiveValues: readonly string[] = [],
): Anonymizer {
  const fileNames = new Map<string, string>();
  investigation.files.forEach((file, index) => {
    fileNames.set(file.fileName, `Dosya-${index + 1}${extensionOf(file.fileName)}`);
  });

  const sensitive = new Map<string, string>();
  for (const value of sensitiveValues) {
    const trimmed = value.trim();
    if (trimmed.length >= 3) sensitive.set(trimmed, WITHHELD);
  }

  // Numara anahtarları ham/e164 biçimlerinden bağımsız üretilir. Böylece aynı
  // abone numarası farklı yazımlarla geçse de aynı maskeyi alır.
  const numbers = new Map<string, string>();
  const collect = (raw: string | null, e164: string | null): void => {
    const key = lineKeyOf(raw, e164);
    if (key !== null) numbers.set(key, "");
  };
  for (const record of investigation.records) {
    collect(record.callerRaw, record.callerE164);
    collect(record.calleeRaw, record.calleeE164);
  }
  for (const line of investigation.lines) {
    collect(line.display, line.e164);
  }
  [...numbers.keys()]
    .sort((left, right) => left.localeCompare(right))
    .forEach((key, index) => numbers.set(key, maskNumber(key, index + 1)));

  const numberPattern = /\+?\d[\d\s().-]{4,20}\d/g;

  const replace = (text: string): string => {
    if (text === "") return text;
    let result = text;
    for (const [from, to] of [...sensitive.entries()].sort(
      (left, right) => right[0].length - left[0].length,
    )) {
      if (result.includes(from)) result = result.split(from).join(to);
    }
    for (const [from, to] of fileNames) {
      if (result.includes(from)) result = result.split(from).join(to);
    }
    result = result.replace(numberPattern, (match) => {
      const key = lineKeyOf(match, null);
      const masked = key === null ? undefined : numbers.get(key);
      return masked === undefined ? match : masked;
    });
    return result;
  };

  return { replace, fileCount: fileNames.size, numberCount: numbers.size };
}

function anonymizeTable(table: ReportTable, anonymizer: Anonymizer): ReportTable {
  return {
    ...table,
    ...(table.caption === undefined ? {} : { caption: anonymizer.replace(table.caption) }),
    rows: table.rows.map((row) => row.map((cell) => anonymizer.replace(cell))),
  };
}

function anonymizeBlock(block: Block, anonymizer: Anonymizer): Block {
  switch (block.kind) {
    case "paragraph":
      return { ...block, text: anonymizer.replace(block.text) };
    case "subheading":
      return { ...block, text: anonymizer.replace(block.text) };
    case "list":
      return { ...block, items: block.items.map((item) => anonymizer.replace(item)) };
    case "table":
      return { ...block, table: anonymizeTable(block.table, anonymizer) };
    case "note":
      return { ...block, text: anonymizer.replace(block.text) };
    case "chart":
      return {
        ...block,
        chart: {
          ...block.chart,
          title: anonymizer.replace(block.chart.title),
          items: block.chart.items.map((item) => ({
            ...item,
            label: anonymizer.replace(item.label),
          })),
          ...(block.chart.note === undefined
            ? {}
            : { note: anonymizer.replace(block.chart.note) }),
        },
      };
    case "pagebreak":
      return block;
  }
}

function anonymizeSection(section: ReportSection, anonymizer: Anonymizer): ReportSection {
  return {
    ...section,
    blocks: section.blocks.map((block) => anonymizeBlock(block, anonymizer)),
  };
}

function anonymizeCoverField(
  field: ReportModel["cover"]["fields"][number],
  anonymizer: Anonymizer,
): ReportModel["cover"]["fields"][number] {
  switch (field.label) {
    case "Görevlendiren merci":
      return { ...field, value: maskAuthority(field.value), missing: false };
    case "Dosya numarası":
      return { ...field, value: maskCaseNumber(field.value), missing: false };
    case "Taraf bilgileri":
    case "Bilirkişi":
    case "Sicil numarası":
      return { ...field, value: WITHHELD, missing: false };
    case "İnceleme konusu":
      return { ...field, value: anonymizer.replace(field.value), missing: field.missing };
    default:
      // Tarih ve unvan kimlik belirtmez; raporun okunabilirliği için korunur.
      return { ...field };
  }
}

/** Kapak ve görevlendirme metninde geçebilecek tanımlayıcı değerler. */
function sensitiveValuesOf(model: ReportModel): string[] {
  const values: string[] = [];
  const add = (value: string | null | undefined): void => {
    if (value !== null && value !== undefined && value.trim().length >= 3) {
      values.push(value.trim());
    }
  };
  for (const field of model.cover.fields) {
    if (field.missing) continue;
    switch (field.label) {
      case "Görevlendiren merci":
      case "Dosya numarası":
      case "Bilirkişi":
      case "Sicil numarası":
        add(field.value);
        break;
      case "Taraf bilgileri": {
        add(field.value);
        for (const part of field.value.split(/[—–\-;,\n]/)) {
          const separator = part.indexOf(":");
          add((separator >= 0 ? part.slice(separator + 1) : part).trim());
        }
        break;
      }
      default:
        break;
    }
  }
  add(model.signature.expertName);
  add(model.signature.registryNumber);
  return [...new Set(values)];
}

export interface AnonymizedReport {
  model: ReportModel;
  investigation: Investigation;
  anonymizer: Anonymizer;
}

function anonymizeRecord(record: GsmRecord, anonymizer: Anonymizer): GsmRecord {
  return {
    ...record,
    callerRaw: record.callerRaw === null ? null : anonymizer.replace(record.callerRaw),
    calleeRaw: record.calleeRaw === null ? null : anonymizer.replace(record.calleeRaw),
    callerE164: record.callerE164 === null ? null : anonymizer.replace(record.callerE164),
    calleeE164: record.calleeE164 === null ? null : anonymizer.replace(record.calleeE164),
    sheetName: record.sheetName === null ? null : anonymizer.replace(record.sheetName),
  };
}

function anonymizeLine(line: LineSummary, anonymizer: Anonymizer): LineSummary {
  return {
    ...line,
    display: anonymizer.replace(line.display),
    e164: line.e164 === null ? null : anonymizer.replace(line.e164),
    detection: {
      ...line.detection,
      value: line.detection.value === null ? null : anonymizer.replace(line.detection.value),
      e164: line.detection.e164 === null ? null : anonymizer.replace(line.detection.e164),
      candidates: line.detection.candidates.map((candidate) => ({
        ...candidate,
        value: anonymizer.replace(candidate.value),
      })),
    },
  };
}

function anonymizeFile(file: ParsedFile, anonymizer: Anonymizer): ParsedFile {
  return {
    ...file,
    fileName: anonymizer.replace(file.fileName),
    sha256: file.sha256,
    detection: {
      ...file.detection,
      value: file.detection.value === null ? null : anonymizer.replace(file.detection.value),
      e164: file.detection.e164 === null ? null : anonymizer.replace(file.detection.e164),
      candidates: file.detection.candidates.map((candidate) => ({
        ...candidate,
        value: anonymizer.replace(candidate.value),
      })),
    },
    units: file.units.map((unit) => ({ ...unit, name: anonymizer.replace(unit.name) })),
    warnings: file.warnings.map((warning) => ({
      ...warning,
      unitName: warning.unitName === null ? null : anonymizer.replace(warning.unitName),
      location: warning.location === null ? null : anonymizer.replace(warning.location),
    })),
    errors: file.errors.map((error) => ({
      ...error,
      unitName: error.unitName === null ? null : anonymizer.replace(error.unitName),
      location: error.location === null ? null : anonymizer.replace(error.location),
    })),
  };
}

function anonymizeInvestigation(investigation: Investigation, anonymizer: Anonymizer): Investigation {
  return {
    ...investigation,
    files: investigation.files.map((file) => anonymizeFile(file, anonymizer)),
    lines: investigation.lines.map((line) => anonymizeLine(line, anonymizer)),
    records: investigation.records.map((record) => anonymizeRecord(record, anonymizer)),
    crossFileMatches: investigation.crossFileMatches.map((match) => ({
      ...match,
      fileNames: match.fileNames.map((name) => anonymizer.replace(name)),
    })),
  };
}

/**
 * Raporu ve incelemeyi anonimleştirir.
 *
 * Dönüşüm sonrası model, aynı bölümleri, aynı tablo satırlarını, aynı kayıt
 * referanslarını ve aynı sayımları taşır; yalnız tanımlayıcı metinler maskelenir.
 */
export function anonymizeReport(model: ReportModel, investigation: Investigation): AnonymizedReport {
  const anonymizer = createAnonymizer(investigation, sensitiveValuesOf(model));
  const toc: TocEntry[] = model.toc.map((entry) => ({
    ...entry,
    title: anonymizer.replace(entry.title),
  }));

  const anonymizedModel: ReportModel = {
    meta: {
      ...model.meta,
      authorityLabel: maskAuthority(model.meta.authorityLabel),
      caseNumberLabel: maskCaseNumber(model.meta.caseNumberLabel),
      authorName: null,
    },
    cover: {
      fields: model.cover.fields.map((field) => anonymizeCoverField(field, anonymizer)),
      notices: model.cover.notices.map((notice) => anonymizer.replace(notice)),
    },
    toc,
    sections: model.sections.map((section) => anonymizeSection(section, anonymizer)).map((section) => {
      // Operatör üst yazısı abonelik bilgisi içerebilir; anonim nüshada gizlenir.
      if (section.id !== "belgeler") return section;
      return {
        ...section,
        blocks: section.blocks.map((block) => {
          if (block.kind === "note" && block.title === "Operatör üst yazısı") {
            return { ...block, text: WITHHELD };
          }
          if (block.kind === "table" && block.table.caption?.includes("Operatör üst yazı") === true) {
            return {
              ...block,
              table: {
                ...block.table,
                columns: [
                  { header: "Dosya", width: 60 },
                  { header: "Durum", width: 40 },
                ],
                rows: block.table.rows.map((row) => [row[0] ?? WITHHELD, "Gizlendi"]),
              },
            };
          }
          return block;
        }),
      };
    }),
    signature: {
      expertName: WITHHELD,
      expertTitle: model.signature.expertTitle,
      registryNumber: WITHHELD,
      reportDate: model.signature.reportDate,
    },
    draft: model.draft,
  };

  return {
    model: anonymizedModel,
    investigation: anonymizeInvestigation(investigation, anonymizer),
    anonymizer,
  };
}

export { WITHHELD };
