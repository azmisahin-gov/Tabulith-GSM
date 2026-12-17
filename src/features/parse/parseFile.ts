import { createPdfAdapter } from "@tabulith/adapter-pdf";
import { xlsxAdapter } from "@tabulith/adapter-xlsx";
import {
  ParserError,
  bytesInputSource,
  createParser,
  type OperatorProfile,
  type ParserAdapter,
  type ParserEvent,
  type ProgressInfo,
} from "@tabulith/parser-core";
import { turkcellTrPdfProfile } from "@tabulith/profile-turkcell-tr";
import { vodafoneTrXlsxProfile } from "@tabulith/profile-vodafone-tr";
import {
  describeError,
  toExportRecord,
  type InternalRecord,
  type Manifest,
  type SimilarityGroup,
} from "@tabulith/record-schema";
import { OPERATOR_LABELS } from "../../domain/labels";
import { detectFileLine } from "../../domain/lines";
import { toGsmRecord } from "../../domain/records";
import type {
  FileErrorSummary,
  FileWarningSummary,
  GsmRecord,
  OperatorId,
  ParsedFile,
  SkippedSummary,
  SourceFormat,
  SourceUnitSummary,
} from "../../domain/types";

export interface ProfileBinding {
  profile: OperatorProfile;
  operator: OperatorId;
  format: SourceFormat;
}

/**
 * İlk sürümde desteklenen operatör profilleri.
 *
 * Profil nesneleri doğrudan SDK paketlerinden alınır; uygulama kendi profilini
 * veya kendi kod sözlüğünü tanımlamaz.
 */
export const SUPPORTED_PROFILES: readonly ProfileBinding[] = [
  { profile: turkcellTrPdfProfile, operator: "turkcell", format: "pdf" },
  { profile: vodafoneTrXlsxProfile, operator: "vodafone", format: "xlsx" },
];

export interface ParseFileInput {
  fileId: string;
  fileName: string;
  bytes: Uint8Array;
  appVersion: string;
  pdfjsWorkerSrc?: string;
  standardFontDataUrl?: string;
  signal?: AbortSignal;
  onProgress?: (progress: ProgressInfo) => void;
}

export interface ParseFileResult {
  file: ParsedFile;
  records: GsmRecord[];
}

export class UnsupportedFileError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "UnsupportedFileError";
    this.code = code;
  }
}

function extensionOf(fileName: string): string {
  const index = fileName.lastIndexOf(".");
  return index < 0 ? "" : fileName.slice(index + 1).toLowerCase();
}

/** Dosya biçimini uzantı ve imza baytlarına göre belirler. */
export function detectFormat(bytes: Uint8Array, fileName: string): SourceFormat | null {
  const extension = extensionOf(fileName);
  const isPdf = bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;
  if (isPdf || extension === "pdf") return "pdf";
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  if (isZip || extension === "xlsx") return "xlsx";
  return null;
}

export function profileForFormat(format: SourceFormat): ProfileBinding | null {
  return SUPPORTED_PROFILES.find((binding) => binding.format === format) ?? null;
}

function buildAdapters(input: ParseFileInput): ParserAdapter[] {
  const pdfOptions = {
    ...(input.pdfjsWorkerSrc === undefined ? {} : { workerSrc: input.pdfjsWorkerSrc }),
    ...(input.standardFontDataUrl === undefined
      ? {}
      : { standardFontDataUrl: input.standardFontDataUrl }),
  };
  return [createPdfAdapter(pdfOptions), xlsxAdapter];
}

function timezoneNote(profile: OperatorProfile): string {
  switch (profile.timezoneSource) {
    case "source":
      return "Saat dilimi kaynak belgede bildirilmiştir.";
    case "user":
      return `Kaynak dosyada saat dilimi alanı bulunmamaktadır; ${profile.timezone ?? "bilinmeyen"} değeri kullanıcı teyidine dayanır, dosyanın kendi bildirimi değildir. Saat dilimi ayrıca doğrulanmamıştır.`;
    case "profile":
      return `Kaynak dosyada saat dilimi alanı bulunmamaktadır; ${profile.timezone ?? "bilinmeyen"} değeri profil varsayımıdır. Saat dilimi ayrıca doğrulanmamıştır.`;
    default:
      return "Saat dilimi belirlenememiştir; tarih-saat değerleri yorumsuz bırakılmıştır.";
  }
}

