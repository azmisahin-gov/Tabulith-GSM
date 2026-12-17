import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createInvestigation } from "../../domain/investigation";
import { e164OfLineKey, lineKeyOf } from "../../domain/keys";
import { applyLineOverride, buildLineSummaries } from "../../domain/lines";
import type { GsmRecord, Investigation, LineDetection, ParsedFile } from "../../domain/types";
import { SDK_PACKAGES, SDK_RELEASE } from "../../app/sdk";
import type { ParseWorkerResponse } from "../../workers/protocol";

export type FileStatus = "queued" | "parsing" | "done" | "error";

export interface FileEntry {
  id: string;
  file: File;
  status: FileStatus;
  progress: { phase: string; processedUnits: number; totalUnits: number | null } | null;
  result: { file: ParsedFile; records: GsmRecord[] } | null;
  error: { code: string; message: string } | null;
  lineOverride: { key: string; display: string } | null;
  lineConfirmed: boolean;
}

export interface InvestigationState {
  entries: FileEntry[];
  investigation: Investigation | null;
  isParsing: boolean;
  hasErrors: boolean;
}

function detectionForOverride(
  detection: LineDetection,
  override: { key: string; display: string },
): LineDetection {
  const e164 = e164OfLineKey(override.key);
  return {
    ...detection,
    value: override.display,
    key: override.key,
    e164,
    confidence: "yuksek",
    coverage: 1,
    basis:
      "İncelenen GSM hattı, dosya başlığındaki sorgu bilgisinden güvenle okunamadığı için kullanıcı tarafından elle belirlenmiştir.",
  };
}

