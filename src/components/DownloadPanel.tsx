import type { ReactNode } from "react";
import type { Investigation } from "../domain/types";
import type { Finality } from "../domain/official";
import type { ReportModel } from "../report/types";
import type { ExportState } from "../features/report/useReportExport";
import type { ReportFormat } from "../workers/protocol";
import { formatNumber } from "../domain/labels";
import { Notice } from "./Section";

const FORMATS: { format: ReportFormat; title: string; description: string; icon: string }[] = [
  {
    format: "pdf",
    title: "Bilirkişi_Raporu.pdf",
    description:
      "Ana rapor ve bütün ayrıntılı ekler tek PDF içinde. A4, sayfa numaralı, tekrarlanan tablo başlıkları, boş imza alanı.",
    icon: "PDF",
  },
  {
    format: "docx",
    title: "Bilirkişi_Raporu.docx",
    description:
      "Düzenlenebilir rapor. PDF ile aynı metin, başlıklar ve sonuçlar; ek tabloları da içerir.",
    icon: "DOCX",
  },
  {
    format: "xlsx",
    title: "Ek-1_GSM_Kayit_Dokumu.xlsx",
    description:
      "Bütün kayıtların filtrelenebilir tablosu. Hat bazında sayfalar, kaynak dosya ve satır/sayfa bilgisi.",
    icon: "XLSX",
  },
];

export function DownloadPanel(props: {
  model: ReportModel;
  investigation: Investigation;
  finality: Finality;
  states: Record<ReportFormat, ExportState>;
  anonymize: boolean;
  onAnonymizeChange(value: boolean): void;
  onGenerate(format: ReportFormat): void;
}): ReactNode {
  const { finality, states } = props;
  const blocked = !finality.canBeFinal;

  return (
    <div className="stack">
      <Notice tone={blocked ? "warning" : "success"} title={finality.statusLabel}>
        {blocked ? (
          <>
            <p style={{ margin: "0 0 4px" }}>
              Bu çıktılar <strong>teknik inceleme taslağıdır</strong>; üzerinde taslak ibaresi bulunur ve
              nihai rapor olarak sunulamaz.
            </p>
            <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
              {finality.blockers.map((blocker) => (
                <li key={blocker}>{blocker}</li>
              ))}
            </ul>
          </>
        ) : (
          "Rapor künyesi ve bilirkişi son kontrolü tamamlandı. Nihai çıktılar imza için hazırdır; sorumluluk bilirkişiye aittir."
        )}
      </Notice>

      <label className={`radio-option${props.anonymize ? " radio-option--active" : ""}`} htmlFor="anonymize-export">
        <input
          id="anonymize-export"
          type="checkbox"
          checked={props.anonymize}
          onChange={(event) => props.onAnonymizeChange(event.target.checked)}
        />
        <span>
          <strong>Anonim değerlendirme nüshası üret</strong>
          <br />
          <span className="small muted">
            Künye bilgileri, dosya adları, SHA-256 özetleri ve iletişim numaraları maskelenir. Kayıt
            sayıları, tablolar, tarih aralıkları ve kayıt referansları birebir korunur; nüsha, özgün
            raporla aynı yapıyı taşır. Dış değerlendirme ve geri bildirim içindir.
          </span>
        </span>
      </label>

      <div className="download-list">
        {FORMATS.map((entry) => {
          const state = states[entry.format];
          return (
            <div className="download-card" key={entry.format}>
              <div className="download-card__icon" aria-hidden="true">
                {entry.icon}
              </div>
              <div className="download-card__text">
                <div className="download-card__title">{entry.title}</div>
                <div className="download-card__desc">{entry.description}</div>
              </div>
              <div className="download-card__action">
                <button
                  type="button"
                  className={`button ${entry.format === "pdf" ? "button--primary" : "button--secondary"}`}
                  onClick={() => props.onGenerate(entry.format)}
                  disabled={state.status === "working"}
                >
                  {state.status === "working" ? "Üretiliyor…" : "İndir"}
                </button>
                <span className="download-card__status" aria-live="polite">
                  {state.status === "working" ? state.stage : null}
                  {state.status === "ready"
                    ? props.anonymize
                      ? "Anonim nüsha indirildi."
                      : "İndirme başlatıldı."
                    : null}
                  {state.status === "error" ? `Hata: ${state.error ?? "bilinmeyen"}` : null}
                  {state.status === "idle" ? (blocked ? "Taslak çıktı" : "Nihai rapor") : null}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      <p className="small muted">
        {formatNumber(props.investigation.totals.recordCount)} kayıt,{" "}
        {formatNumber(props.investigation.totals.lineCount)} hat ve{" "}
        {formatNumber(props.investigation.totals.fileCount)} kaynak dosya rapora işlenmiştir. PDF ve
        DOCX eklerinde bütün kayıtlar yer alır.
      </p>
    </div>
  );
}
