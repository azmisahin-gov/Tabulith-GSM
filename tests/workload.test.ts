import { describe, expect, it } from "vitest";
import { buildReportModel } from "../src/report/model";
import { generatePdf } from "../src/report/pdf";
import { generateDocx } from "../src/report/docx";
import { generateXlsx } from "../src/report/xlsx";
import { buildLargeDataset, LARGE_DATASET_SIZES } from "./fixtures/dataset";
import { parseDataset } from "./helpers/parse";
import { loadFonts } from "./helpers/pdf";
import type { OfficialInfo } from "../src/domain/types";

const INFO: OfficialInfo = {
  issuingAuthority: "Ankara Cumhuriyet Başsavcılığı",
  caseNumber: "2026/1234",
  parties: "Taraf A — Taraf B",
  assignmentDate: "01.12.2026",
  assignmentDeadline: "30 gün",
  expertName: "Ayşe Öztürk",
  expertTitle: "Telekomünikasyon mühendisi",
  expertRegistryNumber: "12345",
  reportDate: "16.12.2026",
  mandateText: "GSM kayıtlarının incelenmesi.",
};

describe("Gerçek kullanım hacmi (1.900 + 5.000 + 300 kayıt)", () => {
  it("üç dosyayı işler, üç hattı ayırır ve bütün çıktıları üretir", async () => {
    const started = Date.now();
    const dataset = await buildLargeDataset();
    const { investigation } = await parseDataset(dataset);
    const expected = LARGE_DATASET_SIZES.turkcell + LARGE_DATASET_SIZES.vodafoneA + LARGE_DATASET_SIZES.vodafoneB;

    expect(investigation.totals.recordCount).toBe(expected);
    expect(investigation.totals.fileCount).toBe(3);
    expect(investigation.lines).toHaveLength(3);
    expect(investigation.lines.map((line) => line.recordCount).sort((a, b) => b - a)).toEqual([
      LARGE_DATASET_SIZES.vodafoneA,
      LARGE_DATASET_SIZES.turkcell,
      LARGE_DATASET_SIZES.vodafoneB,
    ]);

    const model = buildReportModel(investigation, {
      info: INFO,
      scope: "yeterli",
      linesConfirmed: true,
      generatedAt: new Date("2026-12-16T09:30:00.000Z"),
    });
    const annexRows = model.annexes.reduce((sum, group) => sum + group.rows.length, 0);
    expect(annexRows).toBe(expected);

    const pdf = await generatePdf(model, loadFonts());
    expect(pdf.byteLength).toBeGreaterThan(100_000);
    const docx = await generateDocx(model);
    expect(docx.byteLength).toBeGreaterThan(100_000);
    const xlsx = generateXlsx(investigation, model);
    expect(xlsx.byteLength).toBeGreaterThan(100_000);

    console.log(`Toplam süre: ${Date.now() - started} ms (PDF ${pdf.byteLength} B, DOCX ${docx.byteLength} B, XLSX ${xlsx.byteLength} B)`);
  }, 240_000);
});
