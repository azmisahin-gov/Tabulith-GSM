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
} from "../domain/labels";
import { displayNumber } from "../domain/keys";
import { durationStats, monthlyBuckets } from "../domain/stats";
import { missingOfficialFields, evaluateFinality } from "../domain/official";
import type {
  GsmRecord,
  Investigation,
  LineSummary,
  OfficialInfo,
  ParsedFile,
  ScopeAssessment,
} from "../domain/types";
import {
  valueOrMissing,
  type AnnexGroup,
  type Block,
  type ReportModel,
  type ReportSection,
  type ReportTable,
  type TableColumn,
} from "./types";

export const REPORT_TITLE = "BİLİRKİŞİ RAPORU — GSM HABERLEŞME KAYITLARININ TEKNİK İNCELENMESİ";
export const REPORT_SUBTITLE = "GSM Kayıtları Teknik İnceleme ve Raporlama";

/** Bilirkişilik Yönetmeliği m. 51/54 kapsamında kullanıcıya ve rapora yazılan uyarı. */
export const SCOPE_WARNING =
  "Görevlendirme metninde incelemenin kapsamı ve cevaplanması gereken özel teknik sorular " +
  "ayrıntılı olarak belirtilmemiştir. Bilirkişilik Yönetmeliği'nin 51. ve 54. maddeleri ile " +
  "Bilirkişilik Daire Başkanlığının rehber ilkeleri çerçevesinde, görev sınırları hakkında " +
  "tereddüt bulunması hâlinde görevlendiren merciden yazılı açıklama istenmesi değerlendirilmelidir.";

export const NO_INTERPRETATION_NOTE =
  "Bu raporda kişiler arasındaki sosyal ilişki, suç, suçluluk, kimlik, konum veya davranış " +
  "hakkında değerlendirme yapılmamıştır. Yalnızca yüklenen belgelerdeki kayıtların teknik " +
  "envanteri ve dökümü sunulmuştur.";

export interface ReportOptions {
  info: OfficialInfo;
  scope: ScopeAssessment;
  linesConfirmed: boolean;
  generatedAt: Date;
  includeCharts?: boolean;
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
    const sheet = record.sheetName ?? (record.sheetIndex === null ? "" : `Sayfa ${record.sheetIndex + 1}`);
    return `${sheet} satır ${record.rowNumber}`;
  }
  return "Kaynak konumu yok";
}

function table(columns: TableColumn[], rows: string[][], options: Partial<ReportTable> = {}): ReportTable {
  return { columns, rows, repeatHeader: true, ...options };
}

function twoColumnTable(rows: [string, string][], caption?: string): ReportTable {
  return table(
    [
      { header: "Gösterge", width: 58 },
      { header: "Değer", width: 42, align: "right" },
    ],
    rows,
    caption === undefined ? {} : { caption },
  );
}

function fileSheetLabel(file: ParsedFile): string {
  if (file.format === "pdf") {
    return file.pageCount === null ? "PDF" : `${formatNumber(file.pageCount)} sayfa`;
  }
  return file.sheetCount === null ? "XLSX" : `${formatNumber(file.sheetCount)} çalışma sayfası`;
}

function fileNameOf(files: readonly ParsedFile[], fileId: string): string {
  return files.find((file) => file.fileId === fileId)?.fileName ?? fileId;
}

function operatorLabel(operators: readonly string[]): string {
  return operators
    .map((operator) => OPERATOR_LABELS[operator as keyof typeof OPERATOR_LABELS] ?? operator)
    .join(", ");
}

