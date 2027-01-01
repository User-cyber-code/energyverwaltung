/** /impressum – provider identification (§ 5 DDG); public. */
import type { Metadata } from "next";
import { LegalDetails, LegalPage, OperatorDetails } from "@/frontend/standalone/LegalPage";
import { OPERATOR } from "@/shared/legal";

export const metadata: Metadata = { title: "Impressum | LORE Energieportal" };

/** Page /impressum: shows the operator of the portal. */
export default function ImpressumPage() {
  return (
    <LegalPage title="Impressum">
      <h2>Angaben gemäß § 5 DDG</h2>
      <OperatorDetails />

      <h2>Registereintrag</h2>
      <LegalDetails rows={[["Registergericht", OPERATOR.registerCourt], ["Registernummer", OPERATOR.registerNumber]]} />

      <h2>Umsatzsteuer</h2>
      <LegalDetails rows={[["USt-IdNr. gemäß § 27a UStG", OPERATOR.vatId]]} />

      <h2>Verantwortlich für den Inhalt</h2>
      <LegalDetails rows={[["Gemäß § 18 Abs. 2 MStV", OPERATOR.contentResponsible]]} />

      <h2>Verbraucherstreitbeilegung</h2>
      <p>
        Wir sind nicht bereit und nicht verpflichtet, an Streitbeilegungsverfahren vor einer
        Verbraucherschlichtungsstelle teilzunehmen (§ 36 VSBG).
      </p>

      <h2>Haftung für Inhalte</h2>
      <p>
        Wir erstellen die Inhalte dieses Portals mit Sorgfalt. Für eigene Inhalte haften wir nach den allgemeinen
        Gesetzen. Automatisch erkannte Werte aus Fotos, Rechnungen und Schreiben sind Vorschläge und müssen vor der
        Übernahme geprüft werden.
      </p>

      <h2>Haftung für Links</h2>
      <p>
        Für Inhalte verlinkter fremder Seiten ist deren Betreiber verantwortlich. Werden uns Rechtsverletzungen bekannt,
        entfernen wir den betreffenden Link.
      </p>

      <h2>Urheberrecht</h2>
      <p>
        Texte, Gestaltung und Software dieses Portals sind urheberrechtlich geschützt. Eine Nutzung über den
        vereinbarten Zweck hinaus braucht unsere schriftliche Zustimmung. Von Kunden hochgeladene Unterlagen bleiben
        Eigentum der Kunden.
      </p>
    </LegalPage>
  );
}
