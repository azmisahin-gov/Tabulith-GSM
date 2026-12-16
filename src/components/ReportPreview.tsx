import type { ReactNode } from "react";
import type { Block, ReportModel, ReportTable } from "../report/types";

function PreviewTable(props: { table: ReportTable }): ReactNode {
  const { table } = props;
  return (
    <>
      <table>
        <thead>
          <tr>
            {table.columns.map((column) => (
              <th key={column.header}>{column.header}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, rowIndex) => (
            <tr key={rowIndex}>
              {table.columns.map((column, columnIndex) => (
                <td key={column.header} className={column.align === "right" ? "num" : undefined}>
                  {row[columnIndex] ?? ""}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {table.caption !== undefined ? <p className="preview__caption">{table.caption}</p> : null}
    </>
  );
}

function PreviewBlock(props: { block: Block }): ReactNode {
  const { block } = props;
  switch (block.kind) {
    case "paragraph":
      return <p>{block.text}</p>;
    case "subheading":
      return <h5>{block.text}</h5>;
    case "list":
      return block.ordered === true ? (
        <ol>
          {block.items.map((item, index) => (
            <li key={index}>{item}</li>
          ))}
        </ol>
      ) : (
        <ul>
          {block.items.map((item, index) => (
            <li key={index}>{item}</li>
          ))}
        </ul>
      );
    case "table":
      return <PreviewTable table={block.table} />;
    case "note":
      return (
        <div className={`preview__note${block.tone === "warning" ? " preview__note--warning" : ""}`}>
          {block.title !== "" ? <strong>{block.title}: </strong> : null}
          {block.text}
        </div>
      );
    case "chart": {
      const max = Math.max(1, ...block.chart.items.map((item) => item.value));
      return (
        <div className="preview__chart">
          <strong className="small">{block.chart.title}</strong>
          {block.chart.items.map((item) => (
            <div className="preview__chart-row" key={item.label}>
              <span>{item.label}</span>
              <span className="preview__chart-bar" style={{ width: `${(item.value / max) * 100}%` }} />
              <span className="preview__chart-value">
                {item.value.toLocaleString("tr-TR")} {block.chart.unit}
              </span>
            </div>
          ))}
          {block.chart.note !== undefined ? <p className="preview__caption">{block.chart.note}</p> : null}
        </div>
      );
    }
    case "pagebreak":
      return null;
  }
}

/**
 * Rapor önizlemesi, PDF/DOCX üretiminde kullanılan modelin aynısını gösterir.
 * Ayrı bir metin kopyası tutulmaz; önizleme ile çıktı aynı kaynaktan gelir.
 */
export function ReportPreview(props: { model: ReportModel }): ReactNode {
  const { model } = props;
  return (
    <div className="preview">
      <div className="preview__cover">
        <p className="small muted" style={{ letterSpacing: "0.12em" }}>
          T.C.
        </p>
        <strong>{model.cover.fields[0]?.value}</strong>
        <h3>{model.meta.title}</h3>
        <p>{model.meta.subtitle}</p>
        <span className={`preview__status${model.draft.isDraft ? "" : " preview__status--final"}`}>
          {model.meta.statusLabel}
        </span>
        <table style={{ marginTop: 16, textAlign: "left" }}>
          <tbody>
            {model.cover.fields.slice(1).map((field) => (
              <tr key={field.label}>
                <th style={{ width: "32%" }}>{field.label}</th>
                <td style={field.missing ? { color: "#8a4b08", fontWeight: 600 } : undefined}>
                  {field.value}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {model.draft.isDraft ? (
        <div className="preview__note preview__note--warning">
          <strong>Taslak:</strong> {model.draft.blockers.join(" ")}
        </div>
      ) : null}

      {model.sections.map((section) => (
        <section key={section.id}>
          <h4>{section.title}</h4>
          {section.blocks.map((block, index) => (
            <PreviewBlock key={`${section.id}-${index}`} block={block} />
          ))}
        </section>
      ))}

      <h4>Ekler — Ayrıntılı GSM kayıt dökümleri</h4>
      <p className="small muted">
        {model.annexes.length} ek tablosu, toplam{" "}
        {model.annexes.reduce((sum, group) => sum + group.rows.length, 0).toLocaleString("tr-TR")} kayıt.
        Kayıtların tamamı PDF ve DOCX raporunun eklerinde yer alır.
      </p>
      {model.annexes.map((group) => (
        <div key={group.id}>
          <h5>{group.title}</h5>
          <p className="small muted">{group.intro}</p>
          <PreviewTable table={{ columns: group.columns, rows: group.rows.slice(0, 5) }} />
          {group.rows.length > 5 ? (
            <p className="preview__caption">
              Önizlemede ilk 5 kayıt gösterilmiştir; tamamı ({group.rows.length.toLocaleString("tr-TR")}{" "}
              kayıt) indirilen raporun ekinde yer alır.
            </p>
          ) : null}
        </div>
      ))}

      <h4>Bilirkişi</h4>
      <p>
        {model.signature.expertName} · {model.signature.expertTitle} · Sicil:{" "}
        {model.signature.registryNumber}
      </p>
      <p className="small muted">
        Islak imza / elektronik imza alanı raporda boş bırakılmıştır. Rapor tarihi:{" "}
        {model.signature.reportDate}
      </p>
    </div>
  );
}
