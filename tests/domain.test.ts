import { describe, expect, it } from "vitest";
import { detectTargetLine, applyLineOverride, buildLineSummaries } from "../src/domain/lines";
import { lineKeyOf } from "../src/domain/keys";
import { markCrossFileMatches } from "../src/domain/records";
import { extractMandateSuggestions } from "../src/domain/mandate";
import { evaluateFinality, missingOfficialFields } from "../src/domain/official";
import { buildCrossFileDataset, buildSmallDataset } from "./fixtures/dataset";
import { parseDataset } from "./helpers/parse";
import type { GsmRecord, OfficialInfo, ParsedFile } from "../src/domain/types";
import { EMPTY_EXPERT_REVIEW, EMPTY_OFFICIAL_INFO } from "../src/domain/types";

describe("Numara biçimi ve hat eşleşmesi", () => {
  it("farklı yazılan aynı numara tek anahtara indirgenir", () => {
    expect(lineKeyOf("05322000185", null)).toBe("5322000185");
    expect(lineKeyOf("5322000185", null)).toBe("5322000185");
    expect(lineKeyOf("+905322000185", null)).toBe("5322000185");
    expect(lineKeyOf("0532 200 01 85", null)).toBe("5322000185");
    expect(lineKeyOf(null, "+905322000185")).toBe("5322000185");
  });
});

describe("Hedef hat tespiti", () => {
  it("tüm kayıtlarda aynı arayan varsa yüksek güven verir", () => {
    const detection = detectTargetLine(
      [
        { raw: "05551110001", e164: "+905551110001" },
        { raw: "05551110001", e164: "+905551110001" },
      ],
      "turkcell",
    );
    expect(detection.confidence).toBe("yuksek");
    expect(detection.key).toBe("5551110001");
    expect(detection.e164).toBe("+905551110001");
    expect(detection.coverage).toBe(1);
    expect(detection.basis).toContain("ARAYAN");
  });

  it("karşı numarayı hedef hat saymaz", () => {
    const detection = detectTargetLine(
      [
        { raw: "05551110001", e164: "+905551110001" },
        { raw: "05552220002", e164: "+905552220002" },
        { raw: "05552220002", e164: "+905552220002" },
        { raw: "05552220002", e164: "+905552220002" },
      ],
      "vodafone",
    );
    expect(detection.key).toBe("5552220002");
    expect(detection.confidence).not.toBe("yuksek");
    expect(detection.candidates.length).toBeGreaterThan(1);
  });

  it("arayan alanı boşsa hat belirlemez", () => {
    const detection = detectTargetLine([{ raw: null, e164: null }], "turkcell");
    expect(detection.confidence).toBe("yok");
    expect(detection.value).toBeNull();
  });

  it("kullanıcı hattı değiştirdiğinde kayıtlar yeni hatta bağlanır", async () => {
    const { records } = await parseDataset(await buildSmallDataset());
    const fileId = records[0]?.fileId ?? "";
    const updated = applyLineOverride(records, fileId, "905550000000");
    expect(updated.filter((record) => record.fileId === fileId).every((record) => record.lineKey === "5550000000")).toBe(true);
    expect(updated.filter((record) => record.fileId !== fileId).every((record) => record.lineKey !== "5550000000")).toBe(true);
  });

  it("manuel hat girişi normalize edilir ve arayan eşleşmesi korunur", async () => {
    const { records } = await parseDataset(await buildSmallDataset());
    const fileId = records[0]?.fileId ?? "";
    const updated = applyLineOverride(records, fileId, "05551110001");
    expect(updated.filter((record) => record.fileId === fileId).every((record) => record.lineKey === "5551110001")).toBe(true);
    expect(updated.filter((record) => record.fileId === fileId).every((record) => record.callerMatchesLine)).toBe(true);
  });
});

describe("Dosyalar arası olası eşleşme", () => {
  it("aynı kaydı iki dosyada işaretler, silmez", async () => {
    const dataset = await buildCrossFileDataset();
    const { investigation } = await parseDataset(dataset);

    expect(investigation.records).toHaveLength(4);
    expect(investigation.crossFileMatches).toHaveLength(1);
    const marked = investigation.records.filter((record) => record.crossFileGroupId !== null);
    expect(marked).toHaveLength(2);
    expect(new Set(marked.map((record) => record.fileId)).size).toBe(2);
  });

  it("aynı dosya içindeki tekrarı dosyalar arası eşleşme saymaz", async () => {
    const dataset = await buildSmallDataset();
    const { investigation } = await parseDataset(dataset);
    for (const match of investigation.crossFileMatches) {
      expect(match.fileNames.length).toBeGreaterThan(1);
    }
  });

  it("aynı hattı taşıyan dosyaların her biri ayrı doğrulanır", async () => {
    const { investigation, files } = await parseDataset(await buildCrossFileDataset(), {
      confirmations: {},
    });
    const key = investigation.lines[0]?.key;
    expect(key).toBeDefined();
    const firstOnly = buildLineSummaries(files, investigation.records, {
      [files[0]!.fileId]: true,
    });
    expect(firstOnly.find((line) => line.key === key)?.confirmed).toBe(false);
    const both = buildLineSummaries(files, investigation.records, {
      [files[0]!.fileId]: true,
      [files[1]!.fileId]: true,
    });
    expect(both.find((line) => line.key === key)?.confirmed).toBe(true);
  });
});

