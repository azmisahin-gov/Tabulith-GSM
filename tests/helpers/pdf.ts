import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import type { PdfFonts } from "../../src/report/pdf";

const FONT_DIR = new URL("../../src/assets/fonts/", import.meta.url);

export function loadFonts(): PdfFonts {
  return {
    regular: new Uint8Array(readFileSync(fileURLToPath(new URL("DejaVuSans.ttf", FONT_DIR)))),
    bold: new Uint8Array(readFileSync(fileURLToPath(new URL("DejaVuSans-Bold.ttf", FONT_DIR)))),
  };
}

export interface ExtractedPdf {
  pageCount: number;
  pageSizes: { width: number; height: number }[];
  text: string;
  /** Sayfa bazında metin (1 tabanlı dizin). */
  pages: string[];
}

/** Üretilen PDF'in metin katmanını ve sayfa sayısını okur. */
export async function extractPdf(bytes: Uint8Array): Promise<ExtractedPdf> {
  const loadingTask = getDocument({
    data: bytes.slice(),
    useSystemFonts: false,
    disableFontFace: true,
    useWorkerFetch: false,
    standardFontDataUrl: fileURLToPath(new URL("../../node_modules/pdfjs-dist/standard_fonts/", import.meta.url)),
  });
  const document = await loadingTask.promise;

  const parts: string[] = [];
  const pageSizes: { width: number; height: number }[] = [];
  for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
    const page = await document.getPage(pageNumber);
    const viewport = page.getViewport({ scale: 1 });
    pageSizes.push({ width: viewport.width, height: viewport.height });
    const content = await page.getTextContent();
    const items = content.items as { str?: string }[];
    parts.push(items.map((item) => item.str ?? "").join(" "));
  }
  const pageCount = document.numPages;
  await loadingTask.destroy();
  return { pageCount, pageSizes, text: parts.join("\n"), pages: parts };
}
