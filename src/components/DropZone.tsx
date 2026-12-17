import { useRef, useState, type DragEvent, type ReactNode } from "react";
import { DocumentIcon } from "./icons";

export function DropZone(props: {
  onFiles(files: File[]): void;
  disabled?: boolean;
  isParsing?: boolean;
}): ReactNode {
  const [active, setActive] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleDrop = (event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault();
    setActive(false);
    if (props.disabled === true) return;
    const files = Array.from(event.dataTransfer.files);
    if (files.length > 0) props.onFiles(files);
  };

  return (
    <div
      className={`dropzone${active ? " dropzone--active" : ""}`}
      onDragOver={(event) => {
        event.preventDefault();
        setActive(true);
      }}
      onDragLeave={() => setActive(false)}
      onDrop={handleDrop}
      onClick={(event) => {
        if (event.target === event.currentTarget && props.disabled !== true) inputRef.current?.click();
      }}
    >
      <span className="dropzone__icon" aria-hidden="true">
        <DocumentIcon />
      </span>
      <div className="dropzone__title">İnceleme dosyalarını buraya bırakın</div>
      <p className="dropzone__hint">
        Dosyalar cihazınızdan çıkmaz; okuma ve rapor üretimi tarayıcınızda yapılır.
      </p>
      <div className="dropzone__formats">
        <span className="badge badge--turkcell">Turkcell PDF</span>
        <span className="badge badge--vodafone">Vodafone XLSX</span>
        <span className="badge badge--neutral">Birden fazla dosya</span>
      </div>
      <div className="dropzone__actions">
        <button
          type="button"
          className="button button--primary"
          onClick={() => inputRef.current?.click()}
          disabled={props.disabled === true}
        >
          Dosya seç
        </button>
        {props.isParsing === true ? <span className="small muted">Dosyalar işleniyor…</span> : null}
      </div>
      <input
        ref={inputRef}
        className="visually-hidden"
        type="file"
        multiple
        accept=".pdf,.xlsx,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          if (files.length > 0) props.onFiles(files);
          event.target.value = "";
        }}
      />
    </div>
  );
}
