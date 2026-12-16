import { buildTurkcellPdf, type TurkcellRow } from "./turkcellPdf";
import { buildVodafoneXlsx, type VodafoneRow } from "./vodafoneXlsx";

export interface DatasetFile {
  name: string;
  bytes: Uint8Array;
}

export interface Dataset {
  files: DatasetFile[];
}

/** Deterministik sözde rastgele sayı üreteci; testler tekrarlanabilir kalır. */
function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pad(value: number, length = 2): string {
  return String(value).padStart(length, "0");
}

function formatStamp(epochMs: number): string {
  const date = new Date(epochMs);
  return (
    `${pad(date.getUTCDate())}/${pad(date.getUTCMonth() + 1)}/${date.getUTCFullYear()} ` +
    `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}`
  );
}

function subscriber(index: number): string {
  return `0555${pad(index % 10_000_000, 7)}`;
}

const TURKCELL_CODES = ["14", "18", "90", "10", "50", "30", "99", "40", "26"] as const;
const VODAFONE_CODES = ["01", "01", "01", "31", "99"] as const;

/** Küçük sentetik veri kümesi: üç dosya, üç hat, sınır durumları. */
export async function buildSmallDataset(): Promise<Dataset> {
  const turkcellRows: TurkcellRow[] = [
    ["14", "05551110001", "05552220002", "", "17/09/2023 08:34:49", "37"],
    ["18", "05551110001", "05553330003", "", "17/09/2023 09:10:00", "12"],
    ["90", "05551110001", "05554440004", "", "17/09/2023 10:20:30", "0"],
    ["50", "05551110001", "05555550005", "", "17/09/2023 11:00:00", "0"],
    ["99", "05551110001", "05556660006", "", "17/09/2023 12:00:00", "5"],
    ["30", "05551110001", "05557770007", "", "17/09/2023 13:15:45", "88"],
    ["10", "05551110001", "05558880008", "", "18/09/2023 14:00:00", "61"],
    ["40", "05551110001", "05559990009", "", "18/09/2023 15:30:00", "0"],
    ["14", "05551110001", "905551112223344", "", "19/09/2023 09:10:00", "5"],
  ];

  const vodafoneARows: VodafoneRow[] = [
    ["1", "01", "05552220002", "05554440004", "05/01/2026 09:00:00", "37"],
    ["2", "01", "05552220002", "05554440004", "05/01/2026 09:00:00", "37"],
    ["3", "31", "05552220002", "05555550005", "05/01/2026 10:30:00", "0"],
    ["4", "99", "05552220002", "05556660006", "05/01/2026 11:00:00", "0"],
    ["5", "01", "05552220002", "", "06/01/2026 12:00:00", "5"],
    ["6", "01", "05552220002", "05557770007", "06/01/2026 13:00:00", "120"],
    ["7", "31", "05552220002", "05558880008", "25/01/2026 14:00:00", "0"],
  ];

  const vodafoneBRows: VodafoneRow[] = [
    ["1", "01", "05553330003", "05559990009", "10/02/2026 08:00:00", "15"],
    ["2", "31", "05553330003", "05551110001", "10/02/2026 08:30:00", "0"],
    ["3", "01", "05553330003", "05552220002", "10/02/2026 09:00:00", "60"],
    ["4", "99", "05553330003", "05553330003", "10/02/2026 09:30:00", "0"],
  ];

  return {
    files: [
      {
        name: "turkcell-sentetik.pdf",
        bytes: await buildTurkcellPdf({ rows: turkcellRows, reportedCount: turkcellRows.length }),
      },
      {
        name: "vodafone-a-sentetik.xlsx",
        bytes: buildVodafoneXlsx({ rows: vodafoneARows, criteria: "05552220002" }),
      },
      {
        name: "vodafone-b-sentetik.xlsx",
        bytes: buildVodafoneXlsx({ rows: vodafoneBRows, criteria: "05553330003" }),
      },
    ],
  };
}

