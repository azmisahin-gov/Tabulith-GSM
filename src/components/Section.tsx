import type { ReactNode } from "react";
import { AlertIcon, CheckIcon, InfoIcon, ShieldIcon } from "./icons";

export type NoticeTone = "info" | "warning" | "danger" | "success";

export function Notice(props: { tone?: NoticeTone; title?: string; children: ReactNode }): ReactNode {
  const tone = props.tone ?? "info";
  const icon =
    tone === "warning" || tone === "danger" ? (
      <AlertIcon />
    ) : tone === "success" ? (
      <CheckIcon />
    ) : tone === "info" ? (
      <ShieldIcon />
    ) : (
      <InfoIcon />
    );
  return (
    <div className={`notice notice--${tone}`} role={tone === "danger" ? "alert" : undefined}>
      <span className="notice__icon">{icon}</span>
      <div>
        {props.title !== undefined ? <div className="notice__title">{props.title}</div> : null}
        <div>{props.children}</div>
      </div>
    </div>
  );
}

export function Section(props: {
  id: string;
  number: number;
  title: string;
  description?: string;
  children: ReactNode;
}): ReactNode {
  return (
    <section className="section" id={props.id} aria-labelledby={`${props.id}-title`}>
      <div className="section__head">
        <span className="section__number" aria-hidden="true">
          {props.number}
        </span>
        <h2 className="section__title" id={`${props.id}-title`}>
          {props.title}
        </h2>
        {props.description !== undefined ? <p className="section__desc">{props.description}</p> : null}
      </div>
      {props.children}
    </section>
  );
}

export function Stat(props: { label: string; value: string; hint?: string; small?: boolean }): ReactNode {
  return (
    <div className="stat">
      <div className="stat__label">{props.label}</div>
      <div className={`stat__value${props.small === true ? " stat__value--small" : ""}`}>{props.value}</div>
      {props.hint !== undefined ? <div className="stat__hint">{props.hint}</div> : null}
    </div>
  );
}
