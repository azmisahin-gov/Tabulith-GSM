import { turkcellTrPdfProfile } from "@tabulith/profile-turkcell-tr";
import { vodafoneTrXlsxProfile } from "@tabulith/profile-vodafone-tr";
import type { OperatorProfile } from "@tabulith/parser-core";
import {
  DIRECTION_LABELS,
  OPERATOR_LABELS,
  RECORD_TYPE_LABELS,
  formatBytes,
  formatLocalDateTime,
  formatNumber,
  warningMessage,
} from "../domain/labels";
import { displayNumber } from "../domain/keys";
import { durationStats } from "../domain/stats";
import { evaluateFinality, type Finality } from "../domain/official";
import type {
  ExpertReview,
  Investigation,
  LineSummary,
  OfficialInfo,
  OperatorLetter,
  ScopeAssessment,
} from "../domain/types";
import {
  valueOrMissing,
  type Block,
  type ReportModel,
  type ReportSection,
  type ReportTable,
  type TableColumn,
  type TocEntry,
} from "./types";

export const REPORT_TITLE = "BİLİRKİŞİ RAPORU";
export const REPORT_SUBTITLE = "GSM HABERLEŞME KAYITLARININ TEKNİK İNCELENMESİ";
export const REPORT_FULL_TITLE = `${REPORT_TITLE} — ${REPORT_SUBTITLE}`;

/** Bilirkişilik Yönetmeliği m. 51 ve 55/1 kapsamında kapsam uyarısı. */
export const SCOPE_WARNING =
  "Görevlendirme metninde incelemenin kapsamı ve cevaplanması gereken özel teknik sorular " +
  "ayrıntılı olarak belirtilmemiştir. Bilirkişilik Yönetmeliği'nin 51. maddesi ile Adalet Bakanlığının " +
  "Bilirkişilerin Uyacağı Rehber İlkeler ve Bilirkişi Raporlarında Bulunması Gereken Standartlar " +
  "çerçevesinde, görev sınırları hakkında tereddüt bulunması hâlinde görevlendiren merciden yazılı " +
  "açıklama istenmesi değerlendirilmelidir.";

export const LEGAL_BASIS_NOTE =
  "Bu rapor; 6754 sayılı Bilirkişilik Kanunu'nun 3. maddesindeki temel ilkeler, Bilirkişilik " +
  "Yönetmeliği'nin 51. maddesinde düzenlenen görevlendirmenin kapsamı ve sınırları ile 55. maddesinin " +
  "birinci fıkrasında düzenlenen bilirkişi raporunun içeriğine ilişkin hükümler ve Adalet Bakanlığınca " +
  "yayımlanan Bilirkişilerin Uyacağı Rehber İlkeler ve Bilirkişi Raporlarında Bulunması Gereken " +
  "Standartlar gözetilerek hazırlanmıştır.";

export const NO_INTERPRETATION_NOTE =
  "Bu raporda kişiler arasındaki ilişki, suç, suçluluk, kimlik veya konum değerlendirmesi " +
  "yapılmamıştır. Yalnızca belgelerde yer alan kayıtların teknik envanteri ve dökümü sunulmuştur.";

/** Kayıtların neyi gösterip neyi göstermediğine ilişkin sınır açıklaması. */
export const EVIDENCE_LIMITS = [
  "Sesli arama kaydı, bir arama kaydının oluştuğunu gösterir; görüşmenin kurulduğunu, tarafların konuştuğunu veya görüşmenin içeriğini göstermez.",
  "SMS kaydı, mesaj kaydının oluştuğunu gösterir; mesajın teslim edildiğini veya okunduğunu göstermez.",
  "Arayan ve aranan numaralar, belgede yazdığı biçimiyle gösterilmiştir. Bu rapor, numaraların hangi kişiye ait olduğunu ayrıca araştırmamıştır.",
  "Bir kayıt, cihazın kim tarafından kullanıldığını tek başına göstermez.",
  "Belgede konum, baz istasyonu veya veri oturumu bilgisi bulunmuyorsa rapora eklenmemiştir.",
  "Karşılığı belirlenemeyen TİP kodlarının türü ve yönü tahmin edilmemiş; bu kayıtlar belirlenemedi olarak bırakılmıştır.",
];

export interface ReportOptions {
  info: OfficialInfo;
  /** Dosya bazında operatör üst yazıları. */
  operatorLetters?: readonly OperatorLetter[];
  scope: ScopeAssessment;
  scopeJustification: string | null;
  linesConfirmed: boolean;
  review: ExpertReview;
  generatedAt: Date;
  /** Ayrıştırılamayan dosya sayısı; nihailik değerlendirmesine katılır. */
  failedFileCount?: number;
}

export interface AccountingHealthInput {
  accountingOk: boolean;
  sourceLocationMissing: number;
  issues: { fileName: string; message: string }[];
}

export function accountingHealthOf(investigation: Investigation): AccountingHealthInput {
  return {
    accountingOk: investigation.files.every((file) => file.accountingOk),
    sourceLocationMissing: investigation.files.reduce(
      (sum, file) => sum + file.sourceLocationMissingCount,
      0,
    ),
    issues: investigation.files.flatMap((file) =>
      file.accountingIssues.map((message) => ({ fileName: file.fileName, message })),
    ),
  };
}

interface BuildContext {
  investigation: Investigation;
  options: ReportOptions;
  finality: Finality;
  tableNo: number;
  chartNo: number;
}

function pct(value: number, total: number): string {
  if (total <= 0) return "—";
  return `%${((value / total) * 100).toFixed(1).replace(".", ",")}`;
}

function period(first: string | null, last: string | null): string {
  const start = formatLocalDateTime(first);
  const end = formatLocalDateTime(last);
  if (start === null && end === null) return "Tarih okunamadı";
  if (start !== null && end !== null) return start === end ? start : `${start} — ${end}`;
  return start ?? end ?? "Tarih okunamadı";
}

