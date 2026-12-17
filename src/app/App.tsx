import { useMemo, useRef, useState, type ReactNode } from "react";
import { evaluateFinality, normalizeOfficialInfo } from "../domain/official";
import { extractMandateSuggestions } from "../domain/mandate";
import { formatNumber, formatLocalDateTime } from "../domain/labels";
import {
  EMPTY_EXPERT_REVIEW,
  EMPTY_OFFICIAL_INFO,
  type ExpertReview,
  type OfficialInfo,
  type ScopeAssessment,
} from "../domain/types";
import { clearAppCaches } from "../features/pwa/clearCaches";
import { usePwaUpdate } from "../features/pwa/usePwaUpdate";
import { useInvestigation } from "../features/parse/useInvestigation";
import { useReportExport } from "../features/report/useReportExport";
import { accountingHealthOf, buildReportModel, SCOPE_WARNING } from "../report/model";
import { SDK_RELEASE, SDK_RELEASE_URL } from "./sdk";
import { DownloadPanel } from "../components/DownloadPanel";
import { ExpertReviewPanel } from "../components/ExpertReviewPanel";
import { DropZone } from "../components/DropZone";
import { FileCard } from "../components/FileCard";
import { OfficialInfoForm } from "../components/OfficialInfoForm";
import { QualityPanel } from "../components/QualityPanel";
import { RecordTable } from "../components/RecordTable";
import { ReportPreview } from "../components/ReportPreview";
import { Notice, Section, Stat } from "../components/Section";
import { UpdateBanner } from "../components/UpdateBanner";
import { WorkflowPanel } from "../components/WorkflowPanel";
import { BrandMark } from "../components/icons";