function timezoneSourceOf(profile: OperatorProfile): ParsedFile["timezoneSource"] {
  switch (profile.timezoneSource) {
    case "source":
      return "kaynak";
    case "user":
      return "kullanici";
    case "profile":
      return "profil";
    default:
      return "bilinmiyor";
  }
}

function summarizeUnits(manifest: Manifest): SourceUnitSummary[] {
  const skippedByUnit = new Map<string, Map<string, number>>();
  for (const item of manifest.atlanan_ogeler) {
    const byReason = skippedByUnit.get(item.birim_adi) ?? new Map<string, number>();
    byReason.set(item.neden_kodu, (byReason.get(item.neden_kodu) ?? 0) + 1);
    skippedByUnit.set(item.birim_adi, byReason);
  }

  return manifest.kaynak_birimleri.map((unit) => ({
    kind: unit.birim_turu,
    name: unit.birim_adi,
    pageNumber: unit.sayfa_no,
    sheetIndex: unit.sayfa_sirasi,
    rawLineCount: unit.ham_satir_sayisi,
    candidateLineCount: unit.aday_satir_sayisi,
    acceptedCount: unit.kabul_edilen_kayit_sayisi,
    reviewCount: unit.inceleme_gerektiren_kayit_sayisi,
    headerLineCount: unit.baslik_satiri_sayisi,
    footerLineCount: unit.altbilgi_ve_aciklama_satiri_sayisi,
    emptyLineCount: unit.bos_satir_sayisi,
    skippedLineCount: unit.atlanan_satir_sayisi,
    rejectedCandidateCount: unit.reddedilen_aday_sayisi,
    ocrUsed: unit.ocr_kullanildi,
    skippedReasons: [...(skippedByUnit.get(unit.birim_adi) ?? new Map<string, number>()).entries()]
      .map(([reasonCode, count]) => ({ reasonCode, count }))
      .sort((left, right) => right.count - left.count),
  }));
}

function aggregateSkipped(manifest: Manifest): SkippedSummary[] {
  const counts = new Map<string, SkippedSummary>();
  for (const item of manifest.atlanan_ogeler) {
    const key = `${item.sinif}|${item.neden_kodu}`;
    const existing = counts.get(key);
    if (existing) existing.count += 1;
    else counts.set(key, { category: item.sinif, reasonCode: item.neden_kodu, count: 1 });
  }
  return [...counts.values()].sort((left, right) => right.count - left.count);
}

function mapParserError(error: unknown): { code: string; message: string; suggestion: string } {
  if (error instanceof ParserError) {
    const described = describeError(error.code);
    return { code: error.code, message: described.message, suggestion: described.suggestion };
  }
  return {
    code: "PARSE_ERROR",
    message: error instanceof Error ? error.message : "Dosya işlenemedi.",
    suggestion: "Dosyayı yeniden seçin veya desteklenen bir operatör dökümü yükleyin.",
  };
}

/**
 * Tek bir kaynak dosyayı SDK ile ayrıştırır ve rapor modeline uygun özet üretir.
 *
 * Hiçbir kayıt birleştirilmez, silinmez veya yeniden yorumlanmaz. Kayıtlar
 * SDK'nın dışa aktarma modelinden birebir çevrilir.
 */
