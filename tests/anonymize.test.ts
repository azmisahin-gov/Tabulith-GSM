import { describe, expect, it } from "vitest";
import { anonymizeReport } from "../src/report/anonymize";
import { buildReportModel } from "../src/report/model";
import { generatePdf } from "../src/report/pdf";
import { generateDocx } from "../src/report/docx";
import { generateXlsx } from "../src/report/xlsx";
import { buildSmallDataset } from "./fixtures/dataset";
import { parseDataset } from "./helpers/parse";
import { extractPdf, loadFonts } from "./helpers/pdf";
import { readZipText } from "./helpers/zip";
import type { ExpertReview, OfficialInfo } from "../src/domain/types";

const INFO: OfficialInfo = {
  issuingAuthority: "Ankara Cumhuriyet Başsavcılığı",
  caseNumber: "2026/1234",
  parties: "Müşteki: A. Yılmaz — Şüpheli: B. Demir",
  assignmentDate: "01.12.2026",
  assignmentDeadline: "30 gün içinde",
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

async function build() {
  const dataset = await buildSmallDataset();
  const { investigation } = await parseDataset(dataset);
  const model = buildReportModel(investigation, {
    info: INFO,
    scope: "yeterli",
    scopeJustification: "Görev, kayıtların envanteri ve teknik dökümüyle sınırlıdır.",
    linesConfirmed: true,
    review: REVIEW,
    generatedAt: new Date("2026-12-16T09:30:00.000Z"),
  });
  return { investigation, model, anonymized: anonymizeReport(model, investigation) };
}

describe("Anonim değerlendirme nüshası", () => {
  it("kimlik bilgilerini, dosya adlarını ve numaraları maskeler", async () => {
    const { investigation, anonymized } = await build();
    const serialized = JSON.stringify(anonymized.model);

    // Künye bilgileri
    expect(serialized).not.toContain("Ankara");
    expect(serialized).not.toContain("2026/1234");
    expect(serialized).not.toContain("Ayşe Öztürk");
    expect(serialized).not.toContain("12345");
    expect(serialized).not.toContain("A. Yılmaz");
    // Dosya adları maskelenir; SHA-256 teknik değer olarak korunur.
    for (const file of investigation.files) {
      expect(serialized).not.toContain(file.fileName);
      expect(serialized).toContain(file.sha256);
    }
    // Telefon numaraları (ham ve E.164 biçimleri)
    for (const record of investigation.records) {
      for (const value of [record.callerRaw, record.calleeRaw, record.callerE164, record.calleeE164]) {
        if (value === null || value.length < 7) continue;
        expect(serialized).not.toContain(value);
      }
    }
    expect(anonymized.model.meta.authorName).toBeNull();
    expect(anonymized.model.meta.caseNumberLabel).toBe("2026/…");
    expect(anonymized.model.meta.authorityLabel).toBe("… Cumhuriyet Başsavcılığı");
    const expertField = anonymized.model.cover.fields.find((field) => field.label === "Bilirkişi");
    expect(expertField?.value).toBe("…");
    const titleField = anonymized.model.cover.fields.find((field) => field.label === "Unvan / uzmanlık alanı");
    expect(titleField?.value).toBe("Telekomünikasyon mühendisi");
    expect(anonymized.model.signature.expertName).toBe("…");
    expect(serialized).not.toContain("Anonim");
    expect(serialized).not.toContain("anonim");
  });

  it("sayımları, tabloları ve kayıt referanslarını birebir korur", async () => {
    const { investigation, model, anonymized } = await build();

    expect(anonymized.investigation.totals).toEqual(investigation.totals);
    expect(anonymized.investigation.records.map((record) => record.ref)).toEqual(
      investigation.records.map((record) => record.ref),
    );
    expect(anonymized.model.annexes.map((group) => group.rows.length)).toEqual(
      model.annexes.map((group) => group.rows.length),
    );
    expect(anonymized.model.toc.length).toBe(model.toc.length);
    expect(anonymized.model.sections.map((section) => section.title)).toEqual(
      model.sections.map((section) => section.title),
    );
    expect(anonymized.model.draft.isDraft).toBe(model.draft.isDraft);

    const countTables = (report: typeof model): number[] =>
      report.sections.flatMap((section) =>
        section.blocks.flatMap((block) =>
          block.kind === "table" ? [block.table.rows.length] : [],
        ),
      );
    expect(countTables(anonymized.model)).toEqual(countTables(model));
  });

  it("maskelenen numaralar tekil, uzunluğu korunmuş ve tutarlıdır", async () => {
    const { investigation, anonymized } = await build();
    const masked = anonymized.investigation.records.map((record) => record.callerRaw ?? "");
    const original = investigation.records.map((record) => record.callerRaw ?? "");
    expect(masked.every((value, index) => value.length === original[index]!.length)).toBe(true);
    expect(new Set(masked).size).toBe(new Set(original).size);
    // Aynı numara her kayıtta aynı maskeyi alır.
    const pairs = new Map<string, string>();
    for (let index = 0; index < original.length; index += 1) {
      const previous = pairs.get(original[index]!);
      if (previous !== undefined) expect(masked[index]).toBe(previous);
      pairs.set(original[index]!, masked[index]!);
    }
  });

  it("PDF nüshası sızıntı içermez ve anonim uyarısını taşır", async () => {
    const { investigation, model, anonymized } = await build();
    const originalPdf = await generatePdf(model, loadFonts());
    const anonymizedPdf = await generatePdf(anonymized.model, loadFonts());
    const original = await extractPdf(originalPdf);
    const text = (await extractPdf(anonymizedPdf)).text;

    expect(text).not.toContain("Anonim");
    expect(text).not.toContain("anonim");
    expect(text).toContain("… Cumhuriyet Başsavcılığı");
    expect(text).not.toContain("Ankara");
    expect(text).not.toContain("Ayşe Öztürk");
    expect(text).not.toContain("2026/1234");
    for (const file of investigation.files) expect(text).not.toContain(file.fileName);
    for (const record of investigation.records) {
      if (record.callerRaw !== null && record.callerRaw.length >= 7) {
        expect(text).not.toContain(record.callerRaw);
      }
    }
    // Kayıt referansları ve sayfa yapısı korunur.
    const refs = new Set(text.match(/R-\d{6}/g) ?? []);
    expect(refs.size).toBe(investigation.totals.recordCount);
    expect(original.pageCount).toBeGreaterThan(0);
    expect((await extractPdf(anonymizedPdf)).pageCount).toBeGreaterThanOrEqual(original.pageCount);
  });

  it("DOCX ve XLSX nüshaları da maskelenir, satır sayısı korunur", async () => {
    const { investigation, anonymized } = await build();

    const docx = await generateDocx(anonymized.model);
    const documentXml = readZipText(docx, "word/document.xml");
    expect(documentXml).not.toContain("Anonim");
    expect(documentXml).not.toContain("Ayşe Öztürk");
    expect(documentXml).not.toContain("Ankara");
    expect(documentXml).not.toContain("turkcell-sentetik.pdf");
    expect(new Set(documentXml.match(/R-\d{6}/g) ?? []).size).toBe(investigation.totals.recordCount);

    const xlsx = generateXlsx(anonymized.investigation, anonymized.model);
    const { utils, read } = await import("@e965/xlsx");
    const workbook = read(xlsx, { type: "array" });
    const rows = utils.sheet_to_json<(string | number)[]>(workbook.Sheets["Tüm Kayıtlar"]!, { header: 1 });
    expect(rows.length).toBe(investigation.totals.recordCount + 1);
    const callerCells = rows.slice(1).map((row) => String(row[8] ?? ""));
    expect(callerCells).toContain(anonymized.investigation.records[0]!.callerRaw ?? "");
    for (const record of investigation.records) {
      if (record.callerRaw === null || record.callerRaw.length < 7) continue;
      expect(callerCells).not.toContain(record.callerRaw);
    }
  });
});
