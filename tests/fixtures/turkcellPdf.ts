import { PDFDocument, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib";

/**
 * Sentetik Turkcell PDF dökümü üreticisi.
 *
 * Belgenin bilinen düzeni taklit edilir: ilk sayfada üst metadata ve sütun
 * başlığı, sonraki sayfalarda başlık tekrarı olmadan veri, son sayfada MMS
 * bölümü ve "kayıtlı data bulunamadı" satırı. Bütün değerler sentetiktir;
 * telefon numaraları 0555 aralığındadır.
 */
const COLUMN_X = [20, 70, 180, 300, 400, 520] as const;
const HEADER = ["TIP", "ARAYAN", "ARANAN", "YONLENDIRME", "TARIH/SAAT", "SURE"] as const;

export type TurkcellRow = readonly [string, string, string, string, string, string];

export interface TurkcellFixtureOptions {
  rows: readonly TurkcellRow[];
  /** Kaynakta bildirilen kayıt sayısı satırı; null ise satır eklenmez. */
  reportedCount?: number | null;
  criteria?: string;
  period?: string;
}

function drawRow(page: PDFPage, font: PDFFont, y: number, row: readonly string[]): void {
  row.forEach((value, index) => {
    if (value === "") return;
    page.drawText(value, { x: COLUMN_X[index] ?? 20, y, size: 9, font });
  });
}

export async function buildTurkcellPdf(options: TurkcellFixtureOptions): Promise<Uint8Array> {
  const { rows } = options;
  const reportedCount = options.reportedCount === undefined ? rows.length : options.reportedCount;
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);

  const metadata = [
    "ARAMA DEGERI: MSISDN",
    `ARAMA KRITERI: ${options.criteria ?? "05551110001"}`,
    `SORGULANAN TARIH ARALIGI: ${options.period ?? "17/09/2023 00:00:00 - 17/09/2025 23:59:59"}`,
    "Zaman Dilimi: Europe/Istanbul",
    ...(reportedCount === null ? [] : [`TESPIT EDILEN KAYIT SAYISI: ${reportedCount}`]),
    "ARAMA TIPI: KONUSMA & SMS & MMS",
    "TESPIT SEKLI: ARAMA",
  ];

  let current = document.addPage([600, 800]);
  let y = 770;
  for (const line of metadata) {
    current.drawText(line, { x: 20, y, size: 8, font });
    y -= 14;
  }
  y -= 6;
  current.drawText("KONUSMA & SMS detay", { x: 20, y, size: 9, font });
  y -= 20;
  drawRow(current, font, y, HEADER);
  y -= 20;

  const rowsPerPage = 34;
  let index = 0;
  while (index < rows.length) {
    const chunk = rows.slice(index, index + rowsPerPage);
    for (const row of chunk) {
      if (y < 60) {
        current = document.addPage([600, 800]);
        y = 760;
      }
      drawRow(current, font, y, row);
      y -= 20;
    }
    index += chunk.length;
    if (index < rows.length) {
      current = document.addPage([600, 800]);
      y = 760;
    }
  }

  const lastPage = document.addPage([600, 800]);
  lastPage.drawText("MMS detay", { x: 20, y: 760, size: 9, font });
  lastPage.drawText(
    "TIP kolonunda 4,5G Sebekesinden Diger Sebekelere (2G,3G) Gecis ifadesi bulunmaktadir",
    { x: 20, y: 740, size: 8, font },
  );
  lastPage.drawText("************************ BU ARAMA SONUCUNDA KAYITLI DATA BULUNAMADI", {
    x: 20,
    y: 720,
    size: 8,
    font,
  });

  return document.save();
}
