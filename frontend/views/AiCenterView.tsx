/** KI-Center: entry points for the AI document recognition. */
import { Upload } from "lucide-react";
import type { AuditEntryDTO } from "@/shared/domain";
import { PageHead } from "../components/PageHead";

/** KI-Center page with the four document types. */
export function AiCenterView({
  onInvoice,
  onLetter,
  isService,
  audit,
}: {
  onInvoice: () => void;
  onLetter: () => void;
  isService: boolean;
  /** History of the customer; the page lists the entries made by the AI. */
  audit: AuditEntryDTO[];
}) {
  const activities = audit.filter((entry) => entry.actor.includes("KI-Assistent")).slice(0, 5);
  const capabilities = [
    { title: "Jahresabrechnung", text: "Gesellschaft, Zählpunkt, Verbrauch, Kosten und Vertragsdaten erkennen.", action: onInvoice, label: "Rechnung analysieren" },
    { title: "Preisanpassung", text: "Neue Arbeits- und Grundpreise sowie Wirksamkeitsdatum automatisch erfassen.", action: onLetter, label: "Schreiben analysieren" },
    { title: "Kündigungsbestätigung", text: "Vertragsende, Lieferende und offene Fristen dem Vertrag zuordnen.", action: onLetter, label: "Bestätigung prüfen" },
    { title: "Zählerwechsel & sonstige Post", text: "Alte und neue Zählernummer, Stichtag und Versorger erkennen.", action: onLetter, label: "Dokument erkennen" },
  ];
  return (
    <>
      <PageHead title="KI-Center" text="Ein zentraler Arbeitsbereich für Rechnungen, Preisanpassungen, Vertragsbestätigungen und Versorgerschreiben." action={<button className="primary" onClick={onInvoice}><Upload size={17} /> Dokument hochladen</button>} />
      <section className="panel ai-center-hero">
        <div><h2>So werden Ihre Dokumente verarbeitet</h2><p>Die KI erkennt Dokumenttyp, Gesellschaft, Objekt und Zählpunkt. Anschließend zeigt sie transparent, welche Daten neu angelegt oder geändert werden.</p></div>
        <b>{isService ? "Konzern · Direktübernahme" : "Kunde · mit Prüffreigabe"}</b>
      </section>
      <section className="panel ai-capability-list">
        {capabilities.map(({ title, text, action, label }) => (
          <div className="ai-capability-row" key={title}>
            <div><h3>{title}</h3><p>{text}</p></div>
            <button className="secondary-action" onClick={action}>{label}</button>
          </div>
        ))}
      </section>
      <section className="panel ai-activity-panel">
        <h3>Zuletzt verarbeitete Dokumente</h3>
        {activities.map((entry) => (
          <div className="ai-activity-row" key={entry.id}><span><strong>{entry.title}</strong><small>{entry.detail}</small></span><b>{entry.time}</b></div>
        ))}
        {activities.length === 0 && <p className="empty-note">Noch keine Dokumente verarbeitet.</p>}
      </section>
    </>
  );
}
