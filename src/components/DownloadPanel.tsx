import type { ReactNode } from "react";
import type { Investigation } from "../domain/types";
import type { Finality } from "../domain/official";
import type { ReportModel } from "../report/types";
import type { ExportState } from "../features/report/useReportExport";
import type { ReportFormat } from "../workers/protocol";
import { formatNumber } from "../domain/labels";
import { Notice } from "./Section";

export function DownloadPanel(props: {
  model: ReportModel;
  investigation: Investigation;
  finality: Finality;
  states: Record<ReportFormat, ExportState>;
  onGenerate(format: ReportFormat, anonymize: boolean): void;
}): ReactNode {
  const { finality, states } = props;
  const blocked = !finality.canBeFinal;
  const working =
    states.zip.status === "working" ||
    states.pdf.status === "working" ||
    states.docx.status === "working" ||
    states.xlsx.status === "working";

  const stage =
    states.zip.status === "working"
      ? states.zip.stage
      : states.pdf.status === "working"
        ? states.pdf.stage
        : states.docx.status === "working"
          ? states.docx.stage
          : states.xlsx.status === "working"
            ? states.xlsx.stage
            : null;

  const error =
    states.zip.error ?? states.pdf.error ?? states.docx.error ?? states.xlsx.error ?? null;

  return (
    <div className="stack">
      <Notice tone={blocked ? "warning" : "success"} title={finality.statusLabel}>
        {blocked ? (
          <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
            {finality.blockers.map((blocker) => (
              <li key={blocker}>{blocker}</li>
            ))}
          </ul>
        ) : (
          "Rapor künyesi ve bilirkişi son kontrolü tamamlandı. Çıktılar imza için hazırdır; sorumluluk bilirkişiye aittir."
        )}
      </Notice>

      <div className="download-actions">
        <button
          type="button"
          className="button button--primary button--large"
          onClick={() => props.onGenerate("zip", false)}
          disabled={blocked || working}
        >
          Raporu indir
          <span className="button__hint">PDF + DOCX + XLSX · tek dosya</span>
        </button>
        <button
          type="button"
          className="button button--secondary button--large"
          onClick={() => props.onGenerate("zip", true)}
          disabled={blocked || working}
        >
          Anonim nüshayı indir
          <span className="button__hint">PDF + DOCX + XLSX · künye ve numaralar gizli</span>
        </button>
      </div>

      <p className="small muted">
        İki indirme de aynı raporu içerir. Anonim nüshada görevlendiren merci, dosya numarası, taraf
        ve bilirkişi bilgileri gizlenir; telefon numaraları maskelenir. Kayıt sayıları, tablolar ve
        ekler birebir korunur.
      </p>

      <div className="inline">
        <span className="small muted">Tek tek indir:</span>
        <button
          type="button"
          className="button button--secondary button--small"
          onClick={() => props.onGenerate("pdf", false)}
          disabled={blocked || working}
        >
          PDF
        </button>
        <button
          type="button"
          className="button button--secondary button--small"
          onClick={() => props.onGenerate("docx", false)}
          disabled={blocked || working}
        >
          DOCX
        </button>
        <button
          type="button"
          className="button button--secondary button--small"
          onClick={() => props.onGenerate("xlsx", false)}
          disabled={blocked || working}
        >
          XLSX
        </button>
      </div>

      <p className="small muted" aria-live="polite">
        {working && stage !== null ? stage : null}
        {!working && states.zip.status === "ready" ? "İndirme başlatıldı." : null}
        {!working && error !== null ? `Hata: ${error}` : null}
      </p>

      <p className="small muted">
        {formatNumber(props.investigation.totals.recordCount)} kayıt,{" "}
        {formatNumber(props.investigation.totals.lineCount)} hat ve{" "}
        {formatNumber(props.investigation.totals.fileCount)} kaynak dosya rapora işlenmiştir. PDF ve
        DOCX eklerinde bütün kayıtlar yer alır.
      </p>
    </div>
  );
}
