import type { ReactNode } from "react";
import {
  OFFICIAL_INFO_FIELDS,
  type OfficialInfo,
  type ScopeAssessment,
} from "../domain/types";
import { Notice } from "./Section";

const SCOPE_OPTIONS: { value: ScopeAssessment; label: string; hint: string }[] = [
  {
    value: "yeterli",
    label: "Görevlendirme kapsamını yeterli buluyorum.",
    hint: "Mevcut belgelerle istenen teknik inceleme yapılabiliyor.",
  },
  {
    value: "aciklama-istenecek",
    label: "Görev sınırları hakkında yazılı açıklama isteyeceğim.",
    hint: "Bilirkişilik Yönetmeliği m. 51 ve 54 kapsamında değerlendirilir.",
  },
  {
    value: "belirsiz",
    label: "Henüz değerlendirmedim.",
    hint: "Bu seçenek seçiliyken rapor taslak olarak kalır.",
  },
];

export function OfficialInfoForm(props: {
  info: OfficialInfo;
  onChange(info: OfficialInfo): void;
  scope: ScopeAssessment;
  onScopeChange(scope: ScopeAssessment): void;
  scopeJustification: string;
  onScopeJustificationChange(value: string): void;
  missing: { key: keyof OfficialInfo; label: string }[];
}): ReactNode {
  const { info, onChange } = props;

  const update = (key: keyof OfficialInfo, value: string): void => {
    onChange({ ...info, [key]: value === "" ? null : value });
  };

  return (
    <div className="stack">
      <Notice tone={props.missing.length === 0 ? "success" : "info"}>
        {props.missing.length === 0
          ? "Rapor künyesi için gerekli resmî bilgiler tamamlandı."
          : `Eksik resmî bilgi: ${props.missing.map((field) => field.label).join(", ")}. Bu alanlar doldurulmadan rapor nihai olarak işaretlenemez.`}
      </Notice>

      <div className="form-grid">
        {OFFICIAL_INFO_FIELDS.map((field) => {
          const value = info[field.key] ?? "";
          const missing = props.missing.some((entry) => entry.key === field.key);
          const id = `info-${field.key}`;
          return (
            <div
              key={field.key}
              className={`field${field.multiline === true ? " field--wide" : ""}${missing ? " field--missing" : ""}`}
            >
              <label htmlFor={id}>
                {field.label}
                {field.required ? <span aria-hidden="true"> *</span> : null}
              </label>
              {field.multiline === true ? (
                <textarea
                  id={id}
                  rows={3}
                  value={value}
                  onChange={(event) => update(field.key, event.target.value)}
                  placeholder={field.hint}
                />
              ) : (
                <input
                  id={id}
                  value={value}
                  onChange={(event) => update(field.key, event.target.value)}
                  placeholder={field.hint}
                />
              )}
              {field.hint !== "" ? <span className="field__hint">{field.hint}</span> : null}
            </div>
          );
        })}
      </div>

      <div>
        <h3 className="section__title" style={{ fontSize: 15, marginBottom: 8 }}>
          Görev kapsamı değerlendirmesi
        </h3>
        <div className="radio-group" role="radiogroup" aria-label="Görev kapsamı değerlendirmesi">
          {SCOPE_OPTIONS.map((option) => (
            <label
              key={option.value}
              className={`radio-option${props.scope === option.value ? " radio-option--active" : ""}`}
            >
              <input
                type="radio"
                name="scope"
                value={option.value}
                checked={props.scope === option.value}
                onChange={() => props.onScopeChange(option.value)}
              />
              <span>
                <strong>{option.label}</strong>
                <br />
                <span className="small muted">{option.hint}</span>
              </span>
            </label>
          ))}
        </div>
        {props.scope === "yeterli" ? (
          <div className={`field mt-12${props.scopeJustification.trim() === "" ? " field--missing" : ""}`}>
            <label htmlFor="scope-justification">
              Kapsamı yeterli bulma gerekçesi <span aria-hidden="true">*</span>
            </label>
            <textarea
              id="scope-justification"
              rows={3}
              value={props.scopeJustification}
              onChange={(event) => props.onScopeJustificationChange(event.target.value)}
              placeholder="Örn. Görevlendirme, belgelerdeki GSM kayıtlarının envanteri ve teknik dökümüyle sınırlı anlaşılmaktadır; bu inceleme mevcut belgelerle yapılabilmektedir."
            />
            <span className="field__hint">
              Bu gerekçe rapora aynen aktarılır. Boş bırakılırsa rapor nihai olarak işaretlenemez.
            </span>
          </div>
        ) : null}
        <p className="small muted mt-8">
          Bilirkişilik Yönetmeliği m. 51 ve m. 56/1 ile Adalet Bakanlığının 2025 tarihli rehber ilkeleri
          çerçevesinde görev sınırları hakkında tereddüt varsa görevlendiren merciden yazılı açıklama
          istenmesi değerlendirilmelidir.
        </p>
      </div>
    </div>
  );
}
