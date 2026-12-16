import { describe, expect, it } from "vitest";
import { createZip } from "../src/report/zip";
import { readZipEntries } from "./helpers/zip";

describe("ZIP paketleyici", () => {
  it("girdileri adlarıyla ve baytlarıyla birlikte taşır", () => {
    const first = new TextEncoder().encode("birinci dosya içeriği");
    const second = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]);
    const zip = createZip([
      { name: "Bilirkisi_Raporu.pdf", bytes: second },
      { name: "notlar.txt", bytes: first },
    ]);

    const entries = readZipEntries(zip);
    expect(entries.map((entry) => entry.name)).toEqual(["Bilirkisi_Raporu.pdf", "notlar.txt"]);
    expect([...entries[0]!.bytes]).toEqual([...second]);
    expect(new TextDecoder().decode(entries[1]!.bytes)).toBe("birinci dosya içeriği");
  });

  it("boş paket geçerli bir ZIP üretir", () => {
    const zip = createZip([]);
    expect(readZipEntries(zip)).toEqual([]);
  });
});
