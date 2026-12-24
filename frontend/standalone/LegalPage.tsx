/** Frame of the public legal pages (Impressum, Datenschutz). */
import type { ReactNode } from "react";
import { OPERATOR, OPERATOR_COMPLETE } from "@/shared/legal";
import { LegalLinks } from "./LegalLinks";

export function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="legal-page">
      {/* A full page load: "/" leads to the portal or to the sign-in page. */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a href="/">← Zurück zum Portal</a>
      <h1>{title}</h1>
      {!OPERATOR_COMPLETE && <p className="legal-missing">Entwurf: Die Angaben zum Betreiber werden vor dem Start für Kunden ergänzt.</p>}
      {children}
      <LegalLinks />
    </main>
  );
}

/** Name and contact of the operator, as far as they are known. */
export function OperatorDetails() {
  const { name, address, representative, email, phone } = OPERATOR;
  if (!name) return <p>Angaben folgen.</p>;
  return (
    <p>
      {name}<br />
      {address}<br />
      {representative && <>Vertreten durch: {representative}<br /></>}
      {phone && <>Telefon: {phone}<br /></>}
      {email && <>E-Mail: <a href={`mailto:${email}`}>{email}</a></>}
    </p>
  );
}
