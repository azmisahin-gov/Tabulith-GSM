import { describe, expect, it } from "vitest";
import { buildReportModel } from "../src/report/model";
import { generatePdf } from "../src/report/pdf";
import { generateDocx } from "../src/report/docx";
import { generateXlsx } from "../src/report/xlsx";
import { buildSmallDataset } from "./fixtures/dataset";
import { parseDataset } from "./helpers/parse";
import { extractPdf, loadFonts } from "./helpers/pdf";
import { readZipText } from "./helpers/zip";
import type { OfficialInfo, ScopeAssessment } from "../src/domain/types";

const COMPLETE_INFO: OfficialInfo = {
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

async function buildModel(
  info: OfficialInfo = COMPLETE_INFO,
  scope: ScopeAssessment = "yeterli",
) {
  const dataset = await buildSmallDataset();
  const { investigation } = await parseDataset(dataset);
  const model = buildReportModel(investigation, {
    info,
    scope,
    linesConfirmed: true,
    generatedAt: new Date("2026-12-16T09:30:00.000Z"),
  });
  return { investigation, model };
}

describe("Rapor modeli ve çıktılar", () => {
  it("Yönetmeliğin 55. maddesindeki bölümleri ve ekleri üretir", async () => {
    const { investigation, model } = await buildModel();
    expect(model.sections.map((section) => section.title)).toEqual([
      "1. Görevlendirme ve incelemenin konusu",
      "2. İncelenen belgeler",
      "3. İnceleme yöntemi",
      "4. Genel inceleme özeti",
      "5. GSM hattı bazında inceleme",
      "6. Teknik değerlendirme",
      "7. Veri kalitesi ve inceleme sınırları",
      "8. Gerekçeli teknik sonuç",
    ]);
    expect(model.meta.title).toBe("BİLİRKİŞİ RAPORU — GSM HABERLEŞME KAYITLARININ TEKNİK İNCELENMESİ");
    expect(model.draft.isDraft).toBe(false);

    const annexRows = model.annexes.reduce((sum, group) => sum + group.rows.length, 0);
    expect(annexRows).toBe(investigation.totals.recordCount);
    expect(model.annexes).toHaveLength(3);
  });

  it("eksik resmî bilgi veya kapsam tereddüdünde taslak olarak kalır", async () => {
    const { model: missingInfo } = await buildModel({ ...COMPLETE_INFO, caseNumber: null });
    expect(missingInfo.draft.isDraft).toBe(true);
    expect(missingInfo.draft.missingFields).toContain("Dosya numarası");
    expect(missingInfo.meta.statusLabel).toContain("TASLAĞI");

    const { model: scopeOpen } = await buildModel(COMPLETE_INFO, "aciklama-istenecek");
    expect(scopeOpen.draft.isDraft).toBe(true);
    expect(scopeOpen.draft.blockers.join(" ")).toContain("kapsam");
  });

  it("PDF raporunu Türkçe karakterlerle ve bütün ek kayıtlarıyla üretir", async () => {
    const { investigation, model } = await buildModel();
    const pdf = await generatePdf(model, loadFonts());
    expect(new TextDecoder().decode(pdf.subarray(0, 5))).toBe("%PDF-");

    const extracted = await extractPdf(pdf);
    expect(extracted.pageCount).toBeGreaterThan(10);
    expect(extracted.text).toContain("BİLİRKİŞİ RAPORU");
    expect(extracted.text).toContain("Görevlendirme ve incelemenin konusu");
    expect(extracted.text).toContain("GSM kayıtlarının incelenmesi.");
    expect(extracted.text).toContain("Ayşe Öztürk");
    expect(extracted.text).toContain("Ek-1.A");
    expect(extracted.text).toContain("Sayfa 1 /");

    // Eklerdeki kayıtların tamamı PDF metnine yansır.
    for (const record of investigation.records) {
      const callee = record.calleeRaw ?? "";
      if (callee === "") continue;
      expect(extracted.text).toContain(callee);
    }

    // A4 sayfa boyutu korunur (portre ve yatay ekler).
    const portrait = extracted.pageSizes.filter((size) => size.height > size.width);
    const landscape = extracted.pageSizes.filter((size) => size.width > size.height);
    expect(portrait.length).toBeGreaterThan(0);
    expect(landscape.length).toBeGreaterThan(0);
    expect(Math.round(portrait[0]!.width)).toBe(595);
  });

  it("saat dilimi bilgisinin kaynağını ve varsayımını açıkça yazar", async () => {
    const { model } = await buildModel();
    const pdf = await generatePdf(model, loadFonts());
    const extracted = await extractPdf(pdf);

    // Turkcell: saat dilimi kaynak belgede bildirilir.
    expect(extracted.text).toContain("Saat dilimi bilgisinin kaynağı");
    expect(extracted.text).toContain("Kaynak belge");
    // Vodafone: dosyada saat dilimi yok; değer kullanıcı teyidine dayanır.
    expect(extracted.text).toContain("kullanıcı teyidine dayanır");
    expect(extracted.text).toContain("dosyanın kendi bildirimi değildir");
  });

  it("taslak raporda uyarı ve eksik alan işaretlerini görünür kılar", async () => {
    const { model } = await buildModel({ ...COMPLETE_INFO, expertRegistryNumber: null }, "belirsiz");
    const pdf = await generatePdf(model, loadFonts());
    const extracted = await extractPdf(pdf);
    expect(extracted.text).toContain("TASLAK");
    expect(extracted.text).toContain("EKSİK");
    expect(extracted.text).toContain("Sicil numarası");
  });

  it("DOCX raporunu açar ve aynı temel metni taşır", async () => {
    const { model } = await buildModel();
    const docx = await generateDocx(model);
    expect(docx[0]).toBe(0x50);
    expect(docx[1]).toBe(0x4b);

    const documentXml = readZipText(docx, "word/document.xml");
    expect(documentXml).toContain("BİLİRKİŞİ RAPORU");
    expect(documentXml).toContain("Gerekçeli teknik sonuç");
    expect(documentXml).toContain("GSM kayıtlarının incelenmesi.");
    expect(documentXml).toContain("Ek-1.A");
    const footerXml = readZipText(docx, "word/footer1.xml");
    expect(footerXml).toContain("Dosya:");
    const headerXml = readZipText(docx, "word/header1.xml");
    expect(headerXml).toContain("BİLİRKİŞİ RAPORU");
  });

  it("XLSX ekini filtrelenebilir sayfalar ve metin numaralarla üretir", async () => {
    const { investigation, model } = await buildModel();
    const xlsx = generateXlsx(investigation, model);
    const { utils, read } = await import("@e965/xlsx");
    const workbook = read(xlsx, { type: "array" });
    expect(workbook.SheetNames).toContain("Özet");
    expect(workbook.SheetNames).toContain("Tüm Kayıtlar");
    expect(workbook.SheetNames.length).toBeGreaterThanOrEqual(6);

    const sheet = workbook.Sheets["Tüm Kayıtlar"]!;
    const rows = utils.sheet_to_json<(string | number)[]>(sheet, { header: 1 });
    expect(rows.length).toBe(investigation.totals.recordCount + 1);
    expect(rows[0]).toContain("Ham TİP kodu");
    expect(sheet["!autofilter"]).toBeDefined();

    const callerCells = rows.slice(1).map((row) => row[7]);
    expect(callerCells).toContain("05551110001");
    expect(callerCells.every((value) => typeof value === "string")).toBe(true);
  });
});
