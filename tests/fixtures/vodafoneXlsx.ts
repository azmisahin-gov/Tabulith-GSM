import { utils, write, type WorkBook, type WorkSheet } from "@e965/xlsx";

/**
 * Sentetik Vodafone XLSX dökümü üreticisi.
 *
 * Bilinen düzen: 1-2. satırlar metadata (birleşik hücreler), 3. satır sütun
 * başlığı, veri 4. satırdan başlar, sayfa sonunda `kod:açıklama` lejant
 * satırları bulunur. Bütün değerler sentetiktir.
 */
export const VODAFONE_HEADER = ["Sıra", "Tip", "Arayan", "Aranan", "Tarih-zaman", "Süre"] as const;
export const VODAFONE_LEGEND: readonly (readonly string[])[] = [
  ["01:VODAFONE ÇIKIŞLI ARAMA", "", "", "", "", ""],
  ["31:VODAFONE ÇIKIŞLI SMS", "", "", "", "", ""],
];

export type VodafoneRow = readonly [string, string, string, string, string, string];

export interface VodafoneFixtureOptions {
  rows: readonly VodafoneRow[];
  sheetName?: string;
  criteria?: string;
  period?: string;
  title?: string;
}

function sheetFor(options: VodafoneFixtureOptions): WorkSheet {
  const rows: string[][] = [
    [options.title ?? "VODAFONE ARAMA DÖKÜMÜ (SENTETİK)", "1", "", "", "", ""],
    [
      "Sorgu Kriteri:",
      options.criteria ?? "05550000000",
      options.period ?? "01/01/2026 - 31/01/2026",
      "",
      "",
      "",
    ],
    [...VODAFONE_HEADER],
    ...options.rows.map((row) => [...row]),
    ...VODAFONE_LEGEND.map((row) => [...row]),
  ];
  const sheet = utils.aoa_to_sheet(rows);
  sheet["!merges"] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 1 } },
    { s: { r: 1, c: 2 }, e: { r: 1, c: 5 } },
  ];
  return sheet;
}

export function buildVodafoneWorkbook(options: VodafoneFixtureOptions): WorkBook {
  const workbook = utils.book_new();
  utils.book_append_sheet(workbook, sheetFor(options), options.sheetName ?? "Sayfa 1");
  return workbook;
}

export function buildVodafoneXlsx(options: VodafoneFixtureOptions): Uint8Array {
  const output = write(buildVodafoneWorkbook(options), { type: "array", bookType: "xlsx" });
  return new Uint8Array(output as ArrayBuffer);
}