export default function App(): ReactNode {
  const pwa = usePwaUpdate();
  const { entries, investigation, isParsing, allLinesConfirmed, addFiles, removeFile, reset, confirmLine, overrideLine, extractMandateText } =
    useInvestigation(__APP_VERSION__);
  const report = useReportExport();

  const [info, setInfo] = useState<OfficialInfo>(EMPTY_OFFICIAL_INFO);
  const [scope, setScope] = useState<ScopeAssessment>("belirsiz");
  const [scopeJustification, setScopeJustification] = useState("");
  const [review, setReview] = useState<ExpertReview>(EMPTY_EXPERT_REVIEW);
  const [letters, setLetters] = useState<Record<string, { number: string; date: string; text: string }>>({});
  const [mandate, setMandate] = useState<{ fileName: string; notes: string[]; text: string } | null>(null);
  const [mandateBusy, setMandateBusy] = useState(false);
  const mandateInputRef = useRef<HTMLInputElement>(null);

  const failedFileCount = entries.filter((entry) => entry.status === "error").length;
  const fatalErrorCount =
    investigation === null ? 0 : investigation.errors.filter((error) => error.fatal).length;

  const finality = useMemo(
    () =>
      evaluateFinality({
        info,
        scope,
        scopeJustification,
        linesConfirmed: allLinesConfirmed,
        review,
        accounting:
          investigation === null
            ? { accountingOk: true, sourceLocationMissing: 0, issues: [] }
            : accountingHealthOf(investigation),
        failedFileCount,
        fatalErrorCount,
        recordCount: investigation?.totals.recordCount ?? 0,
      }),
    [
      info,
      scope,
      scopeJustification,
      allLinesConfirmed,
      review,
      investigation,
      failedFileCount,
      fatalErrorCount,
    ],
  );

  const model = useMemo(() => {
    if (investigation === null) return null;
    return buildReportModel(investigation, {
      info,
      scope,
      scopeJustification,
      linesConfirmed: allLinesConfirmed,
      review,
      operatorLetters: investigation.files.map((file) => {
        const letter = letters[file.fileId];
        return {
          fileId: file.fileId,
          number: letter?.number.trim() === "" ? null : (letter?.number ?? null),
          date: letter?.date.trim() === "" ? null : (letter?.date ?? null),
          text: letter?.text.trim() === "" ? null : (letter?.text ?? null),
        };
      }),
      generatedAt: new Date(),
      failedFileCount,
    });
  }, [
    investigation,
    info,
    scope,
    scopeJustification,
    allLinesConfirmed,
    review,
    letters,
    failedFileCount,
  ]);

  const handleMandateFile = async (file: File): Promise<void> => {
    setMandateBusy(true);
    try {
      const text = await extractMandateText(file);
      if (text.trim() === "") {
        setMandate({
          fileName: file.name,
          notes: [
            "PDF metni okunamadı. Taranmış bir belge olabilir; resmî bilgileri elle doldurun.",
          ],
          text: "",
        });
        return;
      }
      const { suggestions, notes } = extractMandateSuggestions(text);
      setMandate({ fileName: file.name, notes, text });
      setInfo((current) => {
        const next: OfficialInfo = { ...current };
        for (const [key, value] of Object.entries(suggestions) as [keyof OfficialInfo, string][]) {
          const existing = current[key];
          if (value !== undefined && (existing === null || existing.trim() === "")) {
            next[key] = value;
          }
        }
        return normalizeOfficialInfo(next);
      });
    } finally {
      setMandateBusy(false);
    }
  };

  const handleClear = async (): Promise<void> => {
    if (!window.confirm("Bellekteki bütün kayıtlar ve dosya referansları silinecek. Devam edilsin mi?")) {
      return;
    }
    reset();
    report.reset();
    setMandate(null);
    await clearAppCaches();
  };

  const handleClearCaseInfo = (): void => {
    if (!window.confirm("Künye bilgileri ve görevlendirme metni silinecek. Devam edilsin mi?")) {
      return;
    }
    setInfo(EMPTY_OFFICIAL_INFO);
    setScope("belirsiz");
    setScopeJustification("");
    setReview(EMPTY_EXPERT_REVIEW);
    setLetters({});
    setMandate(null);
  };

  const totals = investigation?.totals;

  return (
    <>
      <a className="skip-link" href="#dosyalar">
        İçeriğe geç
      </a>
      <header className="app-header">
        <div className="app-header__inner">
          <div className="brand">
            <span className="brand__mark" aria-hidden="true">
              <BrandMark />
            </span>
            <div>
              <div className="brand__name">TABULITH GSM</div>
              <div className="brand__sub">GSM kayıtları teknik inceleme ve raporlama</div>
            </div>
          </div>
          <div className="header-actions">
            <span className={`badge ${finality.canBeFinal ? "badge--ok" : "badge--warn"}`}>
              {finality.canBeFinal ? "Rapor hazır" : "Taslak"}
            </span>
            <span className={`status-dot${pwa.isOffline ? " status-dot--offline" : ""}`}>
              {pwa.isOffline ? "Çevrimdışı" : "Yerel işlem"}
            </span>
          </div>
        </div>
      </header>

      <main className="page">
        <div className="hero">
          <div className="hero__content">
            <span className="hero__eyebrow">Bilirkişi çalışma alanı</span>
            <h1 className="hero__title">GSM kayıtlarını incele, raporu güvenle hazırla</h1>
            <p className="hero__subtitle">
              Turkcell PDF ve Vodafone XLSX dökümlerini cihazınızda okuyup sınıflandırır; kaynak
              sayfası ve satırı korunarak bilirkişi raporu ve ayrıntılı kayıt dökümü üretir.
            </p>
            <div className="hero__meta">
              <span className="badge badge--neutral">Tabulith SDK {SDK_RELEASE}</span>
              <span className="badge badge--neutral">Tarayıcıda yerel işlem</span>
              <span className="badge badge--neutral">Sunucuya yükleme yok</span>
              <a className="badge badge--neutral" href={SDK_RELEASE_URL} target="_blank" rel="noreferrer noopener">
                SDK sürüm kaydı
              </a>
            </div>
          </div>
          <div className="hero__panel" aria-label="Çalışma alanı özellikleri">
            <div>
              <strong>Yerel</strong>
              <span>Dosyalar cihazda kalır</span>
            </div>
            <div>
              <strong>DOCX + XLSX</strong>
              <span>Rapor ve kayıt dökümü</span>
            </div>
            <div>
              <strong>R-000001</strong>
              <span>İzlenebilir kayıt referansı</span>
            </div>
          </div>
        </div>

        <div className="workspace">
          <aside className="workspace__aside">
            <WorkflowPanel
              entries={entries}
              investigation={investigation}
              finality={finality}
              allLinesConfirmed={allLinesConfirmed}
              scope={scope}
              scopeJustification={scopeJustification}
            />
          </aside>

          <div className="workspace__main">
            <Section
              id="dosyalar"
              number={1}
              title="Dosyaları yükleyin"
              description="Birden fazla dosya aynı incelemede birlikte işlenir."
            >
          <div className="card">
            <div className="card__body">
              <DropZone onFiles={addFiles} isParsing={isParsing} />
              <div className="mt-16 inline">
                <button
                  type="button"
                  className="button button--secondary button--small"
                  onClick={() => mandateInputRef.current?.click()}
                  disabled={mandateBusy}
                >
                  {mandateBusy ? "Görevlendirme yazısı okunuyor…" : "Görevlendirme yazısı ekle (isteğe bağlı, PDF)"}
                </button>
                <input
                  ref={mandateInputRef}
                  className="visually-hidden"
                  type="file"
                  accept=".pdf,application/pdf"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) void handleMandateFile(file);
                    event.target.value = "";
                  }}
                />
                <span className="small muted">
                  Yalnız künye alanları için öneri üretir; her değeri kontrol etmelisiniz.
                </span>
              </div>

              {mandate !== null ? (
                <div className="mt-12">
                  <Notice tone={mandate.text === "" ? "warning" : "info"} title={`Görevlendirme yazısı: ${mandate.fileName}`}>
                    <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
                      {mandate.notes.map((note) => (
                        <li key={note}>{note}</li>
                      ))}
                    </ul>
                    <p className="small muted mt-8">
                      Öneriler yalnız boş alanlara uygulandı. Metinde bulunmayan bilgi üretilmedi.
                    </p>
                  </Notice>
                </div>
              ) : null}

              {entries.length > 0 ? (
                <div className="file-list mt-16">
                  {entries.map((entry) => (
                    <FileCard
                      key={entry.id}
                      entry={entry}
                      onRemove={removeFile}
                      onConfirmLine={confirmLine}
                      onOverrideLine={overrideLine}
                    />
                  ))}
                </div>
              ) : (
                <div className="mt-16 grid grid--3">
                  <div className="stat">
                    <div className="stat__label">1. Yükle</div>
                    <p className="small">Turkcell PDF ve Vodafone XLSX dosyalarını seçin.</p>
                  </div>
                  <div className="stat">
                    <div className="stat__label">2. Kontrol et</div>
                    <p className="small">
                      Operatör, incelenen hat ve kayıt sayıları otomatik tespit edilir; hattı
                      doğrulayın.
                    </p>
                  </div>
                  <div className="stat">
                    <div className="stat__label">3. Raporla</div>
                    <p className="small">
                      Künyeyi tamamlayıp DOCX raporunu ve XLSX kayıt dökümünü indirin.
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>

          {entries.length > 0 ? (
            <div className="inline mt-12">
              <button type="button" className="button button--secondary button--small" onClick={() => void handleClear()}>
                İncelemeyi temizle
              </button>
              <span className="small muted">
                Bellekteki kayıtlar, dosya referansları ve uygulama önbelleği silinir.
              </span>
            </div>
          ) : null}
        </Section>

        {investigation !== null && totals !== undefined ? (
          <>
            <Section
              id="ozet"
              number={2}
              title="İnceleme özeti"
              description="Değerler yalnız okunan kayıtlardan hesaplanır."
            >
              <div className="grid grid--3">
                <Stat label="Yüklenen dosya" value={formatNumber(totals.fileCount)} />
                <Stat label="İncelenen GSM hattı" value={formatNumber(totals.lineCount)} />
                <Stat label="Okunan toplam kayıt" value={formatNumber(totals.recordCount)} />
                <Stat
                  label="Kabul edilen kayıt"
                  value={formatNumber(totals.acceptedCount)}
                  hint="Kaynak profiline göre sınıflandırıldı"
                />
                <Stat
                  label="İncelemeye ayrılan kayıt"
                  value={formatNumber(totals.reviewCount)}
                  hint="Nedeni veri kalitesi bölümünde"
                />
                <Stat
                  label="Veri kalitesi uyarısı"
                  value={formatNumber(totals.warningCount)}
                  hint="Toplam uyarı adedi"
                />
                <Stat
                  label="İlk kayıt"
                  value={formatLocalDateTime(totals.firstRecordAt) ?? "—"}
                  small
                />
                <Stat
                  label="Son kayıt"
                  value={formatLocalDateTime(totals.lastRecordAt) ?? "—"}
                  small
                />
                <Stat
                  label="Kayıt türleri"
                  value={`${formatNumber(totals.voiceCount)} sesli · ${formatNumber(totals.smsCount)} SMS${
                    totals.mmsCount > 0 ? ` · ${formatNumber(totals.mmsCount)} MMS` : ""
                  }`}
                  small
                />
              </div>

              <div className="card mt-16">
                <div className="card__body">
                  <h3 className="section__title" style={{ fontSize: 15, marginBottom: 10 }}>
                    Hatlar
                  </h3>
                  <div className="table-wrap">
                    <table className="data">
                      <thead>
                        <tr>
                          <th>İncelenen hat</th>
                          <th>Operatör</th>
                          <th>Kaynak dosya</th>
                          <th style={{ textAlign: "right" }}>Kayıt</th>
                          <th style={{ textAlign: "right" }}>Sesli</th>
                          <th style={{ textAlign: "right" }}>SMS</th>
                          <th>Dönem</th>
                          <th>Doğrulama</th>
                        </tr>
                      </thead>
                      <tbody>
                        {investigation.lines.map((line) => (
                          <tr key={line.key}>
                            <td className="mono">{line.display}</td>
                            <td>{line.operatorIds.join(", ")}</td>
                            <td>
                              {line.fileIds
                                .map((fileId) => investigation.files.find((file) => file.fileId === fileId)?.fileName ?? fileId)
                                .join(", ")}
                            </td>
                            <td className="num">{formatNumber(line.recordCount)}</td>
                            <td className="num">{formatNumber(line.typeCounts["sesli"] ?? 0)}</td>
                            <td className="num">{formatNumber(line.smsCount)}</td>
                            <td className="small">
                              {formatLocalDateTime(line.firstRecordAt) ?? "—"} —{" "}
                              {formatLocalDateTime(line.lastRecordAt) ?? "—"}
                            </td>
                            <td>
                              <span className={`badge ${line.confirmed ? "badge--ok" : "badge--warn"}`}>
                                {line.confirmed ? "Doğrulandı" : "Bekliyor"}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </Section>

            <Section
              id="kalite"
              number={3}
              title="Veri kalitesi ve uyarılar"
              description="Hiçbir kayıt sessizce atlanmaz."
            >
              <div className="card">
                <div className="card__body">
                  <QualityPanel investigation={investigation} />
                </div>
              </div>
            </Section>

            <Section
              id="kayitlar"
              number={4}
              title="Kayıtlar"
              description="Kaynak sayfası ve satırı korunur."
            >
              <div className="card">
                <div className="card__body">
                  <RecordTable investigation={investigation} />
                </div>
              </div>
            </Section>

            <Section
              id="bilgiler"
              number={5}
              title="Resmî bilgiler ve görev kapsamı"
              description="Operatör dosyalarında bulunmayan künye bilgileri."
            >
              <div className="card">
                <div className="card__body">
                  <OfficialInfoForm
                    info={info}
                    onChange={(next) => setInfo(next)}
                    scope={scope}
                    onScopeChange={setScope}
                    scopeJustification={scopeJustification}
                    onScopeJustificationChange={setScopeJustification}
                    missing={finality.missingFields}
                    files={entries.flatMap((entry) => (entry.result === null ? [] : [entry.result.file]))}
                    letters={letters}
                    onLetterChange={(fileId, field, value) =>
                      setLetters((current) => ({
                        ...current,
                        [fileId]: {
                          number: current[fileId]?.number ?? "",
                          date: current[fileId]?.date ?? "",
                          text: current[fileId]?.text ?? "",
                          [field]: value,
                        },
                      }))
                    }
                  />
                </div>
                <div className="card__body">
                  <Notice tone={scope === "yeterli" ? "info" : "warning"} title="Görev kapsamı uyarısı">
                    {SCOPE_WARNING}
                  </Notice>
                </div>
              </div>
            </Section>

            <Section
              id="kontrol"
              number={6}
              title="Bilirkişi son kontrolü ve benimseme"
              description="Rapor yalnız bu onaylarla nihai hale gelir."
            >
              <div className="card">
                <div className="card__body">
                  <ExpertReviewPanel review={review} onChange={setReview} finality={finality} />
                </div>
              </div>
            </Section>

            <Section
              id="rapor"
              number={7}
              title="Rapor ve indirme"
              description="DOCX raporu ve ayrıntılı XLSX kayıt dökümü birlikte indirilir."
            >
              {model !== null ? (
                <div className="stack">
                  <DownloadPanel
                    model={model}
                    investigation={investigation}
                    finality={finality}
                    states={report.states}
                    onGenerate={(format, anonymize) =>
                      void report.generate(format, model, investigation, { anonymize })
                    }
                  />
                  <div className="card">
                    <div className="card__body">
                      <h3 className="section__title" style={{ fontSize: 15, marginBottom: 10 }}>
                        Rapor önizlemesi
                      </h3>
                      <ReportPreview model={model} />
                    </div>
                  </div>
                </div>
              ) : null}
            </Section>
          </>
        ) : null}

        <Section
          id="gizlilik"
          number={8}
          title="Gizlilik ve veri işleme"
          description="Hassas kayıtlar cihazda kalır."
        >
          <div className="card">
            <div className="card__body">
              <ul className="privacy-list">
                <li>Uygulamanın sunucusu yoktur; kaynak dosyalar hiçbir sunucuya yüklenmez.</li>
                <li>
                  Dosya okuma, sınıflandırma ve rapor üretimi tarayıcınızda, Web Worker içinde
                  yapılır. Dosya içeriği hiçbir ağ isteğine eklenmez.
                </li>
                <li>Harici yapay zekâ servisi, izleme (analytics) veya hata izleme hizmeti kullanılmaz.</li>
                <li>Çalışma anında harici CDN'den JavaScript yüklenmez; bütün varlıklar aynı origin'dedir.</li>
                <li>
                  Service Worker yalnız uygulama kabuğunu önbelleğe alır. Kaynak dosyalar, çıkarılan
                  kayıtlar ve üretilen raporlar Cache Storage'a yazılmaz.
                </li>
                <li>
                  Kayıtlar varsayılan olarak kalıcı saklanmaz. <strong>İncelemeyi temizle</strong>{" "}
                  düğmesi bellekteki bütün kayıtları, dosya referanslarını ve görevlendirme
                  yazısından çıkarılan metni siler.
                </li>
                <li>
                  Künye alanlarına yazdığınız bilgiler de yalnız bu oturumda tutulur;{" "}
                  <strong>Künye bilgilerini temizle</strong> düğmesiyle silinebilir.
                </li>
                <li>
                  GitHub Pages barındırma sağlayıcısı, güvenlik amacıyla ziyaretçi IP adreslerini
                  kaydedebilir. Bu kayıt uygulamanın işlevinin parçası değildir.
                </li>
                <li>
                  PWA her cihaza ayrı kurulur. Dosyalar cihazın yerel belleğinde bulunduğundan bir
                  cihazdaki inceleme diğer cihazlara otomatik aktarılmaz; bulut senkronizasyonu bu
                  sürümün kapsamı dışındadır.
                </li>
              </ul>
              <div className="inline mt-16">
                <button
                  type="button"
                  className="button button--secondary button--small"
                  onClick={handleClearCaseInfo}
                >
                  Künye bilgilerini temizle
                </button>
                <span className="small muted">Künye alanları, görevlendirme metni ve kapsam seçimi silinir.</span>
              </div>
            </div>
          </div>
            </Section>
          </div>
        </div>
      </main>

      <footer className="app-footer">
        <div className="app-footer__inner">
          <span>
            Tabulith GSM {__APP_VERSION__} · Tabulith SDK {SDK_RELEASE} · Yerel işlem, sunucuya
            yükleme yok.
          </span>
          <span>
            Rapor taslağı üretir; bilirkişinin inceleme, değerlendirme ve imza sorumluluğunu
            ortadan kaldırmaz.
          </span>
        </div>
      </footer>

      <UpdateBanner pwa={pwa} />
    </>
  );
}
