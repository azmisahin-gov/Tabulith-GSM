#!/usr/bin/env node
/**
 * Tabulith SDK paketlerini GitHub Release üzerinden indirir ve SHA-256 ile doğrular.
 *
 * Kullanım:
 *   node scripts/fetch-sdk.mjs           # eksik/bozuk paketleri indir, doğrula
 *   node scripts/fetch-sdk.mjs --check   # indirme yapmadan yalnız doğrula
 *
 * Paketler `vendor/` altında tutulur ve `file:` bağımlılığı olarak uygulama
 * derlemesine dahil edilir. Uygulama çalışma anında GitHub'a istek atmaz.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const vendorDir = join(root, "vendor");
const lock = JSON.parse(readFileSync(join(root, "sdk.lock.json"), "utf8"));
const checkOnly = process.argv.includes("--check");
const downloadBase = `https://github.com/${lock.repository}/releases/download/${lock.release}`;

function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

async function download(url) {
  const response = await fetch(url, { redirect: "follow" });
  if (!response.ok) {
    throw new Error(`${url} indirilemedi (HTTP ${response.status})`);
  }
  return new Uint8Array(await response.arrayBuffer());
}

async function verifyAgainstChecksumFile() {
  const url = `${downloadBase}/${lock.checksumFile}`;
  let text;
  try {
    text = new TextDecoder().decode(await download(url));
  } catch (error) {
    console.warn(`Uyarı: ${lock.checksumFile} indirilemedi (${error.message}). Kilit dosyası kullanılıyor.`);
    return;
  }
  const published = new Map();
  for (const line of text.split(/\r?\n/)) {
    const match = /^([0-9a-f]{64})\s+\*?(.+)$/.exec(line.trim());
    if (match) published.set(match[2], match[1]);
  }
  for (const pkg of lock.packages) {
    const expected = published.get(pkg.file);
    if (expected !== pkg.sha256) {
      throw new Error(
        `Kilit dosyası ile yayımlanan ${lock.checksumFile} uyuşmuyor: ${pkg.file}`,
      );
    }
  }
  console.log(`Sürüm ${lock.release}: ${lock.packages.length} paket ${lock.checksumFile} ile eşleşiyor.`);
}

async function main() {
  mkdirSync(vendorDir, { recursive: true });
  if (!checkOnly) await verifyAgainstChecksumFile();

  const missing = [];
  for (const pkg of lock.packages) {
    const target = join(vendorDir, pkg.file);
    if (existsSync(target)) {
      const actual = sha256(readFileSync(target));
      if (actual === pkg.sha256) {
        console.log(`Doğrulandı: ${pkg.file} (${pkg.name}@${pkg.version})`);
        continue;
      }
      if (checkOnly) {
        throw new Error(`Özet uyuşmuyor: ${pkg.file}`);
      }
      console.warn(`Özet uyuşmadı, yeniden indirilecek: ${pkg.file}`);
    } else if (checkOnly) {
      missing.push(pkg.file);
      continue;
    }

    if (checkOnly) continue;
    const bytes = await download(`${downloadBase}/${pkg.file}`);
    const actual = sha256(bytes);
    if (actual !== pkg.sha256) {
      throw new Error(`İndirilen paket doğrulanamadı: ${pkg.file} (${actual})`);
    }
    writeFileSync(target, bytes);
    console.log(`İndirildi ve doğrulandı: ${pkg.file} (${statSync(target).size} bayt)`);
  }

  if (missing.length > 0) {
    throw new Error(`Eksik paketler: ${missing.join(", ")}`);
  }
  console.log("SDK paketleri hazır ve doğrulandı.");
}

main().catch((error) => {
  console.error(`Hata: ${error.message}`);
  process.exit(1);
});
