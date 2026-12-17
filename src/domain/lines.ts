import type { ExportRecord } from "@tabulith/record-schema";
import { e164OfLineKey, lineKeyOf } from "./keys";
import type {
  DetectionConfidence,
  GsmRecord,
  LineCandidate,
  LineDetection,
  LineSummary,
  OperatorId,
  ParsedFile,
} from "./types";

export interface CallerSample {
  raw: string | null;
  e164: string | null;
}

function basisFor(operator: OperatorId): string {
  return operator === "turkcell"
    ? "Turkcell PDF profili, bu döküm türünde ARAYAN sütununun sorgulanan MSISDN olduğunu tanımlar. Hat, arayan alanı dolu kayıtların en sık değeri üzerinden belirlendi."
    : "Vodafone XLSX profili 01 ve 31 kodlarını Vodafone çıkışlı (giden) kayıt olarak tanımlar; bu nedenle ARAYAN sütunu Vodafone hattıdır. Hat, arayan alanı dolu kayıtların en sık değeri üzerinden belirlendi.";
}

/**
 * Hedef GSM hattını kayıtların arayan alanından belirler.
 *
 * Karşı numara hedef hat sayılmaz: yalnız arayan alanı değerlendirilir ve
 * sonuç, kapsama oranıyla birlikte döndürülür. Oran düşükse güven düşer ve
 * kullanıcı onayı gerekir.
 */
export function detectTargetLine(samples: readonly CallerSample[], operator: OperatorId): LineDetection {
  const counts = new Map<string, { value: string; count: number }>();
  let evaluated = 0;
  for (const sample of samples) {
    const key = lineKeyOf(sample.raw, sample.e164);
    if (key === null) continue;
    evaluated += 1;
    const existing = counts.get(key);
    if (existing) existing.count += 1;
    else counts.set(key, { value: sample.raw ?? sample.e164 ?? key, count: 1 });
  }

  if (evaluated === 0) {
    return {
      value: null,
      key: null,
      e164: null,
      confidence: "yok",
      coverage: 0,
      evaluated: 0,
      candidates: [],
      basis: `${basisFor(operator)} Arayan alanı dolu kayıt bulunmadığı için hat otomatik belirlenemedi.`,
    };
  }

  const candidates: LineCandidate[] = [...counts.entries()]
    .map(([key, entry]) => ({
      value: entry.value,
      key,
      count: entry.count,
      share: entry.count / evaluated,
    }))
    .sort((left, right) => right.count - left.count || left.key.localeCompare(right.key));

  const best = candidates[0];
  if (!best) {
    return {
      value: null,
      key: null,
      e164: null,
      confidence: "yok",
      coverage: 0,
      evaluated: 0,
      candidates: [],
      basis: `${basisFor(operator)} Arayan alanı dolu kayıt bulunmadığı için hat otomatik belirlenemedi.`,
    };
  }

  const second = candidates[1];
  const coverage = best.share;
  const secondShare = second?.share ?? 0;
  let confidence: DetectionConfidence;
  if (coverage >= 0.995 && secondShare < 0.05) confidence = "yuksek";
  else if (coverage >= 0.8) confidence = "orta";
  else confidence = "dusuk";

  const e164 = e164OfLineKey(best.key);
  const percent = (coverage * 100).toFixed(1).replace(".", ",");

  return {
    value: best.value,
    key: best.key,
    e164,
    confidence,
    coverage,
    evaluated,
    candidates: candidates.slice(0, 5),
    basis: `${basisFor(operator)} Arayan alanı dolu ${evaluated} kaydın ${best.count} tanesinde aynı numara görüldü (oran %${percent}).`,
  };
}

export function detectFileLine(records: readonly ExportRecord[], operator: OperatorId): LineDetection {
  const samples: CallerSample[] = records.map((record) => ({
    raw: record.taraflar.arayan_ham,
    e164: record.taraflar.arayan_e164,
  }));
  return detectTargetLine(samples, operator);
}

interface LineAccumulator {
  display: string;
  e164: string | null;
  operatorIds: Set<OperatorId>;
  fileIds: Set<string>;
  records: GsmRecord[];
}

function emptyAccumulator(display: string, e164: string | null): LineAccumulator {
  return { display, e164, operatorIds: new Set(), fileIds: new Set(), records: [] };
}