describe("Görevlendirme yazısı önerileri", () => {
  it("metindeki resmî bilgileri önerir", () => {
    const text = [
      "T.C.",
      "ANKARA CUMHURİYET BAŞSAVCILIĞI",
      "Sayın Bilirkişi,",
      "Dosya No: 2026/1234",
      "Şüpheli: Ahmet Yılmaz",
      "Konu: GSM kayıtlarının incelenmesi.",
      "Görevlendirme tarihi 01.12.2026 olup 30 GÜN İÇİNDE teslim edilmesi rica olunur.",
      "Bilirkişi: Ayşe Öztürk",
      "Sicil No: 12345",
    ].join("\n");

    const { suggestions, notes } = extractMandateSuggestions(text);
    expect(suggestions.issuingAuthority).toContain("BAŞSAVCILIĞI");
    expect(suggestions.caseNumber).toBe("2026/1234");
    expect(suggestions.parties).toContain("Ahmet Yılmaz");
    expect(suggestions.assignmentDate).toBe("01.12.2026");
    expect(suggestions.assignmentDeadline).toContain("30 GÜN");
    expect(suggestions.expertName).toContain("Ayşe");
    expect(suggestions.expertRegistryNumber).toBe("12345");
    expect(suggestions.mandateText).toContain("GSM kayıtlarının incelenmesi");
    expect(notes.length).toBeGreaterThan(0);
  });

  it("bulunmayan bilgi uydurmaz", () => {
    const { suggestions, notes } = extractMandateSuggestions("Bu belgede resmî bilgi yok.");
    expect(Object.keys(suggestions)).toHaveLength(0);
    expect(notes.join(" ")).toContain("bulunamadı");
  });
});

