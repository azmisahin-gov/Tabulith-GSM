import type { ReactNode } from "react";
import type { Finality } from "../domain/official";
import { REPORT_STAGE_LABELS } from "../domain/official";
import {
  EXPERT_REVIEW_ITEMS,
  type ExpertReview,
  type ReportStage,
} from "../domain/types";
import { Notice } from "./Section";

const STAGE_ORDER: ReportStage[] = [
  "isleniyor",
  "teknik-tamamlandi",
  "kontrol-bekliyor",
  "benimsendi",
  "nihai",
];

function stageIndex(stage: ReportStage): number {
  const index = STAGE_ORDER.indexOf(stage);
  return index < 0 ? 0 : index;
}

export function ExpertReviewPanel(props: {
  review: ExpertReview;
  onChange(review: ExpertReview): void;
  finality: Finality;
}): ReactNode {
  const { review, finality } = props;
  const currentStage = stageIndex(finality.stage);

  return (
    <div className="stack">
      <ol className="stage-list" aria-label="Raporun durumu">
        {STAGE_ORDER.map((stage, index) => (
          <li
            key={stage}
            className={`stage${index === currentStage ? " stage--current" : ""}${
              index < currentStage ? " stage--done" : ""
            }`}
          >
            <span className="stage__index" aria-hidden="true">
              {index + 1}
            </span>
            <span>{REPORT_STAGE_LABELS[stage]}</span>
          </li>
        ))}
      </ol>

      <Notice tone={finality.canBeFinal ? "success" : "warning"} title={finality.statusLabel}>
        {finality.canBeFinal ? (
          "Bilirkişi son kontrolü ve benimseme onayları tamamlandı. Nihai rapor çıktıları imza için hazırdır; sorumluluk bilirkişiye aittir."
        ) : (
          <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
            {finality.blockers.map((blocker) => (
              <li key={blocker}>{blocker}</li>
            ))}
          </ul>
        )}
      </Notice>

      <div>
        <h3 className="section__title" style={{ fontSize: 15, marginBottom: 8 }}>
          Bilirkişi son kontrolü ve benimseme
        </h3>
        <p className="small muted" style={{ marginBottom: 10 }}>
          Aşağıdaki onayların her biri bilirkişinin kendi beyanıdır. Hiçbir onay otomatik
          işaretlenmez; rapor yalnız bu onaylar tamamlandığında nihai rapor olarak üretilir.
        </p>
        <div className="stack">
          {EXPERT_REVIEW_ITEMS.map((item) => {
            const id = `review-${item.key}`;
            const checked = review[item.key] === true;
            return (
              <label key={item.key} className={`radio-option${checked ? " radio-option--active" : ""}`} htmlFor={id}>
                <input
                  id={id}
                  type="checkbox"
                  checked={checked}
                  onChange={(event) => props.onChange({ ...review, [item.key]: event.target.checked })}
                />
                <span>{item.label}</span>
              </label>
            );
          })}
        </div>
      </div>

      <p className="small muted">
        İmza alanı raporlarda boş bırakılır. Uygulama bilirkişi adına imza oluşturmaz; raporun
        imzalanması ve mahkemeye sunulması bilirkişinin sorumluluğundadır.
      </p>
    </div>
  );
}
