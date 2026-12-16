import { describe, expect, it } from "vitest";
import { parseGsmFile } from "../src/features/parse/parseFile";
import { buildTurkcellPdf } from "./fixtures/turkcellPdf";
import { buildSmallDataset } from "./fixtures/dataset";
import { APP_VERSION, parseDataset, STANDARD_FONT_DATA_URL } from "./helpers/parse";

describe("SDK ayrıştırma hattı — sentetik Turkcell PDF ve Vodafone XLSX", () => {
  it("üç dosyayı birlikte işler ve üç hattı ayrı tutar", async () => {
    const dataset = await buildSmallDataset();
    const { investigation, files } = await parseDataset(dataset);

    expect(files).toHaveLength(3);
    expect(files.map((file) => file.operator)).toEqual(["turkcell", "vodafone", "vodafone"]);
    expect(files.map((file) => file.recordCount)).toEqual([9, 7, 4]);
    expect(investigation.totals.recordCount).toBe(20);
    expect(investigation.lines).toHaveLength(3);

    const keys = investigation.lines.map((line) => line.key).sort();
    expect(keys).toEqual(["905551110001", "905552220002", "905553330003"]);
    const displays = investigation.lines.map((line) => line.display).sort();
    expect(displays).toEqual(["05551110001", "05552220002", "05553330003"]);
    for (const line of investigation.lines) {
      expect(line.confirmed).toBe(true);
    }
  });

  it("Turkcell TİP kodlarını profil sözlüğüne göre sınıflandırır", async () => {
    const dataset = await buildSmallDataset();
    const { records } = await parseDataset(dataset);
    const turkcell = records.filter((record) => record.operator === "turkcell");

    const byCode = new Map(turkcell.map((record) => [record.rawTypeCode, record]));
    expect(byCode.get("14")).toMatchObject({ recordType: "sesli", direction: "giden" });
    expect(byCode.get("18")).toMatchObject({ recordType: "sesli", direction: "gelen" });
    expect(byCode.get("90")).toMatchObject({ recordType: "sms", direction: "giden" });
    expect(byCode.get("50")).toMatchObject({ recordType: "mms" });
    expect(byCode.get("40")).toMatchObject({ recordType: "sesli", direction: "yonlendirilen" });
    expect(byCode.get("30")).toMatchObject({ recordType: "sesli", direction: "bilinmiyor" });
  });

  it("bilinmeyen TİP kodunu kaybetmez ve incelemeye ayırır", async () => {
    const dataset = await buildSmallDataset();
    const { records } = await parseDataset(dataset);
    const unknown = records.filter((record) => record.rawTypeCode === "99");

    expect(unknown).toHaveLength(3);
    for (const record of unknown) {
      expect(record.recordType).toBe("bilinmiyor");
      expect(record.status).toBe("inceleme");
      expect(record.warnings).toContain("TYPE_CODE_UNKNOWN");
    }
  });

  it("Vodafone 01 ve 31 kodlarını giden sesli/SMS olarak sınıflandırır", async () => {
    const dataset = await buildSmallDataset();
    const { records } = await parseDataset(dataset);
    const vodafone = records.filter((record) => record.operator === "vodafone");

    const voice = vodafone.filter((record) => record.rawTypeCode === "01");
    const sms = vodafone.filter((record) => record.rawTypeCode === "31");
    expect(voice.length).toBeGreaterThan(0);
    expect(sms.length).toBeGreaterThan(0);
    for (const record of voice) {
      expect(record.recordType).toBe("sesli");
      expect(record.direction).toBe("giden");
    }
    for (const record of sms) {
      expect(record.recordType).toBe("sms");
      expect(record.direction).toBe("giden");
    }
  });

  it("kaynak konumlarını korur: PDF sayfası ve Excel satırı", async () => {
    const dataset = await buildSmallDataset();
    const { records } = await parseDataset(dataset);

    const pdfRecords = records.filter((record) => record.pageNumber !== null);
    expect(pdfRecords).toHaveLength(9);
    for (const record of pdfRecords) {
      expect(record.pageNumber).toBeGreaterThan(0);
      expect(record.pageLineNumber).toBeGreaterThan(0);
    }

    const xlsxRecords = records.filter((record) => record.rowNumber !== null);
    expect(xlsxRecords).toHaveLength(11);
    for (const record of xlsxRecords) {
      expect(record.rowNumber).toBeGreaterThanOrEqual(4);
      expect(record.sheetName).toBe("Sayfa 1");
    }
  });

  it("kaynakta bildirilen kayıt sayısı ile hesaplanan sayıyı karşılaştırır", async () => {
    const dataset = await buildSmallDataset();
    const { files } = await parseDataset(dataset);
    const turkcell = files.find((file) => file.operator === "turkcell");
    const vodafone = files.find((file) => file.operator === "vodafone");

    expect(turkcell?.reportedCount).toBe(9);
    expect(turkcell?.reconciliation).toBe("eslesti");
    expect(vodafone?.reportedCount).toBeNull();
    expect(vodafone?.reconciliation).toBe("karsilastirilamiyor");
  });

  it("saat dilimi kaynağını profilden ayırır", async () => {
    const dataset = await buildSmallDataset();
    const { files } = await parseDataset(dataset);
    const turkcell = files.find((file) => file.operator === "turkcell");
    const vodafone = files.find((file) => file.operator === "vodafone");

    expect(turkcell?.timezone).toBe("Europe/Istanbul");
    expect(turkcell?.timezoneSource).toBe("kaynak");
    expect(turkcell?.timezoneNote).toContain("kaynak belgede");

    expect(vodafone?.timezone).toBe("Europe/Istanbul");
    expect(vodafone?.timezoneSource).toBe("kullanici");
    expect(vodafone?.timezoneNote).toContain("kullanıcı teyidine dayanır");
  });

  it("aynı dosyadaki tekrarı silmeden işaretler", async () => {
    const dataset = await buildSmallDataset();
    const { records } = await parseDataset(dataset);
    const marked = records.filter((record) => record.similarityGroupId !== null);

    expect(marked.length).toBeGreaterThanOrEqual(2);
    expect(records).toHaveLength(20);
  });

  it("hat tespit edilemezse her dosya kendi belirsiz anahtarını alır", async () => {
    const bytes = await buildTurkcellPdf({
      rows: [
        ["14", "", "05552220002", "", "17/09/2023 08:34:49", "37"],
        ["90", "", "05553330003", "", "17/09/2023 09:10:00", "0"],
      ],
    });
    const first = await parseGsmFile({
      fileId: "F1",
      fileName: "belirsiz-a.pdf",
      bytes,
      appVersion: APP_VERSION,
      standardFontDataUrl: STANDARD_FONT_DATA_URL,
    });
    const second = await parseGsmFile({
      fileId: "F2",
      fileName: "belirsiz-b.pdf",
      bytes,
      appVersion: APP_VERSION,
      standardFontDataUrl: STANDARD_FONT_DATA_URL,
    });

    expect(first.file.detection.confidence).toBe("yok");
    expect(first.records[0]?.lineKey).toBe("belirsiz:F1");
    expect(second.records[0]?.lineKey).toBe("belirsiz:F2");
    expect(first.records[0]?.lineKey).not.toBe(second.records[0]?.lineKey);
  });

  it("kayıt sayısı muhasebesi manifestle tutarlıdır", async () => {
    const dataset = await buildSmallDataset();
    const { files } = await parseDataset(dataset);

    for (const file of files) {
      expect(file.accountingOk).toBe(true);
      const accepted = file.manifest.ozet.kabul_edilen_kayit_sayisi;
      const review = file.manifest.ozet.inceleme_gerektiren_kayit_sayisi;
      expect(accepted + review).toBe(file.recordCount);
      expect(file.acceptedCount + file.reviewCount).toBe(file.recordCount);
    }
  });
});
