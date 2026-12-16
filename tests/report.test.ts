import { describe, expect, it } from "vitest";
import { buildReportModel } from "../src/report/model";
import { generatePdf } from "../src/report/pdf";
import { generateDocx } from "../src/report/docx";
import { generateXlsx } from "../src/report/xlsx";
import { buildSmallDataset } from "./fixtures/dataset";
import { parseDataset } from "./helpers/parse";
import { extractPdf, loadFonts } from "./helpers/pdf";
import { readZipText } from "./helpers/zip";
import type { ExpertReview, OfficialInfo, ScopeAssessment } from "../src/domain/types";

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

const COMPLETE_REVIEW: ExpertReview = {
  filesChecked: true,
  countsChecked: true,
  qualityChecked: true,
  methodChecked: true,
  adopted: true,
};

const JUSTIFICATION = "Görev, belgelerdeki GSM kayıtlarının envanteri ve teknik dökümüyle sınırlı anlaşılmaktadır.";

async function buildModel(
  info: OfficialInfo = COMPLETE_INFO,
  scope: ScopeAssessment = "yeterli",
  review: ExpertReview = COMPLETE_REVIEW,
  justification = JUSTIFICATION,
) {
  const dataset = await buildSmallDataset();
  const { investigation } = await parseDataset(dataset);
  const model = buildReportModel(investigation, {
    info,
    scope,
    scopeJustification: justification,
    linesConfirmed: true,
    review,
    generatedAt: new Date("2026-12-16T09:30:00.000Z"),
  });
  return { investigation, model };
}

