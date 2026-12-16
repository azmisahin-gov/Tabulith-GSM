#!/usr/bin/env node
/**
 * PWA simgelerini harici araç olmadan üretir.
 *
 * Simge: lacivert zemin üzerinde beyaz belge biçimi ve mavi vurgu çizgisi.
 * `maskable` sürümde güvenli alan için kenar boşluğu büyütülür.
 */
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const target = join(root, "public", "icons");
mkdirSync(target, { recursive: true });

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[index] = value >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBytes = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBytes, data])), 0);
  return Buffer.concat([length, typeBytes, data, crc]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (width * 4 + 1)] = 0;
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  return Buffer.concat([
    signature,
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function createCanvas(size) {
  const buffer = Buffer.alloc(size * size * 4);
  return {
    size,
    buffer,
    fillRect(x0, y0, width, height, [r, g, b, a = 255]) {
      for (let y = Math.max(0, y0); y < Math.min(size, y0 + height); y += 1) {
        for (let x = Math.max(0, x0); x < Math.min(size, x0 + width); x += 1) {
          const offset = (y * size + x) * 4;
          buffer[offset] = r;
          buffer[offset + 1] = g;
          buffer[offset + 2] = b;
          buffer[offset + 3] = a;
        }
      }
    },
  };
}

function drawIcon(size, { maskable }) {
  const canvas = createCanvas(size);
  const navy = [0x12, 0x22, 0x4a, 255];
  const white = [0xff, 0xff, 0xff, 255];
  const blue = [0x2e, 0x5a, 0xac, 255];

  canvas.fillRect(0, 0, size, size, navy);

  const inset = maskable ? Math.round(size * 0.2) : Math.round(size * 0.14);
  const docWidth = size - inset * 2;
  const docHeight = Math.round(docWidth * 1.16);
  const docX = inset;
  const docY = Math.round((size - docHeight) / 2);

  canvas.fillRect(docX, docY, docWidth, docHeight, white);
  canvas.fillRect(docX, docY, docWidth, Math.round(size * 0.035), blue);

  const lineHeight = Math.max(2, Math.round(size * 0.022));
  const lineGap = Math.round(size * 0.075);
  const lineX = docX + Math.round(docWidth * 0.16);
  const lineWidth = Math.round(docWidth * 0.68);
  let lineY = docY + Math.round(docHeight * 0.28);
  for (let index = 0; index < 3; index += 1) {
    const width = index === 2 ? Math.round(lineWidth * 0.55) : lineWidth;
    canvas.fillRect(lineX, lineY, width, lineHeight, [0x5a, 0x64, 0x73, 255]);
    lineY += lineGap;
  }

  const barHeight = Math.round(size * 0.05);
  canvas.fillRect(lineX, lineY + Math.round(size * 0.02), lineWidth, barHeight, blue);

  return encodePng(size, size, canvas.buffer);
}

const outputs = [
  ["icon-192.png", 192, false],
  ["icon-512.png", 512, false],
  ["icon-maskable-512.png", 512, true],
];

for (const [name, size, maskable] of outputs) {
  writeFileSync(join(target, name), drawIcon(size, { maskable }));
  console.log(`Üretildi: public/icons/${name}`);
}
