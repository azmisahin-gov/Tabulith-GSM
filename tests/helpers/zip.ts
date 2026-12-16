import { inflateRawSync } from "node:zlib";

/**
 * Testlerde DOCX/XLSX (ZIP) içeriğini okumak için küçük bir ZIP okuyucu.
 * Yalnız merkezi dizini ve sıkıştırılmış (deflate) girdileri destekler.
 */
export interface ZipEntry {
  name: string;
  bytes: Uint8Array;
}

function findEndOfCentralDirectory(bytes: Uint8Array): number {
  for (let offset = bytes.length - 22; offset >= 0; offset -= 1) {
    if (
      bytes[offset] === 0x50 &&
      bytes[offset + 1] === 0x4b &&
      bytes[offset + 2] === 0x05 &&
      bytes[offset + 3] === 0x06
    ) {
      return offset;
    }
  }
  throw new Error("ZIP merkezi dizin sonu bulunamadı.");
}

function readUint32(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset]! | (bytes[offset + 1]! << 8) | (bytes[offset + 2]! << 16) | (bytes[offset + 3]! << 24)) >>>
    0
  );
}

function readUint16(bytes: Uint8Array, offset: number): number {
  return bytes[offset]! | (bytes[offset + 1]! << 8);
}

export function readZipEntries(bytes: Uint8Array): ZipEntry[] {
  const eocd = findEndOfCentralDirectory(bytes);
  const entryCount = readUint16(bytes, eocd + 10);
  let offset = readUint32(bytes, eocd + 16);
  const entries: ZipEntry[] = [];
  const decoder = new TextDecoder();

  for (let index = 0; index < entryCount; index += 1) {
    if (readUint32(bytes, offset) !== 0x02014b50) throw new Error("Merkezi dizin kaydı bozuk.");
    const method = readUint16(bytes, offset + 10);
    const compressedSize = readUint32(bytes, offset + 20);
    const nameLength = readUint16(bytes, offset + 28);
    const extraLength = readUint16(bytes, offset + 30);
    const commentLength = readUint16(bytes, offset + 32);
    const localOffset = readUint32(bytes, offset + 42);
    const name = decoder.decode(bytes.subarray(offset + 46, offset + 46 + nameLength));

    const localNameLength = readUint16(bytes, localOffset + 26);
    const localExtraLength = readUint16(bytes, localOffset + 28);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const raw = bytes.subarray(dataStart, dataStart + compressedSize);
    const content = method === 0 ? raw : new Uint8Array(inflateRawSync(raw));

    entries.push({ name, bytes: content });
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

export function readZipText(bytes: Uint8Array, name: string): string {
  const entry = readZipEntries(bytes).find((candidate) => candidate.name === name);
  if (!entry) throw new Error(`ZIP girdisi bulunamadı: ${name}`);
  return new TextDecoder().decode(entry.bytes);
}