function buildCover(investigation: Investigation, options: ReportOptions): ReportModel["cover"] {
  const { info } = options;
  const fields = [
    { label: "Görevlendiren merci", value: info.issuingAuthority },
    { label: "Dosya numarası", value: info.caseNumber },
    { label: "Taraf bilgileri", value: info.parties },
    { label: "Görevlendirme tarihi", value: info.assignmentDate },
    { label: "Görevlendirme süresi", value: info.assignmentDeadline },
    {
      label: "İnceleme konusu",
      value: info.mandateText,
    },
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
  notices.push(
    `İncelenen belge sayısı: ${formatNumber(investigation.totals.fileCount)}; okunan kayıt sayısı: ${formatNumber(investigation.totals.recordCount)}; incelenen hat sayısı: ${formatNumber(investigation.totals.lineCount)}.`,
  );
  if (options.scope !== "yeterli") {
    notices.push(
      "Görevlendirme kapsamına ilişkin tereddüt giderilmediği için bu belge teknik inceleme taslağıdır; nihai rapor olarak onaylanmış sayılmaz.",
    );
  }
  const missing = missingOfficialFields(info);
  if (missing.length > 0) {
    notices.push(`Eksik resmî bilgi: ${missing.map((field) => field.label).join(", ")}.`);
  }
  return { fields, notices };
}

function sectionMandate(options: ReportOptions): ReportSection {
  const { info, scope } = options;
  const blocks: Block[] = [];

  blocks.push({
    kind: "paragraph",
    text: "Görevlendirme yazısında incelemenin konusu aşağıdaki şekilde belirtilmiştir. Bu ifade değiştirilmeden aktarılmıştır.",
  });
  blocks.push({
    kind: "note",
    title: "Görevlendirme metni (aynen)",
    text: valueOrMissing(info.mandateText),
    tone: info.mandateText === null ? "warning" : "info",
  });
  blocks.push({
    kind: "paragraph",
    text:
      "Bu incelemede yalnızca yüklenen belgelerde bulunan GSM kayıtları teknik olarak incelenmiştir. " +
      "İnceleme; kayıtların sayılması, sınıflandırılması, tarih aralığının belirlenmesi, hat bazında " +
      "gruplanması ve kaynak konumlarının (dosya, PDF sayfası, Excel çalışma sayfası ve satırı) " +
      "korunmasıyla sınırlıdır.",
  });
  blocks.push({
    kind: "list",
    ordered: true,
    items: [
      "Belgelerde bulunan kayıtların tamamı okunmuş, hiçbir kayıt sessizce atlanmamıştır.",
      "Kayıt türü ve yön bilgisi yalnız kullanılan operatör profilinin kod sözlüğüne göre atanmıştır.",
      "Mahkemenin yazmadığı bir soru oluşturulmamış, görevlendirme metni genişletilmemiştir.",
      "Kişiler arasındaki ilişki, suç, kimlik veya konum değerlendirmesi yapılmamıştır.",
    ],
  });

  if (scope !== "yeterli") {
    blocks.push({ kind: "note", title: "Görev kapsamı hakkında uyarı", text: SCOPE_WARNING, tone: "warning" });
  } else {
    blocks.push({
      kind: "note",
      title: "Görev kapsamı değerlendirmesi",
      text:
        "Bilirkişi, görevlendirme metnindeki inceleme konusunun mevcut belgelerle yapılabilecek teknik " +
        "inceleme için yeterli olduğunu değerlendirmiştir. Bu değerlendirme bilirkişinin kendi " +
        "takdirine dayanır; görevlendiren merciin hukuki nitelendirmesi değildir.",
      tone: "info",
    });
  }
  return { id: "gorevlendirme", title: "1. Görevlendirme ve incelemenin konusu", blocks };
}

function sectionDocuments(investigation: Investigation): ReportSection {
  const rows = investigation.files.map((file) => [
    file.fileName,
    file.operatorLabel,
    file.format.toUpperCase(),
    formatBytes(file.sizeBytes),
    fileSheetLabel(file),
    displayNumber(file.detection.value, file.detection.e164),
    formatNumber(file.recordCount),
  ]);

  const hashRows = investigation.files.map((file) => [file.fileName, file.sha256]);

  return {
    id: "belgeler",
    title: "2. İncelenen belgeler",
    blocks: [
      {
        kind: "paragraph",
        text: "İncelemeye konu belgeler aşağıda ayrı ayrı gösterilmiştir. Her belge kendi operatör profiliyle okunmuş ve kayıtları ayrı tutulmuştur.",
      },
      {
        kind: "table",
        table: table(
          [
            { header: "Dosya adı", width: 26 },
            { header: "Operatör", width: 13 },
            { header: "Biçim", width: 8, align: "center" },
            { header: "Boyut", width: 11, align: "right" },
            { header: "Kapsam", width: 13 },
            { header: "Tespit edilen hat", width: 17 },
            { header: "Okunan kayıt", width: 12, align: "right" },
          ],
          rows,
          { caption: "Tablo 1 — İncelenen belgeler" },
        ),
      },
      {
        kind: "table",
        table: table(
          [
            { header: "Dosya adı", width: 40 },
            { header: "SHA-256", width: 60 },
          ],
          hashRows,
          { caption: "Tablo 2 — Dosya özetleri (SHA-256)" },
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

function sectionMethod(investigation: Investigation): ReportSection {
  const packageList = investigation.sdkPackages
    .map((entry) => `${entry.name} ${entry.version}`)
    .join(", ");

  const uniqueProfiles = investigation.files.filter(
    (file, index, files) => files.findIndex((entry) => entry.profileId === file.profileId) === index,
  );
  const uniqueOperators = investigation.files.filter(
    (file, index, files) => files.findIndex((entry) => entry.operator === file.operator) === index,
  );

  const profileRows = uniqueProfiles.map((file) => [
    file.operatorLabel,
    file.profileId,
    file.profileVersion,
    file.dictionaryId,
    file.dictionaryVersion,
    file.timezone ?? "—",
    TIMEZONE_SOURCE_LABELS[file.timezoneSource],
  ]);

  const mappingRows = uniqueOperators.map((file) => [
    file.operatorLabel,
    file.format === "pdf"
      ? "TİP, ARAYAN, ARANAN, YÖNLENDİRME, TARİH/SAAT, SÜRE"
      : "Tip, Arayan, Aranan, Tarih-zaman, Süre",
    "Ham TİP kodu → kayıt türü ve yön; ARAYAN/ARANAN → taraf alanları; TARİH/SAAT → başlangıç zamanı; SÜRE → saniye",
  ]);

  const ocrFiles = investigation.files.filter((file) =>
    file.units.some((unit) => unit.ocrUsed),
  );

  const blocks: Block[] = [
    {
      kind: "paragraph",
      text: `İnceleme, Tabulith SDK ${investigation.sdkRelease} sürümüyle tarayıcı içinde yapılmıştır. Kullanılan paketler: ${packageList}.`,
    },
    {
      kind: "table",
      table: table(
        [
          { header: "Operatör", width: 16 },
          { header: "Profil kimliği", width: 20 },
          { header: "Profil sürümü", width: 12, align: "center" },
          { header: "Sözlük kimliği", width: 20 },
          { header: "Sözlük sürümü", width: 12, align: "center" },
          { header: "Saat dilimi", width: 16 },
          { header: "Saat dilimi kaynağı", width: 16 },
        ],
        profileRows,
        { caption: "Tablo 3 — Kullanılan operatör profilleri ve sözlük sürümleri" },
      ),
    },
    {
      kind: "paragraph",
      text:
        "Paket sürümü, profil sürümü ve kod sözlüğü sürümü ayrı kavramlardır. Tablodaki profil ve sözlük " +
        "sürümleri doğrudan kullanılan profil nesnesinden okunmuştur.",
    },
    {
      kind: "table",
      table: table(
        [
          { header: "Dosya", width: 28 },
          { header: "Saat dilimi", width: 17 },
          { header: "Kaynak", width: 15 },
          { header: "Açıklama", width: 40 },
        ],
        investigation.files.map((file) => [
          file.fileName,
          file.timezone ?? "—",
          TIMEZONE_SOURCE_LABELS[file.timezoneSource],
          file.timezoneNote,
        ]),
        { caption: "Tablo 5 — Saat dilimi bilgisinin kaynağı" },
      ),
    },
    {
      kind: "list",
      ordered: true,
      items: [
        "Dosyalar kullanıcının cihazında, tarayıcı belleğinde okunmuştur; hiçbir dosya bir sunucuya gönderilmemiştir.",
        "PDF dosyalarının metin katmanı okunmuştur. PDF.js metin katmanı, kelime koordinatları ve satır gruplaması kullanılarak satırlar sütunlara ayrılmıştır.",
        "XLSX dosyaları salt okunur biçimde açılmış, hücre formülleri çalıştırılmamıştır.",
        ocrFiles.length === 0
          ? "İncelenen belgelerde OCR (optik karakter tanıma) kullanılmamıştır."
          : `OCR yalnız metin katmanı yetersiz olan ${ocrFiles.length} dosyada kullanılmıştır; OCR ile üretilen kayıtlar ayrıca inceleme durumuna ayrılmıştır.`,
        "Kayıt türü ve yön, yalnız profil sözlüğünde tanımlı TİP kodlarına göre atanmıştır. Sözlükte bulunmayan kodlar tahmin edilmemiş, tür ve yön 'bilinmiyor' olarak bırakılmıştır.",
        "Tarih ve saat, profilde tanımlı biçim ve saat dilimine göre yorumlanmış; ham değer korunmuştur.",
        "Süre, profilde tanımlı biçime göre saniyeye çevrilmiş; ham değer korunmuştur.",
        "Her kaydın kaynak konumu (dosya, PDF sayfası ve satır sırası, XLSX çalışma sayfası ve satır numarası) korunmuştur.",
        "Okunamayan satırlar, tanınmayan kodlar ve yönü belirlenemeyen kayıtlar silinmemiş; ayrı sayılmış ve raporun veri kalitesi bölümünde gösterilmiştir.",
      ],
    },
    {
      kind: "table",
      table: table(
        [
          { header: "Operatör", width: 16 },
          { header: "Kaynak sütunları", width: 38 },
          { header: "Ortak kayıt alanlarına dönüşüm", width: 46 },
        ],
        mappingRows,
        { caption: "Tablo 4 — Kaynak alanlarının ortak kayıt alanlarına eşlenmesi" },
      ),
    },
    {
      kind: "paragraph",
      text:
        "Telefon numaraları ham biçimiyle korunmuştur. Numaranın başındaki sıfırlar kaldırılmamış, kaynakta " +
        "bulunmayan ülke kodu eklenmemiş ve numara yeniden yazılmamıştır. E.164 karşılığı yalnız numara " +
        "planına göre doğrulanabildiğinde üretilmiştir.",
    },
  ];

  return { id: "yontem", title: "3. İnceleme yöntemi", blocks };
}

function sectionSummary(investigation: Investigation, options: ReportOptions): ReportSection {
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
    { kind: "table", table: twoColumnTable(rows, "Tablo 6 — Genel inceleme özeti") },
  ];

  if (options.includeCharts !== false) {
    blocks.push({
      kind: "chart",
      chart: {
        kind: "bar",
        title: "Grafik 1 — Hat bazında kayıt sayıları",
        unit: "kayıt",
        items: investigation.lines.map((line) => ({
          label: displayNumber(line.display, line.e164),
          value: line.recordCount,
        })),
      },
    });
    blocks.push({
      kind: "chart",
      chart: {
        kind: "bar",
        title: "Grafik 2 — Kayıt türlerine göre dağılım",
        unit: "kayıt",
        items: typeDistribution(investigation),
      },
    });
    const directionItems = directionDistribution(investigation);
    if (directionItems.length > 0) {
      blocks.push({
        kind: "chart",
        chart: {
          kind: "bar",
          title: "Grafik 3 — Kaynakta yön bilgisi bulunan kayıtların dağılımı",
          unit: "kayıt",
          items: directionItems,
          note: "Yalnız kaynakta yön bilgisi bulunan kayıtlar gösterilmiştir.",
        },
      });
    }
    const monthly = monthlyBuckets(investigation.records);
    if (monthly.buckets.length > 1) {
      blocks.push({
        kind: "chart",
        chart: {
          kind: "bar",
          title: "Grafik 4 — Aylara göre kayıt yoğunluğu",
          unit: "kayıt",
          items: monthly.buckets.map((bucket) => ({
            label: formatMonth(bucket.key),
            value: bucket.count,
          })),
          ...(monthly.undated > 0
            ? { note: `Tarihi okunamayan ${formatNumber(monthly.undated)} kayıt grafiğe dahil edilmemiştir.` }
            : {}),
        },
      });
    }
  }

  return { id: "ozet", title: "4. Genel inceleme özeti", blocks };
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

function lineTypeTable(line: LineSummary): ReportTable {
  const rows = Object.entries(line.typeCounts)
    .sort((left, right) => right[1] - left[1])
    .map(([type, count]) => [
      RECORD_TYPE_LABELS[type as keyof typeof RECORD_TYPE_LABELS] ?? type,
      formatNumber(count),
      pct(count, line.recordCount),
    ]);
  return table(
    [
      { header: "Kayıt türü", width: 55 },
      { header: "Kayıt sayısı", width: 25, align: "right" },
      { header: "Oran", width: 20, align: "right" },
    ],
    rows,
    { repeatHeader: true },
  );
}

function lineDirectionTable(line: LineSummary): ReportTable {
  const rows = Object.entries(line.directionCounts)
    .sort((left, right) => right[1] - left[1])
    .map(([direction, count]) => [
      DIRECTION_LABELS[direction as keyof typeof DIRECTION_LABELS] ?? direction,
      formatNumber(count),
      pct(count, line.recordCount),
    ]);
  return table(
    [
      { header: "Yön", width: 55 },
      { header: "Kayıt sayısı", width: 25, align: "right" },
      { header: "Oran", width: 20, align: "right" },
    ],
    rows,
    { repeatHeader: true },
  );
}

function sectionLines(investigation: Investigation): ReportSection {
  const blocks: Block[] = [
    {
      kind: "paragraph",
      text: "Her incelenen GSM hattı ayrı bir alt bölümde gösterilmiştir. Hatlar birbirine karıştırılmamış; kayıtlar yalnız kendi kaynak dosyalarına bağlı olarak sunulmuştur.",
    },
  ];

  investigation.lines.forEach((line, index) => {
    const files = line.fileIds.map((fileId) => fileNameOf(investigation.files, fileId));
    const duration = durationStats(
      investigation.records.filter((record) => record.lineKey === line.key),
    );
    blocks.push({
      kind: "subheading",
      text: `5.${index + 1} Hat: ${displayNumber(line.display, line.e164)}`,
    });
    blocks.push({
      kind: "table",
      table: twoColumnTable(
        [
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
              : `Toplam ${formatNumber(duration.totalSeconds)} sn; ortalama ${formatNumber(Math.round(duration.averageSeconds))} sn; en kısa ${formatNumber(duration.minSeconds)} sn; en uzun ${formatNumber(duration.maxSeconds)} sn (${formatNumber(duration.count)} kayıt)`,
          ],
          ["Yönü belirlenemeyen kayıt", formatNumber(line.unknownDirectionCount)],
        ],
        `Tablo 7.${index + 1} — ${displayNumber(line.display, line.e164)} hattı özeti`,
      ),
    });
    blocks.push({
      kind: "table",
      table: { ...lineTypeTable(line), caption: `Tablo 7.${index + 1}a — Kayıt türlerine göre dağılım` },
    });
    blocks.push({
      kind: "table",
      table: {
        ...lineDirectionTable(line),
        caption: `Tablo 7.${index + 1}b — Yönlere göre dağılım`,
      },
    });
    if (line.reviewCount > 0) {
      blocks.push({
        kind: "note",
        title: "İnceleme uyarısı",
        text: `Bu hatta ${formatNumber(line.reviewCount)} kayıt inceleme durumundadır; nedenleri veri kalitesi bölümünde ve ek dökümde gösterilmiştir.`,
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

  return { id: "hatlar", title: "5. GSM hattı bazında inceleme", blocks };
}

function sectionEvaluation(investigation: Investigation): ReportSection {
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
      `${formatNumber(totals.unknownDirectionCount)} kaydın yönü kullanılan profil sözlüğünde belirlenemediği için "bilinmiyor" olarak bırakılmıştır.`,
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
    items.push(
      `Toplam ${formatNumber(totals.reviewCount)} kayıt veri kalitesi nedeniyle inceleme durumundadır.`,
    );
  }
  if (totals.callerMismatchCount > 0) {
    items.push(
      `${formatNumber(totals.callerMismatchCount)} kayıtta arayan alanı, dosya için belirlenen incelenen hattan farklıdır; bu kayıtlar silinmemiş, olduğu gibi gösterilmiştir.`,
    );
  }

  return {
    id: "degerlendirme",
    title: "6. Teknik değerlendirme",
    blocks: [
      {
        kind: "paragraph",
        text: "Aşağıdaki tespitler yalnızca incelenen belgelerden doğrulanabilen teknik olgulara dayanır.",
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

function sectionQuality(investigation: Investigation): ReportSection {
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
  const skippedTotal = investigation.files.reduce(
    (sum, file) => sum + file.manifest.ozet.atlanan_satir_sayisi,
    0,
  );
  const rejectedTotal = investigation.files.reduce(
    (sum, file) => sum + file.manifest.ozet.reddedilen_aday_sayisi,
    0,
  );
  const errorCount = investigation.errors.length;
  const unreadableUnits = investigation.files.reduce(
    (sum, file) => sum + file.units.filter((unit) => unit.rawLineCount === 0).length,
    0,
  );

  const qualityRows: [string, string][] = [
    ["Okunamayan dosya veya sayfa", formatNumber(unreadableUnits)],
    ["Açık hata kaydı", formatNumber(errorCount)],
    ["Tanınmayan TİP kodlu kayıt", formatNumber(unknownType.length)],
    ["Yön bilgisi belirlenemeyen kayıt", formatNumber(unknownDirection.length)],
    ["Tarih veya saat bilgisi eksik kayıt", formatNumber(missingDate.length)],
    ["Süre bilgisi olmayan kayıt", formatNumber(missingDuration.length)],
    ["Kaynak konumu bulunmayan kayıt", formatNumber(missingLocation.length)],
    ["Aynı dosya içinde tekrar/benzerlik grubundaki kayıt", formatNumber(sameFileDuplicates.length)],
    ["Farklı dosyalarda olası eşleşen kayıt", formatNumber(crossFile.length)],
    ["İşleme alınmayan satır", formatNumber(skippedTotal)],
    ["Reddedilen aday satır", formatNumber(rejectedTotal)],
  ];

  const accountingRows = investigation.files.map((file) => [
    file.fileName,
    formatNumber(file.manifest.ozet.aday_kayit_sayisi),
    formatNumber(file.manifest.ozet.kabul_edilen_kayit_sayisi),
    formatNumber(file.manifest.ozet.inceleme_gerektiren_kayit_sayisi),
    formatNumber(file.manifest.ozet.reddedilen_aday_sayisi),
    formatNumber(file.manifest.ozet.atlanan_satir_sayisi),
  ]);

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
      text: "Aşağıdaki tablolar incelemenin veri kalitesi durumunu ve sınırlarını gösterir. Hiçbir kayıt sessizce atlanmamıştır; atlanan ve reddedilen satırlar sayılmıştır.",
    },
    { kind: "table", table: twoColumnTable(qualityRows, "Tablo 8 — Veri kalitesi göstergeleri") },
    {
      kind: "table",
      table: table(
        [
          { header: "Dosya", width: 30 },
          { header: "Aday kayıt", width: 14, align: "right" },
          { header: "Kabul", width: 12, align: "right" },
          { header: "İnceleme", width: 12, align: "right" },
          { header: "Reddedilen", width: 14, align: "right" },
          { header: "Atlanan satır", width: 18, align: "right" },
        ],
        accountingRows,
        { caption: "Tablo 9 — Dosya bazında kaynak muhasebesi" },
      ),
    },
    {
      kind: "table",
      table: table(
        [
          { header: "Dosya", width: 34 },
          { header: "Kaynakta bildirilen", width: 20, align: "right" },
          { header: "Hesaplanan kayıt", width: 18, align: "right" },
          { header: "Sonuç", width: 28 },
        ],
        reconciliationRows,
        { caption: "Tablo 10 — Bildirilen kayıt sayısı ile hesaplanan sayının karşılaştırılması" },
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
        [
          { header: "Uyarı kodu", width: 22 },
          { header: "Açıklama", width: 62 },
          { header: "Adet", width: 16, align: "right" },
        ],
        investigation.warnings.map((warning) => [
          warning.code,
          warning.message,
          formatNumber(warning.count),
        ]),
        { caption: "Tablo 11 — Ayrıştırma uyarıları" },
      ),
    });
  }

  if (investigation.errors.length > 0) {
    blocks.push({
      kind: "table",
      table: table(
        [
          { header: "Hata kodu", width: 20 },
          { header: "Açıklama", width: 50 },
          { header: "Öneri", width: 30 },
        ],
        investigation.errors.map((error) => [error.code, error.message, error.suggestion]),
        { caption: "Tablo 12 — Açık hatalar" },
      ),
    });
  }

  blocks.push({
    kind: "paragraph",
    text:
      "Tekrar veya benzerlik taşıyan kayıtlar silinmemiş, birleştirilmemiş veya düzeltilmemiştir. Her kayıt kendi " +
      "kaynak konumuyla korunmuş; olası eşleşmeler yalnız işaretlenmiştir.",
  });

  return { id: "kalite", title: "7. Veri kalitesi ve inceleme sınırları", blocks };
}

function sectionConclusion(investigation: Investigation, options: ReportOptions): ReportSection {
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
      `Veri kalitesi bölümünde gösterilen ${formatNumber(totals.warningCount)} uyarı ve ${formatNumber(totals.reviewCount)} inceleme durumundaki kayıt, incelemenin sınırlarını oluşturmaktadır.`,
    );
  }
  if (options.scope !== "yeterli") {
    items.push(
      "Görevlendirme kapsamı hakkındaki tereddüt giderilmediğinden bu rapor teknik inceleme taslağı niteliğindedir.",
    );
  }

  return {
    id: "sonuc",
    title: "8. Gerekçeli teknik sonuç",
    blocks: [
      {
        kind: "paragraph",
        text: "Yukarıdaki teknik incelemelerin sonucu aşağıda özetlenmiştir. Hukuki nitelendirme veya suç değerlendirmesi yapılmamıştır.",
      },
      { kind: "list", items },
      {
        kind: "paragraph",
        text:
          "Bu rapor, bilirkişinin kişisel inceleme, mesleki değerlendirme ve imza sorumluluğunu ortadan " +
          "kaldırmaz. Raporun eklerinde yer alan dökümler, incelemenin denetlenebilirliğini sağlamak için " +
          "bütün kayıtları kaynak konumlarıyla birlikte içerir.",
      },
    ],
  };
}

function buildAnnexes(investigation: Investigation): AnnexGroup[] {
  const groups: AnnexGroup[] = [];
  const columns: TableColumn[] = [
    { header: "Sıra", width: 4 },
    { header: "İncelenen hat", width: 9.5 },
    { header: "Operatör", width: 6 },
    { header: "Tarih ve saat", width: 11 },
    { header: "Kayıt türü", width: 8.5 },
    { header: "Ham TİP", width: 5 },
    { header: "Yön", width: 6.5 },
    { header: "Arayan", width: 10 },
    { header: "Aranan", width: 10 },
    { header: "Süre", width: 6.5 },
    { header: "Kaynak dosya", width: 15 },
    { header: "Kaynak konumu", width: 7.5 },
  ];

  let annexIndex = 0;
  for (const line of investigation.lines) {
    const lineRecords = investigation.records.filter((record) => record.lineKey === line.key);
    const fileIds = [...new Set(lineRecords.map((record) => record.fileId))];
    for (const fileId of fileIds) {
      const fileRecords = lineRecords
        .filter((record) => record.fileId === fileId)
        .sort((left, right) => {
          const leftTime = left.localStart ?? "";
          const rightTime = right.localStart ?? "";
          if (leftTime !== rightTime) return leftTime < rightTime ? -1 : 1;
          return (left.rowNumber ?? left.pageLineNumber ?? 0) - (right.rowNumber ?? right.pageLineNumber ?? 0);
        });
      const file = investigation.files.find((entry) => entry.fileId === fileId);
      annexIndex += 1;
      const label = String.fromCharCode(64 + Math.min(annexIndex, 26));
      groups.push({
        id: `ek-${annexIndex}`,
        title: `Ek-1.${label} — ${displayNumber(line.display, line.e164)} hattı / ${file?.fileName ?? fileId}`,
        intro:
          `Bu ekte ${displayNumber(line.display, line.e164)} hattına ait, ${file?.fileName ?? fileId} dosyasından okunan ` +
          `${formatNumber(fileRecords.length)} kayıt kronolojik sırada gösterilmiştir. Kayıtlar silinmemiş veya düzeltilmemiştir.`,
        columns,
        rows: fileRecords.map((record, index) => [
          String(index + 1),
          displayNumber(line.display, line.e164),
          OPERATOR_LABELS[record.operator],
          formatDateTimeOrRaw(record.localStart, record.rawStart),
          RECORD_TYPE_LABELS[record.recordType],
          record.rawTypeCode ?? "—",
          DIRECTION_LABELS[record.direction],
          record.callerRaw ?? record.callerE164 ?? "—",
          record.calleeRaw ?? record.calleeE164 ?? "—",
          formatSecondsShort(record.durationSeconds, record.durationRaw),
          file?.fileName ?? record.fileId,
          sourceLocation(record),
        ]),
      });
    }
  }
  return groups;
}

export function buildReportModel(investigation: Investigation, options: ReportOptions): ReportModel {
  const finality = evaluateFinality({
    info: options.info,
    scope: options.scope,
    linesConfirmed: options.linesConfirmed,
  });
  const generatedAtDisplay = formatLocalDateTime(options.generatedAt.toISOString().replace("Z", "")) ??
    options.generatedAt.toISOString();

  const sections: ReportSection[] = [
    sectionMandate(options),
    sectionDocuments(investigation),
    sectionMethod(investigation),
    sectionSummary(investigation, options),
    sectionLines(investigation),
    sectionEvaluation(investigation),
    sectionQuality(investigation),
    sectionConclusion(investigation, options),
  ];

  return {
    meta: {
      title: REPORT_TITLE,
      subtitle: REPORT_SUBTITLE,
      statusLabel: finality.statusLabel,
      isDraft: !finality.canBeFinal,
      generatedAtIso: options.generatedAt.toISOString(),
      generatedAtDisplay,
      appVersion: investigation.appVersion,
      sdkRelease: investigation.sdkRelease,
      sdkPackages: investigation.sdkPackages,
      authorityLabel: valueOrMissing(options.info.issuingAuthority),
      caseNumberLabel: valueOrMissing(options.info.caseNumber),
    },
    cover: buildCover(investigation, options),
    sections,
    annexes: buildAnnexes(investigation),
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
