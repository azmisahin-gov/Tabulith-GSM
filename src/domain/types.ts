/**
 * Uygulamanın iç veri modeli.
 *
 * Bu tipler SDK'nın dışa aktarma modelinden (ExportRecord) türetilir; kayıtlar
 * hiçbir zaman yeniden yorumlanmaz, yalnız rapor için gruplanır. Kaynak konumu
 * (dosya, PDF sayfası, Excel satırı) her kayıtta korunur.
 */
import type {
  ExportDirection,
  ExportQualityStatus,
  ExportRecordType,
  ExportTimezoneSource,
  Manifest,
  SimilarityGroup,
} from "@tabulith/record-schema";

export type OperatorId = "turkcell" | "vodafone";

export type SourceFormat = "pdf" | "xlsx";

export type DetectionConfidence = "yuksek" | "orta" | "dusuk" | "yok";

export interface LineCandidate {
  /** Kaynaktaki ham numara değeri (biçim korunur). */
  value: string;
  /** Karşılaştırma için yalnız rakamlardan oluşan anahtar. */
  key: string;
  count: number;
  share: number;
}

export interface LineDetection {
  /** Tespit edilen hat; güven yeterli değilse null olabilir. */
  value: string | null;
  key: string | null;
  e164: string | null;
  confidence: DetectionConfidence;
  /** Arayan alanı dolu kayıtlar içinde en sık değerin oranı. */
  coverage: number;
  evaluated: number;
  candidates: LineCandidate[];
  /** Tespitin dayanağı; kullanıcıya ve rapora aynen aktarılır. */
  basis: string;
}

export interface GsmRecord {
  /** SDK kayıt kimliği (kaynak özeti + konumundan üretilir). */
  id: string;
  /**
   * Rapor içinde kararlı kayıt referansı (ör. `R-000123`).
   * Dosya ve kaynak konumuna göre deterministik sıralamayla atanır; eklerde,
   * veri kalitesi bölümünde ve XLSX çıktısında aynı kaydı gösterir.
   */
  ref: string;
  fileId: string;
  lineKey: string;
  operator: OperatorId;
  recordType: ExportRecordType;
  rawTypeCode: string | null;
  direction: ExportDirection;
  rawDirectionCode: string | null;
  rawStart: string | null;
  localStart: string | null;
  utcStart: string | null;
  timezone: string | null;
  timezoneSource: ExportTimezoneSource;
  callerRaw: string | null;
  calleeRaw: string | null;
  callerE164: string | null;
  calleeE164: string | null;
  durationRaw: string | null;
  durationSeconds: number | null;
  pageNumber: number | null;
  pageLineNumber: number | null;
  sheetName: string | null;
  sheetIndex: number | null;
  rowNumber: number | null;
  logicalRecordNumber: number | null;
  status: ExportQualityStatus;
  warnings: string[];
  /** SDK'nın aynı dosya içindeki tekrar/benzerlik grubu. */
  similarityGroupId: string | null;
  /** Kaydın arayan alanı, dosyanın incelenen hattıyla eşleşiyor mu. */
  callerMatchesLine: boolean;
  /** Farklı kaynak dosyalarda bulunan olası eşleşme grubu (kayıt silinmez). */
  crossFileGroupId: string | null;
}

export interface FileWarningSummary {
  code: string;
  message: string;
  count: number;
  unitName: string | null;
  location: string | null;
}

export interface FileErrorSummary {
  code: string;
  message: string;
  suggestion: string;
  fatal: boolean;
  unitName: string | null;
  location: string | null;
}

export interface SkippedSummary {
  category: string;
  reasonCode: string;
  count: number;
}

export interface SourceUnitSummary {
  kind: string;
  name: string;
  pageNumber: number | null;
  sheetIndex: number | null;
  rawLineCount: number;
  candidateLineCount: number;
  acceptedCount: number;
  reviewCount: number;
  headerLineCount: number;
  footerLineCount: number;
  emptyLineCount: number;
  skippedLineCount: number;
  rejectedCandidateCount: number;
  ocrUsed: boolean;
  /** Bu birimde atlanan satırların nedenleri. */
  skippedReasons: { reasonCode: string; count: number }[];
}

