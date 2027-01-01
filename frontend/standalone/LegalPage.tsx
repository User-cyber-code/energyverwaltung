/** Building blocks of the public legal pages (Impressum, Datenschutz). */
import type { ReactNode } from "react";
import { OPERATOR } from "@/shared/legal";
import { LegalLinks } from "./LegalLinks";

/** Common layout of Impressum and Datenschutz. */
export function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="legal-page">
      {/* A full page load: "/" leads to the portal or to the sign-in page. */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a href="/">← Zurück zum Portal</a>
      <h1>{title}</h1>
      {children}
      <LegalLinks />
    </main>
  );
}

/** Label/value list; an empty value stays blank next to its label. */
export function LegalDetails({ rows }: { rows: [label: string, value: string][] }) {
  return (
    <dl>
      {rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl>
  );
}

/** Name and contact of the operator. */
export function OperatorDetails() {
  return (
    <LegalDetails
      rows={[
        ["Unternehmen", OPERATOR.name],
        ["Anschrift", OPERATOR.address],
        ["Vertreten durch", OPERATOR.representative],
        ["Telefon", OPERATOR.phone],
        ["E-Mail", OPERATOR.email],
      ]}
    />
  );
}
