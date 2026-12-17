import { describe, expect, it } from "vitest";
import { buildReportModel } from "../src/report/model";
import { generateDocx } from "../src/report/docx";
import { generateXlsx } from "../src/report/xlsx";
import { buildSmallDataset } from "./fixtures/dataset";
import { parseDataset } from "./helpers/parse";
import { docxFooterText, docxHeaderText, docxText } from "./helpers/docx";
import { readZipEntries, readZipText } from "./helpers/zip";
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
    operatorLetters: [
      {
        fileId: "F1",
        number: "2026/456",
        date: "10.12.2026",
        text: "05551110001 numaralı hat ilgili aboneye aittir.",
      },
    ],
    generatedAt: new Date("2026-12-16T09:30:00.000Z"),
  });
  return { investigation, model };
}

describe("Rapor modeli ve çıktılar", () => {
  it("bilirkişi raporunun on bölümünü ve içindekileri üretir", async () => {
    const { model } = await buildModel();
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
      "10. Ekler",
    ]);
    expect(model.meta.title).toBe("BİLİRKİŞİ RAPORU");
    expect(model.meta.isFinal).toBe(true);
    expect(model.meta.authorName).toBe("Ayşe Öztürk");
    expect(model.toc).toHaveLength(10);
  });

  it("rapor metni yazılım dili içermez, bilirkişi dilinde yazılmıştır", async () => {
    const { model } = await buildModel();
    const docx = await generateDocx(model);
    const text = docxText(docx);

    for (const term of [
      "tarayıcı",
      "Web Worker",
      "PDF.js",
      "HEADER_BLOCK",
      "atlanan",
      "reddedilen",
      "kabul edilen kayıt",
      "sorumluluğunu ortadan kaldırmaz",
      "0 tanesi",
    ]) {
      expect(text, `Metinde yazılım dili: ${term}`).not.toContain(term);
    }
    expect(text).toContain("Tabulith SDK");
    expect(text).toContain("profil sürümü");
    expect(text).toContain("sözlük sürümü");
    expect(text).toContain("Dökümde kullanılan TİP kodları ve karşılıkları");
    expect(text).toContain("Sesli arama");
  });

  it("kapakta uygulama tanıtımı yoktur, künye ve imza alanı vardır", async () => {
    const { model } = await buildModel();
    const docx = await generateDocx(model);
    const text = docxText(docx);
    const cover = text.slice(0, text.indexOf("İÇİNDEKİLER"));

    expect(cover).toContain("T.C.");
    expect(cover).toContain("Ankara Cumhuriyet Başsavcılığı");
    expect(cover).toContain("BİLİRKİŞİ RAPORU");
    expect(cover).toContain("GSM HABERLEŞME KAYITLARININ TEKNİK İNCELENMESİ");
    expect(cover).toContain("Ayşe Öztürk");
    expect(cover).toContain("12345");
    expect(cover).not.toContain("Tabulith");
    expect(cover).not.toContain("üretilmiştir");
    expect(text).not.toContain("TASLAK");
    expect(text).toContain("Islak imza / elektronik imza alanı");
  });

  it("içindekiler alanı vardır ve güncelleme notu taşımaz", async () => {
    const { model } = await buildModel();
    const docx = await generateDocx(model);
    const documentXml = readZipText(docx, "word/document.xml");
    expect(documentXml).toContain("TOC \\h");
    expect(readZipText(docx, "word/settings.xml")).toContain("updateFields");
    expect(docxText(docx)).not.toContain("güncellenir");
  });

  it("üst bilgi ve alt bilgi resmî rapora uygundur", async () => {
    const { model } = await buildModel();
    const docx = await generateDocx(model);
    expect(docxHeaderText(docx)).toContain("BİLİRKİŞİ RAPORU");
    expect(docxHeaderText(docx)).not.toContain("TASLAK");
    expect(docxFooterText(docx)).toContain("Dosya: 2026/1234");
  });

  it("eksik bilgi raporda işaretlenir, taslak etiketi basılmaz", async () => {
    const { model } = await buildModel({ ...COMPLETE_INFO, expertRegistryNumber: null }, "belirsiz");
    expect(model.draft.isDraft).toBe(true);
    const docx = await generateDocx(model);
    const text = docxText(docx);
    expect(text).not.toContain("TASLAK");
    expect(text).toContain("EKSİK");
  });

  it("tablo numaraları sıralı ve tekildir", async () => {
    const { model } = await buildModel();
    const numbers = model.sections.flatMap((section) =>
      section.blocks.flatMap((block) =>
        block.kind === "table" && block.table.caption !== undefined
          ? [Number(/^Tablo (\d+) —/.exec(block.table.caption)?.[1] ?? "0")]
          : [],
      ),
    );
    expect(numbers).toEqual(Array.from({ length: numbers.length }, (_, index) => index + 1));
  });

  it("özet tablosunda tür sütunları kayıt sayısına eşittir", async () => {
    const { investigation, model } = await buildModel();
    const section = model.sections.find((entry) => entry.id === "inceleme-ozeti");
    const table = section?.blocks.find((block) => block.kind === "table");
    expect(table?.kind).toBe("table");
    if (table?.kind !== "table") return;
    for (const row of table.table.rows) {
      const total = Number(row[2]?.replace(/\./g, ""));
      const types = row.slice(4).reduce((sum, value) => sum + Number(value.replace(/\./g, "")), 0);
      expect(types).toBe(total);
    }
    const sum = table.table.rows.reduce((acc, row) => acc + Number(row[2]?.replace(/\./g, "")), 0);
    expect(sum).toBe(investigation.totals.recordCount);
  });

  it("veri kalitesi bölümü incelemeye ayrılan kayıtların referanslarını taşır", async () => {
    const { model } = await buildModel();
    const quality = model.sections.find((section) => section.id === "kalite");
    expect(JSON.stringify(quality)).toMatch(/R-\d{6}/);
  });

  it("operatör üst yazısı sayı ve tarihiyle, SHA-256 açıklamasıyla yer alır", async () => {
    const { model } = await buildModel();
    const docx = await generateDocx(model);
    const text = docxText(docx);
    expect(text).toContain("Operatör üst yazıları");
    expect(text).toContain("Yazı no.");
    expect(text).toContain("05551110001 numaralı hat ilgili aboneye aittir.");
    expect(text).toContain("teknik bir parmak izidir");
    expect(text).toContain("Değerin aynı olması");
  });

  it("görev kapsamı, saat dilimi ve OCR ifadeleri tutarlıdır", async () => {
    const { model } = await buildModel();
    const text = docxText(await generateDocx(model));
    expect(text).toContain("Görevlendirme metni dışında bir teknik soru oluşturulmamış");
    expect(text).toContain("ayrıca doğrulanmamıştır");
    // Yapılmayan bir işlem (OCR) raporda anılmaz.
    expect(text).not.toContain("OCR");
    // Grafik değil tablo kullanılır.
    expect(text).not.toContain("Grafik");
  });

  it("TİP tablosu yalnız kayıtlarda görülen kodları içerir", async () => {
    const { model } = await buildModel();
    const text = docxText(await generateDocx(model));
    const tableStart = text.indexOf("Dökümde kullanılan TİP kodları");
    const tableText = text.slice(tableStart, tableStart + 4000);
    expect(tableText).toContain("14");
    expect(tableText).toContain("18");
    expect(tableText).toContain("01");
    expect(tableText).toContain("31");
    // Kayıtlarda görülmeyen kodlar tabloya yazılmaz.
    expect(tableText).not.toContain("138");
    expect(tableText).not.toContain("Rumara");
  });

  it("XLSX sayfaları A4 dikey ve tek sayfa genişliğinde hazırlanır", async () => {
    const { investigation, model } = await buildModel();
    const xlsx = await generateXlsx(investigation, model);
    const sheets = readZipEntries(xlsx).filter((entry) =>
      /^xl\/worksheets\/sheet\d+\.xml$/.test(entry.name),
    );
    expect(sheets.length).toBeGreaterThan(0);
    for (const sheet of sheets) {
      const xml = new TextDecoder().decode(sheet.bytes);
      expect(xml).toContain('orientation="portrait"');
      expect(xml).not.toContain('orientation="landscape"');
      expect(xml).toContain('fitToWidth="1"');
    }
  });

  it("XLSX dökümü dosya bazlı sayfalar ve sade sütunlarla üretilir", async () => {
    const { investigation, model } = await buildModel();
    const xlsx = await generateXlsx(investigation, model);
    const { utils, read } = await import("@e965/xlsx");
    const workbook = read(xlsx, { type: "array" });

    expect(workbook.SheetNames[0]).toBe("Özet");
    expect(workbook.SheetNames).toContain("Veri Kalitesi");
    expect(workbook.SheetNames.some((name) => name.includes("1 - turkcell-sentetik.pdf"))).toBe(true);

    const sheetName = workbook.SheetNames.find((name) => name.includes("1 - turkcell-sentetik.pdf"))!;
    const rows = utils.sheet_to_json<(string | number)[]>(workbook.Sheets[sheetName]!, { header: 1 });
    expect(rows[0]?.[0]).toBe("Dosya");
    expect(rows[7]).toEqual([
      "Kayıt ref.",
      "Tarih/saat",
      "Tür",
      "Ham TİP",
      "Yön",
      "Arayan",
      "Aranan",
      "Süre",
      "Kaynak yeri",
      "Tekrar",
      "Not",
    ]);
    const data = rows.slice(8);
    expect(data).toHaveLength(9);
    expect(data[0]?.[0]).toBe("R-000001");
    expect(String(data[0]?.[5])).toBe("05551110001");
    expect(workbook.Sheets[sheetName]!["!autofilter"]).toBeDefined();
  });

  it("XLSX tüm kayıtları taşır ve kayıt referansları tekildir", async () => {
    const { investigation, model } = await buildModel();
    const xlsx = await generateXlsx(investigation, model);
    const { utils, read } = await import("@e965/xlsx");
    const workbook = read(xlsx, { type: "array" });
    const refs: string[] = [];
    for (const name of workbook.SheetNames) {
      const rows = utils.sheet_to_json<(string | number)[]>(workbook.Sheets[name]!, { header: 1 });
      for (const row of rows) {
        if (typeof row[0] === "string" && /^R-\d{6}$/.test(row[0])) refs.push(row[0]);
      }
    }
    expect(refs).toHaveLength(investigation.totals.recordCount);
    expect(new Set(refs).size).toBe(refs.length);
  });
});
