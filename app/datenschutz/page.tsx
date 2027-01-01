/** /datenschutz – privacy information (Art. 13 GDPR); public. Describes what the portal really does. */
import type { Metadata } from "next";
import { Fragment, type ReactNode } from "react";
import { LegalDetails, LegalPage, OperatorDetails } from "@/frontend/standalone/LegalPage";
import { getConfig } from "@/server/config/env";
import { OPERATOR } from "@/shared/legal";

export const metadata: Metadata = { title: "Datenschutz | LORE Energieportal" };
export const dynamic = "force-dynamic";

/** Page /datenschutz: shows the privacy notice from shared/legal. */
export default function DatenschutzPage() {
  const config = getConfig();
  const recognition = config.anthropicApiKey ? "Anthropic (Claude)" : config.geminiApiKey ? "Google (Gemini)" : null;

  /** Heading and text; the numbers follow from the order. */
  const sections: [title: string, body: ReactNode][] = [
    ["Verantwortlicher", <OperatorDetails key="s" />],
    ["Datenschutzbeauftragte Person", <Fragment key="s">
      <LegalDetails rows={[["Name", OPERATOR.dataProtectionOfficer], ["E-Mail", OPERATOR.email]]} />
    </Fragment>],
    ["Daten unserer Kunden", <p key="s">
      Für Daten, die ein Kunde über seine Gebäude, Mieter oder Mitarbeiter im Portal speichert, ist der Kunde
      verantwortlich. Wir verarbeiten sie in seinem Auftrag und nach seiner Weisung (Art. 28 DSGVO).
    </p>],
    ["Aufruf des Portals und Server-Protokolle", <p key="s">
      Beim Aufruf verarbeitet unser Hosting-Anbieter technisch nötige Daten: IP-Adresse, Datum und Uhrzeit,
      aufgerufene Seite, Browser und Betriebssystem. Das ist nötig, um das Portal auszuliefern und Störungen oder
      Angriffe zu erkennen (Art. 6 Abs. 1 lit. f DSGVO).
    </p>],
    ["Benutzerkonto und Anmeldung", <Fragment key="s">
      <p>
        Konten entstehen durch eine Einladung. Wir speichern Name, E-Mail-Adresse, Firma, Rolle und das Passwort. Das
        Passwort wird nur als Prüfwert gespeichert und ist für uns nicht lesbar.
      </p>
      <p>
        Nach mehreren falschen Anmeldungen wird die E-Mail-Adresse kurz gesperrt. Rechtsgrundlagen sind der Vertrag
        (Art. 6 Abs. 1 lit. b DSGVO) und unser Interesse an einem sicheren Zugang (Art. 6 Abs. 1 lit. f DSGVO).
      </p>
    </Fragment>],
    ["Verwaltung der Energieverträge", <Fragment key="s">
      <p>Zur Betreuung der Verträge verarbeiten wir (Art. 6 Abs. 1 lit. b DSGVO):</p>
      <ul>
        <li>Standorte, Adressen und Ansprechpartner mit Telefon und E-Mail</li>
        <li>Zählernummern, Lieferverträge, Versorger, Preise, Verbrauch und Kosten</li>
        <li>Zählerstände mit Ablesedatum</li>
        <li>Zählerfotos, Rechnungen, Verträge und Schreiben</li>
        <li>Anträge, Rückfragen und Freigaben</li>
      </ul>
    </Fragment>],
    ...(recognition ? [["Automatische Dokumentenerkennung", <Fragment key="s">
      <p>
        Wenn Sie ein Zählerfoto, eine Rechnung oder ein Schreiben auswerten lassen, wird die Datei an {recognition}{" "}
        übermittelt. Ausgelesen werden zum Beispiel Zählernummer, Zählerstand, Verbrauch und Betrag.
      </p>
      <p>
        Sie sehen das Ergebnis und können es korrigieren. Über Verträge entscheidet immer ein Mensch; eine automatisierte
        Entscheidung im Sinne von Art. 22 DSGVO findet nicht statt.
      </p>
    </Fragment>] as [string, ReactNode]] : []),
    ...(config.whatsapp.accessToken ? [["Fotos und Dokumente über WhatsApp", <Fragment key="s">
      <p>
        Freigegebene Personen können Zählerfotos und Dokumente an eine WhatsApp-Nummer schicken. Dabei verarbeiten wir
        Telefonnummer, Name, Inhalt und Zeitpunkt der Nachricht (Art. 6 Abs. 1 lit. b DSGVO). Nachrichten von nicht
        freigegebenen Nummern werden nicht ausgewertet.
      </p>
      <p>
        Den Dienst betreibt Meta (WhatsApp Business Platform). Wer WhatsApp nicht nutzen möchte, lädt Fotos und Dokumente
        direkt im Portal hoch.
      </p>
    </Fragment>] as [string, ReactNode]] : []),
    ["Digitale Vollmacht", <p key="s">
      Wird eine Vollmacht im Portal unterschrieben, speichern wir Name, Funktion, Unterschrift und Zeitpunkt als Nachweis
      (Art. 6 Abs. 1 lit. b DSGVO). Sie lässt sich jederzeit im Portal widerrufen.
    </p>],
    ["Änderungsprotokoll", <p key="s">
      Das Portal hält fest, wer wann welche Angaben geändert hat. So bleiben Änderungen an Verträgen nachvollziehbar
      (Art. 6 Abs. 1 lit. f DSGVO).
    </p>],
    ["Kontakt und E-Mails", <p key="s">
      Schreiben Sie uns, verarbeiten wir Ihre Angaben zur Beantwortung (Art. 6 Abs. 1 lit. b und f DSGVO). E-Mails
      versenden wir nur für den Betrieb und in Ihrem Auftrag, etwa Einladungen, Zählerstände an Netzbetreiber oder Rechnungen an Ihre Buchhaltung. Einen Newsletter gibt es nicht.
    </p>],
    ["Cookies und Speicher im Browser", <Fragment key="s">
      <p>
        Das Portal setzt nur ein technisch notwendiges Cookie. Es hält Sie bis zu 12 Stunden angemeldet und wird beim
        Abmelden gelöscht. Als App legt der Browser zusätzlich Programmdateien ab, damit das Portal schneller startet.
      </p>
      <p>
        Dafür ist keine Einwilligung nötig (§ 25 Abs. 2 TDDDG). Wir verwenden keine Analyse-Dienste, keine Werbung und
        keine eingebetteten Inhalte sozialer Netzwerke.
      </p>
    </Fragment>],
    ["Empfänger der Daten", <Fragment key="s">
      <p>Wir verkaufen keine Daten. Zugriff erhalten nur Stellen, die sie für den Betrieb oder Ihren Auftrag brauchen:</p>
      <ul>
        <li>Render: Hosting des Portals, Serverstandort Frankfurt am Main</li>
        <li>Supabase: Datenbank, Serverstandort Frankfurt am Main</li>
        {recognition && <li>{recognition}: Dokumentenerkennung</li>}
        {config.whatsapp.accessToken && <li>Meta: Empfang von Nachrichten über WhatsApp</li>}
        <li>Anbieter für den E-Mail-Versand</li>
        <li>Energieversorger und Netzbetreiber, soweit es für Ihren Auftrag nötig ist</li>
      </ul>
    </Fragment>],
    ["Verarbeitung außerhalb der EU", <p key="s">
      Einige dieser Anbieter haben ihren Sitz in den USA. Eine Übermittlung dorthin erfolgt nur unter den Voraussetzungen
      der Art. 44 ff. DSGVO, zum Beispiel auf Grundlage eines Angemessenheitsbeschlusses oder von
      EU-Standardvertragsklauseln.
    </p>],
    ["Speicherdauer", <Fragment key="s">
      <p>
        Die Daten bleiben gespeichert, solange der Zugang besteht. Danach löschen wir sie, sobald keine gesetzliche
        Pflicht zur Aufbewahrung mehr gilt.
      </p>
      <p>Für Geschäftsbriefe, Rechnungen und Buchführung gelten je nach Unterlage Fristen von 6 bis 10 Jahren.</p>
    </Fragment>],
    ["Sicherheit", <p key="s">
      Die Übertragung ist verschlüsselt (HTTPS). Die Daten verschiedener Kunden sind voneinander getrennt, und jeder
      Zugang sieht nur, was seine Rolle erlaubt.
    </p>],
    ["Pflicht zur Angabe", <p key="s">
      Ohne E-Mail-Adresse und Passwort ist keine Anmeldung möglich, ohne Vertrags- und Zählerdaten keine Betreuung der
      Verträge. Gesetzlich sind Sie zur Angabe nicht verpflichtet.
    </p>],
    ["Ihre Rechte", <Fragment key="s">
      <p>Sie haben das Recht auf:</p>
      <ul>
        <li>Auskunft (Art. 15 DSGVO)</li>
        <li>Berichtigung (Art. 16 DSGVO)</li>
        <li>Löschung (Art. 17 DSGVO)</li>
        <li>Einschränkung der Verarbeitung (Art. 18 DSGVO)</li>
        <li>Datenübertragbarkeit (Art. 20 DSGVO)</li>
      </ul>
      <p>
        <strong>Widerspruch (Art. 21 DSGVO):</strong> Einer Verarbeitung auf Grundlage von Art. 6 Abs. 1 lit. f DSGVO
        können Sie aus Gründen Ihrer besonderen Situation jederzeit widersprechen.
      </p>
      <p>Wenden Sie sich dafür an die oben genannten Kontaktdaten.</p>
    </Fragment>],
    ["Beschwerde bei der Aufsichtsbehörde", <p key="s">
      Sie können sich bei einer Datenschutz-Aufsichtsbehörde beschweren, zum Beispiel an Ihrem Wohnort oder am Sitz
      unseres Unternehmens (Art. 77 DSGVO).
    </p>],
    ["Änderungen dieser Erklärung", <p key="s">
      Wir passen diese Erklärung an, wenn sich das Portal oder die Rechtslage ändert. Stand: Dezember 2026.
    </p>],
  ];

  return (
    <LegalPage title="Datenschutzerklärung">
      {sections.map(([title, body], index) => (
        <Fragment key={title}>
          <h2>{index + 1}. {title}</h2>
          {body}
        </Fragment>
      ))}
    </LegalPage>
  );
}
