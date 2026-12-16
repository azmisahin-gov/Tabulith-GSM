/**
 * Rapor modeli: PDF, DOCX ve HTML önizlemesi aynı modelden üretilir.
 * Model yalnız doğrulanmış inceleme verisinden ve kullanıcının girdiği resmî
 * bilgilerden oluşur; hiçbir alan tahminle doldurulmaz.
 */
export interface TableColumn {
  header: string;
  /** Göreli genişlik ağırlığı. */
  width: number;
  align?: "left" | "right" | "center";
}

export interface ReportTable {
  caption?: string;
  columns: TableColumn[];
  rows: string[][];
  /** Başlık satırı her sayfada tekrar eder. */
  repeatHeader?: boolean;
  /** Ek tablolarında daha küçük yazı kullanılır. */
  compact?: boolean;
  /** Satır arka planı vurgusu gereken dizinler. */
  emphasizeRows?: number[];
}

export interface ChartItem {
  label: string;
  value: number;
}

export interface ChartSpec {
  kind: "bar";
  title: string;
  items: ChartItem[];
  unit: string;
  note?: string;
}

export type Block =
  | { kind: "paragraph"; text: string; strong?: boolean }
  | { kind: "subheading"; text: string }
  | { kind: "list"; items: string[]; ordered?: boolean }
  | { kind: "table"; table: ReportTable }
  | { kind: "note"; title: string; text: string; tone: "info" | "warning" }
  | { kind: "chart"; chart: ChartSpec }
  | { kind: "pagebreak" };

export interface ReportSection {
  id: string;
  title: string;
  blocks: Block[];
}

export interface AnnexGroup {
  id: string;
  title: string;
  intro: string;
  columns: TableColumn[];
  rows: string[][];
}

export interface CoverField {
  label: string;
  value: string;
  missing: boolean;
}

export interface ReportMeta {
  title: string;
  subtitle: string;
  statusLabel: string;
  isDraft: boolean;
  generatedAtIso: string;
  generatedAtDisplay: string;
  appVersion: string;
  sdkRelease: string;
  sdkPackages: { name: string; version: string }[];
  authorityLabel: string;
  caseNumberLabel: string;
}

export interface ReportSignature {
  expertName: string;
  expertTitle: string;
  registryNumber: string;
  reportDate: string;
}

export interface ReportModel {
  meta: ReportMeta;
  cover: { fields: CoverField[]; notices: string[] };
  sections: ReportSection[];
  annexes: AnnexGroup[];
  signature: ReportSignature;
  draft: { isDraft: boolean; blockers: string[]; missingFields: string[] };
}

export const MISSING_MARK = "[EKSİK — doldurulmalıdır]";

export function valueOrMissing(value: string | null, missingMark = MISSING_MARK): string {
  return value === null || value.trim() === "" ? missingMark : value.trim();
}
