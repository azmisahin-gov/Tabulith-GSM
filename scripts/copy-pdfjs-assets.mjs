import { cpSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * PDF.js standart yazı tipi verilerini aynı origin altına kopyalar.
 * PDF ayrıştırma tarayıcıda çalıştığı için bu dosyalar uygulama paketine girer;
 * çalışma anında harici bir sunucudan istenmez.
 */
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const source = join(root, "node_modules", "pdfjs-dist", "standard_fonts");
const target = join(root, "public", "pdfjs", "standard_fonts");

if (!existsSync(source)) {
  console.error("PDF.js standart yazı tipleri bulunamadı. Önce npm install çalıştırın.");
  process.exit(1);
}

mkdirSync(target, { recursive: true });
cpSync(source, target, { recursive: true });
console.log("PDF.js standart yazı tipleri kopyalandı.");
