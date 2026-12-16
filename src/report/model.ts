import {
  DIRECTION_LABELS,
  OPERATOR_LABELS,
  RECORD_TYPE_LABELS,
  TIMEZONE_SOURCE_LABELS,
  formatBytes,
  formatDateTimeOrRaw,
  formatLocalDateTime,
  formatMonth,
  formatNumber,
  warningMessage,
} from "../domain/labels";
import { isBlockingWarning } from "@tabulith/record-schema";
import { displayNumber } from "../domain/keys";
import { durationStats, monthlyBuckets } from "../domain/stats";
import { evaluateFinality, type Finality } from "../domain/official";
import type {
  GsmRecord,
  Investigation,
  LineSummary,
  OfficialInfo,
  ScopeAssessment,
  ExpertReview,
} from "../domain/types";
import { MISSING_MARK, valueOrMissing, type AnnexGroup, type Block, type ReportModel, type ReportSection, type ReportTable, type TableColumn, type TocEntry } from "./types";

export const REPORT_TITLE = "BİLİRKİŞİ RAPORU";
export const REPORT_SUBTITLE = "GSM HABERLEŞME KAYITLARININ TEKNİK İNCELENMESİ";
export const REPORT_FULL_TITLE = `${REPORT_TITLE} — ${REPORT_SUBTITLE}`;

/** Bilirkişilik Yönetmeliği m. 51, m. 56/1 ve 2025 rehber ilkeleri kapsamında kapsam uyarısı. */
export const SCOPE_WARNING =
  "Görevlendirme metninde incelemenin kapsamı ve cevaplanması gereken özel teknik sorular " +
  "ayrıntılı olarak belirtilmemiştir. Bilirkişilik Yönetmeliği'nin 51. maddesi ve 56. maddesinin " +
  "birinci fıkrası ile Adalet Bakanlığının 2025 tarihli rehber ilkeleri çerçevesinde, görev sınırları " +
  "hakkında tereddüt bulunması hâlinde görevlendiren merciden yazılı açıklama istenmesi " +
  "değerlendirilmelidir.";

export const LEGAL_BASIS_NOTE =
  "Rapor, Bilirkişilik Yönetmeliği'nin 51. maddesi (görevlendirmenin kapsamı ve bilirkişiye " +
  "yöneltilen sorular) ve 56. maddesinin birinci fıkrası (raporda bulunması gereken unsurlar) ile " +
  "Adalet Bakanlığı Bilirkişilerin Uyacağı Rehber İlkeler ve Bilirkişi Raporlarında Bulunması " +
  "Gereken Standartlar esas alınarak düzenlenmiştir. Rapor, resmî bir şablon doldurularak değil, " +
  "anılan unsurlar gözetilerek hazırlanmıştır.";

export const NO_INTERPRETATION_NOTE =
  "Bu raporda kişiler arasındaki sosyal ilişki, suç, suçluluk, kimlik, hat sahipliği, konum veya " +
  "davranış hakkında değerlendirme yapılmamıştır. Yalnızca belgelerde bulunan kayıtların teknik " +
  "envanteri ve dökümü sunulmuştur.";

/** Kayıtların neyi gösterip neyi göstermediğine ilişkin sınır açıklaması. */
export const EVIDENCE_LIMITS = [
  "Sesli arama kaydı, bir arama kaydının oluştuğunu gösterir; görüşmenin kurulduğunu, tarafların konuştuğunu veya görüşmenin içeriğini göstermez.",
  "SMS kaydı, mesaj kaydının oluştuğunu gösterir; mesajın teslim edildiğini veya okunduğunu göstermez.",
  "Arayan ve aranan numaralar, hat sahipliği veya kimlik bilgisi değildir. Numaralar yalnız kaynakta yazdığı biçimiyle gösterilmiştir.",
  "Bir kayıt, cihazın kim tarafından kullanıldığını veya kaydın bir kişiye ait olduğunu tek başına göstermez.",
  "Belgede konum, baz istasyonu veya veri oturumu bilgisi bulunmuyorsa rapora eklenmez; bu sürümde doğrulanmış veri oturumu eşlemesi yoktur.",
  "Sınıflandırılamayan TİP kodlarının türü ve yönü tahmin edilmez; bu kayıtlar bilinmiyor olarak incelemeye ayrılır.",
];

