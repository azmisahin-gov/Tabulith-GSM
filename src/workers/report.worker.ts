/// <reference lib="webworker" />

import { anonymizeReport } from "../report/anonymize";
import { generateDocx } from "../report/docx";
import { generatePdf } from "../report/pdf";
import { generateXlsx } from "../report/xlsx";
import { REPORT_FILE_NAMES, type ReportRequest, type ReportWorkerResponse } from "./protocol";

const scope = self as unknown as DedicatedWorkerGlobalScope;

function post(message: ReportWorkerResponse): void {
  scope.postMessage(message);
}

async function loadFont(url: string): Promise<Uint8Array> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Yazı tipi yüklenemedi (${response.status}).`);
  return new Uint8Array(await response.arrayBuffer());
}

async function generate(request: ReportRequest): Promise<void> {
  try {
    const anonymized =
      request.anonymize === true
        ? anonymizeReport(request.model, request.investigation)
        : { model: request.model, investigation: request.investigation };
    const model = anonymized.model;
    const investigation = anonymized.investigation;

    let bytes: Uint8Array;
    if (request.format === "pdf") {
      post({ type: "report-progress", requestId: request.requestId, stage: "Rapor düzeni hazırlanıyor" });
      const [regular, bold] = await Promise.all([
        loadFont(request.fontUrls.regular),
        loadFont(request.fontUrls.bold),
      ]);
      bytes = await generatePdf(model, { regular, bold });
    } else if (request.format === "docx") {
      post({ type: "report-progress", requestId: request.requestId, stage: "DOCX belgesi oluşturuluyor" });
      bytes = await generateDocx(model);
    } else {
      post({ type: "report-progress", requestId: request.requestId, stage: "XLSX çalışma kitabı oluşturuluyor" });
      bytes = generateXlsx(investigation, model);
    }

    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    post({
      type: "report-result",
      requestId: request.requestId,
      format: request.format,
      bytes: buffer,
      fileName: REPORT_FILE_NAMES[request.format],
    });
  } catch (error) {
    post({
      type: "report-error",
      requestId: request.requestId,
      message: error instanceof Error ? error.message : "Rapor üretilemedi.",
    });
  }
}

scope.addEventListener("message", (event: MessageEvent<ReportRequest>) => {
  if (event.data.type === "generate") void generate(event.data);
});
