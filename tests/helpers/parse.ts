import { fileURLToPath } from "node:url";
import { createInvestigation } from "../../src/domain/investigation";
import { buildLineSummaries } from "../../src/domain/lines";
import type { GsmRecord, Investigation, ParsedFile } from "../../src/domain/types";
import { SDK_PACKAGES, SDK_RELEASE } from "../../src/app/sdk";
import { parseGsmFile } from "../../src/features/parse/parseFile";
import type { Dataset } from "../fixtures/dataset";

export const STANDARD_FONT_DATA_URL = fileURLToPath(
  new URL("../../node_modules/pdfjs-dist/standard_fonts/", import.meta.url),
);

export const APP_VERSION = "1.0.0-test";

export interface ParsedDataset {
  investigation: Investigation;
  files: ParsedFile[];
  records: GsmRecord[];
}

/** Sentetik veri kümesini gerçek SDK ayrıştırıcısıyla işler. */
export async function parseDataset(
  dataset: Dataset,
  options: { confirmations?: Record<string, boolean> } = {},
): Promise<ParsedDataset> {
  const files: ParsedFile[] = [];
  const records: GsmRecord[] = [];

  for (let index = 0; index < dataset.files.length; index += 1) {
    const entry = dataset.files[index]!;
    const result = await parseGsmFile({
      fileId: `F${index + 1}`,
      fileName: entry.name,
      bytes: entry.bytes,
      appVersion: APP_VERSION,
      standardFontDataUrl: STANDARD_FONT_DATA_URL,
    });
    files.push(result.file);
    records.push(...result.records);
  }

  const investigation = createInvestigation({
    files,
    records,
    createdAt: "2026-12-16T12:00:00.000Z",
    appVersion: APP_VERSION,
    sdkRelease: SDK_RELEASE,
    sdkPackages: SDK_PACKAGES,
  });

  const confirmations =
    options.confirmations ??
    Object.fromEntries(files.map((file) => [file.detection.key ?? "", true]));
  investigation.lines = buildLineSummaries(files, investigation.records, confirmations);
  return { investigation, files, records: investigation.records };
}
