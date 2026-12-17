import { useEffect, useState, type ReactNode } from "react";
import { formatBytes, formatLocalDateTime, formatNumber } from "../domain/labels";
import { displayNumber, e164OfLineKey } from "../domain/keys";
import type { FileEntry } from "../features/parse/useInvestigation";
import { Notice } from "./Section";

const CONFIDENCE_LABELS: Record<string, string> = {
  yuksek: "Güven: yüksek",
  orta: "Güven: orta — doğrulama gerekli",
  dusuk: "Güven: düşük — doğrulama gerekli",
  yok: "Hat tespit edilemedi",
};

export function FileCard(props: {
  entry: FileEntry;
  onRemove(id: string): void;
  onConfirmLine(id: string, confirmed: boolean): void;
  onOverrideLine(id: string, raw: string): void;
}): ReactNode {
  const { entry } = props;
  const result = entry.result;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(result?.file.detection.value ?? "");

  const detection =
    result === null
      ? null
      : entry.lineOverride === null
        ? result.file.detection
        : {
            ...result.file.detection,
            value: entry.lineOverride.display,
            key: entry.lineOverride.key,
            e164: e164OfLineKey(entry.lineOverride.key),
            confidence: "yuksek" as const,
            coverage: 1,
            basis:
              "İncelenen GSM hattı, dosya başlığındaki sorgu bilgisinden güvenle okunamadığı için kullanıcı tarafından elle belirlenmiştir.",
          };

  useEffect(() => {
    if (!editing) setDraft(detection?.value ?? "");
  }, [detection?.value, editing]);

  const confidence = detection?.confidence ?? "yok";
  const canConfirm = detection !== null && detection.key !== null;
  const needsConfirmation = result !== null && !entry.lineConfirmed;

  return (
    <div
      className={`file-card${entry.status === "error" ? " file-card--error" : ""}`}
      data-status={entry.status}
      data-file-name={entry.file.name}
    >
      <div className="file-card__head">
        <div style={{ minWidth: 0 }}>
          <div className="file-card__name">{entry.file.name}</div>
          <div className="file-card__meta">
            {formatBytes(entry.file.size)}
            {result !== null ? ` · ${result.file.format.toUpperCase()}` : ""}
            {result !== null ? ` · ${result.file.operatorLabel}` : ""}
            {result?.file.sha256 !== undefined ? (
              <>
                {" · SHA-256: "}
                <span className="mono" title={result.file.sha256}>
                  {result.file.sha256.slice(0, 16)}…
                </span>
              </>
            ) : null}
          </div>
        </div>
        <div className="file-card__actions">
          {result !== null ? (
            <span className={`badge badge--${result.file.operator}`}>{result.file.operatorLabel}</span>
          ) : null}
          {entry.status === "done" && result !== null ? (
            entry.lineConfirmed ? (
              <span className="badge badge--ok">Hat doğrulandı</span>
            ) : (
              <span className="badge badge--warn">Hat doğrulanmadı</span>
            )
          ) : null}
          <button type="button" className="button button--ghost button--small" onClick={() => props.onRemove(entry.id)}>
            Kaldır
          </button>
        </div>
      </div>

      {entry.status === "parsing" || entry.status === "queued" ? (
        <div>
          <div className="progress" aria-label="İşlem ilerlemesi">
            <div
              className="progress__bar"
              style={{
                width:
                  entry.progress?.totalUnits != null && entry.progress.totalUnits > 0
                    ? `${Math.min(100, (entry.progress.processedUnits / entry.progress.totalUnits) * 100)}%`
                    : "12%",
              }}
            />
          </div>
          <p className="small muted mt-8">
            {entry.progress === null
              ? "Dosya okunuyor…"
              : `${entry.progress.phase} · ${formatNumber(entry.progress.processedUnits)}${
                  entry.progress.totalUnits === null ? "" : ` / ${formatNumber(entry.progress.totalUnits)}`
                } birim`}
          </p>
        </div>
      ) : null}

      {entry.status === "error" && entry.error !== null ? (
        <div className="mt-12">
          <Notice tone="danger" title="Dosya işlenemedi">
            {entry.error.message} <span className="small">({entry.error.code})</span>
          </Notice>
        </div>
      ) : null}

      {result !== null ? (
        <>
          <div className="file-card__stats">
            <div>
              <div className="stat__label">Okunan kayıt</div>
              <div className="stat__value stat__value--small">{formatNumber(result.file.recordCount)}</div>
            </div>
            <div>
              <div className="stat__label">Kabul / İnceleme</div>
              <div className="stat__value stat__value--small">
                {formatNumber(result.file.acceptedCount)} / {formatNumber(result.file.reviewCount)}
              </div>
            </div>
            <div>
              <div className="stat__label">Kayıt dönemi</div>
              <div className="stat__value stat__value--small">
                {formatLocalDateTime(result.file.firstRecordAt) ?? "—"}
              </div>
              <div className="stat__hint">{formatLocalDateTime(result.file.lastRecordAt) ?? "—"}</div>
            </div>
            <div>
              <div className="stat__label">Saat dilimi</div>
              <div className="stat__value stat__value--small">{result.file.timezone ?? "—"}</div>
              <div className="stat__hint">{result.file.timezoneNote}</div>
            </div>
            <div>
              <div className="stat__label">Kapsam</div>
              <div className="stat__value stat__value--small">
                {result.file.format === "pdf"
                  ? result.file.pageCount === null
                    ? "Sayfa bilgisi yok"
                    : `${formatNumber(result.file.pageCount)} PDF sayfası`
                  : result.file.sheetCount === null
                    ? "Sayfa bilgisi yok"
                    : `${formatNumber(result.file.sheetCount)} çalışma sayfası`}
              </div>
            </div>
          </div>

          <div className="file-card__line">
            <div>
              <div className="stat__label">İncelenen GSM hattı</div>
              <div className="inline" style={{ marginTop: 2 }}>
                <strong className="mono">
                  {displayNumber(detection?.value ?? null, detection?.e164 ?? null)}
                </strong>
                <span
                  className={`badge ${
                    confidence === "yuksek" ? "badge--ok" : confidence === "yok" ? "badge--danger" : "badge--warn"
                  }`}
                >
                  {CONFIDENCE_LABELS[confidence] ?? confidence}
                </span>
              </div>
              <p className="small muted" style={{ marginTop: 4, maxWidth: "70ch" }}>
                {detection?.basis ?? "Hat bilgisi okunamadı."}
              </p>
            </div>

            <div className="inline" style={{ marginLeft: "auto" }}>
              {editing ? (
                <>
                  <label className="visually-hidden" htmlFor={`line-${entry.id}`}>
                    İncelenen GSM hattı
                  </label>
                  <input
                    id={`line-${entry.id}`}
                    className="line-input"
                    value={draft}
                    inputMode="numeric"
                    onChange={(event) => setDraft(event.target.value)}
                    placeholder="Örn. 05551110001"
                  />
                  <button
                    type="button"
                    className="button button--primary button--small"
                    onClick={() => {
                      props.onOverrideLine(entry.id, draft);
                      setEditing(false);
                    }}
                  >
                    Kaydet
                  </button>
                  <button type="button" className="button button--secondary button--small" onClick={() => setEditing(false)}>
                    Vazgeç
                  </button>
                </>
              ) : (
                <>
                  {!entry.lineConfirmed && canConfirm ? (
                    <button
                      type="button"
                      className="button button--primary button--small"
                      onClick={() => props.onConfirmLine(entry.id, true)}
                    >
                      Hattı doğrula
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="button button--secondary button--small"
                    onClick={() => {
                      setDraft(detection?.value ?? "");
                      setEditing(true);
                    }}
                  >
                    Hattı değiştir
                  </button>
                </>
              )}
            </div>
          </div>

          {needsConfirmation ? (
            <div className="mt-12">
              <Notice tone="warning" title="Hat doğrulaması gerekli">
                {canConfirm
                  ? confidence === "yuksek"
                    ? "Tespit edilen hat yalnız bir öneridir (arayan alanının en sık değeri). İncelenen hattı doğrulamadan rapor nihai olarak işaretlenemez."
                    : "Dosya bilgisinden incelenen hat güvenle belirlenemedi. Doğru hattı girin veya doğrulayın; doğrulama yapılmadan rapor nihai olarak işaretlenemez."
                  : "Dosya bilgisinden incelenen hat belirlenemedi. 'Hattı değiştir' ile doğru numarayı girin; numara girilmeden rapor nihai olarak işaretlenemez."}
              </Notice>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
