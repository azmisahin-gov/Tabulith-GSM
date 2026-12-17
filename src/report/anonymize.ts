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

function digitsOf(value: string | null): string | null {
  if (value === null) return null;
  const digits = value.replace(/\D/g, "");
  return digits.length === 0 ? null : digits;
}

function extensionOf(fileName: string): string {
  const index = fileName.lastIndexOf(".");
  return index < 0 ? "" : fileName.slice(index).toLowerCase();
}

/**
 * Numarayı, uzunluğunu ve ilk dört hanesini koruyarak sıra numarasıyla değiştirir.
 * Aynı numara her yerde aynı maskeyi alır; farklı numaralar çakışmaz.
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

export function createAnonymizer(investigation: Investigation): Anonymizer {
  const fileNames = new Map<string, string>();
  investigation.files.forEach((file, index) => {
    fileNames.set(file.fileName, `Dosya-${index + 1}${extensionOf(file.fileName)}`);
  });

  const numbers = new Map<string, string>();
  const collect = (raw: string | null, e164: string | null): void => {
    const rawDigits = digitsOf(raw);
    if (rawDigits !== null && !numbers.has(rawDigits)) numbers.set(rawDigits, "");
    const e164Digits = digitsOf(e164);
    if (e164Digits !== null && !numbers.has(e164Digits)) numbers.set(e164Digits, "");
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
    .forEach((digits, index) => numbers.set(digits, maskNumber(digits, index + 1)));

  const numberPattern = /\+?\d[\d\s().-]{4,20}\d/g;

  const replace = (text: string): string => {
    if (text === "") return text;
    let result = text;
    for (const [from, to] of fileNames) {
      if (result.includes(from)) result = result.split(from).join(to);
    }
    result = result.replace(numberPattern, (match) => {
      const digits = match.replace(/\D/g, "");
      const masked = numbers.get(digits);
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
    default:
      // Tarih, unvan ve inceleme konusu kimlik belirtmez; raporun okunabilirliği için korunur.
      return { ...field, missing: false };
  }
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
  const anonymizer = createAnonymizer(investigation);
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
      fields: model.cover.fields.map(anonymizeCoverField),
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
                rows: block.table.rows.map((row) => [row[0] ?? WITHHELD, WITHHELD, WITHHELD, WITHHELD]),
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
