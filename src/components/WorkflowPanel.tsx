import type { ReactNode } from "react";
import { formatNumber } from "../domain/labels";
import type { Finality } from "../domain/official";
import type { Investigation, ScopeAssessment } from "../domain/types";
import type { FileEntry } from "../features/parse/useInvestigation";

type StepState = "done" | "warn" | "pending";

interface WorkflowStep {
  href: string;
  label: string;
  meta: string;
  state: StepState;
  enabled: boolean;
}

function stateClass(state: StepState): string {
  return state === "done" ? "workflow-step--done" : state === "warn" ? "workflow-step--warn" : "";
}

export function WorkflowPanel(props: {
  entries: FileEntry[];
  investigation: Investigation | null;
  finality: Finality;
  allLinesConfirmed: boolean;
  scope: ScopeAssessment;
  scopeJustification: string;
}): ReactNode {
  const { entries, investigation, finality, allLinesConfirmed, scope, scopeJustification } = props;
  const failedFileCount = entries.filter((entry) => entry.status === "error").length;
  const parsedFileCount = entries.filter((entry) => entry.status === "done").length;
  const recordCount = investigation?.totals.recordCount ?? 0;
  const reviewCount = investigation?.totals.reviewCount ?? 0;
  const lineCount = investigation?.totals.lineCount ?? 0;
  const accountingOk =
    investigation !== null &&
    investigation.files.every(
      (file) => file.accountingOk && file.sourceLocationMissingCount === 0,
    );
  const scopeOk = scope === "yeterli" && scopeJustification.trim() !== "";

  const checks = [
    {
      label: "Kaynak dosyalar okundu",
      ok: entries.length > 0 && failedFileCount === 0 && parsedFileCount === entries.length,
      detail: failedFileCount > 0 ? `${failedFileCount} dosya okunamadı` : undefined,
    },
    {
      label: "Hedef hatlar doğrulandı",
      ok: allLinesConfirmed && lineCount > 0,
      detail: lineCount > 0 && !allLinesConfirmed ? "Dosya kartlarından doğrulayın" : undefined,
    },
    {
      label: "Resmî bilgiler tamam",
      ok: finality.missingFields.length === 0,
      detail:
        finality.missingFields.length > 0
          ? `${finality.missingFields.length} alan eksik`
          : undefined,
    },
    {
      label: "Görev kapsamı gerekçeli",
      ok: scopeOk,
      detail: scopeOk ? undefined : "Kapsam değerlendirmesi gerekli",
    },
    {
      label: "Bilirkişi son kontrolü",
      ok: finality.missingReview.length === 0,
      detail:
        finality.missingReview.length > 0
          ? `${finality.missingReview.length} onay eksik`
          : undefined,
    },
    {
      label: "Kaynak muhasebesi tutarlı",
      ok: accountingOk,
      detail: accountingOk ? undefined : "Sayım veya konum eksiği var",
    },
  ];

  const completed = checks.filter((check) => check.ok).length;
  const percent = Math.round((completed / checks.length) * 100);

  const steps: WorkflowStep[] = [
    {
      href: "#dosyalar",
      label: "Dosyalar",
      meta:
        entries.length === 0
          ? "Dosya bekliyor"
          : failedFileCount > 0
            ? `${failedFileCount} hatalı dosya`
            : `${entries.length} dosya`,
      state:
        entries.length > 0 && failedFileCount === 0
          ? "done"
          : failedFileCount > 0
            ? "warn"
            : "pending",
      enabled: true,
    },
    {
      href: "#ozet",
      label: "İnceleme özeti",
      meta: investigation === null ? "Henüz yok" : `${formatNumber(recordCount)} kayıt`,
      state: investigation === null ? "pending" : "done",
      enabled: investigation !== null,
    },
    {
      href: "#kalite",
      label: "Veri kalitesi",
      meta:
        investigation === null
          ? "Henüz yok"
          : reviewCount > 0
            ? `${formatNumber(reviewCount)} inceleme`
            : "Temiz",
      state: investigation === null ? "pending" : reviewCount > 0 ? "warn" : "done",
      enabled: investigation !== null,
    },
    {
      href: "#kayitlar",
      label: "Kayıtlar",
      meta: investigation === null ? "Henüz yok" : `${formatNumber(recordCount)} satır`,
      state: investigation === null ? "pending" : "done",
      enabled: investigation !== null,
    },
    {
      href: "#bilgiler",
      label: "Resmî bilgiler",
      meta:
        finality.missingFields.length > 0
          ? `${finality.missingFields.length} eksik`
          : "Tamam",
      state: finality.missingFields.length > 0 ? "warn" : "done",
      enabled: investigation !== null,
    },
    {
      href: "#kontrol",
      label: "Son kontrol",
      meta:
        finality.missingReview.length > 0
          ? `${finality.missingReview.length} onay`
          : "Tamam",
      state: finality.missingReview.length > 0 ? "warn" : "done",
      enabled: investigation !== null,
    },
    {
      href: "#rapor",
      label: "Rapor",
      meta: finality.canBeFinal ? "İndirmeye hazır" : "Taslak",
      state: finality.canBeFinal ? "done" : "pending",
      enabled: investigation !== null,
    },
  ];

  return (
    <div className="workflow-panel">
      <div className="workflow-panel__head">
        <span className="workflow-panel__eyebrow">İnceleme akışı</span>
        <span className={`badge ${finality.canBeFinal ? "badge--ok" : "badge--warn"}`}>
          {finality.canBeFinal ? "Rapor hazır" : "Taslak"}
        </span>
      </div>

      <nav className="workflow-steps" aria-label="İnceleme adımları">
        {steps.map((step, index) => {
          const content = (
            <>
              <span className="workflow-step__index" aria-hidden="true">
                {step.state === "done" ? "✓" : index + 1}
              </span>
              <span className="workflow-step__body">
                <span className="workflow-step__label">{step.label}</span>
                <span className="workflow-step__meta">{step.meta}</span>
              </span>
            </>
          );
          const className = `workflow-step ${stateClass(step.state)}`;
          return step.enabled ? (
            <a key={step.href} href={step.href} className={className}>
              {content}
            </a>
          ) : (
            <span
              key={step.href}
              className={`${className} workflow-step--disabled`}
              aria-disabled="true"
            >
              {content}
            </span>
          );
        })}
      </nav>

      <div className="workflow-stats" aria-label="İnceleme sayıları">
        <div>
          <span>Kayıt</span>
          <strong>{formatNumber(recordCount)}</strong>
        </div>
        <div>
          <span>Hat</span>
          <strong>{formatNumber(lineCount)}</strong>
        </div>
        <div>
          <span>Dosya</span>
          <strong>{formatNumber(entries.length)}</strong>
        </div>
      </div>

      <div className="readiness">
        <div className="readiness__head">
          <span>Rapor hazırlığı</span>
          <strong>{percent}%</strong>
        </div>
        <div
          className="readiness__bar"
          role="progressbar"
          aria-label="Rapor hazırlığı"
          aria-valuenow={percent}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <span style={{ width: `${percent}%` }} />
        </div>
        <ul className="readiness__list">
          {checks.map((check) => (
            <li key={check.label} className={check.ok ? "readiness__item--ok" : undefined}>
              <span className="readiness__check" aria-hidden="true">
                {check.ok ? "✓" : "•"}
              </span>
              <span>
                {check.label}
                {check.detail !== undefined ? (
                  <span className="readiness__detail">{check.detail}</span>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
        {finality.blockers.length > 0 ? (
          <p className="readiness__hint">
            {finality.blockers.length} engel kaldı. İlk engel: {finality.blockers[0]}
          </p>
        ) : (
          <p className="readiness__hint readiness__hint--ok">
            Rapor nihai olarak indirilebilir.
          </p>
        )}
      </div>

      <div className="workflow-actions">
        <a
          className="button button--secondary button--small"
          href={investigation === null ? "#gizlilik" : finality.canBeFinal ? "#bilgiler" : "#rapor"}
        >
          {investigation === null
            ? "Gizlilik"
            : finality.canBeFinal
              ? "Künyeyi gözden geçir"
              : "Raporu önizle"}
        </a>
        <a
          className="button button--primary button--small"
          href={
            investigation === null ? "#dosyalar" : finality.canBeFinal ? "#rapor" : "#bilgiler"
          }
        >
          {investigation === null
            ? "Dosya ekle"
            : finality.canBeFinal
              ? "Raporu indir"
              : "Eksikleri tamamla"}
        </a>
      </div>
    </div>
  );
}
