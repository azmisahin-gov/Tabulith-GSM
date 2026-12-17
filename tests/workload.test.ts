import { describe, expect, it } from "vitest";
import { buildReportModel } from "../src/report/model";
import { generateDocx } from "../src/report/docx";
import { generateXlsx } from "../src/report/xlsx";
import { buildLargeDataset, LARGE_DATASET_SIZES } from "./fixtures/dataset";
import { parseDataset } from "./helpers/parse";
import { docxText } from "./helpers/docx";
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
  operatorLetter: null,
  operatorLetterNumber: null,
  operatorLetterDate: null,
};

const REVIEW: ExpertReview = {
  filesChecked: true,
  countsChecked: true,
  qualityChecked: true,
  methodChecked: true,
  adopted: true,
};

describe("Gerçek kullanım hacmi (1.900 + 5.000 + 300 kayıt)", () => {
  it("üç dosyayı işler, üç hattı ayırır ve DOCX + XLSX çıktılarını üretir", async () => {
    const started = Date.now();
    const dataset = await buildLargeDataset();
    const { investigation } = await parseDataset(dataset);
    const expected =
      LARGE_DATASET_SIZES.turkcell + LARGE_DATASET_SIZES.vodafoneA + LARGE_DATASET_SIZES.vodafoneB;

    expect(investigation.totals.recordCount).toBe(expected);
    expect(investigation.totals.fileCount).toBe(3);
    expect(investigation.lines).toHaveLength(3);

    const model = buildReportModel(investigation, {
      info: INFO,
      scope: "yeterli",
      scopeJustification: "Görev, kayıtların envanteri ve teknik dökümüyle sınırlıdır.",
      linesConfirmed: true,
      review: REVIEW,
      generatedAt: new Date("2026-12-16T09:30:00.000Z"),
    });
    expect(model.meta.isFinal).toBe(true);

    const docx = await generateDocx(model);
    expect(docx.byteLength).toBeGreaterThan(20_000);
    const text = docxText(docx);
    expect(text).toContain("9. Gerekçeli teknik sonuç");
    expect(text).not.toContain("TASLAK");
    expect(text.length).toBeLessThan(400_000);

    const xlsx = generateXlsx(investigation, model);
    expect(xlsx.byteLength).toBeGreaterThan(100_000);
    const { utils, read } = await import("@e965/xlsx");
    const workbook = read(xlsx, { type: "array" });
    const refs: string[] = [];
    for (const name of workbook.SheetNames) {
      const rows = utils.sheet_to_json<(string | number)[]>(workbook.Sheets[name]!, { header: 1 });
      for (const row of rows) {
        if (typeof row[0] === "string" && /^R-\d{6}$/.test(row[0])) refs.push(row[0]);
      }
    }
    expect(refs).toHaveLength(expected);
    expect(new Set(refs).size).toBe(expected);

    for (const file of investigation.files) {
      expect(file.accountingOk).toBe(true);
      expect(file.acceptedCount + file.reviewCount).toBe(file.recordCount);
      expect(file.sourceLocationMissingCount).toBe(0);
    }

    console.log(
      `Toplam süre: ${Date.now() - started} ms (DOCX ${docx.byteLength} B, XLSX ${xlsx.byteLength} B)`,
    );
  }, 240_000);
});