describe("Rapor nihailik kuralları", () => {
  const allReviewed = {
    filesChecked: true,
    countsChecked: true,
    qualityChecked: true,
    methodChecked: true,
    adopted: true,
  };
  const healthyAccounting = { accountingOk: true, sourceLocationMissing: 0, issues: [] };

  const complete: OfficialInfo = {
    issuingAuthority: "Ankara Cumhuriyet Başsavcılığı",
    caseNumber: "2026/1234",
    parties: "Taraf A",
    assignmentDate: "01.12.2026",
    assignmentDeadline: "30 gün",
    expertName: "Ayşe Öztürk",
    expertTitle: "Mühendis",
    expertRegistryNumber: "12345",
    reportDate: "16.12.2026",
    mandateText: "GSM kayıtlarının incelenmesi.",
  };

  it("eksik alan varken nihai işaretlenemez", () => {
    const finality = evaluateFinality({
      info: { ...complete, reportDate: null },
      scope: "yeterli",
      scopeJustification: "Kapsam yeterli.",
      linesConfirmed: true,
      review: allReviewed,
      accounting: healthyAccounting,
    });
    expect(finality.canBeFinal).toBe(false);
    expect(finality.missingFields.map((field) => field.key)).toContain("reportDate");
    expect(finality.statusLabel).toContain("TASLAĞI");
  });

  it("kapsam tereddüdü varken nihai işaretlenemez", () => {
    const finality = evaluateFinality({
      info: complete,
      scope: "belirsiz",
      scopeJustification: null,
      linesConfirmed: true,
      review: allReviewed,
      accounting: healthyAccounting,
    });
    expect(finality.canBeFinal).toBe(false);
    expect(finality.blockers.join(" ")).toContain("kapsam");
  });

  it("hat doğrulanmadan nihai işaretlenemez", () => {
    const finality = evaluateFinality({
      info: complete,
      scope: "yeterli",
      scopeJustification: "Kapsam yeterli.",
      linesConfirmed: false,
      review: allReviewed,
      accounting: healthyAccounting,
    });
    expect(finality.canBeFinal).toBe(false);
    expect(finality.blockers.join(" ")).toContain("doğrulanmadı");
  });

  it("bilirkişi son kontrolü yapılmadan nihai işaretlenemez", () => {
    const finality = evaluateFinality({
      info: complete,
      scope: "yeterli",
      scopeJustification: "Kapsam yeterli.",
      linesConfirmed: true,
      review: { ...allReviewed, adopted: false },
      accounting: healthyAccounting,
    });
    expect(finality.canBeFinal).toBe(false);
    expect(finality.missingReview.map((item) => item.key)).toContain("adopted");
    expect(finality.statusLabel).toContain("TASLAĞI");
  });

  it("kapsam gerekçesi boşsa nihai işaretlenemez", () => {
    const finality = evaluateFinality({
      info: complete,
      scope: "yeterli",
      scopeJustification: "   ",
      linesConfirmed: true,
      review: allReviewed,
      accounting: healthyAccounting,
    });
    expect(finality.canBeFinal).toBe(false);
    expect(finality.blockers.join(" ")).toContain("gerekçe");
  });

  it("kaynak muhasebesi tutarsızsa veya kaynak konumu eksikse nihai işaretlenemez", () => {
    const inconsistent = evaluateFinality({
      info: complete,
      scope: "yeterli",
      scopeJustification: "Kapsam yeterli.",
      linesConfirmed: true,
      review: allReviewed,
      accounting: { accountingOk: false, sourceLocationMissing: 0, issues: [] },
    });
    expect(inconsistent.canBeFinal).toBe(false);
    expect(inconsistent.blockers.join(" ")).toContain("muhasebe");

    const missingLocation = evaluateFinality({
      info: complete,
      scope: "yeterli",
      scopeJustification: "Kapsam yeterli.",
      linesConfirmed: true,
      review: allReviewed,
      accounting: { accountingOk: true, sourceLocationMissing: 3, issues: [] },
    });
    expect(missingLocation.canBeFinal).toBe(false);
    expect(missingLocation.blockers.join(" ")).toContain("kaynak konumu");
  });

  it("bütün koşullar sağlandığında nihai rapor olur", () => {
    const finality = evaluateFinality({
      info: complete,
      scope: "yeterli",
      scopeJustification: "Kapsam yeterli.",
      linesConfirmed: true,
      review: allReviewed,
      accounting: healthyAccounting,
    });
    expect(finality.canBeFinal).toBe(true);
    expect(finality.statusLabel).toBe("BİLİRKİŞİ RAPORU");
    expect(finality.stage).toBe("nihai");
  });

  it("başarısız dosya, ölümcül hata veya sıfır kayıt nihailiği engeller", () => {
    const base = {
      info: complete,
      scope: "yeterli" as const,
      scopeJustification: "Kapsam yeterli.",
      linesConfirmed: true,
      review: allReviewed,
      accounting: healthyAccounting,
    };
    expect(evaluateFinality({ ...base, failedFileCount: 1 }).canBeFinal).toBe(false);
    expect(evaluateFinality({ ...base, fatalErrorCount: 1 }).canBeFinal).toBe(false);
    expect(evaluateFinality({ ...base, recordCount: 0 }).canBeFinal).toBe(false);
  });

  it("durum göstergesi onay sayısına göre ilerler", () => {
    const base = {
      info: complete,
      scope: "yeterli" as const,
      scopeJustification: "Kapsam yeterli.",
      linesConfirmed: true,
      accounting: healthyAccounting,
      recordCount: 1,
    };
    expect(evaluateFinality({ ...base, review: EMPTY_EXPERT_REVIEW }).stage).toBe(
      "teknik-tamamlandi",
    );
    expect(
      evaluateFinality({ ...base, review: { ...EMPTY_EXPERT_REVIEW, filesChecked: true } }).stage,
    ).toBe("kontrol-bekliyor");
    expect(evaluateFinality({ ...base, review: allReviewed }).stage).toBe("nihai");
    expect(
      evaluateFinality({
        ...base,
        info: { ...complete, reportDate: null },
        review: allReviewed,
      }).stage,
    ).toBe("benimsendi");
  });

  it("hiçbir onay varsayılan olarak işaretli değildir", () => {
    expect(Object.values(EMPTY_EXPERT_REVIEW).every((value) => value === false)).toBe(true);
  });

  it("boş metin alanlarını eksik sayar", () => {
    const missing = missingOfficialFields({ ...EMPTY_OFFICIAL_INFO, expertName: "   " });
    expect(missing.length).toBe(10);
  });
});

