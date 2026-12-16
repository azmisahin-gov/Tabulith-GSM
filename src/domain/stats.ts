import { monthKeyOf } from "./labels";
import type { GsmRecord } from "./types";

export interface DurationStats {
  count: number;
  totalSeconds: number;
  minSeconds: number;
  maxSeconds: number;
  averageSeconds: number;
}

export function durationStats(records: readonly GsmRecord[]): DurationStats | null {
  let count = 0;
  let total = 0;
  let min = Number.POSITIVE_INFINITY;
  let max = 0;
  for (const record of records) {
    if (record.durationSeconds === null) continue;
    count += 1;
    total += record.durationSeconds;
    if (record.durationSeconds < min) min = record.durationSeconds;
    if (record.durationSeconds > max) max = record.durationSeconds;
  }
  if (count === 0) return null;
  return {
    count,
    totalSeconds: total,
    minSeconds: min,
    maxSeconds: max,
    averageSeconds: total / count,
  };
}

export interface MonthBucket {
  key: string;
  count: number;
}

/** Kayıtları ay bazında sayar; tarihi okunamayan kayıtlar ayrı sayılır. */
export function monthlyBuckets(records: readonly GsmRecord[]): {
  buckets: MonthBucket[];
  undated: number;
} {
  const counts = new Map<string, number>();
  let undated = 0;
  for (const record of records) {
    const key = monthKeyOf(record.localStart);
    if (key === null) {
      undated += 1;
      continue;
    }
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const buckets = [...counts.entries()]
    .map(([key, count]) => ({ key, count }))
    .sort((left, right) => left.key.localeCompare(right.key));
  return { buckets, undated };
}

export function countBy<T extends string>(
  records: readonly GsmRecord[],
  selector: (record: GsmRecord) => T,
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const record of records) {
    const key = selector(record);
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

export function hasWarning(record: GsmRecord, code: string): boolean {
  return record.warnings.includes(code);
}

export function distinctRawTypeCodes(
  records: readonly GsmRecord[],
  predicate: (record: GsmRecord) => boolean,
): string[] {
  const codes = new Set<string>();
  for (const record of records) {
    if (!predicate(record)) continue;
    if (record.rawTypeCode !== null && record.rawTypeCode !== "") codes.add(record.rawTypeCode);
  }
  return [...codes].sort((left, right) => left.localeCompare(right, "tr"));
}
