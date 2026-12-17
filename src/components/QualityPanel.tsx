import type { ReactNode } from "react";
import { formatLocalDateTime, formatNumber, warningMessage } from "../domain/labels";
import type { Investigation } from "../domain/types";
import { Notice } from "./Section";

function countWithWarning(records: { warnings: string[] }[], code: string): number {
  return records.filter((record) => record.warnings.includes(code)).length;
}

export function QualityPanel(props: { investigation: Investigation }): ReactNode {
  const { investigation } = props;
  const records = investigation.records;
  const unknownType = countWithWarning(records, "TYPE_CODE_UNKNOWN");
  const unknownDirection = records.filter((record) => record.direction === "bilinmiyor").length;
  const missingDate = records.filter((record) => record.localStart === null).length;
  const missingDuration = records.filter(
    (record) => record.recordType === "sesli" && record.durationSeconds === null,
  ).length;
  const duplicates = records.filter((record) => record.similarityGroupId !== null).length;
  const crossFile = records.filter((record) => record.crossFileGroupId !== null).length;
  const skipped = investigation.files.reduce((sum, file) => sum + file.manifest.ozet.atlanan_satir_sayisi, 0);

  const rows: [string, number, string][] = [
    ["Tanınmayan TİP kodlu kayıt", unknownType, "Sözlükte karşılığı olmayan kodlar tahmin edilmedi."],
    ["Yönü belirlenemeyen kayıt", unknownDirection, "Profil sözlüğü yön bilgisi taşımıyor."],
    ["Tarih veya saat bilgisi eksik", missingDate, "Kaynakta okunamayan tarih alanları."],
    ["Sesli aramada süre eksik", missingDuration, "Sesli arama süresi okunamadı."],
    ["Aynı dosyada tekrar/benzerlik", duplicates, "Kayıtlar silinmedi, yalnız işaretlendi."],
    ["Farklı dosyalarda olası eşleşme", crossFile, "Aynı hat ve kayıt bilgileri birden fazla dosyada."],
    ["İşleme alınmayan satır", skipped, "Başlık, altbilgi ve boş satırlar."],
  ];

  return (
    <div className="stack">
      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>
              <th>Veri kalitesi göstergesi</th>
              <th style={{ textAlign: "right" }}>Adet</th>
              <th>Açıklama</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([label, value, description]) => (
              <tr key={label}>
                <td>{label}</td>
                <td className="num">{formatNumber(value)}</td>
                <td className="muted">{description}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>
              <th>Dosya</th>
              <th>Bildirilen</th>
              <th>Hesaplanan</th>
              <th>Karşılaştırma</th>
              <th>Açık hata</th>
            </tr>
          </thead>
          <tbody>
            {investigation.files.map((file) => (
              <tr key={file.fileId}>
                <td>{file.fileName}</td>
                <td className="num">{file.reportedCount === null ? "Yok" : formatNumber(file.reportedCount)}</td>
                <td className="num">{formatNumber(file.recordCount)}</td>
                <td>
                  {file.reconciliation === "eslesti" ? (
                    <span className="badge badge--ok">Eşleşti</span>
                  ) : file.reconciliation === "farkli" ? (
                    <span className="badge badge--danger">Farklı</span>
                  ) : (
                    <span className="badge badge--neutral">Karşılaştırılamadı</span>
                  )}
                </td>
                <td className="num">{formatNumber(file.errors.length)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {investigation.warnings.length > 0 ? (
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Uyarı kodu</th>
                <th>Açıklama</th>
                <th style={{ textAlign: "right" }}>Adet</th>
              </tr>
            </thead>
            <tbody>
              {investigation.warnings.map((warning) => (
                <tr key={warning.code}>
                  <td className="mono">{warning.code}</td>
                  <td>{warning.message !== "" ? warning.message : warningMessage(warning.code)}</td>
                  <td className="num">{formatNumber(warning.count)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Notice tone="success">Ayrıştırma sırasında uyarı üretilmedi.</Notice>
      )}

      {investigation.errors.length > 0 ? (
        <Notice tone="danger" title="Açık hatalar">
          <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
            {investigation.errors.map((error, index) => (
              <li key={`${error.code}-${index}`}>
                <strong>{error.code}</strong>: {error.message}
              </li>
            ))}
          </ul>
        </Notice>
      ) : null}

      <p className="small muted">
        Dosya özetleri:{" "}
        {investigation.files
          .map(
            (file) =>
              `${file.fileName} (${formatLocalDateTime(file.firstRecordAt) ?? "tarih yok"} — ${
                formatLocalDateTime(file.lastRecordAt) ?? "tarih yok"
              })`,
          )
          .join(" · ")}
      </p>
    </div>
  );
}
