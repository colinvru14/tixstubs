import { ReactNode } from "react";
import { LEGAL } from "./details";

export interface LegalSection {
  id: string;
  title: string;
  body: ReactNode;
}

export interface LegalDoc {
  title: string;
  intro: ReactNode;
  /** A few plain lines at the top, for people who won't read the rest. */
  summary: ReactNode[];
  sections: LegalSection[];
}

/** A fact from details.ts, or a highlighted gap where it hasn't been filled in yet. */
export function Fill({ value, missing }: { value: string | number | null; missing: string }) {
  if (value !== null && value !== '') return <>{value}</>;
  return <mark className="legal-gap" title="Fill this in, in src/Legal/details.ts">[{missing}]</mark>;
}

/** The contact address as a mail link, or a gap. */
export function Contact() {
  if (!LEGAL.contactEmail) return <Fill value={null} missing="contact email" />;
  return <a href={`mailto:${LEGAL.contactEmail}`}>{LEGAL.contactEmail}</a>;
}