describe("İnceleme toplamları", () => {
  it("tür ve yön sayıları kayıtlarla uyuşur", async () => {
    const { investigation } = await parseDataset(await buildSmallDataset());
    const totals = investigation.totals;
    const records = investigation.records;

    expect(totals.recordCount).toBe(records.length);
    expect(totals.voiceCount).toBe(records.filter((record) => record.recordType === "sesli").length);
    expect(totals.smsCount).toBe(records.filter((record) => record.recordType === "sms").length);
    expect(totals.mmsCount).toBe(records.filter((record) => record.recordType === "mms").length);
    expect(totals.unknownTypeCount).toBe(records.filter((record) => record.recordType === "bilinmiyor").length);
    expect(totals.acceptedCount + totals.reviewCount).toBe(totals.recordCount);
    expect(totals.incomingCount + totals.outgoingCount + totals.redirectedCount + totals.unknownDirectionCount)
      .toBe(records.filter((record) => record.direction !== "uygulanamaz").length);
  });

  it("hat özetleri kayıt sayılarıyla tutarlıdır", async () => {
    const { investigation } = await parseDataset(await buildSmallDataset());
    const lineTotal = investigation.lines.reduce((sum, line) => sum + line.recordCount, 0);
    expect(lineTotal).toBe(investigation.totals.recordCount);
    for (const line of investigation.lines) {
      const expected = investigation.records.filter((record) => record.lineKey === line.key);
      expect(line.recordCount).toBe(expected.length);
      expect(line.smsCount).toBe(expected.filter((record) => record.recordType === "sms").length);
    }
  });

  it("hat özeti kimlik bilgisi veya karşı taraf sahipliği üretmez", async () => {
    const { investigation } = await parseDataset(await buildSmallDataset());
    const serialized = JSON.stringify(investigation.lines);
    expect(serialized).not.toContain("sahip");
    expect(serialized).not.toContain("kimlik");
  });
});

describe("Yardımcı doğrulamalar", () => {
  it("markCrossFileMatches dosya bilgisini korur", () => {
    const base = (id: string, fileId: string): GsmRecord => ({
      id,
      ref: "",
      fileId,
      lineKey: "905551110001",
      operator: "turkcell",
      recordType: "sesli",
      rawTypeCode: "14",
      direction: "giden",
      rawDirectionCode: null,
      rawStart: "17/09/2023 08:34:49",
      localStart: "2023-09-17T08:34:49+03:00",
      utcStart: "2023-09-17T05:34:49.000Z",
      timezone: "Europe/Istanbul",
      timezoneSource: "kaynak",
      callerRaw: "05551110001",
      calleeRaw: "05552220002",
      callerE164: "+905551110001",
      calleeE164: "+905552220002",
      durationRaw: "37",
      durationSeconds: 37,
      pageNumber: 1,
      pageLineNumber: 5,
      sheetName: null,
      sheetIndex: null,
      rowNumber: null,
      logicalRecordNumber: 1,
      status: "kabul",
      warnings: [],
      similarityGroupId: null,
      callerMatchesLine: true,
      crossFileGroupId: null,
    });

    const { records, matches } = markCrossFileMatches([base("a", "F1"), base("b", "F2"), base("c", "F1")]);
    expect(matches).toHaveLength(1);
    expect(records.filter((record) => record.crossFileGroupId !== null)).toHaveLength(3);
  });

  it("buildLineSummaries dosya kimliklerini korur", async () => {
    const dataset = await buildSmallDataset();
    const { investigation, files } = await parseDataset(dataset);
    const summary = buildLineSummaries(files as ParsedFile[], investigation.records);
    expect(summary.length).toBe(investigation.lines.length);
    for (const line of summary) {
      expect(line.fileIds.length).toBeGreaterThan(0);
      expect(line.operatorIds.length).toBeGreaterThan(0);
    }
  });

  it("kayıt referansları tekil ve kaynak sırasına göre kararlıdır", async () => {
    const { investigation } = await parseDataset(await buildSmallDataset());
    const refs = investigation.records.map((record) => record.ref);
    expect(new Set(refs).size).toBe(refs.length);
    expect(refs.every((ref) => /^R-\d{6}$/.test(ref))).toBe(true);
    const first = investigation.records[0];
    expect(first?.ref).toBe("R-000001");
  });

  it("hat doğrulaması otomatik yapılmaz", async () => {
    const dataset = await buildSmallDataset();
    const { investigation, files } = await parseDataset(dataset, { confirmations: {} });
    const summary = buildLineSummaries(files as ParsedFile[], investigation.records, {});
    expect(summary.every((line) => line.confirmed === false)).toBe(true);
  });

  it("createInvestigation profil sürümlerini dosyalardan toplar", async () => {
    const { investigation } = await parseDataset(await buildSmallDataset());
    expect(investigation.profiles.map((profile) => profile.profileId).sort()).toEqual([
      "turkcell-tr-pdf",
      "vodafone-tr-xlsx",
    ]);
    expect(investigation.profiles.every((profile) => profile.profileVersion !== "")).toBe(true);
  });
});