export function useInvestigation(appVersion: string) {
  const [entries, setEntries] = useState<FileEntry[]>([]);
  const [isParsing, setIsParsing] = useState(false);
  const workerRef = useRef<Worker | null>(null);
  const pendingRef = useRef<Map<string, string>>(new Map());
  const parsingCountRef = useRef(0);
  const mandateResolvers = useRef<Map<string, (text: string) => void>>(new Map());

  useEffect(() => {
    const worker = new Worker(new URL("../../workers/parse.worker.ts", import.meta.url), {
      type: "module",
    });

    worker.addEventListener("message", (event: MessageEvent<ParseWorkerResponse>) => {
      const message = event.data;
      switch (message.type) {
        case "file-start":
          setEntries((current) =>
            current.map((entry) =>
              entry.id === message.fileId
                ? { ...entry, status: "parsing", progress: null, error: null }
                : entry,
            ),
          );
          break;
        case "file-progress":
          setEntries((current) =>
            current.map((entry) =>
              entry.id === message.fileId
                ? {
                    ...entry,
                    progress: {
                      phase: message.phase,
                      processedUnits: message.processedUnits,
                      totalUnits: message.totalUnits,
                    },
                  }
                : entry,
            ),
          );
          break;
        case "file-result":
          setEntries((current) =>
            current.map((entry) =>
              entry.id === message.fileId
                ? {
                    ...entry,
                    status: "done",
                    result: { file: message.file, records: message.records },
                    progress: null,
                    error: null,
                    // Otomatik onay yok: her dosyanın hattı bilirkişi tarafından doğrulanmalı.
                    lineConfirmed: false,
                  }
                : entry,
            ),
          );
          parsingCountRef.current = Math.max(0, parsingCountRef.current - 1);
          if (parsingCountRef.current === 0) setIsParsing(false);
          break;
        case "mandate-result": {
          const resolve = mandateResolvers.current.get(message.fileId);
          if (resolve) {
            mandateResolvers.current.delete(message.fileId);
            resolve(message.text);
          }
          break;
        }
        case "file-error":
          setEntries((current) =>
            current.map((entry) =>
              entry.id === message.fileId
                ? {
                    ...entry,
                    status: "error",
                    error: { code: message.code, message: message.message },
                    progress: null,
                  }
                : entry,
            ),
          );
          parsingCountRef.current = Math.max(0, parsingCountRef.current - 1);
          if (parsingCountRef.current === 0) setIsParsing(false);
          break;
        default:
          break;
      }
    });

    worker.addEventListener("error", () => {
      setIsParsing(false);
      parsingCountRef.current = 0;
      setEntries((current) =>
        current.map((entry) =>
          entry.status === "parsing"
            ? {
                ...entry,
                status: "error",
                error: { code: "WORKER_ERROR", message: "Ayrıştırma işçisi beklenmedik biçimde durdu." },
              }
            : entry,
        ),
      );
    });

    workerRef.current = worker;
    return () => {
      worker.terminate();
      workerRef.current = null;
    };
  }, []);

  const addFiles = useCallback(
    (files: File[]) => {
      const worker = workerRef.current;
      if (!worker) return;
      const accepted: FileEntry[] = [];
      for (const file of files) {
        const id = crypto.randomUUID();
        accepted.push({
          id,
          file,
          status: "queued",
          progress: null,
          result: null,
          error: null,
          lineOverride: null,
          lineConfirmed: false,
        });
        pendingRef.current.set(id, file.name);
      }
      if (accepted.length === 0) return;
      setEntries((current) => [...current, ...accepted]);
      parsingCountRef.current += accepted.length;
      setIsParsing(true);
      for (const entry of accepted) {
        worker.postMessage({ type: "parse-file", fileId: entry.id, file: entry.file, appVersion });
      }
    },
    [appVersion],
  );

  const removeFile = useCallback((id: string) => {
    workerRef.current?.postMessage({ type: "cancel", fileId: id });
    pendingRef.current.delete(id);
    setEntries((current) => current.filter((entry) => entry.id !== id));
  }, []);

  /** Görevlendirme yazısı PDF'inin metnini aynı işçi üzerinden çıkarır. */
  const extractMandateText = useCallback((file: File): Promise<string> => {
    const worker = workerRef.current;
    if (!worker) return Promise.resolve("");
    const fileId = crypto.randomUUID();
    return new Promise<string>((resolve) => {
      mandateResolvers.current.set(fileId, resolve);
      worker.postMessage({ type: "extract-mandate", fileId, file });
      setTimeout(() => {
        if (mandateResolvers.current.delete(fileId)) resolve("");
      }, 30_000);
    });
  }, []);

  const reset = useCallback(() => {
    workerRef.current?.postMessage({ type: "cancel", fileId: "*" });
    pendingRef.current.clear();
    for (const resolve of mandateResolvers.current.values()) resolve("");
    mandateResolvers.current.clear();
    parsingCountRef.current = 0;
    setIsParsing(false);
    setEntries([]);
  }, []);

  const confirmLine = useCallback((id: string, confirmed: boolean) => {
    setEntries((current) =>
      current.map((entry) => (entry.id === id ? { ...entry, lineConfirmed: confirmed } : entry)),
    );
  }, []);

  const overrideLine = useCallback((id: string, raw: string) => {
    const key = lineKeyOf(raw, null);
    setEntries((current) =>
      current.map((entry) => {
        if (entry.id !== id) return entry;
        if (key === null) return { ...entry, lineOverride: null, lineConfirmed: false };
        return {
          ...entry,
          lineOverride: { key, display: raw.trim() },
          lineConfirmed: true,
        };
      }),
    );
  }, []);

  const investigation = useMemo<Investigation | null>(() => {
    const done = entries.filter((entry) => entry.result !== null);
    if (done.length === 0) return null;

    const files: ParsedFile[] = [];
    const records: GsmRecord[] = [];
    const confirmations: Record<string, boolean> = {};

    for (const entry of done) {
      const result = entry.result;
      if (!result) continue;
      const detection =
        entry.lineOverride === null
          ? result.file.detection
          : detectionForOverride(result.file.detection, entry.lineOverride);
      const fileRecords =
        entry.lineOverride === null
          ? result.records
          : applyLineOverride(result.records, result.file.fileId, entry.lineOverride.key);
      const file: ParsedFile = {
        ...result.file,
        detection,
        callerMismatchCount: fileRecords.filter(
          (record) =>
            (record.callerRaw !== null || record.callerE164 !== null) &&
            !record.callerMatchesLine,
        ).length,
      };
      files.push(file);
      records.push(...fileRecords);
      if (entry.lineConfirmed) confirmations[result.file.fileId] = true;
    }

    const built = createInvestigation({
      files,
      records,
      createdAt: new Date().toISOString(),
      appVersion,
      sdkRelease: SDK_RELEASE,
      sdkPackages: SDK_PACKAGES,
    });
    built.lines = buildLineSummaries(files, built.records, confirmations);
    return built;
  }, [entries, appVersion]);

  const hasErrors = entries.some((entry) => entry.status === "error");
  const allLinesConfirmed =
    investigation !== null && investigation.lines.every((line) => line.confirmed);

  return {
    entries,
    investigation,
    isParsing,
    hasErrors,
    allLinesConfirmed,
    addFiles,
    removeFile,
    reset,
    confirmLine,
    overrideLine,
    extractMandateText,
  };
}