/**
 * Kayıtları incelenen hatlara göre gruplar.
 *
 * Aynı numara birden fazla dosyada geçiyorsa tek hat altında toplanır; kayıtlar
 * kendi kaynak dosyalarını korur.
 */
export function buildLineSummaries(
  files: readonly ParsedFile[],
  records: readonly GsmRecord[],
  /** Dosya kimliği -> bilirkişi hattı doğruladı mı. */
  confirmations: Readonly<Record<string, boolean>> = {},
): LineSummary[] {
  const fileById = new Map(files.map((file) => [file.fileId, file] as const));
  const groups = new Map<string, LineAccumulator>();

  for (const record of records) {
    const file = fileById.get(record.fileId);
    const detection = file?.detection;
    const display = detection?.value ?? record.callerRaw ?? record.callerE164 ?? record.lineKey;
    let group = groups.get(record.lineKey);
    if (!group) {
      group = emptyAccumulator(display, detection?.e164 ?? record.callerE164);
      groups.set(record.lineKey, group);
    }
    group.operatorIds.add(record.operator);
    group.fileIds.add(record.fileId);
    group.records.push(record);
  }

  const summaries: LineSummary[] = [];
  for (const [key, group] of groups) {
    const sorted = [...group.records].sort(compareRecords);
    const typeCounts: Record<string, number> = {};
    const directionCounts: Record<string, number> = {};
    let totalVoiceSeconds = 0;
    let voiceDurationKnownCount = 0;
    let reviewCount = 0;

    for (const record of sorted) {
      typeCounts[record.recordType] = (typeCounts[record.recordType] ?? 0) + 1;
      directionCounts[record.direction] = (directionCounts[record.direction] ?? 0) + 1;
      if (record.recordType === "sesli" && record.durationSeconds !== null) {
        totalVoiceSeconds += record.durationSeconds;
        voiceDurationKnownCount += 1;
      }
      if (record.status === "inceleme") reviewCount += 1;
    }

    const firstFile = sorted.map((record) => fileById.get(record.fileId)).find(Boolean);
    const detection = firstFile?.detection ?? {
      value: group.display,
      key,
      e164: group.e164,
      confidence: "dusuk" as const,
      coverage: 0,
      evaluated: 0,
      candidates: [],
      basis: "Hat bilgisi dosya tespitinden alınamadı.",
    };

    summaries.push({
      key,
      display: group.display,
      e164: group.e164,
      operatorIds: [...group.operatorIds].sort(),
      fileIds: [...group.fileIds],
      recordCount: sorted.length,
      acceptedCount: sorted.length - reviewCount,
      reviewCount,
      firstRecordAt: sorted.find((record) => record.localStart !== null)?.localStart ?? null,
      lastRecordAt:
        [...sorted].reverse().find((record) => record.localStart !== null)?.localStart ?? null,
      typeCounts,
      directionCounts,
      totalVoiceSeconds,
      voiceDurationKnownCount,
      smsCount: typeCounts["sms"] ?? 0,
      mmsCount: typeCounts["mms"] ?? 0,
      otherCount: (typeCounts["diger"] ?? 0) + (typeCounts["veri"] ?? 0),
      unknownTypeCount: typeCounts["bilinmiyor"] ?? 0,
      unknownDirectionCount: directionCounts["bilinmiyor"] ?? 0,
      // Hat, ancak hattı oluşturan bütün dosyalar bilirkişi tarafından
      // doğrulandığında doğrulanmış sayılır.
      confirmed: [...group.fileIds].every((fileId) => confirmations[fileId] === true),
      detection,
    });
  }

  return summaries.sort((left, right) => right.recordCount - left.recordCount);
}

export function compareRecords(left: GsmRecord, right: GsmRecord): number {
  const leftTime = left.localStart ?? "";
  const rightTime = right.localStart ?? "";
  if (leftTime !== rightTime) return leftTime < rightTime ? -1 : 1;
  return left.id.localeCompare(right.id);
}

/** Kullanıcı hattı elle düzelttiğinde kayıtların hat anahtarını günceller. */
export function applyLineOverride(
  records: readonly GsmRecord[],
  fileId: string,
  newKey: string,
): GsmRecord[] {
  const normalized = lineKeyOf(newKey, null) ?? newKey;
  return records.map((record) => {
    if (record.fileId !== fileId) return record;
    return {
      ...record,
      lineKey: normalized,
      callerMatchesLine: lineKeyOf(record.callerRaw, record.callerE164) === normalized,
    };
  });
}
