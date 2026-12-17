import { useCallback, useEffect, useRef, useState } from "react";
import type { Investigation } from "../../domain/types";
import type { ReportModel } from "../../report/types";
import {
  REPORT_MIME_TYPES,
  type ReportFormat,
  type ReportWorkerResponse,
} from "../../workers/protocol";

export type ExportStatus = "idle" | "working" | "ready" | "error";

export interface ExportState {
  status: ExportStatus;
  stage: string;
  error: string | null;
}

const IDLE: ExportState = { status: "idle", stage: "", error: null };

export interface ReportExportOptions {
  /** Anonim değerlendirme nüshası üret. */
  anonymize?: boolean;
}

export interface ReportExportApi {
  states: Record<ReportFormat, ExportState>;
  generate(
    format: ReportFormat,
    model: ReportModel,
    investigation: Investigation,
    options?: ReportExportOptions,
  ): Promise<void>;
  reset(): void;
}

function download(bytes: ArrayBuffer, fileName: string, mimeType: string): void {
  const blob = new Blob([bytes], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.rel = "noopener";
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * Rapor dışa aktarma işçisini yönetir.
 *
 * Üretim Web Worker içinde yapılır; arayüz kilitlenmez. Dosya indirme
 * tarayıcının kendi indirme akışıyla gerçekleşir, hiçbir ağ isteği oluşmaz.
 */
export function useReportExport(): ReportExportApi {
  const [states, setStates] = useState<Record<ReportFormat, ExportState>>({
    docx: IDLE,
    xlsx: IDLE,
    zip: IDLE,
  });
  const workerRef = useRef<Worker | null>(null);
  const pendingRef = useRef<Map<string, ReportFormat>>(new Map());

  useEffect(() => {
    const worker = new Worker(new URL("../../workers/report.worker.ts", import.meta.url), {
      type: "module",
    });

    worker.addEventListener("message", (event: MessageEvent<ReportWorkerResponse>) => {
      const message = event.data;
      if (message.type === "report-progress") {
        const format = pendingRef.current.get(message.requestId);
        if (format === undefined) return;
        setStates((current) => ({
          ...current,
          [format]: { status: "working", stage: message.stage, error: null },
        }));
        return;
      }
      if (message.type === "report-result") {
        pendingRef.current.delete(message.requestId);
        download(message.bytes, message.fileName, REPORT_MIME_TYPES[message.format]);
        setStates((current) => ({
          ...current,
          [message.format]: { status: "ready", stage: "", error: null },
        }));
        return;
      }
      const format = pendingRef.current.get(message.requestId);
      if (format !== undefined) {
        pendingRef.current.delete(message.requestId);
        setStates((current) => ({
          ...current,
          [format]: { status: "error", stage: "", error: message.message },
        }));
      }
    });

    worker.addEventListener("error", () => {
      const formats = new Set(pendingRef.current.values());
      pendingRef.current.clear();
      setStates((current) => {
        const next = { ...current };
        for (const format of formats) {
          next[format] = {
            status: "error",
            stage: "",
            error: "Rapor işçisi beklenmedik biçimde durdu. Sayfayı yenileyip yeniden deneyin.",
          };
        }
        return next;
      });
    });

    workerRef.current = worker;
    return () => {
      worker.terminate();
      workerRef.current = null;
    };
  }, []);

  const generate = useCallback(
    (
      format: ReportFormat,
      model: ReportModel,
      investigation: Investigation,
      options: ReportExportOptions = {},
    ): Promise<void> => {
      const worker = workerRef.current;
      if (!worker) return Promise.resolve();
      const requestId = crypto.randomUUID();
      pendingRef.current.set(requestId, format);
      setStates((current) => ({
        ...current,
        [format]: { status: "working", stage: "Hazırlanıyor", error: null },
      }));
      worker.postMessage({
        type: "generate",
        requestId,
        format,
        model,
        investigation,
        anonymize: options.anonymize === true,
      });
      return Promise.resolve();
    },
    [],
  );

  const reset = useCallback(() => {
    pendingRef.current.clear();
    setStates({ docx: IDLE, xlsx: IDLE, zip: IDLE });
  }, []);

  return { states, generate, reset };
}
