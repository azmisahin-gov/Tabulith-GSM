import { describe, expect, it } from "vitest";
import { anonymizeReport } from "../src/report/anonymize";
import { buildReportModel } from "../src/report/model";
import { generateDocx } from "../src/report/docx";
import { generateXlsx } from "../src/report/xlsx";
import { buildSmallDataset } from "./fixtures/dataset";
import { parseDataset } from "./helpers/parse";
import { docxText } from "./helpers/docx";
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
  mandateText: "A. Yılmaz ve B. Demir arasındaki GSM kayıtlarının incelenmesi.",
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
    operatorLetters: [
      {
        fileId: "F1",
        number: "2026/456",
        date: "10.12.2026",
        text: "05551110001 numaralı hat A. Yılmaz adına kayıtlıdır.",
      },
    ],
    generatedAt: new Date("2026-12-16T09:30:00.000Z"),
  });
  return { investigation, model, anonymized: anonymizeReport(model, investigation) };
}

describe("Anonim değerlendirme nüshası", () => {
  it("kimlik bilgilerini, dosya adlarını ve numaraları gizler", async () => {
    const { investigation, anonymized } = await build();
    const serialized = JSON.stringify(anonymized.model);

    expect(serialized).not.toContain("Ankara");
    expect(serialized).not.toContain("2026/1234");
    expect(serialized).not.toContain("Ayşe Öztürk");
    expect(serialized).not.toContain("12345");
    expect(serialized).not.toContain("A. Yılmaz");
    expect(serialized).not.toContain("B. Demir");
    expect(serialized).not.toContain("2026/456");
    for (const file of investigation.files) {
      expect(serialized).not.toContain(file.fileName);
      // SHA-256 teknik değer olarak korunur.
      expect(serialized).toContain(file.sha256);
    }
    for (const record of investigation.records) {
      for (const value of [record.callerRaw, record.calleeRaw, record.callerE164, record.calleeE164]) {
        if (value === null || value.length < 7) continue;
        expect(serialized).not.toContain(value);
      }
    }

    expect(anonymized.model.meta.authorName).toBeNull();
    expect(anonymized.model.meta.caseNumberLabel).toBe("2026/…");
    expect(anonymized.model.meta.authorityLabel).toBe("… Cumhuriyet Başsavcılığı");
    expect(anonymized.model.cover.fields.find((field) => field.label === "Bilirkişi")?.value).toBe("…");
    expect(
      anonymized.model.cover.fields.find((field) => field.label === "Unvan / uzmanlık alanı")?.value,
    ).toBe("Telekomünikasyon mühendisi");
    expect(anonymized.model.signature.expertName).toBe("…");
    expect(serialized).not.toContain("Anonim");
    expect(serialized).not.toContain("anonim");
  });

  it("operatör üst yazısındaki abonelik bilgisini gizler", async () => {
    const { anonymized } = await build();
    const serialized = JSON.stringify(anonymized.model);
    expect(serialized).not.toContain("adına kayıtlıdır");
    expect(serialized).toContain("Operatör üst yazıları");
    expect(serialized).toContain("Gizlendi");
  });

  it("sayımları, bölümleri ve tablo satırlarını birebir korur", async () => {
    const { investigation, model, anonymized } = await build();
    expect(anonymized.investigation.totals).toEqual(investigation.totals);
    expect(anonymized.model.sections.map((section) => section.title)).toEqual(
      model.sections.map((section) => section.title),
    );
    const countTables = (report: typeof model): number[] =>
      report.sections.flatMap((section) =>
        section.blocks.flatMap((block) => (block.kind === "table" ? [block.table.rows.length] : [])),
      );
    expect(countTables(anonymized.model)).toEqual(countTables(model));
    expect(anonymized.model.draft.isDraft).toBe(model.draft.isDraft);
  });

  it("maskelenen numaralar tekil ve aynı numara için tutarlıdır", async () => {
    const { investigation, anonymized } = await build();
    const masked = anonymized.investigation.records.map((record) => record.callerRaw ?? "");
    const original = investigation.records.map((record) => record.callerRaw ?? "");
    expect(masked.every((value) => /^\d+$/.test(value))).toBe(true);
    expect(new Set(masked).size).toBe(new Set(original).size);
    const pairs = new Map<string, string>();
    for (let index = 0; index < original.length; index += 1) {
      const previous = pairs.get(original[index]!);
      if (previous !== undefined) expect(masked[index]).toBe(previous);
      pairs.set(original[index]!, masked[index]!);
    }
  });

  it("DOCX nüshası sızıntı içermez", async () => {
    const { investigation, anonymized } = await build();
    const text = docxText(await generateDocx(anonymized.model));
    expect(text).not.toContain("Anonim");
    expect(text).not.toContain("Ankara");
    expect(text).not.toContain("Ayşe Öztürk");
    expect(text).not.toContain("2026/1234");
    expect(text).toContain("… Cumhuriyet Başsavcılığı");
    expect(text).not.toContain("adına kayıtlıdır");
    for (const file of investigation.files) expect(text).not.toContain(file.fileName);
    for (const record of investigation.records) {
      if (record.callerRaw !== null && record.callerRaw.length >= 7) {
        expect(text).not.toContain(record.callerRaw);
      }
    }
    expect(text).toContain("… Cumhuriyet Başsavcılığı");
  });

  it("XLSX nüshası maskelenir, satır sayısı korunur", async () => {
    const { investigation, anonymized } = await build();
    const xlsx = await generateXlsx(anonymized.investigation, anonymized.model);
    const { utils, read } = await import("@e965/xlsx");
    const workbook = read(xlsx, { type: "array" });
    const rows = utils.sheet_to_json<(string | number)[]>(workbook.Sheets["Özet"]!, { header: 1 });
    expect(rows.length).toBeGreaterThan(0);

    const sheetName = workbook.SheetNames.find((name) => name.startsWith("1 - "))!;
    const data = utils.sheet_to_json<(string | number)[]>(workbook.Sheets[sheetName]!, { header: 1 });
    const callerCells = data.slice(8).map((row) => String(row[5] ?? ""));
    expect(callerCells.length).toBe(9);
    expect(callerCells).toContain(anonymized.investigation.records[0]!.callerRaw ?? "");
    for (const record of investigation.records) {
      if (record.callerRaw === null || record.callerRaw.length < 7) continue;
      expect(callerCells).not.toContain(record.callerRaw);
    }
    expect(workbook.SheetNames.some((name) => name.includes(investigation.files[0]!.fileName))).toBe(false);
  });
});