export interface ReportOptions {
  info: OfficialInfo;
  scope: ScopeAssessment;
  /** Kapsam "yeterli" bulunduysa bilirkişinin kısa gerekçesi. */
  scopeJustification: string | null;
  linesConfirmed: boolean;
  review: ExpertReview;
  generatedAt: Date;
  includeCharts?: boolean;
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

function formatSecondsShort(seconds: number | null, raw: string | null): string {
  if (seconds === null) return raw !== null && raw !== "" ? `${raw} (çözümlenemedi)` : "—";
  return `${formatNumber(seconds)} sn`;
}

function period(first: string | null, last: string | null): string {
  const start = formatLocalDateTime(first);
  const end = formatLocalDateTime(last);
  if (start === null && end === null) return "Tarih okunamadı";
  if (start !== null && end !== null) return start === end ? start : `${start} — ${end}`;
  return start ?? end ?? "Tarih okunamadı";
}

function sourceLocation(record: GsmRecord): string {
  if (record.pageNumber !== null) {
    const line = record.pageLineNumber === null ? "" : `/${record.pageLineNumber}`;
    return `PDF s.${record.pageNumber}${line}`;
  }
  if (record.rowNumber !== null) {
    const sheet =
      record.sheetName ?? (record.sheetIndex === null ? "" : `Sayfa ${record.sheetIndex + 1}`);
    return `${sheet} / ${record.rowNumber}`;
  }
  return "Kaynak konumu yok";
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

function twoColumn(
  context: BuildContext,
  caption: string,
  rows: [string, string][],
): ReportTable {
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

function chart(context: BuildContext, title: string, items: { label: string; value: number }[], unit: string, note?: string): Block {
  context.chartNo += 1;
  return {
    kind: "chart",
    chart: {
      kind: "bar",
      title: `Grafik ${context.chartNo} — ${title}`,
      items,
      unit,
      ...(note === undefined ? {} : { note }),
    },
  };
}

function fileNameOf(investigation: Investigation, fileId: string): string {
  return investigation.files.find((file) => file.fileId === fileId)?.fileName ?? fileId;
}

function operatorLabel(operators: readonly string[]): string {
  return operators
    .map((operator) => OPERATOR_LABELS[operator as keyof typeof OPERATOR_LABELS] ?? operator)
    .join(", ");
}

function refList(records: readonly GsmRecord[], limit = 10): string {
  const refs = records.slice(0, limit).map((record) => record.ref);
  const rest = records.length - refs.length;
  return rest > 0 ? `${refs.join(", ")} … (+${formatNumber(rest)} kayıt)` : refs.join(", ");
}

function buildCover(context: BuildContext): ReportModel["cover"] {
  const { options, investigation } = context;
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
    notices.push(
      "Bu belge, bilirkişi son kontrolü tamamlanmadığı için teknik inceleme taslağıdır; nihai rapor olarak sunulamaz.",
    );
    for (const blocker of context.finality.blockers) notices.push(blocker);
  }
  if (investigation.totals.recordCount === 0) {
    notices.push("Okunan kayıt bulunmamaktadır.");
  }
  return { fields, notices };
}

function sectionMandate(context: BuildContext): ReportSection {
  const { options, finality } = context;
  const { info } = options;
  const blocks: Block[] = [
    {
      kind: "paragraph",
      text:
        "Görevlendirme yazısında incelemenin konusu aşağıdaki şekilde belirtilmiştir. Bu ifade " +
        "değiştirilmeden ve genişletilmeden aktarılmıştır.",
    },
    {
      kind: "note",
      title: "Görevlendirme metni (aynen)",
      text: valueOrMissing(info.mandateText),
      tone: info.mandateText === null ? "warning" : "info",
    },
    {
      kind: "paragraph",
      text:
        "Bu inceleme, yüklenen belgelerde bulunan GSM kayıtlarının envanteri ve teknik dökümü ile " +
        "sınırlıdır. Kayıtlar sayılmış, kaynak profilinin kod sözlüğüne göre sınıflandırılmış, tarih " +
        "aralıkları belirlenmiş ve her kaydın kaynak konumu (dosya, PDF sayfası, Excel çalışma sayfası " +
        "ve satırı) korunmuştur. Belgede bulunmayan bilgi üretilmemiştir.",
    },
    {
      kind: "list",
      ordered: true,
      items: [
        "Mahkemenin yazmadığı bir soru oluşturulmamış, görevlendirme metni genişletilmemiştir.",
        "Belgelerde bulunan kayıtlar okunmuş; atlanan ve reddedilen satırlar Bölüm 8'de sayılmıştır.",
        "Kayıt türü ve yön bilgisi yalnız kullanılan operatör profilinin kod sözlüğüne göre atanmıştır.",
        "Kişiler arasındaki ilişki, suç, kimlik, hat sahipliği veya konum değerlendirmesi yapılmamıştır.",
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

  blocks.push({
    kind: "paragraph",
    text: LEGAL_BASIS_NOTE,
  });

  if (!finality.canBeFinal) {
    blocks.push({
      kind: "note",
      title: "Raporun durumu",
      text:
        "Bu belge teknik inceleme taslağıdır ve nihai rapor değildir. " +
        finality.blockers.join(" "),
      tone: "warning",
    });
  }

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
    issues.push(`${formatNumber(totals.unknownTypeCount)} kaydın TİP kodu profil sözlüğünde tanımlı değildir; türü ve yönü tahmin edilmemiştir.`);
  }
  if (totals.unknownDirectionCount > 0) {
    issues.push(`${formatNumber(totals.unknownDirectionCount)} kaydın yönü kaynak profilinde tanımlı değildir; "bilinmiyor" olarak bırakılmıştır.`);
  }
  if (totals.reviewCount > 0) {
    issues.push(`${formatNumber(totals.reviewCount)} kayıt veri kalitesi nedeniyle inceleme durumundadır.`);
  }
  if (totals.duplicateGroupCount > 0) {
    issues.push(`${formatNumber(totals.duplicateGroupCount)} tekrar/benzerlik grubu bulunmuştur; kayıtlar silinmemiş, yalnız işaretlenmiştir.`);
  }
  if (totals.crossFileMatchCount > 0) {
    issues.push(`${formatNumber(totals.crossFileMatchCount)} kayıt grubu birden fazla dosyada aynı bilgilerle görülmektedir.`);
  }
  if (issues.length === 0) {
    issues.push("İnceleme sırasında kayıt kaybına veya sınıflandırma belirsizliğine işaret eden bir bulgu oluşmamıştır.");
  }

  return {
    id: "inceleme-ozeti",
    title: "2. İncelemenin özeti",
    blocks: [
      {
        kind: "paragraph",
        text:
          `Bu raporda, ${formatNumber(totals.fileCount)} kaynak dosyada bulunan ` +
          `${formatNumber(totals.recordCount)} GSM kaydı teknik olarak incelenmiştir. İnceleme; kayıtların ` +
          "sayılması, sınıflandırılması, tarih aralığının belirlenmesi ve kaynak konumlarının gösterilmesiyle " +
          "sınırlıdır. Kayıtların tamamı eklerde kaynak bilgisiyle birlikte yer alır.",
      },
      {
        kind: "table",
        table: table(
          context,
          "Hat bazında genel görünüm",
          [
            { header: "İncelenen hat", width: 17 },
            { header: "Operatör", width: 11 },
            { header: "Kayıt", width: 9, align: "right" },
            { header: "Dönem", width: 31 },
            { header: "Sesli", width: 8, align: "right" },
            { header: "SMS", width: 8, align: "right" },
            { header: "MMS", width: 8, align: "right" },
            { header: "Diğer", width: 8, align: "right" },
            { header: "Türü belirsiz", width: 9, align: "right" },
          ],
          lineRows,
        ),
      },
      {
        kind: "paragraph",
        text:
          "Tablodaki tür sütunlarının toplamı hat bazındaki kayıt sayısına eşittir. Yön dağılımı " +
          "Bölüm 6'da, ayrıntılı kayıt dökümleri Eklerde gösterilmiştir.",
        strong: false,
      },
      {
        kind: "paragraph",
        text: "İncelemenin öne çıkan veri kalitesi bulguları:",
        strong: true,
      },
      { kind: "list", items: issues },
      {
        kind: "note",
        title: "Sınırlama",
        text:
          "Bu özet yalnız teknik sayımları içerir; kişiler, ilişkiler veya olaylar hakkında değerlendirme " +
          "içermez. Ayrıntılı sayımlar ve kaynak muhasebesi Bölüm 5 ve Bölüm 8'dedir.",
        tone: "info",
      },
    ],
  };
}

function sectionDocuments(context: BuildContext): ReportSection {
  const { investigation } = context;
  const rows = investigation.files.map((file) => [
    file.fileName,
    file.operatorLabel,
    file.format.toUpperCase(),
    formatBytes(file.sizeBytes),
    file.format === "pdf"
      ? `${formatNumber(file.pageCount ?? 0)} sayfa`
      : `${formatNumber(file.sheetCount ?? 0)} çalışma sayfası`,
    displayNumber(file.detection.value, file.detection.e164),
    formatNumber(file.recordCount),
  ]);

  return {
    id: "belgeler",
    title: "3. İncelenen belgeler",
    blocks: [
      {
        kind: "paragraph",
        text:
          "İncelemeye konu belgeler aşağıda ayrı ayrı gösterilmiştir. Her belge kendi operatör " +
          "profiliyle okunmuş ve kayıtları ayrı tutulmuştur.",
      },
      {
        kind: "table",
        table: table(
          context,
          "İncelenen belgeler",
          [
            { header: "Dosya adı", width: 25 },
            { header: "Operatör", width: 12 },
            { header: "Biçim", width: 7, align: "center" },
            { header: "Boyut", width: 10, align: "right" },
            { header: "Kapsam", width: 13 },
            { header: "İncelenen hat", width: 17 },
            { header: "Okunan kayıt", width: 11, align: "right" },
          ],
          rows,
        ),
      },
      {
        kind: "table",
        table: table(
          context,
          "Dosya özetleri (SHA-256)",
          [
            { header: "Dosya adı", width: 40 },
            { header: "SHA-256", width: 60 },
          ],
          investigation.files.map((file) => [file.fileName, file.sha256]),
          { fontSize: 7.4 },
        ),
      },
      {
        kind: "paragraph",
        text:
          "SHA-256 değeri yalnızca işlenen dosya içeriğini tanımlayan teknik bir özettir. Tek başına " +
          "operatör kaynağını, belgenin düzenlenmemiş olduğunu veya belgenin hukuki doğruluğunu kanıtlamaz. " +
          "Aynı özet, aynı bayt dizisinin işlendiğini gösterir.",
      },
    ],
  };
}

function sectionMethod(context: BuildContext): ReportSection {
  const { investigation, finality } = context;
  const uniqueProfiles = investigation.files.filter(
    (file, index, files) => files.findIndex((entry) => entry.profileId === file.profileId) === index,
  );
  const uniqueOperators = investigation.files.filter(
    (file, index, files) => files.findIndex((entry) => entry.operator === file.operator) === index,
  );
  const ocrFiles = investigation.files.filter((file) => file.units.some((unit) => unit.ocrUsed));

  const profileRows = uniqueProfiles.map((file) => [
    file.operatorLabel,
    file.profileId,
    file.profileVersion,
    file.dictionaryId,
    file.dictionaryVersion,
  ]);

  const mappingRows = uniqueOperators.map((file) => [
    file.operatorLabel,
    file.format === "pdf"
      ? "TİP, ARAYAN, ARANAN, YÖNLENDİRME, TARİH/SAAT, SÜRE"
      : "Tip, Arayan, Aranan, Tarih-zaman, Süre",
    "Ham TİP kodu → kayıt türü ve yön; ARAYAN/ARANAN → taraf alanları; TARİH/SAAT → başlangıç zamanı; SÜRE → saniye",
  ]);

  const toolParagraph = finality.canBeFinal
    ? `Kayıtların okunması, sınıflandırılması ve kayıt dökümlerinin hazırlanması aşamasında Tabulith SDK ${investigation.sdkRelease} sürümüne dayanan yardımcı yazılım kullanılmıştır. Elde edilen kayıtlar, sınıflandırmalar ve kaynak konumları bilirkişi tarafından incelenerek kontrol edilmiştir.`
    : `Kayıtların okunması, sınıflandırılması ve kayıt dökümlerinin hazırlanması aşamasında Tabulith SDK ${investigation.sdkRelease} sürümüne dayanan yardımcı yazılım kullanılmıştır. Bu taslakta yer alan kayıtlar ve sınıflandırmalar henüz bilirkişi tarafından kontrol edilmemiştir.`;

  return {
    id: "yontem",
    title: "4. İnceleme yöntemi ve teknik dayanaklar",
    blocks: [
      { kind: "paragraph", text: toolParagraph },
      {
        kind: "table",
        table: table(
          context,
          "Kullanılan operatör profilleri ve kod sözlüğü sürümleri",
          [
            { header: "Operatör", width: 20 },
            { header: "Profil kimliği", width: 28 },
            { header: "Profil sürümü", width: 16, align: "center" },
            { header: "Sözlük kimliği", width: 20 },
            { header: "Sözlük sürümü", width: 16, align: "center" },
          ],
          profileRows,
        ),
      },
      {
        kind: "table",
        table: table(
          context,
          "Saat dilimi bilgisinin kaynağı",
          [
            { header: "Dosya", width: 27 },
            { header: "Saat dilimi", width: 17 },
            { header: "Kaynak", width: 15 },
            { header: "Açıklama", width: 41 },
          ],
          investigation.files.map((file) => [
            file.fileName,
            file.timezone ?? "—",
            TIMEZONE_SOURCE_LABELS[file.timezoneSource],
            file.timezoneNote,
          ]),
          { fontSize: 7.6 },
        ),
      },
      {
        kind: "list",
        ordered: true,
        items: [
          "Dosyalar bilirkişinin cihazında, tarayıcı belleğinde okunmuştur; dosyalar bir sunucuya gönderilmemiştir.",
          "PDF dosyalarının metin katmanı okunmuş; kelime koordinatları ve satır gruplaması kullanılarak satırlar sütunlara ayrılmıştır.",
          "XLSX dosyaları salt okunur biçimde açılmış, hücre formülleri çalıştırılmamıştır.",
          ocrFiles.length === 0
            ? "İncelenen belgelerde OCR (optik karakter tanıma) kullanılmamıştır."
            : `OCR yalnız metin katmanı yetersiz olan ${ocrFiles.length} dosyada kullanılmıştır; OCR ile üretilen kayıtlar ayrıca inceleme durumuna ayrılmıştır.`,
          "Kayıt türü ve yön, yalnız profil sözlüğünde tanımlı TİP kodlarına göre atanmıştır. Sözlükte bulunmayan kodlar tahmin edilmemiş, tür ve yön 'bilinmiyor' olarak bırakılmıştır.",
          "Tarih ve saat, profilde tanımlı biçim ve saat dilimine göre yorumlanmış; ham değer korunmuştur.",
          "Süre, profilde tanımlı biçime göre saniyeye çevrilmiş; ham değer korunmuştur.",
          "Her kaydın kaynak konumu (dosya, PDF sayfası ve satır sırası, XLSX çalışma sayfası ve satır numarası) korunmuştur.",
          "Okunamayan satırlar, tanınmayan kodlar ve yönü belirlenemeyen kayıtlar silinmemiş; ayrı sayılmış ve Bölüm 8'de gösterilmiştir.",
        ],
      },
      {
        kind: "table",
        table: table(
          context,
          "Kaynak alanlarının ortak kayıt alanlarına eşlenmesi",
          [
            { header: "Operatör", width: 16 },
            { header: "Kaynak sütunları", width: 38 },
            { header: "Ortak kayıt alanlarına dönüşüm", width: 46 },
          ],
          mappingRows,
        ),
      },
      {
        kind: "paragraph",
        text:
          "Telefon numaraları ham biçimiyle korunmuştur. Numaranın başındaki sıfırlar kaldırılmamış, " +
          "kaynakta bulunmayan ülke kodu eklenmemiş ve numara yeniden yazılmamıştır. E.164 karşılığı yalnız " +
          "numara planına göre doğrulanabildiğinde üretilmiştir.",
      },
      {
        kind: "note",
        title: "Kayıtların kanıt değeri hakkında sınırlama",
        text: EVIDENCE_LIMITS.join(" "),
        tone: "info",
      },
    ],
  };
}

function typeDistribution(investigation: Investigation): { label: string; value: number }[] {
  const counts = new Map<string, number>();
  for (const record of investigation.records) {
    counts.set(record.recordType, (counts.get(record.recordType) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((left, right) => right[1] - left[1])
    .map(([type, value]) => ({
      label: RECORD_TYPE_LABELS[type as keyof typeof RECORD_TYPE_LABELS] ?? type,
      value,
    }));
}

function directionDistribution(investigation: Investigation): { label: string; value: number }[] {
  const counts = new Map<string, number>();
  for (const record of investigation.records) {
    if (record.direction === "bilinmiyor" || record.direction === "uygulanamaz") continue;
    counts.set(record.direction, (counts.get(record.direction) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((left, right) => right[1] - left[1])
    .map(([direction, value]) => ({
      label: DIRECTION_LABELS[direction as keyof typeof DIRECTION_LABELS] ?? direction,
      value,
    }));
}

function sectionOverview(context: BuildContext): ReportSection {
  const { investigation, options } = context;
  const { totals } = investigation;
  const rows: [string, string][] = [
    ["Toplam dosya sayısı", formatNumber(totals.fileCount)],
    ["Toplam okunan kayıt sayısı", formatNumber(totals.recordCount)],
    ["Kabul edilen kayıt sayısı", formatNumber(totals.acceptedCount)],
    ["İncelemeye ayrılan kayıt sayısı", formatNumber(totals.reviewCount)],
    ["İncelenen GSM hattı sayısı", formatNumber(totals.lineCount)],
    ["Toplam sesli arama kaydı", formatNumber(totals.voiceCount)],
    ["Toplam SMS kaydı", formatNumber(totals.smsCount)],
  ];
  if (totals.mmsCount > 0) rows.push(["Toplam MMS kaydı", formatNumber(totals.mmsCount)]);
  if (totals.otherCount > 0) rows.push(["Diğer tanımlı kayıt türleri", formatNumber(totals.otherCount)]);
  rows.push(
    ["İlk kayıt tarihi", formatLocalDateTime(totals.firstRecordAt) ?? "Tarih okunamadı"],
    ["Son kayıt tarihi", formatLocalDateTime(totals.lastRecordAt) ?? "Tarih okunamadı"],
    ["Gelen kayıt sayısı", formatNumber(totals.incomingCount)],
    ["Giden kayıt sayısı", formatNumber(totals.outgoingCount)],
    ["Yönlendirilen kayıt sayısı", formatNumber(totals.redirectedCount)],
    ["Yönü belirlenemeyen kayıt sayısı", formatNumber(totals.unknownDirectionCount)],
    ["Veri kalitesi uyarılarının toplamı", formatNumber(totals.warningCount)],
  );
  for (const [operator, entry] of Object.entries(totals.perOperator)) {
    rows.push([
      `${OPERATOR_LABELS[operator as keyof typeof OPERATOR_LABELS] ?? operator} — dosya / kayıt`,
      `${formatNumber(entry.fileCount)} / ${formatNumber(entry.recordCount)}`,
    ]);
  }

  const blocks: Block[] = [
    {
      kind: "paragraph",
      text: "Bütün kaynak dosyaların bir arada özeti aşağıdadır. Değerler yalnız okunan kayıtlardan hesaplanmıştır.",
    },
    { kind: "table", table: twoColumn(context, "Genel inceleme özeti", rows) },
  ];

  if (options.includeCharts !== false) {
    blocks.push(
      chart(
        context,
        "Hat bazında kayıt sayıları",
        investigation.lines.map((line) => ({
          label: displayNumber(line.display, line.e164),
          value: line.recordCount,
        })),
        "kayıt",
      ),
      chart(context, "Kayıt türlerine göre dağılım", typeDistribution(investigation), "kayıt"),
    );
    const directionItems = directionDistribution(investigation);
    if (directionItems.length > 0) {
      blocks.push(
        chart(
          context,
          "Kaynakta yön bilgisi bulunan kayıtların dağılımı",
          directionItems,
          "kayıt",
          "Yalnız kaynakta yön bilgisi bulunan kayıtlar gösterilmiştir.",
        ),
      );
    }
    const monthly = monthlyBuckets(investigation.records);
    if (monthly.buckets.length > 1) {
      blocks.push(
        chart(
          context,
          "Aylara göre kayıt yoğunluğu",
          monthly.buckets.map((bucket) => ({ label: formatMonth(bucket.key), value: bucket.count })),
          "kayıt",
          monthly.undated > 0
            ? `Tarihi okunamayan ${formatNumber(monthly.undated)} kayıt grafiğe dahil edilmemiştir.`
            : undefined,
        ),
      );
    }
  }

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
        "Her incelenen GSM hattı ayrı bir alt bölümde gösterilmiştir. Hatlar birbirine karıştırılmamış; " +
        "kayıtlar yalnız kendi kaynak dosyalarına bağlı olarak sunulmuştur.",
    },
  ];

  investigation.lines.forEach((line, index) => {
    const files = line.fileIds.map((fileId) => fileNameOf(investigation, fileId));
    const duration = durationStats(
      investigation.records.filter(
        (record) => record.lineKey === line.key && record.recordType === "sesli",
      ),
    );
    blocks.push({ kind: "subheading", text: `6.${index + 1} Hat: ${displayNumber(line.display, line.e164)}` });
    blocks.push({
      kind: "table",
      table: twoColumn(context, `${displayNumber(line.display, line.e164)} hattı özeti`, [
        ["Operatör", operatorLabel(line.operatorIds)],
        ["Kaynak dosya", files.join(", ")],
        ["İncelenen GSM hattı", displayNumber(line.display, line.e164)],
        ["İncelenen dönem", period(line.firstRecordAt, line.lastRecordAt)],
        ["Toplam kayıt", formatNumber(line.recordCount)],
        ["Kabul edilen kayıt", formatNumber(line.acceptedCount)],
        ["İncelemeye ayrılan kayıt", formatNumber(line.reviewCount)],
        ["Sesli arama kaydı", formatNumber(line.typeCounts["sesli"] ?? 0)],
        ["SMS kaydı", formatNumber(line.smsCount)],
        ["MMS kaydı", formatNumber(line.mmsCount)],
        ["Diğer tanımlı kayıt türleri", formatNumber(line.otherCount)],
        ["Tanımlanamayan türde kayıt", formatNumber(line.unknownTypeCount)],
        [
          "Arama süreleri",
          duration === null
            ? "Kaynakta süre bilgisi bulunamadı"
            : `Toplam ${formatNumber(duration.totalSeconds)} sn; ortalama ${formatNumber(Math.round(duration.averageSeconds))} sn; en kısa ${formatNumber(duration.minSeconds)} sn; en uzun ${formatNumber(duration.maxSeconds)} sn (${formatNumber(duration.count)} sesli kayıt)`,
        ],
        ["Yönü belirlenemeyen kayıt", formatNumber(line.unknownDirectionCount)],
        [
          "Hattın doğrulanması",
          line.confirmed
            ? "Bilirkişi tarafından doğrulandı"
            : "Bilirkişi tarafından henüz doğrulanmadı",
        ],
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
        title: "İnceleme uyarısı",
        text: `Bu hatta ${formatNumber(line.reviewCount)} kayıt inceleme durumundadır; nedenleri Bölüm 8'de ve ek dökümde gösterilmiştir.`,
        tone: "warning",
      });
    }
  });

  blocks.push({
    kind: "note",
    title: "Sınırlama",
    text:
      "Karşı numaralar hat sahipliği, kimlik bilgisi veya kişi bilgisi olarak yorumlanmamıştır. " +
      "Numaralar yalnız kaynakta yazdığı biçimiyle gösterilmiştir.",
    tone: "info",
  });

  return { id: "hatlar", title: "6. GSM hattı bazında inceleme", blocks };
}

function sectionFindings(context: BuildContext): ReportSection {
  const { investigation } = context;
  const { totals } = investigation;
  const voice = investigation.records.filter((record) => record.recordType === "sesli");
  const duration = durationStats(voice);
  const unknownCodes = new Set(
    investigation.records
      .filter((record) => record.warnings.includes("TYPE_CODE_UNKNOWN"))
      .map((record) => record.rawTypeCode ?? "—"),
  );

  const items: string[] = [];
  items.push(
    `İncelenen ${formatNumber(totals.fileCount)} dosyada toplam ${formatNumber(totals.recordCount)} GSM kaydı okunmuştur.`,
  );
  for (const file of investigation.files) {
    items.push(
      `${file.fileName} dosyasında ${file.operatorLabel} profiliyle ${formatNumber(file.recordCount)} kayıt okunmuştur (${period(file.firstRecordAt, file.lastRecordAt)}).`,
    );
  }
  items.push(
    `Kayıtların ${formatNumber(totals.voiceCount)} tanesi sesli arama, ${formatNumber(totals.smsCount)} tanesi SMS${totals.mmsCount > 0 ? `, ${formatNumber(totals.mmsCount)} tanesi MMS` : ""}${totals.otherCount > 0 ? `, ${formatNumber(totals.otherCount)} tanesi diğer tanımlı tür` : ""} olarak sınıflandırılmıştır.`,
  );
  items.push(
    `Kaynakta yön bilgisi bulunan kayıtlardan ${formatNumber(totals.outgoingCount)} tanesi giden, ${formatNumber(totals.incomingCount)} tanesi gelen, ${formatNumber(totals.redirectedCount)} tanesi yönlendirilen olarak tanımlanmıştır.`,
  );
  if (totals.unknownDirectionCount > 0) {
    items.push(
      `${formatNumber(totals.unknownDirectionCount)} kaydın yönü kullanılan profil sözlüğünde tanımlı olmadığı için "bilinmiyor" olarak bırakılmıştır.`,
    );
  }
  if (duration !== null) {
    items.push(
      `Sesli aramalarda toplam süre ${formatNumber(duration.totalSeconds)} saniyedir; ortalama süre ${formatNumber(Math.round(duration.averageSeconds))} saniye, en uzun süre ${formatNumber(duration.maxSeconds)} saniyedir.`,
    );
  }
  if (unknownCodes.size > 0) {
    items.push(
      `Sözlükte tanımlı olmayan ${unknownCodes.size} farklı TİP kodu (${[...unknownCodes].join(", ")}) görülmüş; bu kayıtların türü ve yönü tahmin edilmemiştir.`,
    );
  }
  if (totals.reviewCount > 0) {
    items.push(`Toplam ${formatNumber(totals.reviewCount)} kayıt veri kalitesi nedeniyle inceleme durumundadır.`);
  }
  if (totals.callerMismatchCount > 0) {
    items.push(
      `${formatNumber(totals.callerMismatchCount)} kayıtta arayan alanı, dosya için belirlenen incelenen hattan farklıdır; bu kayıtlar silinmemiş, olduğu gibi gösterilmiştir.`,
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
          "Kayıt sayıları ve sınıflandırmalar, eklerdeki dökümlerle aynı veriden üretilmiştir.",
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
  const unknownType = records.filter((record) => record.warnings.includes("TYPE_CODE_UNKNOWN"));
  const unknownDirection = records.filter((record) => record.direction === "bilinmiyor");
  const missingDate = records.filter((record) => record.localStart === null);
  const missingDuration = records.filter((record) => record.durationSeconds === null);
  const missingLocation = records.filter(
    (record) => record.pageNumber === null && record.rowNumber === null,
  );
  const sameFileDuplicates = records.filter((record) => record.similarityGroupId !== null);
  const crossFile = records.filter((record) => record.crossFileGroupId !== null);
  const unitSkipped = (file: (typeof investigation.files)[number]): number =>
    file.units.reduce(
      (sum, unit) => sum + unit.skippedReasons.reduce((total, reason) => total + reason.count, 0),
      0,
    );
  const skippedTotal = investigation.files.reduce(
    (sum, file) => {
      const fromUnits = unitSkipped(file);
      return sum + (fromUnits > 0 ? fromUnits : file.manifest.ozet.atlanan_satir_sayisi);
    },
    0,
  );
  const rejectedTotal = investigation.files.reduce(
    (sum, file) => sum + file.manifest.ozet.reddedilen_aday_sayisi,
    0,
  );

  const qualityRows: [string, string][] = [
    ["Tanınmayan TİP kodlu kayıt", `${formatNumber(unknownType.length)}${unknownType.length > 0 ? ` (${refList(unknownType, 5)})` : ""}`],
    ["Yön bilgisi belirlenemeyen kayıt", formatNumber(unknownDirection.length)],
    ["Tarih veya saat bilgisi eksik kayıt", formatNumber(missingDate.length)],
    ["Süre bilgisi olmayan kayıt", formatNumber(missingDuration.length)],
    ["Kaynak konumu bulunmayan kayıt", formatNumber(missingLocation.length)],
    ["Aynı dosya içinde tekrar/benzerlik grubundaki kayıt", formatNumber(sameFileDuplicates.length)],
    ["Farklı dosyalarda olası eşleşen kayıt", formatNumber(crossFile.length)],
    ["İşleme alınmayan satır", formatNumber(skippedTotal)],
    ["Reddedilen aday satır", formatNumber(rejectedTotal)],
    ["Açık hata kaydı", formatNumber(investigation.errors.length)],
  ];

  const accountingRows = investigation.files.map((file) => [
    file.fileName,
    formatNumber(file.manifest.ozet.aday_kayit_sayisi),
    formatNumber(file.manifest.ozet.kabul_edilen_kayit_sayisi),
    formatNumber(file.manifest.ozet.inceleme_gerektiren_kayit_sayisi),
    formatNumber(file.manifest.ozet.reddedilen_aday_sayisi),
    formatNumber(
      unitSkipped(file) > 0 ? unitSkipped(file) : file.manifest.ozet.atlanan_satir_sayisi,
    ),
    formatNumber(file.errors.length),
  ]);

  const unitRows = investigation.files.flatMap((file) =>
    file.units.map((unit) => [
      `${file.fileName} · ${unit.name}`,
      formatNumber(unit.rawLineCount),
      formatNumber(unit.candidateLineCount),
      formatNumber(unit.acceptedCount),
      formatNumber(unit.reviewCount),
      formatNumber(unit.rejectedCandidateCount),
      formatNumber(
        unit.skippedReasons.reduce((sum, reason) => sum + reason.count, 0) || unit.skippedLineCount,
      ),
      unit.skippedReasons.length === 0
        ? "—"
        : unit.skippedReasons.map((reason) => `${reason.reasonCode} (${reason.count})`).join(", "),
    ]),
  );

  const reconciliationRows = investigation.files.map((file) => [
    file.fileName,
    file.reportedCount === null ? "Kaynakta bildirilen sayı yok" : formatNumber(file.reportedCount),
    formatNumber(file.recordCount),
    file.reconciliation === "eslesti"
      ? "Eşleşti"
      : file.reconciliation === "farkli"
        ? "Farklı"
        : "Karşılaştırılamadı",
  ]);

  const blocks: Block[] = [
    {
      kind: "paragraph",
      text:
        "Aşağıdaki tablolar incelemenin veri kalitesi durumunu ve kaynak muhasebesini gösterir. " +
        "Ayrıştırıcı tarafından kayıt olarak üretilen satırların tamamı eklerde yer alır; reddedilen " +
        "ve atlanan satırlar kayıt olarak gösterilmez, bu bölümde sayı ve nedeniyle açıklanır.",
    },
    { kind: "table", table: twoColumn(context, "Veri kalitesi göstergeleri", qualityRows) },
    {
      kind: "table",
      table: table(
        context,
        "Dosya bazında kaynak muhasebesi",
        [
          { header: "Dosya", width: 26 },
          { header: "Aday kayıt", width: 12, align: "right" },
          { header: "Kabul", width: 10, align: "right" },
          { header: "İnceleme", width: 10, align: "right" },
          { header: "Reddedilen", width: 12, align: "right" },
          { header: "Atlanan satır", width: 16, align: "right" },
          { header: "Açık hata", width: 14, align: "right" },
        ],
        accountingRows,
        { fontSize: 7.6 },
      ),
    },
    {
      kind: "table",
      table: table(
        context,
        "Kaynak birimi (PDF sayfası / Excel çalışma sayfası) bazında muhasebe",
        [
          { header: "Kaynak birimi", width: 22 },
          { header: "Ham satır", width: 9, align: "right" },
          { header: "Aday", width: 8, align: "right" },
          { header: "Kabul", width: 8, align: "right" },
          { header: "İnceleme", width: 9, align: "right" },
          { header: "Reddedilen", width: 10, align: "right" },
          { header: "Atlanan", width: 9, align: "right" },
          { header: "Atlama nedenleri", width: 25 },
        ],
        unitRows,
        { fontSize: 6.8 },
      ),
    },
    {
      kind: "table",
      table: table(
        context,
        "Bildirilen kayıt sayısı ile hesaplanan sayının karşılaştırılması",
        [
          { header: "Dosya", width: 34 },
          { header: "Kaynakta bildirilen", width: 20, align: "right" },
          { header: "Hesaplanan kayıt", width: 18, align: "right" },
          { header: "Sonuç", width: 28 },
        ],
        reconciliationRows,
        { fontSize: 7.6 },
      ),
    },
  ];

  const noReportedCount = investigation.files.filter((file) => file.reportedCount === null);
  if (noReportedCount.length > 0) {
    blocks.push({
      kind: "paragraph",
      text: `Şu dosyalarda kaynakta bildirilen toplam kayıt sayısı satırı bulunmadığı için sayım karşılaştırması yapılamamıştır: ${noReportedCount.map((file) => file.fileName).join(", ")}.`,
    });
  }

  if (investigation.warnings.length > 0) {
    blocks.push({
      kind: "table",
      table: table(
        context,
        "Ayrıştırma uyarıları ve ilgili kayıtlar",
        [
          { header: "Uyarı kodu", width: 18 },
          { header: "Açıklama", width: 40 },
          { header: "Adet", width: 7, align: "right" },
          { header: "Kayıt referansları", width: 35 },
        ],
        investigation.warnings.map((warning) => [
          warning.code,
          warning.message !== "" ? warning.message : warningMessage(warning.code),
          formatNumber(warning.count),
          refList(
            records.filter((record) => record.warnings.includes(warning.code)),
            6,
          ),
        ]),
        { fontSize: 7 },
      ),
    });
  }

  if (investigation.errors.length > 0) {
    blocks.push({
      kind: "table",
      table: table(
        context,
        "Açık hatalar",
        [
          { header: "Hata kodu", width: 18 },
          { header: "Açıklama", width: 50 },
          { header: "Öneri", width: 32 },
        ],
        investigation.errors.map((error) => [error.code, error.message, error.suggestion]),
        { fontSize: 7.4 },
      ),
    });
  }

  if (missingLocation.length > 0) {
    blocks.push({
      kind: "note",
      title: "Kaynak konumu eksik kayıtlar",
      text: `Şu kayıtlar için kaynak konumu bulunmuyor: ${refList(missingLocation, 20)}. Bu kayıtlar eklerde "Kaynak konumu yok" olarak işaretlenmiştir.`,
      tone: "warning",
    });
  }

  const accountingIssues = investigation.files.flatMap((file) =>
    file.accountingIssues.map((message) => `${file.fileName}: ${message}`),
  );
  if (accountingIssues.length > 0) {
    blocks.push({
      kind: "note",
      title: "Muhasebe tutarsızlığı",
      text: `${accountingIssues.join(" ")} Bu nedenle rapor nihai olarak işaretlenemez.`,
      tone: "warning",
    });
  }

  blocks.push({
    kind: "paragraph",
    text:
      "Tekrar veya benzerlik taşıyan kayıtlar silinmemiş, birleştirilmemiş veya düzeltilmemiştir. Her kayıt kendi " +
      "kaynak konumuyla korunmuş; olası eşleşmeler yalnız işaretlenmiştir. Tekrar uyarısı, grubun sonraki kaydına " +
      "yazılır; gruptaki bütün kayıtlar ayrı satır olarak eklerde yer alır. Bu bölümdeki sayımlar, eklerde listelenen " +
      "kayıt sayısıyla aynı veri kümesinden üretilmiştir.",
  });

  return { id: "kalite", title: "8. Veri kalitesi ve inceleme sınırları", blocks };
}

function sectionConclusion(context: BuildContext): ReportSection {
  const { investigation, options } = context;
  const { totals } = investigation;
  const items: string[] = [];
  items.push(
    `İncelenen ${formatNumber(totals.fileCount)} dosyada toplam ${formatNumber(totals.recordCount)} GSM kaydı bulunmaktadır; bunların ${formatNumber(totals.acceptedCount)} tanesi kabul edilmiş, ${formatNumber(totals.reviewCount)} tanesi incelemeye ayrılmıştır.`,
  );
  for (const line of investigation.lines) {
    items.push(
      `${displayNumber(line.display, line.e164)} hattına ait ${formatNumber(line.recordCount)} kayıt ${operatorLabel(line.operatorIds)} kaynağından okunmuştur; dönem ${period(line.firstRecordAt, line.lastRecordAt)}.`,
    );
  }
  items.push(
    `Kayıtlar ${formatNumber(totals.voiceCount)} sesli arama, ${formatNumber(totals.smsCount)} SMS${totals.mmsCount > 0 ? `, ${formatNumber(totals.mmsCount)} MMS` : ""} kaydından oluşmaktadır.`,
  );
  if (totals.warningCount > 0 || totals.reviewCount > 0) {
    items.push(
      `Bölüm 8'de gösterilen ${formatNumber(totals.warningCount)} uyarı ve ${formatNumber(totals.reviewCount)} inceleme durumundaki kayıt, incelemenin sınırlarını oluşturmaktadır.`,
    );
  }
  if (options.scope !== "yeterli") {
    items.push(
      "Görevlendirme kapsamı hakkındaki tereddüt giderilmediğinden bu rapor teknik inceleme taslağı niteliğindedir.",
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
          "Bu rapor, bilirkişinin kişisel inceleme, mesleki değerlendirme ve imza sorumluluğunu ortadan " +
          "kaldırmaz. Eklerde yer alan dökümler, incelemenin denetlenebilirliğini sağlamak için bütün " +
          "kayıtları kaynak konumlarıyla birlikte içerir.",
      },
    ],
  };
}

function buildAnnexes(context: BuildContext): AnnexGroup[] {
  const { investigation } = context;
  const groups: AnnexGroup[] = [];
  const columns: TableColumn[] = [
    { header: "Kayıt ref.", width: 8.5 },
    { header: "İncelenen hat", width: 10 },
    { header: "Operatör", width: 6.5 },
    { header: "Tarih ve saat", width: 10.5 },
    { header: "Kayıt türü", width: 8 },
    { header: "Ham kod (TİP/Yön)", width: 5.5 },
    { header: "Yön", width: 6.5 },
    { header: "Arayan", width: 10 },
    { header: "Aranan", width: 10 },
    { header: "Süre", width: 5 },
    { header: "Durum", width: 7 },
    { header: "Uyarı", width: 8 },
    { header: "Kaynak dosya", width: 9 },
    { header: "Kaynak konumu", width: 7 },
  ];

  let annexIndex = 0;
  for (const line of investigation.lines) {
    const lineRecords = investigation.records.filter((record) => record.lineKey === line.key);
    const fileIds = [...new Set(lineRecords.map((record) => record.fileId))];
    for (const fileId of fileIds) {
      const fileRecords = lineRecords.filter((record) => record.fileId === fileId);
      const file = investigation.files.find((entry) => entry.fileId === fileId);
      annexIndex += 1;
      const label = String.fromCharCode(64 + Math.min(annexIndex, 26));
      // Ek dökümünde yalnız kaydı incelemeye taşıyan uyarılar gösterilir; bilgi
      // kodları yöntem ve veri kalitesi bölümünde açıklanır.
      const blockingWarnings = (record: GsmRecord): string[] =>
        record.warnings.filter((code) => isBlockingWarning(code));
      const legendCodes = [...new Set(fileRecords.flatMap(blockingWarnings))].sort();
      groups.push({
        id: `ek-${annexIndex}`,
        title: `Ek-1.${label} — ${displayNumber(line.display, line.e164)} hattı / ${file?.fileName ?? fileId}`,
        intro:
          `Bu ekte ${displayNumber(line.display, line.e164)} hattına ait, ${file?.fileName ?? fileId} dosyasından okunan ` +
          `${formatNumber(fileRecords.length)} kayıt kaynak sırasıyla gösterilmiştir. Kayıt referansları rapor içinde ` +
          "tektir ve Bölüm 8'deki uyarı listeleriyle eşleşir. Kayıtlar silinmemiş veya düzeltilmemiştir.",
        columns,
        rows: fileRecords.map((record) => [
          record.ref,
          displayNumber(line.display, line.e164),
          OPERATOR_LABELS[record.operator],
          formatDateTimeOrRaw(record.localStart, record.rawStart),
          RECORD_TYPE_LABELS[record.recordType],
          `${record.rawTypeCode ?? "—"} / ${record.rawDirectionCode ?? "—"}`,
          DIRECTION_LABELS[record.direction],
          record.callerRaw ?? record.callerE164 ?? "—",
          record.calleeRaw ?? record.calleeE164 ?? "—",
          formatSecondsShort(record.durationSeconds, record.durationRaw),
          record.status === "kabul" ? "Kabul" : "İnceleme",
          blockingWarnings(record).length === 0 ? "—" : blockingWarnings(record).join(", "),
          file?.fileName ?? record.fileId,
          sourceLocation(record),
        ]),
        legend: legendCodes.map((code) => ({ code, text: warningMessage(code) })),
      });
    }
  }
  return groups;
}

function buildToc(sections: ReportSection[], annexes: AnnexGroup[]): TocEntry[] {
  const entries: TocEntry[] = sections.map((section) => ({
    id: section.id,
    title: section.title,
    level: 1,
  }));
  entries.push({ id: "ekler", title: "Ekler — Ayrıntılı GSM kayıt dökümleri", level: 1 });
  for (const annex of annexes) {
    entries.push({ id: annex.id, title: annex.title, level: 2 });
  }
  return entries;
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
  });
  const context: BuildContext = {
    investigation,
    options,
    finality,
    tableNo: 0,
    chartNo: 0,
  };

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
  ];
  const annexes = buildAnnexes(context);

  const generatedAtDisplay =
    formatLocalDateTime(options.generatedAt.toISOString().replace("Z", "")) ??
    options.generatedAt.toISOString();

  return {
    meta: {
      title: REPORT_TITLE,
      subtitle: REPORT_SUBTITLE,
      fullTitle: REPORT_FULL_TITLE,
      statusLabel: finality.statusLabel,
      isFinal: finality.canBeFinal,
      generatedAtDisplay,
      authorityLabel: valueOrMissing(options.info.issuingAuthority),
      caseNumberLabel: valueOrMissing(options.info.caseNumber),
      authorName: finality.canBeFinal ? options.info.expertName : null,
      anonymized: false,
    },
    cover: buildCover(context),
    toc: buildToc(sections, annexes),
    sections,
    annexes,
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

export { MISSING_MARK };