function localIsoOf(date: Date): string {
  const pad = (value: number): string => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function table(
  context: BuildContext,
  caption: string,
  columns: TableColumn[],
  rows: string[][],
  options: Partial<ReportTable> = {},
): ReportTable {
  context.tableNo += 1;
  return {
    caption: `Tablo ${context.tableNo} — ${caption}`,
    columns,
    rows,
    repeatHeader: true,
    ...options,
  };
}

function twoColumn(context: BuildContext, caption: string, rows: [string, string][]): ReportTable {
  return table(
    context,
    caption,
    [
      { header: "Gösterge", width: 58 },
      { header: "Değer", width: 42, align: "right" },
    ],
    rows,
  );
}

function operatorLabel(operators: readonly string[]): string {
  return operators
    .map((operator) => OPERATOR_LABELS[operator as keyof typeof OPERATOR_LABELS] ?? operator)
    .join(", ");
}

function buildCover(context: BuildContext): ReportModel["cover"] {
  const { options } = context;
  const { info } = options;
  const fields = [
    { label: "Görevlendiren merci", value: info.issuingAuthority },
    { label: "Dosya numarası", value: info.caseNumber },
    { label: "Taraf bilgileri", value: info.parties },
    { label: "Görevlendirme tarihi", value: info.assignmentDate },
    { label: "Görevlendirme süresi", value: info.assignmentDeadline },
    { label: "İnceleme konusu", value: info.mandateText },
    { label: "Bilirkişi", value: info.expertName },
    { label: "Unvan / uzmanlık alanı", value: info.expertTitle },
    { label: "Sicil numarası", value: info.expertRegistryNumber },
    { label: "Rapor tarihi", value: info.reportDate },
  ].map((field) => ({
    label: field.label,
    value: valueOrMissing(field.value),
    missing: field.value === null || field.value.trim() === "",
  }));

  const notices: string[] = [];
  if (!context.finality.canBeFinal) {
    notices.push("Rapor henüz nihai değil; eksik bilgiler tamamlanmalıdır.");
  }
  return { fields, notices };
}

function sectionMandate(context: BuildContext): ReportSection {
  const { options } = context;
  const { info } = options;
  const blocks: Block[] = [
    {
      kind: "paragraph",
      text:
        "Görevlendirme yazısında belirtilen inceleme konusu aşağıda gösterilmiştir. Metin, " +
        "bilirkişi tarafından dosyaya uygun biçimde girilmiş hâliyle aktarılmıştır.",
    },
    {
      kind: "note",
      title: "Görevlendirme metni",
      text: valueOrMissing(info.mandateText),
      tone: info.mandateText === null ? "warning" : "info",
    },
    {
      kind: "paragraph",
      text:
        "Görevlendirme yazısında belirtilen inceleme konusu kapsamında, mevcut belgeler üzerinden GSM " +
        "kayıtlarının teknik envanteri ve dökümü hazırlanmıştır. İnceleme; belgelerde yer alan kayıtların " +
        "sayılması, sınıflandırılması, tarih aralığının belirlenmesi ve kaynak konumlarının gösterilmesiyle " +
        "sınırlandırılmıştır. Görevlendirme metni dışında bir teknik soru oluşturulmamış ve bu kapsam " +
        "dışında değerlendirme yapılmamıştır.",
    },
    {
      kind: "list",
      ordered: true,
      items: [
        "Görevlendirme metninde yer almayan bir soru oluşturulmamış, inceleme konusu genişletilmemiştir.",
        "İnceleme yalnızca dosyalarda yer alan kayıtlarla sınırlı tutulmuştur.",
        "Kayıt türü ve yönü, operatörün dökümde kullandığı TİP kodlarına göre belirlenmiştir.",
        "Kişiler arasındaki ilişki, suç, kimlik veya konum değerlendirmesi yapılmamıştır.",
      ],
    },
  ];

  if (options.scope === "yeterli") {
    blocks.push({
      kind: "note",
      title: "Görev kapsamı değerlendirmesi",
      text:
        `Bilirkişi, görevlendirme metnindeki inceleme konusunu mevcut belgelerle yapılabilecek teknik inceleme için yeterli bulmuştur. Gerekçe: ${valueOrMissing(options.scopeJustification)}`,
      tone: "info",
    });
  } else {
    blocks.push({ kind: "note", title: "Görev kapsamı hakkında uyarı", text: SCOPE_WARNING, tone: "warning" });
  }

  blocks.push({ kind: "paragraph", text: LEGAL_BASIS_NOTE });

  return { id: "gorevlendirme", title: "1. Görevlendirme ve incelemenin konusu", blocks };
}

function sectionPlainSummary(context: BuildContext): ReportSection {
  const { investigation } = context;
  const { totals } = investigation;
  const lineRows = investigation.lines.map((line) => [
    displayNumber(line.display, line.e164),
    operatorLabel(line.operatorIds),
    formatNumber(line.recordCount),
    period(line.firstRecordAt, line.lastRecordAt),
    formatNumber(line.typeCounts["sesli"] ?? 0),
    formatNumber(line.smsCount),
    formatNumber(line.mmsCount),
    formatNumber(line.otherCount),
    formatNumber(line.unknownTypeCount),
  ]);

  const issues: string[] = [];
  if (totals.unknownTypeCount > 0) {
    issues.push(`${formatNumber(totals.unknownTypeCount)} kaydın TİP kodu, operatörün dökümünde tanımlı kodlar arasında yer almamaktadır; bu kayıtların türü belirlenememiştir.`);
  }
  if (totals.unknownDirectionCount > 0) {
    issues.push(`${formatNumber(totals.unknownDirectionCount)} kaydın yönü, kullanılan kod karşılıklarına göre belirlenememiştir.`);
  }
  if (totals.reviewCount > 0) {
    issues.push(`${formatNumber(totals.reviewCount)} kayıt, eksik veya okunamayan alanlar nedeniyle ayrıca incelenmesi gereken kayıtlar arasındadır.`);
  }
  if (totals.duplicateGroupCount > 0) {
    issues.push(`${formatNumber(totals.duplicateGroupCount)} kayıt grubunda aynı bilgileri taşıyan satırlar bulunmuştur; bu kayıtlar silinmemiş, ayrı satır olarak bırakılmıştır.`);
  }
  if (totals.crossFileMatchCount > 0) {
    issues.push(`${formatNumber(totals.crossFileMatchCount)} kayıt grubu birden fazla dosyada aynı bilgilerle yer almaktadır.`);
  }
  if (issues.length === 0) {
    issues.push("Kayıtların okunmasında belirgin bir eksiklik veya belirsizlik görülmemiştir.");
  }

  return {
    id: "inceleme-ozeti",
    title: "2. İncelemenin özeti",
    blocks: [
      {
        kind: "paragraph",
        text:
          `Bu raporda, ${formatNumber(totals.fileCount)} kaynak dosyada yer alan ` +
          `${formatNumber(totals.recordCount)} GSM kaydı teknik yönden incelenmiştir. İnceleme; kayıtların ` +
          "sayılması, sınıflandırılması, tarih aralığının belirlenmesi ve belgedeki yerlerinin gösterilmesiyle " +
          "sınırlıdır. Kayıtların tamamı, raporla birlikte sunulan ayrıntılı döküm dosyasında yer alır.",
      },
      {
        kind: "table",
        table: table(
          context,
          "Hat bazında genel görünüm",
          [
            { header: "Hat", width: 22 },
            { header: "Operatör", width: 10 },
            { header: "Kayıt", width: 8, align: "right" },
            { header: "Dönem", width: 28 },
            { header: "Sesli", width: 7, align: "right" },
            { header: "SMS", width: 7, align: "right" },
            { header: "MMS", width: 7, align: "right" },
            { header: "Diğer", width: 6, align: "right" },
            { header: "Belirsiz", width: 5, align: "right" },
          ],
          lineRows,
          { fontSize: 7.8 },
        ),
      },
      {
        kind: "paragraph",
        text: "Tablodaki tür sütunlarının toplamı, hat bazındaki kayıt sayısına eşittir.",
      },
      { kind: "paragraph", text: "İncelemede öne çıkan hususlar:", strong: true },
      { kind: "list", items: issues },
      {
        kind: "note",
        title: "Sınırlama",
        text:
          "Bu özet yalnızca teknik sayımları içerir; kişiler, ilişkiler veya olaylar hakkında değerlendirme " +
          "içermez.",
        tone: "info",
      },
    ],
  };
}

function sectionDocuments(context: BuildContext): ReportSection {
  const { investigation, options } = context;
  const rows = investigation.files.map((file) => [
    file.fileName,
    file.operatorLabel,
    file.format.toUpperCase(),
    formatBytes(file.sizeBytes),
    file.format === "pdf"
      ? file.pageCount === null
        ? "Sayfa bilgisi yok"
        : `${formatNumber(file.pageCount)} sayfa`
      : file.sheetCount === null
        ? "Sayfa bilgisi yok"
        : `${formatNumber(file.sheetCount)} çalışma sayfası`,
    displayNumber(file.detection.value, file.detection.e164),
    formatNumber(file.recordCount),
  ]);

  const blocks: Block[] = [
    {
      kind: "paragraph",
      text:
        "İncelemeye konu belgeler aşağıda ayrı ayrı gösterilmiştir. Her belgedeki kayıtlar kendi " +
        "dosyasına bağlı olarak değerlendirilmiş, dosyalar birbirine karıştırılmamıştır.",
    },
    {
      kind: "table",
      table: table(
        context,
        "İncelenen belgeler",
        [
          { header: "Dosya", width: 28 },
          { header: "Operatör", width: 11 },
          { header: "Biçim", width: 7, align: "center" },
          { header: "Boyut", width: 9, align: "right" },
          { header: "Kapsam", width: 12 },
          { header: "Hat", width: 18 },
          { header: "Kayıt", width: 9, align: "right" },
        ],
        rows,
        { fontSize: 7.8 },
      ),
    },
  ];

  const letters = (options.operatorLetters ?? []).filter(
    (letter) => letter.text !== null && letter.text.trim() !== "",
  );
  if (letters.length > 0) {
    blocks.push({
      kind: "table",
      table: table(
        context,
        "Operatör üst yazıları",
        [
          { header: "Dosya", width: 26 },
          { header: "Yazı no.", width: 14 },
          { header: "Tarih", width: 16 },
          { header: "Abonelik bildirimi", width: 44 },
        ],
        letters.map((letter) => {
          const file = investigation.files.find((entry) => entry.fileId === letter.fileId);
          return [
            file?.fileName ?? letter.fileId,
            valueOrMissing(letter.number, "—"),
            valueOrMissing(letter.date, "—"),
            letter.text ?? "—",
          ];
        }),
        { fontSize: 7.8 },
      ),
    });
  }

  blocks.push(
    {
      kind: "table",
      table: table(
        context,
        "Dosyaların teknik kimliği (SHA-256)",
        [
          { header: "Dosya", width: 38 },
          { header: "SHA-256", width: 62 },
        ],
        investigation.files.map((file) => [file.fileName, file.sha256]),
        { fontSize: 7.4 },
      ),
    },
    {
      kind: "paragraph",
      text:
        "Tablodaki değer, incelenen dosyanın içeriğine özgü teknik bir parmak izidir. Dosyanın içeriği " +
        "sonradan değişirse bu değer de değişir. Raporu denetleyen kişi, elindeki dosyanın incelenen dosya " +
        "olup olmadığını bu değerle karşılaştırabilir. Değerin aynı olması, belgenin gerçekliğini veya " +
        "içeriğinin doğruluğunu tek başına göstermez.",
    },
  );

  return { id: "belgeler", title: "3. İncelenen belgeler", blocks };
}

function profileFor(fileProfileId: string): OperatorProfile | null {
  if (fileProfileId === turkcellTrPdfProfile.id) return turkcellTrPdfProfile;
  if (fileProfileId === vodafoneTrXlsxProfile.id) return vodafoneTrXlsxProfile;
  return null;
}

const RECORD_TYPE_TR: Record<string, string> = {
  voice: "Sesli arama",
  sms: "SMS",
  mms: "MMS",
  data: "Veri",
  other: "Diğer",
  unknown: "Bilinmiyor",
};

const DIRECTION_TR: Record<string, string> = {
  incoming: "Gelen",
  outgoing: "Giden",
  redirected: "Yönlendirilen",
  unknown: "Belirlenemez",
  not_applicable: "Uygulanamaz",
};

function codeTableRows(investigation: Investigation): string[][] {
  const profiles = new Map<string, OperatorProfile>();
  for (const file of investigation.files) {
    const profile = profileFor(file.profileId);
    if (profile !== null) profiles.set(profile.id, profile);
  }
  const seenCodes = new Map<string, Set<string>>();
  for (const record of investigation.records) {
    if (record.rawTypeCode === null || record.rawTypeCode === "") continue;
    const file = investigation.files.find((entry) => entry.fileId === record.fileId);
    const profile = file === undefined ? null : profileFor(file.profileId);
    if (profile === null) continue;
    const codes = seenCodes.get(profile.id) ?? new Set<string>();
    codes.add(record.rawTypeCode);
    seenCodes.set(profile.id, codes);
  }

  const rows: string[][] = [];
  for (const profile of profiles.values()) {
    const codes = seenCodes.get(profile.id) ?? new Set<string>();
    for (const entry of profile.dictionary.entries) {
      if (!codes.has(entry.rawCode)) continue;
      rows.push([
        profile.organizationLabel.split(" ")[0] ?? profile.id,
        entry.rawCode,
        entry.description,
        RECORD_TYPE_TR[entry.recordType ?? "unknown"] ?? "Bilinmiyor",
        entry.direction === undefined ? "Belirlenemez" : (DIRECTION_TR[entry.direction] ?? "Belirlenemez"),
      ]);
    }
  }
  rows.sort((left, right) => {
    if (left[0] !== right[0]) return left[0]!.localeCompare(right[0]!, "tr");
    return Number(left[1]) - Number(right[1]);
  });
  return rows;
}

function sectionMethod(context: BuildContext): ReportSection {
  const { investigation } = context;
  const ocrFiles = investigation.files.filter((file) => file.units.some((unit) => unit.ocrUsed));
  const hasPdf = investigation.files.some((file) => file.format === "pdf");
  const hasXlsx = investigation.files.some((file) => file.format === "xlsx");
  const timezoneNotes = [...new Set(investigation.files.map((file) => file.timezoneNote))];
  const softwareRows: [string, string][] = [
    ["Yardımcı yazılım", `Tabulith SDK ${investigation.sdkRelease}`],
    ["Uygulama sürümü", investigation.appVersion],
    ...investigation.profiles.map(
      (profile) => [`${profile.profileId} profil sürümü`, profile.profileVersion] as [string, string],
    ),
    ...investigation.profiles.map(
      (profile) =>
        [`${profile.dictionaryId} sözlük sürümü`, profile.dictionaryVersion] as [string, string],
    ),
  ];

  return {
    id: "yontem",
    title: "4. İnceleme yöntemi ve teknik dayanaklar",
    blocks: [
      {
        kind: "paragraph",
        text:
          "Belgeler, bilirkişinin kendi çalışma ortamında, kullanıcı tarafından sağlanan dosyalar " +
          "üzerinden incelenmiştir. Belge içerikleri ve kayıtlar uygulama tarafından üçüncü bir " +
          "ortama aktarılmamıştır.",
      },
      {
        kind: "list",
        ordered: true,
        items: [
          "Her belgedeki tablo satırları, sütun başlıklarına göre ayrıştırılmış ve her satır ayrı kayıt olarak düzenlenmiştir.",
          "Her kaydın belgedeki yeri (dosya adı, PDF sayfası ve satır sırası veya elektronik tablodaki çalışma sayfası ve satır numarası) kayıtla birlikte tutulmuştur.",
          ...(hasXlsx
            ? [
                "Elektronik tablo dosyalarında hücrelerde yazılı değerler esas alınmıştır.",
              ]
            : []),
          ...(ocrFiles.length > 0
            ? [
                `Metin katmanı yetersiz olan ${ocrFiles.length} belgede karakter tanıma (OCR) kullanılmış; bu belgelerden çıkan kayıtlar ayrıca incelenmiştir.`,
              ]
            : []),
          "Kayıt türü ve yönü, operatörün dökümde kullandığı TİP kodlarına göre, aşağıdaki tabloda gösterilen karşılıklarla belirlenmiştir. Tabloda karşılığı bulunmayan kodlar tahmin edilmemiş, 'belirlenemedi' olarak bırakılmıştır.",
          ...(hasPdf
            ? [
                "PDF dökümlerinde satırlar, sütun başlıkları ve sütun konumları esas alınarak ayrıştırılmış; her satır ayrı kayıt olarak düzenlenmiştir.",
              ]
            : []),
          "Tarih ve saat, belgede yazıldığı biçimiyle alınmıştır. " + timezoneNotes.join(" "),
          "Süreler, belgede yazılı değere göre saniye olarak alınmıştır.",
          "Telefon numaraları belgede yazdığı biçimiyle gösterilmiştir; numaraların başına ülke kodu eklenmemiş, başındaki sıfırlar kaldırılmamıştır.",
        ],
      },
      {
        kind: "table",
        table: table(
          context,
          "Kullanılan yazılım ve profil sürümleri",
          [
            { header: "Bileşen", width: 55 },
            { header: "Sürüm", width: 45 },
          ],
          softwareRows,
          { fontSize: 8 },
        ),
      },
      {
        kind: "table",
        table: table(
          context,
          "Dökümde kullanılan TİP kodları ve karşılıkları",
          [
            { header: "Operatör", width: 12 },
            { header: "TİP kodu", width: 9, align: "center" },
            { header: "Dökümdeki açıklama", width: 38 },
            { header: "Kayıt türü", width: 20 },
            { header: "Yön", width: 21 },
          ],
          codeTableRows(investigation),
          { fontSize: 7.2 },
        ),
      },
      {
        kind: "note",
        title: "Kayıtların gösterdiği ve göstermediği hususlar",
        text: EVIDENCE_LIMITS.join(" "),
        tone: "info",
      },
    ],
  };
}

function sectionOverview(context: BuildContext): ReportSection {
  const { investigation } = context;
  const { totals } = investigation;
  const rows: [string, string][] = [
    ["Toplam dosya sayısı", formatNumber(totals.fileCount)],
    ["Toplam incelenen kayıt", formatNumber(totals.recordCount)],
    ["İncelenen GSM hattı sayısı", formatNumber(totals.lineCount)],
    ["Sesli arama kaydı", formatNumber(totals.voiceCount)],
    ["SMS kaydı", formatNumber(totals.smsCount)],
  ];
  if (totals.mmsCount > 0) rows.push(["MMS kaydı", formatNumber(totals.mmsCount)]);
  if (totals.otherCount > 0) rows.push(["Diğer kayıt türleri", formatNumber(totals.otherCount)]);
  rows.push(
    ["İlk kayıt tarihi", formatLocalDateTime(totals.firstRecordAt) ?? "Tarih okunamadı"],
    ["Son kayıt tarihi", formatLocalDateTime(totals.lastRecordAt) ?? "Tarih okunamadı"],
  );
  if (totals.incomingCount > 0) rows.push(["Gelen kayıt", formatNumber(totals.incomingCount)]);
  if (totals.outgoingCount > 0) rows.push(["Giden kayıt", formatNumber(totals.outgoingCount)]);
  if (totals.redirectedCount > 0) {
    rows.push(["Yönlendirilen kayıt", formatNumber(totals.redirectedCount)]);
  }
  if (totals.unknownDirectionCount > 0) {
    rows.push(["Yönü belirlenemeyen kayıt", formatNumber(totals.unknownDirectionCount)]);
  }
  for (const [operator, entry] of Object.entries(totals.perOperator)) {
    rows.push([
      `${OPERATOR_LABELS[operator as keyof typeof OPERATOR_LABELS] ?? operator} — dosya / kayıt`,
      `${formatNumber(entry.fileCount)} / ${formatNumber(entry.recordCount)}`,
    ]);
  }

  const blocks: Block[] = [
    {
      kind: "paragraph",
      text: "Bütün kaynak dosyaların bir arada özeti aşağıdadır. Değerler yalnızca incelenen kayıtlardan hesaplanmıştır.",
    },
    { kind: "table", table: twoColumn(context, "Genel inceleme özeti", rows) },
  ];

  return { id: "genel-ozet", title: "5. Genel inceleme özeti", blocks };
}

function lineTypeTable(context: BuildContext, line: LineSummary, caption: string): ReportTable {
  const rows = Object.entries(line.typeCounts)
    .sort((left, right) => right[1] - left[1])
    .map(([type, count]) => [
      RECORD_TYPE_LABELS[type as keyof typeof RECORD_TYPE_LABELS] ?? type,
      formatNumber(count),
      pct(count, line.recordCount),
    ]);
  return table(
    context,
    caption,
    [
      { header: "Kayıt türü", width: 55 },
      { header: "Kayıt sayısı", width: 25, align: "right" },
      { header: "Oran", width: 20, align: "right" },
    ],
    rows,
  );
}

function lineDirectionTable(context: BuildContext, line: LineSummary, caption: string): ReportTable {
  const rows = Object.entries(line.directionCounts)
    .sort((left, right) => right[1] - left[1])
    .map(([direction, count]) => [
      DIRECTION_LABELS[direction as keyof typeof DIRECTION_LABELS] ?? direction,
      formatNumber(count),
      pct(count, line.recordCount),
    ]);
  return table(
    context,
    caption,
    [
      { header: "Yön", width: 55 },
      { header: "Kayıt sayısı", width: 25, align: "right" },
      { header: "Oran", width: 20, align: "right" },
    ],
    rows,
  );
}

function sectionLines(context: BuildContext): ReportSection {
  const { investigation } = context;
  const blocks: Block[] = [
    {
      kind: "paragraph",
      text:
        "Her incelenen GSM hattı ayrı bir alt bölümde gösterilmiştir. Kayıtlar yalnızca kendi kaynak " +
        "dosyasına bağlı olarak sunulmuş, hatlar birbirine karıştırılmamıştır.",
    },
  ];

  investigation.lines.forEach((line, index) => {
    const files = line.fileIds.map(
      (fileId) => investigation.files.find((file) => file.fileId === fileId)?.fileName ?? fileId,
    );
    const lineRecords = investigation.records.filter((record) => record.lineKey === line.key);
    const duration = durationStats(
      lineRecords.filter((record) => record.recordType === "sesli"),
    );
    const callerPresent = lineRecords.filter(
      (record) => record.callerRaw !== null || record.callerE164 !== null,
    );
    const callerMissing = lineRecords.length - callerPresent.length;
    const callerMismatch = callerPresent.filter((record) => !record.callerMatchesLine).length;
    const callerMatch = callerPresent.length - callerMismatch;
    const callerParts: string[] = [];
    if (callerMatch > 0) {
      callerParts.push(
        `${formatNumber(callerMatch)} kayıtta arayan alanı incelenen hat numarasıyla eşleşmektedir.`,
      );
    }
    if (callerMismatch > 0) {
      callerParts.push(
        `${formatNumber(callerMismatch)} kayıtta arayan alanı incelenen hat numarasıyla eşleşmemektedir; bu kayıtlar olduğu gibi bırakılmıştır.`,
      );
    }
    if (callerMissing > 0) {
      callerParts.push(
        `${formatNumber(callerMissing)} kayıtta arayan alanı boştur; bu kayıtlar hat eşleşmesi açısından değerlendirilmemiştir.`,
      );
    }
    const callerSummary =
      callerParts.length > 0 ? callerParts.join(" ") : "Kayıtlarda arayan alanı bulunmamaktadır.";
    blocks.push({ kind: "subheading", text: `6.${index + 1} Hat: ${displayNumber(line.display, line.e164)}` });
    blocks.push({
      kind: "table",
      table: twoColumn(context, `${displayNumber(line.display, line.e164)} hattı özeti`, [
        ["Operatör", operatorLabel(line.operatorIds)],
        ["Kaynak dosya", files.join(", ")],
        ["İncelenen GSM hattı", displayNumber(line.display, line.e164)],
        ["İncelenen dönem", period(line.firstRecordAt, line.lastRecordAt)],
        ["Toplam kayıt", formatNumber(line.recordCount)],
        ["Sesli arama kaydı", formatNumber(line.typeCounts["sesli"] ?? 0)],
        ["SMS kaydı", formatNumber(line.smsCount)],
        ["MMS kaydı", formatNumber(line.mmsCount)],
        ["Diğer kayıt türleri", formatNumber(line.otherCount)],
        ["Türü belirlenemeyen kayıt", formatNumber(line.unknownTypeCount)],
        [
          "Arama süreleri",
          duration === null
            ? "Belgede süre bilgisi bulunamadı"
            : `Toplam ${formatNumber(duration.totalSeconds)} sn; ortalama ${formatNumber(Math.round(duration.averageSeconds))} sn; en kısa ${formatNumber(duration.minSeconds)} sn; en uzun ${formatNumber(duration.maxSeconds)} sn (${formatNumber(duration.count)} sesli kayıt)`,
        ],
        ["Hattın belgedeki karşılığı", callerSummary],
      ]),
    });
    blocks.push({
      kind: "table",
      table: lineTypeTable(context, line, `${displayNumber(line.display, line.e164)} — kayıt türlerine göre dağılım`),
    });
    blocks.push({
      kind: "table",
      table: lineDirectionTable(context, line, `${displayNumber(line.display, line.e164)} — yönlere göre dağılım`),
    });
    if (line.reviewCount > 0) {
      blocks.push({
        kind: "note",
        title: "İnceleme notu",
        text: `Bu hatta ${formatNumber(line.reviewCount)} kayıt, eksik veya okunamayan alanlar nedeniyle ayrıca incelenmesi gereken kayıtlar arasındadır.`,
        tone: "info",
      });
    }
  });

  const hasOperatorLetter = (context.options.operatorLetters ?? []).some(
    (letter) => letter.text !== null && letter.text.trim() !== "",
  );
  blocks.push({
    kind: "note",
    title: "Sınırlama",
    text:
      "Numaralar yalnızca belgede yazdığı biçimiyle gösterilmiştir. Bu rapor, numaraların hangi kişiye " +
      "ait olduğunu ayrıca araştırmamıştır." +
      (hasOperatorLetter
        ? " İncelenen belgelere ilişkin operatör üst yazısındaki abonelik bildirimi, yalnız bilirkişi tarafından girildiği biçimiyle aktarılmıştır."
        : " Dosyalara ilişkin operatör üst yazısı sunulmamıştır; numara sahipliği değerlendirilmemiştir."),
    tone: "info",
  });

  return { id: "hatlar", title: "6. GSM hattı bazında inceleme", blocks };
}

function sectionFindings(context: BuildContext): ReportSection {
  const { investigation } = context;
  const { totals } = investigation;
  const voice = investigation.records.filter((record) => record.recordType === "sesli");
  const duration = durationStats(voice);
  const unknownCodes = [
    ...new Set(
      investigation.records
        .filter((record) => record.warnings.includes("TYPE_CODE_UNKNOWN"))
        .map((record) => record.rawTypeCode ?? "—"),
    ),
  ];

  const items: string[] = [];
  items.push(
    `İncelenen ${formatNumber(totals.fileCount)} dosyada toplam ${formatNumber(totals.recordCount)} GSM kaydı yer almaktadır.`,
  );
  for (const file of investigation.files) {
    items.push(
      `${file.fileName} dosyasında ${formatNumber(file.recordCount)} kayıt incelenmiştir (${period(file.firstRecordAt, file.lastRecordAt)}).`,
    );
  }
  items.push(
    `Kayıtların ${formatNumber(totals.voiceCount)} tanesi sesli arama, ${formatNumber(totals.smsCount)} tanesi SMS${totals.mmsCount > 0 ? `, ${formatNumber(totals.mmsCount)} tanesi MMS` : ""}${totals.otherCount > 0 ? `, ${formatNumber(totals.otherCount)} tanesi diğer kayıt türü` : ""}${totals.unknownTypeCount > 0 ? `, ${formatNumber(totals.unknownTypeCount)} tanesi türü belirlenemeyen kayıt` : ""} olarak sınıflandırılmıştır.`,
  );
  if (totals.outgoingCount > 0 || totals.incomingCount > 0 || totals.redirectedCount > 0) {
    const parts: string[] = [];
    if (totals.outgoingCount > 0) parts.push(`${formatNumber(totals.outgoingCount)} tanesi giden`);
    if (totals.incomingCount > 0) parts.push(`${formatNumber(totals.incomingCount)} tanesi gelen`);
    if (totals.redirectedCount > 0) parts.push(`${formatNumber(totals.redirectedCount)} tanesi yönlendirilen`);
    items.push(`Yönü belirlenebilen kayıtların ${parts.join(", ")} olarak tanımlanmıştır.`);
  }
  if (totals.unknownDirectionCount > 0) {
    items.push(
      `${formatNumber(totals.unknownDirectionCount)} kaydın yönü, kullanılan kod karşılıklarına göre belirlenememiştir.`,
    );
  }
  if (duration !== null) {
    items.push(
      `Sesli arama kayıtlarının toplam süresi ${formatNumber(duration.totalSeconds)} saniyedir; ortalama süre ${formatNumber(Math.round(duration.averageSeconds))} saniye, en uzun süre ${formatNumber(duration.maxSeconds)} saniyedir. Bu toplamda tekrar eden kayıtlar düşülmemiştir.`,
    );
  }
  if (unknownCodes.length > 0) {
    items.push(
      `Dökümde tanımlı kodlar arasında yer almayan ${unknownCodes.length} farklı TİP kodu (${unknownCodes.join(", ")}) görülmüştür; bu kayıtların türü ve yönü belirlenememiştir.`,
    );
  }
  if (totals.callerMismatchCount > 0) {
    items.push(
      `${formatNumber(totals.callerMismatchCount)} kayıtta arayan alanı, incelenen hat numarasıyla eşleşmemektedir; bu kayıtlar olduğu gibi bırakılmıştır.`,
    );
  }
  const callerMissingCount = investigation.records.filter(
    (record) => record.callerRaw === null && record.callerE164 === null,
  ).length;
  if (callerMissingCount > 0) {
    items.push(
      `${formatNumber(callerMissingCount)} kayıtta arayan alanı boştur; bu kayıtlar hat eşleşmesi açısından değerlendirilmemiştir.`,
    );
  }

  return {
    id: "bulgular",
    title: "7. Teknik bulgular ve değerlendirme",
    blocks: [
      {
        kind: "paragraph",
        text:
          "Aşağıdaki tespitler yalnızca incelenen belgelerden doğrulanabilen teknik olgulara dayanır. " +
          "Sayımlar, ayrıntılı dökümdeki kayıtlarla aynı veriden üretilmiştir.",
      },
      { kind: "list", items },
      {
        kind: "note",
        title: "Değerlendirme sınırı",
        text: NO_INTERPRETATION_NOTE,
        tone: "info",
      },
    ],
  };
}

function sectionQuality(context: BuildContext): ReportSection {
  const { investigation } = context;
  const records = investigation.records;
  const unknownType = records.filter((record) => record.warnings.includes("TYPE_CODE_UNKNOWN")).length;
  const unknownDirection = records.filter((record) => record.direction === "bilinmiyor").length;
  const missingDate = records.filter((record) => record.localStart === null).length;
  const missingDuration = records.filter((record) => record.durationSeconds === null).length;
  const missingLocation = records.filter(
    (record) => record.pageNumber === null && record.rowNumber === null,
  ).length;
  const duplicateRecords = records.filter((record) => record.similarityGroupId !== null).length;
  const crossFile = records.filter((record) => record.crossFileGroupId !== null).length;
  const missingCaller = records.filter(
    (record) => record.callerRaw === null && record.callerE164 === null,
  ).length;

  const rows: [string, string][] = [
    ["TİP kodu belirlenemeyen kayıt", formatNumber(unknownType)],
    ["Yönü belirlenemeyen kayıt", formatNumber(unknownDirection)],
    ["Arayan alanı boş kayıt", formatNumber(missingCaller)],
    ["Tarih veya saat bilgisi eksik kayıt", formatNumber(missingDate)],
    ["Süre bilgisi bulunmayan kayıt", formatNumber(missingDuration)],
    ["Belgedeki yeri belirlenemeyen kayıt", formatNumber(missingLocation)],
    ["Aynı bilgileri taşıyan kayıt (tekrar)", formatNumber(duplicateRecords)],
    ["Birden fazla dosyada görülen kayıt", formatNumber(crossFile)],
  ];

  const blocks: Block[] = [
    {
      kind: "paragraph",
      text:
        "Aşağıdaki tablo, kayıtların okunmasında karşılaşılan eksiklikleri ve belirsizlikleri gösterir. " +
        "Bu kayıtlar silinmemiş veya düzeltilmemiştir; her biri ayrıntılı dökümde ayrı satır olarak yer alır.",
    },
    { kind: "table", table: twoColumn(context, "Veri kalitesi göstergeleri", rows) },
  ];

  if (duplicateRecords > 0) {
    blocks.push({
      kind: "paragraph",
      text:
        "Aynı bilgileri taşıyan kayıtlar, belgede ayrı satırlar hâlinde yer aldığı için olduğu gibi " +
        "bırakılmış; yalnızca işaretlenmiştir. Bu kayıtlar tek bir kayda indirilmemiştir.",
    });
  }
  if (missingLocation > 0) {
    blocks.push({
      kind: "note",
      title: "Belgedeki yeri belirlenemeyen kayıtlar",
      text: `${formatNumber(missingLocation)} kaydın belgedeki sayfa veya satır bilgisi okunamamıştır. Bu kayıtlar ayrıntılı dökümde işaretlenmiştir.`,
      tone: "warning",
    });
  }
  const missingDurationTypes = new Map<string, number>();
  for (const record of records) {
    if (record.durationSeconds !== null) continue;
    const label = RECORD_TYPE_LABELS[record.recordType];
    missingDurationTypes.set(label, (missingDurationTypes.get(label) ?? 0) + 1);
  }
  if (missingDurationTypes.size > 0) {
    const parts = [...missingDurationTypes.entries()]
      .map(([label, count]) => `${formatNumber(count)} ${label}`)
      .join(", ");
    const voiceMissing = records.filter(
      (record) => record.recordType === "sesli" && record.durationSeconds === null,
    ).length;
    blocks.push({
      kind: "paragraph",
      text:
        `Süre alanı boş olan kayıtlar ${parts} türündedir. ` +
        (voiceMissing === 0
          ? "Sesli arama kayıtlarında süre alanı eksik kayıt bulunmamaktadır."
          : `Sesli arama kayıtlarında süre alanı eksik ${formatNumber(voiceMissing)} kayıt bulunmaktadır.`),
    });
  }

  if (investigation.errors.length > 0) {
    blocks.push({
      kind: "table",
      table: table(
        context,
        "Okuma sırasında karşılaşılan durumlar",
        [
          { header: "Konu", width: 40 },
          { header: "Açıklama", width: 60 },
        ],
        investigation.errors.map((error) => [
          error.code,
          error.message !== "" ? error.message : warningMessage(error.code),
        ]),
        { fontSize: 7.4 },
      ),
    });
  }

  const reviewRecords = records.filter((record) => record.status === "inceleme");
  const reviewLimit = 100;
  if (reviewRecords.length > 0) {
    const fileNames = new Map(
      investigation.files.map((file) => [file.fileId, file.fileName] as const),
    );
    blocks.push({
      kind: "table",
      table: table(
        context,
        "İncelemeye ayrılan kayıtlar ve referansları",
        [
          { header: "Ref.", width: 11 },
          { header: "Dosya", width: 31 },
          { header: "Konum", width: 22 },
          { header: "Uyarılar", width: 36 },
        ],
        reviewRecords.slice(0, reviewLimit).map((record) => [
          record.ref,
          fileNames.get(record.fileId) ?? record.fileId,
          record.pageNumber !== null
            ? `PDF s.${record.pageNumber}${record.pageLineNumber === null ? "" : ` / ${record.pageLineNumber}`}`
            : record.rowNumber !== null
              ? `${record.sheetName ?? `Sayfa ${(record.sheetIndex ?? 0) + 1}`} / ${record.rowNumber}`
              : "Belirtilmemiş",
          record.warnings.length > 0 ? record.warnings.join(", ") : "—",
        ]),
        { fontSize: 7.2 },
      ),
    });
    if (reviewRecords.length > reviewLimit) {
      blocks.push({
        kind: "paragraph",
        text: `İncelemeye ayrılan ${formatNumber(reviewRecords.length)} kaydın ilk ${formatNumber(reviewLimit)} tanesi yukarıda gösterilmiştir; tamamı Ek_GSM_Kayitlari.xlsx dosyasındadır.`,
      });
    }
  }

  blocks.push({
    kind: "paragraph",
    text:
      "Kayıtların tamamı, raporla birlikte sunulan ayrıntılı döküm dosyasında (Ek_GSM_Kayitlari.xlsx) " +
      "kaynak bilgileriyle birlikte yer alır.",
  });

  return { id: "kalite", title: "8. Veri kalitesi ve inceleme sınırları", blocks };
}

function sectionConclusion(context: BuildContext): ReportSection {
  const { investigation, options } = context;
  const { totals } = investigation;
  const items: string[] = [];
  items.push(
    `İncelenen ${formatNumber(totals.fileCount)} dosyada toplam ${formatNumber(totals.recordCount)} GSM kaydı yer almaktadır.`,
  );
  for (const line of investigation.lines) {
    items.push(
      `${displayNumber(line.display, line.e164)} hattına ait ${formatNumber(line.recordCount)} kayıt ${operatorLabel(line.operatorIds)} kaynağından incelenmiştir; dönem ${period(line.firstRecordAt, line.lastRecordAt)}.`,
    );
  }
  const typeParts: string[] = [
    `${formatNumber(totals.voiceCount)} sesli arama`,
    `${formatNumber(totals.smsCount)} SMS`,
  ];
  if (totals.mmsCount > 0) typeParts.push(`${formatNumber(totals.mmsCount)} MMS`);
  if (totals.otherCount > 0) typeParts.push(`${formatNumber(totals.otherCount)} diğer kayıt türü`);
  if (totals.unknownTypeCount > 0) {
    typeParts.push(`${formatNumber(totals.unknownTypeCount)} türü belirlenemeyen kayıt`);
  }
  items.push(`Kayıtlar ${typeParts.join(", ")} kaydından oluşmaktadır.`);
  if (totals.reviewCount > 0) {
    items.push(
      `Bölüm 8'de gösterilen ${formatNumber(totals.reviewCount)} kayıt, eksik veya okunamayan alanlar nedeniyle ayrıca incelenmesi gereken kayıtlar arasındadır.`,
    );
  }
  if (options.scope !== "yeterli") {
    items.push(
      "Görevlendirme kapsamı hakkındaki tereddüt giderilmediğinden bu rapor, kapsam açıklaması bekleyen bir teknik inceleme niteliğindedir.",
    );
  }

  return {
    id: "sonuc",
    title: "9. Gerekçeli teknik sonuç",
    blocks: [
      {
        kind: "paragraph",
        text:
          "Yukarıdaki teknik incelemelerin sonucu aşağıda özetlenmiştir. Hukuki nitelendirme veya suç " +
          "değerlendirmesi yapılmamıştır.",
      },
      { kind: "list", items },
      {
        kind: "paragraph",
        text:
          "Bu rapor, yukarıda belirtilen belgeler ve bu belgelerde yer alan kayıtlarla sınırlıdır. " +
          "Kayıtların tamamı, raporla birlikte sunulan ayrıntılı döküm dosyasında kaynak bilgileriyle " +
          "birlikte yer alır.",
      },
    ],
  };
}

function sectionAnnex(context: BuildContext): ReportSection {
  const { investigation } = context;
  return {
    id: "ekler",
    title: "10. Ekler",
    blocks: [
      {
        kind: "paragraph",
        text:
          "Ayrıntılı kayıt dökümü, bu raporla birlikte ayrı bir elektronik tablo dosyası " +
          "(Ek_GSM_Kayitlari.xlsx) olarak sunulmuştur.",
      },
      {
        kind: "list",
        items: [
          `Dosyada ${formatNumber(investigation.totals.recordCount)} kaydın tamamı yer alır.`,
          "Her kayıt; kayıt referansı, tarih ve saat, kayıt türü, ham TİP kodu, yön, arayan, aranan, süre ve belgedeki yeri ile birlikte gösterilmiştir.",
          "Kayıtlar kaynak dosyaya göre ayrı çalışma sayfalarında düzenlenmiştir.",
          "Kayıtlar silinmemiş, birleştirilmemiş veya düzeltilmemiştir.",
        ],
      },
    ],
  };
}

function buildToc(sections: ReportSection[]): TocEntry[] {
  return sections.map((section) => ({ id: section.id, title: section.title, level: 1 }));
}

export function buildReportModel(investigation: Investigation, options: ReportOptions): ReportModel {
  const accounting = accountingHealthOf(investigation);
  const finality = evaluateFinality({
    info: options.info,
    scope: options.scope,
    scopeJustification: options.scopeJustification,
    linesConfirmed: options.linesConfirmed,
    review: options.review,
    accounting,
    failedFileCount: options.failedFileCount ?? 0,
    fatalErrorCount: investigation.errors.filter((error) => error.fatal).length,
    recordCount: investigation.totals.recordCount,
  });
  const context: BuildContext = { investigation, options, finality, tableNo: 0, chartNo: 0 };

  const sections: ReportSection[] = [
    sectionMandate(context),
    sectionPlainSummary(context),
    sectionDocuments(context),
    sectionMethod(context),
    sectionOverview(context),
    sectionLines(context),
    sectionFindings(context),
    sectionQuality(context),
    sectionConclusion(context),
    sectionAnnex(context),
  ];

  return {
    meta: {
      title: REPORT_TITLE,
      subtitle: REPORT_SUBTITLE,
      fullTitle: REPORT_FULL_TITLE,
      statusLabel: finality.statusLabel,
      isFinal: finality.canBeFinal,
      generatedAtDisplay:
        formatLocalDateTime(localIsoOf(options.generatedAt)) ?? localIsoOf(options.generatedAt),
      authorityLabel: valueOrMissing(options.info.issuingAuthority),
      caseNumberLabel: valueOrMissing(options.info.caseNumber),
      authorName: finality.canBeFinal ? options.info.expertName : null,
    },
    cover: buildCover(context),
    toc: buildToc(sections),
    sections,
    signature: {
      expertName: valueOrMissing(options.info.expertName),
      expertTitle: valueOrMissing(options.info.expertTitle),
      registryNumber: valueOrMissing(options.info.expertRegistryNumber),
      reportDate: valueOrMissing(options.info.reportDate),
    },
    draft: {
      isDraft: !finality.canBeFinal,
      blockers: finality.blockers,
      missingFields: finality.missingFields.map((field) => field.label),
    },
  };
}

export { valueOrMissing };
