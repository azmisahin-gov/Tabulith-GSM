/// <reference lib="webworker" />

import { anonymizeReport } from "../report/anonymize";
import { generateDocx } from "../report/docx";
import { generateXlsx } from "../report/xlsx";
import { createZip } from "../report/zip";
import { REPORT_FILE_NAMES, type ReportRequest, type ReportWorkerResponse } from "./protocol";

const scope = self as unknown as DedicatedWorkerGlobalScope;

function post(message: ReportWorkerResponse): void {
  scope.postMessage(message);
}

async function generate(request: ReportRequest): Promise<void> {
  try {
    const anonymized =
      request.anonymize === true
        ? anonymizeReport(request.model, request.investigation)
        : { model: request.model, investigation: request.investigation };
    const model = anonymized.model;
    const investigation = anonymized.investigation;

    if (model.draft.isDraft) {
      throw new Error(
        "Rapor nihai değil. Resmî bilgiler, hat doğrulaması, kapsam gerekçesi ve bilirkişi son kontrolü tamamlanmadan rapor üretilemez.",
      );
    }

    const docx = async (): Promise<Uint8Array> => {
      post({ type: "report-progress", requestId: request.requestId, stage: "Rapor belgesi hazırlanıyor" });
      return generateDocx(model);
    };
    const xlsx = async (): Promise<Uint8Array> => {
      post({ type: "report-progress", requestId: request.requestId, stage: "Kayıt dökümü hazırlanıyor" });
      return generateXlsx(investigation, model);
    };

    let bytes: Uint8Array;
    let fileName: string;
    if (request.format === "docx") {
      bytes = await docx();
      fileName = REPORT_FILE_NAMES.docx;
    } else if (request.format === "xlsx") {
      bytes = await xlsx();
      fileName = REPORT_FILE_NAMES.xlsx;
    } else {
      post({ type: "report-progress", requestId: request.requestId, stage: "Dosyalar paketleniyor" });
      const docxBytes = await docx();
      const xlsxBytes = await xlsx();
      bytes = createZip([
        { name: REPORT_FILE_NAMES.docx, bytes: docxBytes },
        { name: REPORT_FILE_NAMES.xlsx, bytes: xlsxBytes },
      ]);
      fileName = request.anonymize === true ? "Bilirkisi_Raporu_Anonim.zip" : REPORT_FILE_NAMES.zip;
    }

    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    post({
      type: "report-result",
      requestId: request.requestId,
      format: request.format,
      bytes: buffer,
      fileName,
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
