import { useMemo, useState, type ReactNode } from "react";
import {
  DIRECTION_LABELS,
  RECORD_TYPE_LABELS,
  QUALITY_LABELS,
  formatDateTimeOrRaw,
  formatDuration,
  formatNumber,
  warningMessage,
} from "../domain/labels";
import { displayNumber } from "../domain/keys";
import type { GsmRecord, Investigation } from "../domain/types";

const PAGE_SIZE = 50;

function sourceLabel(record: GsmRecord): string {
  if (record.pageNumber !== null) {
    return `PDF s.${record.pageNumber}${record.pageLineNumber === null ? "" : `/${record.pageLineNumber}`}`;
  }
  if (record.rowNumber !== null) {
    return `${record.sheetName ?? "Sayfa"} / ${record.rowNumber}`;
  }
  return "—";
}

export function RecordTable(props: { investigation: Investigation }): ReactNode {
  const { investigation } = props;
  const [lineKey, setLineKey] = useState("all");
  const [type, setType] = useState("all");
  const [direction, setDirection] = useState("all");
  const [status, setStatus] = useState("all");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);

  const fileNames = useMemo(
    () => new Map(investigation.files.map((file) => [file.fileId, file.fileName] as const)),
    [investigation.files],
  );
  const lineLabels = useMemo(
    () =>
      new Map(
        investigation.lines.map((line) => [line.key, displayNumber(line.display, line.e164)] as const),
      ),
    [investigation.lines],
  );

  const filtered = useMemo(() => {
    const digits = query.replace(/\D/g, "");
    return investigation.records.filter((record) => {
      if (lineKey !== "all" && record.lineKey !== lineKey) return false;
      if (type !== "all" && record.recordType !== type) return false;
      if (direction !== "all" && record.direction !== direction) return false;
      if (status !== "all" && record.status !== status) return false;
      if (digits !== "") {
        const haystack = `${record.callerRaw ?? ""} ${record.calleeRaw ?? ""}`.replace(/\D/g, "");
        if (!haystack.includes(digits)) return false;
      }
      return true;
    });
  }, [investigation.records, lineKey, type, direction, status, query]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pageCount - 1);
  const rows = filtered.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);
  const hasFilter =
    lineKey !== "all" ||
    type !== "all" ||
    direction !== "all" ||
    status !== "all" ||
    query.trim() !== "";

  const reset = (): void => setPage(0);
  const clearFilters = (): void => {
    setLineKey("all");
    setType("all");
    setDirection("all");
    setStatus("all");
    setQuery("");
    reset();
  };

  return (
    <div>
      <div className="filters">
        <label className="visually-hidden" htmlFor="filter-line">
          Hat
        </label>
        <select
          id="filter-line"
          value={lineKey}
          onChange={(event) => {
            setLineKey(event.target.value);
            reset();
          }}
        >
          <option value="all">Tüm hatlar</option>
          {investigation.lines.map((line) => (
            <option key={line.key} value={line.key}>
              {displayNumber(line.display, line.e164)}
            </option>
          ))}
        </select>

        <label className="visually-hidden" htmlFor="filter-type">
          Kayıt türü
        </label>
        <select
          id="filter-type"
          value={type}
          onChange={(event) => {
            setType(event.target.value);
            reset();
          }}
        >
          <option value="all">Tüm türler</option>
          {Object.entries(RECORD_TYPE_LABELS).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>

        <label className="visually-hidden" htmlFor="filter-direction">
          Yön
        </label>
        <select
          id="filter-direction"
          value={direction}
          onChange={(event) => {
            setDirection(event.target.value);
            reset();
          }}
        >
          <option value="all">Tüm yönler</option>
          {Object.entries(DIRECTION_LABELS).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>

        <label className="visually-hidden" htmlFor="filter-status">
          Durum
        </label>
        <select
          id="filter-status"
          value={status}
          onChange={(event) => {
            setStatus(event.target.value);
            reset();
          }}
        >
          <option value="all">Tüm durumlar</option>
          <option value="kabul">Kabul</option>
          <option value="inceleme">İnceleme</option>
        </select>

        <input
          type="search"
          placeholder="Numara ara (ör. 0555)"
          value={query}
          aria-label="Numara ara"
          onChange={(event) => {
            setQuery(event.target.value);
            reset();
          }}
        />
        <button
          type="button"
          className="button button--ghost button--small"
          onClick={clearFilters}
          disabled={!hasFilter}
        >
          Filtreleri temizle
        </button>
      </div>

      <p className="small muted" aria-live="polite">
        {formatNumber(filtered.length)} kayıt gösteriliyor (toplam {formatNumber(investigation.records.length)}).
      </p>

      <div className="table-wrap table-scroll">
        <table className="data">
          <thead>
            <tr>
              <th>Sıra</th>
              <th>İncelenen hat</th>
              <th>Tarih ve saat</th>
              <th>Tür</th>
              <th>Ham TİP</th>
              <th>Yön</th>
              <th>Arayan</th>
              <th>Aranan</th>
              <th>Süre</th>
              <th>Kaynak dosya</th>
              <th>Kaynak konumu</th>
              <th>Durum</th>
              <th>Uyarılar</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((record, index) => (
              <tr key={record.id} className={record.status === "inceleme" ? "row--review" : undefined}>
                <td className="num">{current * PAGE_SIZE + index + 1}</td>
                <td className="mono">{lineLabels.get(record.lineKey) ?? record.lineKey}</td>
                <td className="mono">{formatDateTimeOrRaw(record.localStart, record.rawStart)}</td>
                <td>{RECORD_TYPE_LABELS[record.recordType]}</td>
                <td className="mono">{record.rawTypeCode ?? "—"}</td>
                <td>{DIRECTION_LABELS[record.direction]}</td>
                <td className="mono">{record.callerRaw ?? record.callerE164 ?? "—"}</td>
                <td className="mono">{record.calleeRaw ?? record.calleeE164 ?? "—"}</td>
                <td>{formatDuration(record.durationSeconds, record.durationRaw)}</td>
                <td>{fileNames.get(record.fileId) ?? record.fileId}</td>
                <td className="mono">{sourceLabel(record)}</td>
                <td>
                  <span className={`badge ${record.status === "kabul" ? "badge--ok" : "badge--warn"}`}>
                    {QUALITY_LABELS[record.status] ?? record.status}
                  </span>
                </td>
                <td>
                  {record.warnings.length === 0 ? (
                    <span className="muted">—</span>
                  ) : (
                    <span title={record.warnings.map((code) => `${code}: ${warningMessage(code)}`).join("\n")}>
                      {record.warnings.join(", ")}
                    </span>
                  )}
                </td>
              </tr>
            ))}
            {rows.length === 0 ? (
              <tr>
                <td colSpan={13} className="muted">
                  Filtrelere uyan kayıt bulunamadı.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      <div className="pagination">
        <button
          type="button"
          className="button button--secondary button--small"
          onClick={() => setPage(Math.max(0, current - 1))}
          disabled={current === 0}
        >
          Önceki
        </button>
        <span>
          Sayfa {current + 1} / {pageCount}
        </span>
        <button
          type="button"
          className="button button--secondary button--small"
          onClick={() => setPage(Math.min(pageCount - 1, current + 1))}
          disabled={current >= pageCount - 1}
        >
          Sonraki
        </button>
      </div>
    </div>
  );
}
