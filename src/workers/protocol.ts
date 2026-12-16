import type { GsmRecord, Investigation, ParsedFile } from "../domain/types";
import type { ReportModel } from "../report/types";

/** Ayrıştırma işçisi mesaj sözleşmesi. Dosya içeriği yalnız bu işçi içinde kalır. */
export interface ParseFileRequest {
  type: "parse-file";
  fileId: string;
  file: File;
  appVersion: string;
}

export interface ParseCancelRequest {
  type: "cancel";
  fileId: string;
}

export interface MandateExtractRequest {
  type: "extract-mandate";
  fileId: string;
  file: File;
}

export type ParseWorkerRequest = ParseFileRequest | ParseCancelRequest | MandateExtractRequest;

export interface ParseFileStartResponse {
  type: "file-start";
  fileId: string;
}

export interface ParseFileProgressResponse {
  type: "file-progress";
  fileId: string;
  phase: string;
  processedUnits: number;
  totalUnits: number | null;
}

export interface ParseFileResultResponse {
  type: "file-result";
  fileId: string;
  file: ParsedFile;
  records: GsmRecord[];
}

export interface ParseFileErrorResponse {
  type: "file-error";
  fileId: string;
  code: string;
  message: string;
}

export interface MandateExtractResponse {
  type: "mandate-result";
  fileId: string;
  text: string;
}

export type ParseWorkerResponse =
  | ParseFileStartResponse
  | ParseFileProgressResponse
  | ParseFileResultResponse
  | ParseFileErrorResponse
  | MandateExtractResponse;

export type ReportFormat = "pdf" | "docx" | "xlsx" | "zip";

export interface ReportRequest {
  type: "generate";
  requestId: string;
  format: ReportFormat;
  model: ReportModel;
  investigation: Investigation;
  fontUrls: { regular: string; bold: string };
  /** Anonim değerlendirme nüshası üretilsin mi. */
  anonymize?: boolean;
}

export interface ReportProgressResponse {
  type: "report-progress";
  requestId: string;
  stage: string;
}

export interface ReportResultResponse {
  type: "report-result";
  requestId: string;
  format: ReportFormat;
  bytes: ArrayBuffer;
  fileName: string;
}

export interface ReportErrorResponse {
  type: "report-error";
  requestId: string;
  message: string;
}

export type ReportWorkerResponse = ReportProgressResponse | ReportResultResponse | ReportErrorResponse;

export const REPORT_FILE_NAMES: Record<ReportFormat, string> = {
  pdf: "Bilirkisi_Raporu.pdf",
  docx: "Bilirkisi_Raporu.docx",
  xlsx: "Ek_GSM_Kayitlari.xlsx",
  zip: "Bilirkisi_Raporu.zip",
};

export const REPORT_MIME_TYPES: Record<ReportFormat, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  zip: "application/zip",
};
