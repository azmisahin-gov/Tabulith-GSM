import { markCrossFileMatches } from "./records";
import type {
  CrossFileMatch,
  FileWarningSummary,
  GsmRecord,
  Investigation,
  InvestigationTotals,
  ParsedFile,
} from "./types";

const INFORMATIONAL_WARNING_CODES = new Set([
  "TIMEZONE_USER_CONFIRMED",
  "TIMEZONE_ASSUMED",
]);

export interface InvestigationInput {
  files: ParsedFile[];
  records: GsmRecord[];
  createdAt: string;
  appVersion: string;
  sdkRelease: string;
  sdkPackages: { name: string; version: string }[];
}

function aggregateWarnings(files: readonly ParsedFile[]): FileWarningSummary[] {
  const byCode = new Map<string, FileWarningSummary>();
  for (const file of files) {
    for (const warning of file.warnings) {
      const existing = byCode.get(warning.code);
      if (existing) {
        existing.count += warning.count;
        if (existing.unitName === null && warning.unitName !== null) {
          existing.unitName = warning.unitName;
          existing.location = warning.location;
        }
      } else {
        byCode.set(warning.code, { ...warning });
      }
    }
  }
  return [...byCode.values()].sort((left, right) => right.count - left.count);
}

function minMax(values: (string | null)[]): { first: string | null; last: string | null } {
  let first: string | null = null;
  let last: string | null = null;
  for (const value of values) {
    if (value === null || value === "") continue;
    if (first === null || value < first) first = value;
    if (last === null || value > last) last = value;
  }
  return { first, last };
}

function locationSortKey(record: GsmRecord): number {
  if (record.pageNumber !== null) {
    return record.pageNumber * 1_000_000 + (record.pageLineNumber ?? 0);
  }
  if (record.rowNumber !== null) {
    return (record.sheetIndex ?? 0) * 1_000_000 + record.rowNumber;
  }
  return Number.MAX_SAFE_INTEGER;
}

/**
 * Kayıtlara rapor içinde kararlı referans atar (`R-000001`).
 *
 * Sıra; dosya sırası, kaynak konumu ve kayıt kimliğine göre deterministiktir.
 * Aynı inceleme her üretildiğinde aynı kayıt aynı referansı alır.
 */
function assignRecordRefs(records: GsmRecord[], files: readonly ParsedFile[]): GsmRecord[] {
  const fileOrder = new Map(files.map((file, index) => [file.fileId, index] as const));
  const sorted = [...records].sort((left, right) => {
    const leftFile = fileOrder.get(left.fileId) ?? Number.MAX_SAFE_INTEGER;
    const rightFile = fileOrder.get(right.fileId) ?? Number.MAX_SAFE_INTEGER;
    if (leftFile !== rightFile) return leftFile - rightFile;
    const leftLocation = locationSortKey(left);
    const rightLocation = locationSortKey(right);
    if (leftLocation !== rightLocation) return leftLocation - rightLocation;
    return left.id.localeCompare(right.id);
  });
  const refs = new Map<string, string>();
  sorted.forEach((record, index) => {
    refs.set(record.id, `R-${String(index + 1).padStart(6, "0")}`);
  });
  return records.map((record) => ({ ...record, ref: refs.get(record.id) ?? "" }));
}

export function createInvestigation(input: InvestigationInput): Investigation {
  const { files, createdAt, appVersion, sdkRelease, sdkPackages } = input;
  const { records: matchedRecords, matches } = markCrossFileMatches(input.records);
  const records = assignRecordRefs(matchedRecords, files);

  const typeCounts = new Map<string, number>();
  const directionCounts = new Map<string, number>();
  let reviewCount = 0;
  let callerMismatchCount = 0;
  let totalVoiceSeconds = 0;

  for (const record of records) {
    typeCounts.set(record.recordType, (typeCounts.get(record.recordType) ?? 0) + 1);
    directionCounts.set(record.direction, (directionCounts.get(record.direction) ?? 0) + 1);
    if (record.status === "inceleme") reviewCount += 1;
    if (
      (record.callerRaw !== null || record.callerE164 !== null) &&
      !record.callerMatchesLine
    ) {
      callerMismatchCount += 1;
    }
    if (record.recordType === "sesli" && record.durationSeconds !== null) {
      totalVoiceSeconds += record.durationSeconds;
    }
  }

  const { first, last } = minMax(records.map((record) => record.localStart));

  const perOperator: Record<string, { fileCount: number; recordCount: number }> = {};
  for (const file of files) {
    const entry = (perOperator[file.operator] ??= { fileCount: 0, recordCount: 0 });
    entry.fileCount += 1;
  }
  for (const record of records) {
    const entry = (perOperator[record.operator] ??= { fileCount: 0, recordCount: 0 });
    entry.recordCount += 1;
  }

  const warnings = aggregateWarnings(files);
  const duplicateGroupCount = files.reduce(
    (sum, file) => sum + file.manifest.ozet.tekrar_grubu_sayisi,
    0,
  );

  const totals: InvestigationTotals = {
    fileCount: files.length,
    lineCount: new Set(records.map((record) => record.lineKey)).size,
    recordCount: records.length,
    acceptedCount: records.length - reviewCount,
    reviewCount,
    voiceCount: typeCounts.get("sesli") ?? 0,
    smsCount: typeCounts.get("sms") ?? 0,
    mmsCount: typeCounts.get("mms") ?? 0,
    otherCount: (typeCounts.get("diger") ?? 0) + (typeCounts.get("veri") ?? 0),
    unknownTypeCount: typeCounts.get("bilinmiyor") ?? 0,
    dataCount: typeCounts.get("veri") ?? 0,
    incomingCount: directionCounts.get("gelen") ?? 0,
    outgoingCount: directionCounts.get("giden") ?? 0,
    redirectedCount: directionCounts.get("yonlendirilen") ?? 0,
    unknownDirectionCount: directionCounts.get("bilinmiyor") ?? 0,
    warningCount: warnings
      .filter((warning) => !INFORMATIONAL_WARNING_CODES.has(warning.code))
      .reduce((sum, warning) => sum + warning.count, 0),
    blockingWarningCount: reviewCount,
    duplicateGroupCount,
    crossFileMatchCount: matches.length,
    callerMismatchCount,
    firstRecordAt: first,
    lastRecordAt: last,
    totalVoiceSeconds,
    perOperator,
  };

  const profiles = new Map<
    string,
    { profileId: string; profileVersion: string; dictionaryId: string; dictionaryVersion: string }
  >();
  for (const file of files) {
    profiles.set(file.profileId, {
      profileId: file.profileId,
      profileVersion: file.profileVersion,
      dictionaryId: file.dictionaryId,
      dictionaryVersion: file.dictionaryVersion,
    });
  }

  return {
    createdAt,
    appVersion,
    sdkRelease,
    sdkPackages,
    files,
    lines: [],
    records,
    totals,
    warnings,
    errors: files.flatMap((file) => file.errors),
    crossFileMatches: matches,
    profiles: [...profiles.values()],
  };
}

export function groupCrossFileMatchesByFile(matches: readonly CrossFileMatch[]): Map<string, number> {
  const byFile = new Map<string, number>();
  for (const match of matches) {
    for (const fileName of match.fileNames) {
      byFile.set(fileName, (byFile.get(fileName) ?? 0) + 1);
    }
  }
  return byFile;
}
