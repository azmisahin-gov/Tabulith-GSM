import { readZipText } from "./zip";

/** DOCX gövdesini düz metne çevirir (test doğrulaması için). */
export function docxText(bytes: Uint8Array): string {
  const xml = readZipText(bytes, "word/document.xml");
  return xml
    .replace(/<w:tab\/>/g, "\t")
    .replace(/<w:br\/>/g, "\n")
    .replace(/<\/w:p>/g, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

export function docxHeaderText(bytes: Uint8Array): string {
  return readZipText(bytes, "word/header1.xml").replace(/<[^>]+>/g, "");
}

export function docxFooterText(bytes: Uint8Array): string {
  return readZipText(bytes, "word/footer1.xml").replace(/<[^>]+>/g, "");
}
