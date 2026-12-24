/** KI-Center: entry points for the AI document recognition. */
import { CheckCircle2, FileText, Sparkles, Upload, WalletCards } from "lucide-react";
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
    { title: "Jahresabrechnung", text: "Gesellschaft, Zählpunkt, Verbrauch, Kosten und Vertragsdaten erkennen.", action: onInvoice, label: "Rechnung analysieren", icon: WalletCards },
    { title: "Preisanpassung", text: "Neue Arbeits- und Grundpreise sowie Wirksamkeitsdatum automatisch erfassen.", action: onLetter, label: "Schreiben analysieren", icon: Sparkles },
    { title: "Kündigungsbestätigung", text: "Vertragsende, Lieferende und offene Fristen dem Vertrag zuordnen.", action: onLetter, label: "Bestätigung prüfen", icon: CheckCircle2 },
    { title: "Zählerwechsel & sonstige Post", text: "Alte und neue Zählernummer, Stichtag und Versorger erkennen.", action: onLetter, label: "Dokument erkennen", icon: FileText },
  ];
  return (
    <>
      <PageHead eyebrow="LORE AI DOCUMENT CONTROL" title="KI-Center" text="Ein zentraler Arbeitsbereich für Rechnungen, Preisanpassungen, Vertragsbestätigungen und Versorgerschreiben." action={<button className="primary" onClick={onInvoice}><Upload size={17} /> Dokument hochladen</button>} />
      <section className="ai-center-hero">
        <div className="ai-center-orb"><Sparkles /></div>
        <div><span>INTELLIGENTE DOKUMENTENVERARBEITUNG</span><h2>Dokument rein. Daten automatisch am richtigen Ort.</h2><p>Die KI erkennt Dokumenttyp, Gesellschaft, Objekt und Zählpunkt. Anschließend zeigt sie transparent, welche Daten neu angelegt oder geändert werden.</p></div>
        <b>{isService ? "KONZERN · DIREKTÜBERNAHME" : "KUNDE · MIT PRÜFFREIGABE"}</b>
      </section>
      <div className="ai-capability-grid">
        {capabilities.map(({ title, text, action, label, icon: Icon }) => (
          <section className="panel ai-capability-card" key={title}>
            <div><Icon /></div><h3>{title}</h3><p>{text}</p><button onClick={action}>{label}</button>
          </section>
        ))}
      </div>
      <section className="panel ai-activity-panel">
        <div><span>LETZTE KI-AKTIVITÄTEN</span><h3>Zuletzt verarbeitete Dokumente</h3></div>
        {activities.map((entry) => (
          <div className="ai-activity-row" key={entry.id}><FileText /><span><strong>{entry.title}</strong><small>{entry.detail}</small></span><b>{entry.time}</b></div>
        ))}
        {activities.length === 0 && <p className="empty-note">Noch keine Dokumente verarbeitet.</p>}
      </section>
    </>
  );
}
