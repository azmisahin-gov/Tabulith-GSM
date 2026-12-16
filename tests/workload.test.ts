import { describe, expect, it } from "vitest";
import { buildReportModel } from "../src/report/model";
import { generatePdf } from "../src/report/pdf";
import { generateDocx } from "../src/report/docx";
import { generateXlsx } from "../src/report/xlsx";
import { buildLargeDataset, LARGE_DATASET_SIZES } from "./fixtures/dataset";
import { parseDataset } from "./helpers/parse";
import { extractPdf, loadFonts } from "./helpers/pdf";
import { readZipText } from "./helpers/zip";
import type { ExpertReview, OfficialInfo } from "../src/domain/types";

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

const REVIEW: ExpertReview = {
  filesChecked: true,
  countsChecked: true,
  qualityChecked: true,
  methodChecked: true,
  adopted: true,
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
      scopeJustification: "Görev, kayıtların envanteri ve teknik dökümüyle sınırlıdır.",
      linesConfirmed: true,
      review: REVIEW,
      generatedAt: new Date("2026-12-16T09:30:00.000Z"),
    });
    expect(model.meta.isFinal).toBe(true);
    const annexRows = model.annexes.reduce((sum, group) => sum + group.rows.length, 0);
    expect(annexRows).toBe(expected);

    const pdf = await generatePdf(model, loadFonts());
    expect(pdf.byteLength).toBeGreaterThan(100_000);

    // PDF metninde bütün kayıt referansları bulunur.
    const extracted = await extractPdf(pdf);
    const foundRefs = new Set(extracted.text.match(/R-\d{6}/g) ?? []);
    expect(foundRefs.size).toBe(expected);
    expect(extracted.text).toContain(investigation.records[0]!.ref);
    expect(extracted.text).toContain(investigation.records[investigation.records.length - 1]!.ref);
    expect(extracted.text).toContain("İÇİNDEKİLER");

    const docx = await generateDocx(model);
    expect(docx.byteLength).toBeGreaterThan(100_000);
    const documentXml = readZipText(docx, "word/document.xml");
    const docxRefs = new Set(documentXml.match(/R-\d{6}/g) ?? []);
    expect(docxRefs.size).toBe(expected);

    const xlsx = generateXlsx(investigation, model);
    expect(xlsx.byteLength).toBeGreaterThan(100_000);
    const { utils, read } = await import("@e965/xlsx");
    const workbook = read(xlsx, { type: "array" });
    const rows = utils.sheet_to_json<(string | number)[]>(workbook.Sheets["Tüm Kayıtlar"]!, { header: 1 });
    expect(rows.length).toBe(expected + 1);

    // Kaynak muhasebesi: her dosyada kabul + inceleme = okunan kayıt.
    for (const file of investigation.files) {
      expect(file.accountingOk).toBe(true);
      expect(file.acceptedCount + file.reviewCount).toBe(file.recordCount);
      expect(file.sourceLocationMissingCount).toBe(0);
    }
    // Uyarılar kayıt referanslarıyla eşleşir.
    const qualitySection = model.sections.find((section) => section.id === "kalite");
    const warningTable = qualitySection?.blocks.find(
      (block) => block.kind === "table" && block.table.caption?.includes("Ayrıştırma uyarıları"),
    );
    expect(warningTable?.kind).toBe("table");
    if (warningTable?.kind === "table") {
      const refsColumn = warningTable.table.rows.map((row) => row[3] ?? "");
      expect(refsColumn.some((cell) => /R-\d{6}/.test(cell))).toBe(true);
    }

    console.log(`Toplam süre: ${Date.now() - started} ms (PDF ${pdf.byteLength} B, DOCX ${docx.byteLength} B, XLSX ${xlsx.byteLength} B)`);
  }, 240_000);
});