/** Aynı hattın iki ayrı dosyada bulunduğu veri kümesi (dosyalar arası eşleşme). */
export async function buildCrossFileDataset(): Promise<Dataset> {
  const first: VodafoneRow[] = [
    ["1", "01", "05554440004", "05551110001", "05/01/2026 09:00:00", "37"],
    ["2", "31", "05554440004", "05552220002", "05/01/2026 10:00:00", "0"],
  ];
  const second: VodafoneRow[] = [
    ["1", "01", "05554440004", "05551110001", "05/01/2026 09:00:00", "37"],
    ["2", "01", "05554440004", "05553330003", "06/01/2026 11:00:00", "42"],
  ];
  return {
    files: [
      { name: "vodafone-ocak.xlsx", bytes: buildVodafoneXlsx({ rows: first }) },
      { name: "vodafone-subat.xlsx", bytes: buildVodafoneXlsx({ rows: second }) },
    ],
  };
}

export interface LargeDatasetSizes {
  turkcell: number;
  vodafoneA: number;
  vodafoneB: number;
}

export const LARGE_DATASET_SIZES: LargeDatasetSizes = {
  turkcell: 1900,
  vodafoneA: 5000,
  vodafoneB: 300,
};

/** Gerçek kullanım senaryosuna yakın hacim: 1.900 + 5.000 + 300 kayıt. */
export async function buildLargeDataset(): Promise<Dataset> {
  const random = mulberry32(20261216);

  const turkcellRows: TurkcellRow[] = [];
  const start = Date.UTC(2023, 8, 17, 8, 0, 0);
  for (let index = 0; index < LARGE_DATASET_SIZES.turkcell; index += 1) {
    const code = TURKCELL_CODES[index % TURKCELL_CODES.length] ?? "14";
    const stamp = start + index * 37_000 + Math.floor(random() * 20_000);
    turkcellRows.push([
      code,
      "05551110001",
      subscriber(index + 20_000),
      "",
      formatStamp(stamp),
      String(Math.floor(random() * 600)),
    ]);
  }

  const vodafoneARows: VodafoneRow[] = [];
  const startA = Date.UTC(2026, 0, 5, 7, 0, 0);
  for (let index = 0; index < LARGE_DATASET_SIZES.vodafoneA; index += 1) {
    const code = VODAFONE_CODES[index % VODAFONE_CODES.length] ?? "01";
    const stamp = startA + index * 900_000 + Math.floor(random() * 60_000);
    vodafoneARows.push([
      String(index + 1),
      code,
      "05552220002",
      subscriber(index + 30_000),
      formatStamp(stamp),
      String(Math.floor(random() * 900)),
    ]);
  }

  const vodafoneBRows: VodafoneRow[] = [];
  const startB = Date.UTC(2026, 1, 1, 8, 0, 0);
  for (let index = 0; index < LARGE_DATASET_SIZES.vodafoneB; index += 1) {
    const code = VODAFONE_CODES[index % VODAFONE_CODES.length] ?? "01";
    const stamp = startB + index * 3_600_000 + Math.floor(random() * 30_000);
    vodafoneBRows.push([
      String(index + 1),
      code,
      "05553330003",
      subscriber(index + 40_000),
      formatStamp(stamp),
      String(Math.floor(random() * 300)),
    ]);
  }

  return {
    files: [
      {
        name: "turkcell-1900-sentetik.pdf",
        bytes: await buildTurkcellPdf({ rows: turkcellRows, reportedCount: turkcellRows.length }),
      },
      {
        name: "vodafone-5000-sentetik.xlsx",
        bytes: buildVodafoneXlsx({ rows: vodafoneARows, criteria: "05552220002" }),
      },
      {
        name: "vodafone-300-sentetik.xlsx",
        bytes: buildVodafoneXlsx({ rows: vodafoneBRows, criteria: "05553330003" }),
      },
    ],
  };
}