export interface ParsedFile {
  fileId: string;
  fileName: string;
  sizeBytes: number;
  sha256: string;
  format: SourceFormat;
  operator: OperatorId;
  operatorLabel: string;
  profileId: string;
  profileVersion: string;
  dictionaryId: string;
  dictionaryVersion: string;
  timezone: string | null;
  timezoneSource: ExportTimezoneSource;
  timezoneNote: string;
  pageCount: number | null;
  sheetCount: number | null;
  unitCount: number;
  detection: LineDetection;
  recordCount: number;
  acceptedCount: number;
  reviewCount: number;
  firstRecordAt: string | null;
  lastRecordAt: string | null;
  reportedCount: number | null;
  reconciliation: "eslesti" | "farkli" | "karsilastirilamiyor";
  manifest: Manifest;
  units: SourceUnitSummary[];
  warnings: FileWarningSummary[];
  errors: FileErrorSummary[];
  skipped: SkippedSummary[];
  similarityGroups: SimilarityGroup[];
  /** Kayıt sayısı manifestle tutarlı mı (SDK muhasebesi). */
  accountingOk: boolean;
  /** Muhasebe tutarsızlıkları; boşsa sorun yok. */
  accountingIssues: string[];
  /** Kaynak konumu (sayfa/satır) bulunmayan kayıt sayısı. */
  sourceLocationMissingCount: number;
  /** Arayan alanı incelenen hatla eşleşmeyen kayıt sayısı. */
  callerMismatchCount: number;
}

export interface LineSummary {
  key: string;
  display: string;
  e164: string | null;
  operatorIds: OperatorId[];
  fileIds: string[];
  recordCount: number;
  acceptedCount: number;
  reviewCount: number;
  firstRecordAt: string | null;
  lastRecordAt: string | null;
  typeCounts: Record<string, number>;
  directionCounts: Record<string, number>;
  totalVoiceSeconds: number;
  voiceDurationKnownCount: number;
  smsCount: number;
  mmsCount: number;
  otherCount: number;
  unknownTypeCount: number;
  unknownDirectionCount: number;
  /** Hat için kullanıcı onayı verildi mi. */
  confirmed: boolean;
  detection: LineDetection;
}

export interface CrossFileMatch {
  groupId: string;
  recordIds: string[];
  fileNames: string[];
  description: string;
}

export interface InvestigationTotals {
  fileCount: number;
  lineCount: number;
  recordCount: number;
  acceptedCount: number;
  reviewCount: number;
  voiceCount: number;
  smsCount: number;
  mmsCount: number;
  otherCount: number;
  unknownTypeCount: number;
  dataCount: number;
  incomingCount: number;
  outgoingCount: number;
  redirectedCount: number;
  unknownDirectionCount: number;
  warningCount: number;
  blockingWarningCount: number;
  duplicateGroupCount: number;
  crossFileMatchCount: number;
  callerMismatchCount: number;
  firstRecordAt: string | null;
  lastRecordAt: string | null;
  totalVoiceSeconds: number;
  perOperator: Record<string, { fileCount: number; recordCount: number }>;
}

export interface Investigation {
  createdAt: string;
  appVersion: string;
  sdkRelease: string;
  sdkPackages: { name: string; version: string }[];
  files: ParsedFile[];
  lines: LineSummary[];
  records: GsmRecord[];
  totals: InvestigationTotals;
  warnings: FileWarningSummary[];
  errors: FileErrorSummary[];
  crossFileMatches: CrossFileMatch[];
  /** Bütün dosyalarda görülen profil/sözlük kimlikleri. */
  profiles: {
    profileId: string;
    profileVersion: string;
    dictionaryId: string;
    dictionaryVersion: string;
  }[];
}

export type ScopeAssessment = "belirsiz" | "yeterli" | "aciklama-istenecek";

/**
 * Bilirkişinin rapor üzerindeki son kontrolü ve benimsemesi.
 *
 * Hiçbir alan varsayılan olarak işaretlenmez; her onay bilirkişinin kendi
 * beyanıdır ve rapor nihai etiketini yalnız bu beyanla alır.
 */
export interface ExpertReview {
  filesChecked: boolean;
  countsChecked: boolean;
  qualityChecked: boolean;
  methodChecked: boolean;
  adopted: boolean;
}

export const EMPTY_EXPERT_REVIEW: ExpertReview = {
  filesChecked: false,
  countsChecked: false,
  qualityChecked: false,
  methodChecked: false,
  adopted: false,
};

export interface ExpertReviewItem {
  key: keyof ExpertReview;
  label: string;
}

export const EXPERT_REVIEW_ITEMS: readonly ExpertReviewItem[] = [
  {
    key: "filesChecked",
    label:
      "İncelenen dosyaları ve dosyalarda tespit edilen GSM hatlarını kontrol ettim.",
  },
  {
    key: "countsChecked",
    label:
      "Kayıt sayımlarını, kayıt türlerini ve yön sınıflandırmalarını kontrol ettim.",
  },
  {
    key: "qualityChecked",
    label:
      "Veri kalitesi uyarılarını ve incelemeye ayrılan kayıtları değerlendirdim.",
  },
  {
    key: "methodChecked",
    label: "Raporun teknik yöntemini ve teknik sonuçlarını kontrol ettim.",
  },
  {
    key: "adopted",
    label:
      "Bulguları kendi mesleki incelemem ve değerlendirmem olarak benimsiyorum.",
  },
];

