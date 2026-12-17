/// <reference lib="webworker" />

import { GlobalWorkerOptions, getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import pdfWorkerUrl from "pdfjs-dist/legacy/build/pdf.worker.mjs?url";
import { parseGsmFile, UnsupportedFileError } from "../features/parse/parseFile";
import type { ParseWorkerRequest, ParseWorkerResponse } from "./protocol";

const scope = self as unknown as DedicatedWorkerGlobalScope;
const controllers = new Map<string, AbortController>();
const baseUrl = new URL(import.meta.env.BASE_URL, scope.location.origin).href;

// PDF.js, kendi işçisini oluştururken `window` nesnesine ihtiyaç duyar; bir Web
// Worker içinde bu nesne bulunmadığı için PDF.js kendi "fake worker" yoluna düşer
// ve ayrıştırma bu işçinin thread'inde yürür. Arayüz yine kilitlenmez. Yol yine de
// mutlak olarak verilir; varlık önbelleğe alınabilir kalır.
GlobalWorkerOptions.workerSrc = new URL(pdfWorkerUrl, baseUrl).href;

function post(message: ParseWorkerResponse): void {
  scope.postMessage(message);
}

async function parseFile(request: Extract<ParseWorkerRequest, { type: "parse-file" }>): Promise<void> {
  const controller = new AbortController();
  controllers.set(request.fileId, controller);
  post({ type: "file-start", fileId: request.fileId });

  try {
    const buffer = await request.file.arrayBuffer();
    const result = await parseGsmFile({
      fileId: request.fileId,
      fileName: request.file.name,
      bytes: new Uint8Array(buffer),
      appVersion: request.appVersion,
      pdfjsWorkerSrc: GlobalWorkerOptions.workerSrc,
      standardFontDataUrl: `${baseUrl}pdfjs/standard_fonts/`,
      signal: controller.signal,
      onProgress: (progress) => {
        post({
          type: "file-progress",
          fileId: request.fileId,
          phase: progress.phase,
          processedUnits: progress.processedUnits,
          totalUnits: progress.totalUnits,
        });
      },
    });

    post({
      type: "file-result",
      fileId: request.fileId,
      file: result.file,
      records: result.records,
    });
  } catch (error) {
    const code = error instanceof UnsupportedFileError ? error.code : "PARSE_ERROR";
    post({
      type: "file-error",
      fileId: request.fileId,
      code,
      message: error instanceof Error ? error.message : "Dosya işlenemedi.",
    });
  } finally {
    controllers.delete(request.fileId);
  }
}

async function extractMandate(
  request: Extract<ParseWorkerRequest, { type: "extract-mandate" }>,
): Promise<void> {
  try {
    const buffer = await request.file.arrayBuffer();
    const loadingTask = getDocument({
      data: new Uint8Array(buffer),
      useSystemFonts: false,
      disableFontFace: true,
      useWorkerFetch: false,
      standardFontDataUrl: `${baseUrl}pdfjs/standard_fonts/`,
    });
    const document = await loadingTask.promise;
    const pages: string[] = [];
    const limit = Math.min(document.numPages, 20);
    for (let pageNumber = 1; pageNumber <= limit; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      const items = content.items as { str?: string; hasEOL?: boolean }[];
      pages.push(items.map((item) => (item.hasEOL === true ? `${item.str ?? ""}\n` : (item.str ?? ""))).join(" "));
    }
    await loadingTask.destroy();
    post({ type: "mandate-result", fileId: request.fileId, text: pages.join("\n") });
  } catch {
    post({
      type: "mandate-result",
      fileId: request.fileId,
      text: "",
    });
  }
}

scope.addEventListener("message", (event: MessageEvent<ParseWorkerRequest>) => {
  const message = event.data;
  switch (message.type) {
    case "parse-file":
      void parseFile(message);
      break;
    case "extract-mandate":
      void extractMandate(message);
      break;
    case "cancel":
      if (message.fileId === "*") {
        for (const controller of controllers.values()) controller.abort();
      } else {
        controllers.get(message.fileId)?.abort();
      }
      break;
  }
});