export async function parseGsmFile(input: ParseFileInput): Promise<ParseFileResult> {
  const format = detectFormat(input.bytes, input.fileName);
  if (format === null) {
    throw new UnsupportedFileError(
      "UNSUPPORTED_FORMAT",
      "Dosya biçimi desteklenmiyor. Yalnız Turkcell PDF ve Vodafone XLSX dosyaları işlenebilir.",
    );
  }
  const binding = profileForFormat(format);
  if (!binding) {
    throw new UnsupportedFileError(
      "UNSUPPORTED_PROFILE",
      "Bu dosya biçimi için doğrulanmış operatör profili bulunmuyor.",
    );
  }

  const adapters = buildAdapters(input);
  const parser = createParser({ adapters });
  const warnings = new Map<string, FileWarningSummary>();
  const errors: FileErrorSummary[] = [];
  const collected: InternalRecord[] = [];
  const similarityGroups: SimilarityGroup[] = [];
  const state: { manifest: Manifest | null } = { manifest: null };

  try {
    const run = await parser.createRun({
      input: bytesInputSource(input.fileName, input.bytes),
      profile: binding.profile,
      appVersion: input.appVersion,
      ...(input.signal === undefined ? {} : { signal: input.signal }),
    });

    for await (const event of run.events()) {
      applyEvent(event);
    }
  } catch (error) {
    const mapped = mapParserError(error);
    errors.push({
      code: mapped.code,
      message: mapped.message,
      suggestion: mapped.suggestion,
      fatal: true,
      unitName: null,
      location: null,
    });
  }

  function applyEvent(event: ParserEvent): void {
    switch (event.type) {
      case "record":
        collected.push(event.record);
        break;
      case "progress":
        input.onProgress?.(event.progress);
        break;
      case "warning": {
        const existing = warnings.get(event.code);
        if (existing) existing.count += 1;
        else
          warnings.set(event.code, {
            code: event.code,
            message: event.message,
            count: 1,
            unitName: event.unitName,
            location: event.location,
          });
        break;
      }
      case "error":
        errors.push({
          code: event.code,
          message: event.message,
          suggestion: event.suggestion,
          fatal: event.fatal,
          unitName: event.unitName,
          location: event.location,
        });
        break;
      case "similarity":
        similarityGroups.push(...event.groups);
        break;
      case "complete":
        state.manifest = event.manifest;
        break;
      case "manifest":
        state.manifest ??= event.manifest;
        break;
    }
  }

  const manifest = state.manifest;
  if (manifest === null) {
    const fatal = errors.find((error) => error.fatal);
    throw new UnsupportedFileError(
      fatal?.code ?? "PARSE_ERROR",
      fatal?.message ?? "Dosya işlenemedi; kayıt okunamadı.",
    );
  }

  const exported = collected.map((record) => toExportRecord(record));
  const detection = detectFileLine(exported, binding.operator);
  // Hat güvenle belirlenemediyse boş anahtar kullanılmaz: her dosya kendi
  // belirsiz anahtarını alır, böylece farklı dosyaların kayıtları yanlışlıkla
  // aynı hatta birleştirilmez.
  const lineKey = detection.key ?? `belirsiz:${input.fileId}`;

  // Tekrar/benzerlik grupları ayrı bir olayla gelir; kayıtlar silinmeden
  // yalnız grup kimliğiyle işaretlenir.
  // Grup kimlikleri dosya içinde üretilir; dosyalar arasında çakışmaması için
  // dosya kimliğiyle birlikte saklanır.
  const similarityByRecord = new Map<string, string>();
  for (const group of similarityGroups) {
    const groupId = `${input.fileId}:${group.grup_id}`;
    for (const recordId of group.kayit_idleri) similarityByRecord.set(recordId, groupId);
  }

  const records = exported.map((record) => {
    const mapped = toGsmRecord(record, {
      fileId: input.fileId,
      lineKey,
      operator: binding.operator,
    });
    return { ...mapped, similarityGroupId: similarityByRecord.get(mapped.id) ?? null };
  });

  const pageCount = manifest.kaynak_birimleri.filter((unit) => unit.birim_turu === "pdf_sayfasi").length;
  const sheetCount = manifest.kaynak_birimleri.filter(
    (unit) => unit.birim_turu === "excel_sayfasi",
  ).length;
  const acceptedCount = records.filter((record) => record.status === "kabul").length;
  const reviewCount = records.length - acceptedCount;
  const times = records
    .map((record) => record.localStart)
    .filter((value): value is string => value !== null)
    .sort();
  const callerMismatchCount = records.filter(
    (record) =>
      (record.callerRaw !== null || record.callerE164 !== null) && !record.callerMatchesLine,
  ).length;
  const sourceLocationMissingCount = records.filter(
    (record) => record.pageNumber === null && record.rowNumber === null,
  ).length;

  const accountingIssues: string[] = [];
  const acceptedFromRecords = records.filter((record) => record.status === "kabul").length;
  const reviewFromRecords = records.length - acceptedFromRecords;
  if (manifest.ozet.kabul_edilen_kayit_sayisi !== acceptedFromRecords) {
    accountingIssues.push(
      `Kabul edilen kayıt sayısı manifestte ${manifest.ozet.kabul_edilen_kayit_sayisi}, kayıtlarda ${acceptedFromRecords}.`,
    );
  }
  if (manifest.ozet.inceleme_gerektiren_kayit_sayisi !== reviewFromRecords) {
    accountingIssues.push(
      `İncelemeye ayrılan kayıt sayısı manifestte ${manifest.ozet.inceleme_gerektiren_kayit_sayisi}, kayıtlarda ${reviewFromRecords}.`,
    );
  }
  const unitAccepted = manifest.kaynak_birimleri.reduce(
    (sum, unit) => sum + unit.kabul_edilen_kayit_sayisi,
    0,
  );
  const unitReview = manifest.kaynak_birimleri.reduce(
    (sum, unit) => sum + unit.inceleme_gerektiren_kayit_sayisi,
    0,
  );
  if (unitAccepted + unitReview !== records.length) {
    accountingIssues.push(
      `Kaynak birimleri toplamı ${unitAccepted + unitReview}, okunan kayıt sayısı ${records.length}.`,
    );
  }
  if (manifest.ozet.sayim_mutabakati === "farkli" && manifest.ozet.bildirilen_kayit_sayisi !== null) {
    accountingIssues.push(
      `Kaynakta bildirilen kayıt sayısı ${manifest.ozet.bildirilen_kayit_sayisi}, hesaplanan ${records.length}.`,
    );
  }

  const file: ParsedFile = {
    fileId: input.fileId,
    fileName: input.fileName,
    sizeBytes: input.bytes.byteLength,
    sha256: manifest.kaynak_dosya.dosya_sha256,
    format,
    operator: binding.operator,
    operatorLabel: OPERATOR_LABELS[binding.operator],
    profileId: binding.profile.id,
    profileVersion: binding.profile.version,
    dictionaryId: binding.profile.dictionary.id,
    dictionaryVersion: binding.profile.dictionary.version,
    timezone: binding.profile.timezone,
    timezoneSource: timezoneSourceOf(binding.profile),
    timezoneNote: timezoneNote(binding.profile),
    pageCount: pageCount === 0 ? null : pageCount,
    sheetCount: sheetCount === 0 ? null : sheetCount,
    unitCount: manifest.kaynak_birimleri.length,
    detection,
    recordCount: records.length,
    acceptedCount,
    reviewCount,
    firstRecordAt: times[0] ?? null,
    lastRecordAt: times[times.length - 1] ?? null,
    reportedCount: manifest.ozet.bildirilen_kayit_sayisi,
    reconciliation: manifest.ozet.sayim_mutabakati,
    manifest,
    units: summarizeUnits(manifest),
    warnings: [...warnings.values()].sort((left, right) => right.count - left.count),
    errors,
    skipped: aggregateSkipped(manifest),
    similarityGroups,
    accountingOk: accountingIssues.length === 0,
    accountingIssues,
    sourceLocationMissingCount,
    callerMismatchCount,
  };

  return { file, records };
}
