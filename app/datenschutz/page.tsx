/** /datenschutz – privacy information (Art. 13 GDPR); public. Describes what the portal really does. */
import type { Metadata } from "next";
import { LegalPage, OperatorDetails } from "@/frontend/standalone/LegalPage";
import { getConfig } from "@/server/config/env";
import { OPERATOR } from "@/shared/legal";

export const metadata: Metadata = { title: "Datenschutz | LORE Energieportal" };
export const dynamic = "force-dynamic";

export default function DatenschutzPage() {
  const config = getConfig();
  const recognition = config.anthropicApiKey ? "Anthropic (Claude)" : config.geminiApiKey ? "Google (Gemini)" : null;
  return (
    <LegalPage title="Datenschutzerklärung">
      <h2>1. Verantwortlicher</h2>
      <OperatorDetails />
      {OPERATOR.dataProtectionOfficer && <p>Datenschutzbeauftragter: {OPERATOR.dataProtectionOfficer}</p>}
      <p>
        Für Daten, die ein Kunde über seine Gebäude, Mieter oder Mitarbeiter im Portal speichert, ist der Kunde
        verantwortlich. Der Betreiber verarbeitet sie in seinem Auftrag (Art. 28 DSGVO).
      </p>

      <h2>2. Welche Daten das Portal verarbeitet</h2>
      <ul>
        <li>Zugangsdaten: Name, E-Mail-Adresse und Passwort. Das Passwort wird nur verschlüsselt als Prüfwert gespeichert.</li>
        <li>Vertragsdaten: Firma, Standorte, Ansprechpartner, Zählernummern, Lieferverträge, Verbrauch und Kosten.</li>
        <li>Zählerstände mit Datum sowie hochgeladene Zählerfotos, Rechnungen und Schreiben.</li>
        <li>Protokoll: wer wann welche Angaben im Portal geändert hat.</li>
        <li>Verbindungsdaten: Beim Aufruf verarbeitet der Hosting-Anbieter technisch nötige Daten wie die IP-Adresse.</li>
      </ul>

      <h2>3. Zwecke und Rechtsgrundlagen</h2>
      <ul>
        <li>Bereitstellung des Portals und Betreuung der Energieverträge (Art. 6 Abs. 1 lit. b DSGVO).</li>
        <li>Sicherheit und Nachvollziehbarkeit, zum Beispiel Schutz vor dem Ausprobieren von Passwörtern (Art. 6 Abs. 1 lit. f DSGVO).</li>
        <li>Erfüllung gesetzlicher Aufbewahrungspflichten (Art. 6 Abs. 1 lit. c DSGVO).</li>
      </ul>

      {recognition && (
        <>
          <h2>4. Automatische Dokumentenerkennung</h2>
          <p>
            Wenn Sie ein Zählerfoto, eine Rechnung oder ein Schreiben hochladen, wird die Datei zum Auslesen an {recognition}{" "}
            übermittelt. Dabei können Daten auch außerhalb der EU verarbeitet werden. Sie prüfen das Ergebnis, bevor es
            übernommen wird. Ohne Hochladen findet keine Übermittlung statt.
          </p>
        </>
      )}

      <h2>{recognition ? 5 : 4}. Empfänger</h2>
      <ul>
        <li>Anbieter für Hosting und Datenbank. Als Serverstandort ist Frankfurt am Main vorgesehen.</li>
        {recognition && <li>Anbieter der Dokumentenerkennung: {recognition}.</li>}
        <li>Anbieter für den E-Mail-Versand, wenn Einladungen oder Unterlagen per E-Mail verschickt werden.</li>
      </ul>

      <h2>{recognition ? 6 : 5}. Cookies</h2>
      <p>
        Das Portal setzt nur ein technisch notwendiges Cookie. Es hält Sie bis zu 12 Stunden angemeldet und wird beim
        Abmelden gelöscht. Dafür ist nach § 25 Abs. 2 TDDDG keine Einwilligung nötig. Es gibt kein Tracking und keine Werbung.
      </p>

      <h2>{recognition ? 7 : 6}. Speicherdauer</h2>
      <p>
        Die Daten bleiben gespeichert, solange der Zugang besteht. Danach werden sie gelöscht, sobald keine gesetzliche
        Aufbewahrungsfrist mehr gilt.
      </p>

      <h2>{recognition ? 8 : 7}. Ihre Rechte</h2>
      <p>
        Sie haben das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung, Datenübertragbarkeit und
        Widerspruch (Art. 15 bis 21 DSGVO). Schreiben Sie dafür an {OPERATOR.email ? <a href={`mailto:${OPERATOR.email}`}>{OPERATOR.email}</a> : "den Betreiber"}.
        Außerdem können Sie sich bei einer Datenschutz-Aufsichtsbehörde beschweren.
      </p>
    </LegalPage>
  );
}