describe("Rapor modeli ve çıktılar", () => {
  it("rapor bölümlerini, içindekileri ve ekleri üretir", async () => {
    const { investigation, model } = await buildModel();
    expect(model.sections.map((section) => section.title)).toEqual([
      "1. Görevlendirme ve incelemenin konusu",
      "2. İncelemenin özeti",
      "3. İncelenen belgeler",
      "4. İnceleme yöntemi ve teknik dayanaklar",
      "5. Genel inceleme özeti",
      "6. GSM hattı bazında inceleme",
      "7. Teknik bulgular ve değerlendirme",
      "8. Veri kalitesi ve inceleme sınırları",
      "9. Gerekçeli teknik sonuç",
    ]);
    expect(model.meta.title).toBe("BİLİRKİŞİ RAPORU");
    expect(model.meta.subtitle).toBe("GSM HABERLEŞME KAYITLARININ TEKNİK İNCELENMESİ");
    expect(model.meta.isFinal).toBe(true);
    expect(model.meta.authorName).toBe("Ayşe Öztürk");
    expect(model.draft.isDraft).toBe(false);

    expect(model.toc[0]?.title).toBe("1. Görevlendirme ve incelemenin konusu");
    expect(model.toc.some((entry) => entry.title === "Ekler — Ayrıntılı GSM kayıt dökümleri")).toBe(true);
    expect(model.toc.filter((entry) => entry.level === 2)).toHaveLength(model.annexes.length);

    const annexRows = model.annexes.reduce((sum, group) => sum + group.rows.length, 0);
    expect(annexRows).toBe(investigation.totals.recordCount);
    expect(model.annexes).toHaveLength(3);
  });

  it("özet tablosunda tür sütunları kayıt sayısına eşittir", async () => {
    const { investigation, model } = await buildModel();
    const section = model.sections.find((entry) => entry.id === "inceleme-ozeti");
    const table = section?.blocks.find((block) => block.kind === "table");
    expect(table?.kind).toBe("table");
    if (table?.kind !== "table") return;

    const header = table.table.columns.map((column) => column.header);
    expect(header).toContain("MMS");
    expect(header).not.toContain("Yönü belirsiz");
    for (const row of table.table.rows) {
      const total = Number(row[2]?.replace(/\./g, ""));
      const types = row.slice(4).reduce((sum, value) => sum + Number(value.replace(/\./g, "")), 0);
      expect(types).toBe(total);
    }
    const sumOfLines = table.table.rows.reduce((sum, row) => sum + Number(row[2]?.replace(/\./g, "")), 0);
    expect(sumOfLines).toBe(investigation.totals.recordCount);
  });

  it("atlanan satır toplamları dosya ve kaynak birimi tablolarında tutarlıdır", async () => {
    const { investigation, model } = await buildModel();
    const section = model.sections.find((entry) => entry.id === "kalite");
    const tables = (section?.blocks ?? []).filter((block) => block.kind === "table");
    const fileTable = tables.find((block) => block.kind === "table" && block.table.caption?.includes("Dosya bazında"));
    const unitTable = tables.find((block) => block.kind === "table" && block.table.caption?.includes("Kaynak birimi"));
    expect(fileTable?.kind).toBe("table");
    expect(unitTable?.kind).toBe("table");
    if (fileTable?.kind !== "table" || unitTable?.kind !== "table") return;

    const fileSkipped = fileTable.table.rows.reduce((sum, row) => sum + Number(row[5]?.replace(/\./g, "")), 0);
    const unitSkipped = unitTable.table.rows.reduce((sum, row) => sum + Number(row[6]?.replace(/\./g, "")), 0);
    expect(unitSkipped).toBe(fileSkipped);
    expect(unitSkipped).toBeGreaterThan(0);

    // Ham satır = aday + atlanan (bu veri kümesinde reddedilen aday yok).
    for (const row of unitTable.table.rows) {
      const raw = Number(row[1]?.replace(/\./g, ""));
      const candidates = Number(row[2]?.replace(/\./g, ""));
      const skipped = Number(row[6]?.replace(/\./g, ""));
      expect(candidates + skipped).toBe(raw);
    }
    expect(investigation.totals.recordCount).toBeGreaterThan(0);
  });

  it("hat bazında arama süreleri yalnız sesli kayıtlardan hesaplanır", async () => {
    const { investigation, model } = await buildModel();
    const section = model.sections.find((entry) => entry.id === "hatlar");
    const table = section?.blocks.find(
      (block) => block.kind === "table" && block.table.caption?.includes("hattı özeti"),
    );
    expect(table?.kind).toBe("table");
    if (table?.kind !== "table") return;
    const durationRow = table.table.rows.find((row) => row[0] === "Arama süreleri");
    const voiceCount = investigation.records.filter(
      (record) => record.recordType === "sesli" && record.durationSeconds !== null,
    ).length;
    const lineVoice = investigation.records.filter(
      (record) => record.lineKey === investigation.lines[0]?.key && record.recordType === "sesli",
    ).length;
    expect(durationRow?.[1]).toContain("sesli kayıt");
    expect(durationRow?.[1]).toContain(`${lineVoice} sesli kayıt`);
    expect(voiceCount).toBeGreaterThan(0);
  });

  it("tablo numaraları sıralı ve tekildir", async () => {
    const { model } = await buildModel();
    const captions: string[] = [];
    for (const section of model.sections) {
      for (const block of section.blocks) {
        if (block.kind === "table" && block.table.caption !== undefined) captions.push(block.table.caption);
      }
    }
    const numbers = captions.map((caption) => Number(/^Tablo (\d+) —/.exec(caption)?.[1] ?? "0"));
    expect(numbers).toEqual(Array.from({ length: numbers.length }, (_, index) => index + 1));
  });

  it("eksik bilgi, kapsam tereddüdü veya eksik son kontrol taslak bırakır", async () => {
    const { model: missingInfo } = await buildModel({ ...COMPLETE_INFO, caseNumber: null });
    expect(missingInfo.draft.isDraft).toBe(true);
    expect(missingInfo.draft.missingFields).toContain("Dosya numarası");
    expect(missingInfo.meta.statusLabel).toContain("TASLAĞI");

    const { model: scopeOpen } = await buildModel(COMPLETE_INFO, "aciklama-istenecek");
    expect(scopeOpen.draft.isDraft).toBe(true);
    expect(scopeOpen.draft.blockers.join(" ")).toContain("kapsam");

    const { model: noReview } = await buildModel(COMPLETE_INFO, "yeterli", {
      ...COMPLETE_REVIEW,
      adopted: false,
    });
    expect(noReview.draft.isDraft).toBe(true);
    expect(noReview.draft.blockers.join(" ")).toContain("son kontrol");

    const { model: noJustification } = await buildModel(COMPLETE_INFO, "yeterli", COMPLETE_REVIEW, "");
    expect(noJustification.draft.isDraft).toBe(true);
  });

  it("kapakta uygulama tanıtımı yoktur, bilirkişi bilgileri vardır", async () => {
    const { model } = await buildModel();
    const pdf = await generatePdf(model, loadFonts());
    const extracted = await extractPdf(pdf);
    const cover = extracted.pages[0] ?? "";

    expect(cover).toContain("T.C.");
    expect(cover).toContain("Ankara Cumhuriyet Başsavcılığı");
    expect(cover).toContain("BİLİRKİŞİ RAPORU");
    expect(cover).toContain("GSM HABERLEŞME KAYITLARININ TEKNİK İNCELENMESİ");
    expect(cover).toContain("Ayşe Öztürk");
    expect(cover).toContain("12345");
    expect(cover).not.toContain("Tabulith");
    expect(cover).not.toContain("üretilmiştir");
    expect(extracted.text).not.toContain("TASLAK");
  });

  it("içindekiler sayfa numaralarıyla üretilir ve bölüm sayfalarıyla uyuşur", async () => {
    const { model } = await buildModel();
    const pdf = await generatePdf(model, loadFonts());
    const extracted = await extractPdf(pdf);
    const tocPageIndex = extracted.pages.findIndex((page) => page.includes("İÇİNDEKİLER"));
    expect(tocPageIndex).toBeGreaterThanOrEqual(1);
    const tocText = extracted.pages[tocPageIndex] ?? "";
    expect(tocText).toContain("1. Görevlendirme ve incelemenin konusu");
    expect(tocText).toContain("9. Gerekçeli teknik sonuç");

    // Bölüm 9'un başlangıç sayfası ile içindekilerde yazan numara aynı olmalı.
    const sectionNinePage = extracted.pages.findIndex((page) => page.includes("9. Gerekçeli teknik sonuç"));
    expect(sectionNinePage).toBeGreaterThan(0);
    const numbersInToc = [...tocText.matchAll(/\b(\d{1,3})\b/g)].map((match) => Number(match[1]));
    expect(numbersInToc).toContain(sectionNinePage + 1);
  });

  it("PDF raporu Türkçe karakterlerle ve bütün kayıt referanslarıyla üretilir", async () => {
    const { investigation, model } = await buildModel();
    const pdf = await generatePdf(model, loadFonts());
    expect(new TextDecoder().decode(pdf.subarray(0, 5))).toBe("%PDF-");

    const extracted = await extractPdf(pdf);
    expect(extracted.pageCount).toBeGreaterThan(10);
    expect(extracted.text).toContain("Görevlendirme ve incelemenin konusu");
    expect(extracted.text).toContain("GSM kayıtlarının incelenmesi.");
    expect(extracted.text).toContain("Ek-1.A");
    expect(extracted.text).toContain("Sayfa 1 /");

    for (const record of investigation.records) {
      expect(extracted.text).toContain(record.ref);
    }

    const portrait = extracted.pageSizes.filter((size) => size.height > size.width);
    const landscape = extracted.pageSizes.filter((size) => size.width > size.height);
    expect(portrait.length).toBeGreaterThan(0);
    expect(landscape.length).toBeGreaterThan(0);
    expect(Math.round(portrait[0]!.width)).toBe(595);
    expect(Math.round(landscape[0]!.width)).toBe(842);
  });

  it("saat dilimi bilgisinin kaynağını ve varsayımını açıkça yazar", async () => {
    const { model } = await buildModel();
    const pdf = await generatePdf(model, loadFonts());
    const extracted = await extractPdf(pdf);

    expect(extracted.text).toContain("Saat dilimi bilgisinin kaynağı");
    expect(extracted.text).toContain("Kaynak belge");
    expect(extracted.text).toContain("kullanıcı teyidine dayanır");
    expect(extracted.text).toContain("dosyanın kendi bildirimi değildir");
  });

  it("eksik bilgi raporda işaretlenir, rapor taslak etiketi taşımaz", async () => {
    const { model } = await buildModel({ ...COMPLETE_INFO, expertRegistryNumber: null }, "belirsiz");
    expect(model.draft.isDraft).toBe(true);
    const pdf = await generatePdf(model, loadFonts());
    const extracted = await extractPdf(pdf);
    // Rapor yalnız nihai olarak üretilir; taslak metni belgeye basılmaz.
    expect(extracted.text).not.toContain("TASLAK");
    expect(extracted.text).toContain("EKSİK");
    expect(extracted.text).toContain("Sicil numarası");
  });

  it("DOCX raporunu açar, içindekiler alanını ve bütün ek satırlarını taşır", async () => {
    const { investigation, model } = await buildModel();
    const docx = await generateDocx(model);
    expect(docx[0]).toBe(0x50);
    expect(docx[1]).toBe(0x4b);

    const documentXml = readZipText(docx, "word/document.xml");
    expect(documentXml).toContain("BİLİRKİŞİ RAPORU");
    expect(documentXml).toContain("Gerekçeli teknik sonuç");
    expect(documentXml).toContain("GSM kayıtlarının incelenmesi.");
    expect(documentXml).toContain("Ek-1.A");
    expect(documentXml).toContain("TOC");
    expect(readZipText(docx, "word/settings.xml")).toContain("updateFields");

    const refs = investigation.records.map((record) => record.ref);
    for (const ref of refs) {
      expect(documentXml).toContain(ref);
    }
    // Ek tablolarındaki satır sayısı kayıt sayısıyla uyuşur (başlık satırları hariç).
    const rowCount = (documentXml.match(/<w:tr>/g) ?? []).length;
    expect(rowCount).toBeGreaterThanOrEqual(refs.length);

    const footerXml = readZipText(docx, "word/footer1.xml");
    expect(footerXml).toContain("Dosya:");
    const headerXml = readZipText(docx, "word/header1.xml");
    expect(headerXml).toContain("BİLİRKİŞİ RAPORU");
  });

  it("XLSX ekini kayıt referansı, ham yön kodu ve uyarı açıklamasıyla üretir", async () => {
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
    const header = rows[0] as string[];
    expect(header).toContain("Kayıt referansı");
    expect(header).toContain("Ham TİP kodu");
    expect(header).toContain("Ham yön kodu");
    expect(header).toContain("Uyarı açıklaması");
    expect(header).toContain("Kaynak dosya");
    expect(sheet["!autofilter"]).toBeDefined();

    const refCells = rows.slice(1).map((row) => row[0]);
    expect(new Set(refCells).size).toBe(investigation.totals.recordCount);
    expect(refCells).toContain("R-000001");

    const callerCells = rows.slice(1).map((row) => row[8]);
    expect(callerCells).toContain("05551110001");
    expect(callerCells.every((value) => typeof value === "string")).toBe(true);
  });
});