/** Raporun çalışma durumu; nihai etiket yalnız `nihai` durumunda kullanılır. */
export type ReportStage =
  | "isleniyor"
  | "teknik-tamamlandi"
  | "kontrol-bekliyor"
  | "benimsendi"
  | "nihai";

export interface OfficialInfo {
  issuingAuthority: string | null;
  caseNumber: string | null;
  parties: string | null;
  assignmentDate: string | null;
  assignmentDeadline: string | null;
  expertName: string | null;
  expertTitle: string | null;
  expertRegistryNumber: string | null;
  reportDate: string | null;
  mandateText: string | null;
  /** Operatör üst yazısındaki abonelik bildirimi (isteğe bağlı, aynen aktarılır). */
  operatorLetter: string | null;
  /** Operatör üst yazısının sayısı (isteğe bağlı). */
  operatorLetterNumber: string | null;
  /** Operatör üst yazısının tarihi (isteğe bağlı). */
  operatorLetterDate: string | null;
}

export interface MandateExtraction {
  suggestions: Partial<OfficialInfo>;
  sourceFileName: string | null;
  notes: string[];
}

export const EMPTY_OFFICIAL_INFO: OfficialInfo = {
  issuingAuthority: null,
  caseNumber: null,
  parties: null,
  assignmentDate: null,
  assignmentDeadline: null,
  expertName: null,
  expertTitle: null,
  expertRegistryNumber: null,
  reportDate: null,
  mandateText: null,
  operatorLetter: null,
  operatorLetterNumber: null,
  operatorLetterDate: null,
};

export interface OfficialInfoFieldDefinition {
  key: keyof OfficialInfo;
  label: string;
  required: boolean;
  hint: string;
  multiline?: boolean;
}

/** Rapor kapak ve künyesinde bulunması zorunlu alanlar. */
export const OFFICIAL_INFO_FIELDS: readonly OfficialInfoFieldDefinition[] = [
  {
    key: "issuingAuthority",
    label: "Görevlendiren merci",
    required: true,
    hint: "Örn. ... Cumhuriyet Başsavcılığı veya ... Asliye Ceza Mahkemesi",
  },
  { key: "caseNumber", label: "Dosya numarası", required: true, hint: "Örn. 2025/1234" },
  {
    key: "parties",
    label: "Taraf bilgileri",
    required: true,
    hint: "Dosyada geçen taraf adları; yalnız belgede yazdığı gibi.",
  },
  {
    key: "assignmentDate",
    label: "Görevlendirme tarihi",
    required: true,
    hint: "Görevlendirme yazısının tarihi (gg.aa.yyyy).",
  },
  {
    key: "assignmentDeadline",
    label: "Görevlendirme süresi",
    required: true,
    hint: "Yazıda belirtilen süre veya teslim tarihi.",
  },
  { key: "expertName", label: "Bilirkişi adı ve soyadı", required: true, hint: "" },
  {
    key: "expertTitle",
    label: "Unvan / uzmanlık alanı",
    required: true,
    hint: "Örn. Telekomünikasyon mühendisi",
  },
  {
    key: "expertRegistryNumber",
    label: "Sicil numarası",
    required: true,
    hint: "Bilirkişilik sicil numarası.",
  },
  { key: "reportDate", label: "Rapor tarihi", required: true, hint: "gg.aa.yyyy" },
  {
    key: "mandateText",
    label: "Görevlendirme metni",
    required: true,
    hint: "Görevlendirme yazısındaki inceleme konusu ifadesi; aynen aktarılır.",
    multiline: true,
  },
  {
    key: "operatorLetterNumber",
    label: "Operatör üst yazısı sayısı (isteğe bağlı)",
    required: false,
    hint: "Üst yazının sayı numarası.",
  },
  {
    key: "operatorLetterDate",
    label: "Operatör üst yazısı tarihi (isteğe bağlı)",
    required: false,
    hint: "Üst yazının tarihi (gg.aa.yyyy).",
  },
  {
    key: "operatorLetter",
    label: "Operatör üst yazısı bildirimi (isteğe bağlı)",
    required: false,
    hint: "Üst yazıdaki abonelik bildirimi; rapora aynen aktarılır.",
    multiline: true,
  },
];
