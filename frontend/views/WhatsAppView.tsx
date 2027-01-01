/** WhatsApp inbox: the customer's own number, what arrived, and the questions about uncertain photos. */
import { FileText, MessageCircle, Plus } from "lucide-react";
import type { ContractDTO, WhatsAppContactDTO, WhatsAppDTO, WhatsAppMessageDTO, WhatsAppStatus } from "@/shared/domain";
import { formatReading } from "@/shared/numbers";
import { Detail } from "../components/Detail";
import { PageHead } from "../components/PageHead";

const STATUS: Record<WhatsAppStatus, { label: string; tone: string }> = {
  zugeordnet: { label: "Sicher zugeordnet", tone: "good" },
  rueckfrage: { label: "Rückfrage", tone: "warn" },
  unbekannt: { label: "Unbekannte Nummer", tone: "bad" },
  erledigt: { label: "Erledigt", tone: "" },
};

/** One message as card: sender, recognised data and what can be done now. */
function MessageCard({ message, contract, onOpen, onAnswer, onDismiss }: {
  message: WhatsAppMessageDTO;
  contract: ContractDTO | undefined;
  onOpen: (contract: ContractDTO) => void;
  onAnswer: () => void;
  onDismiss: () => void;
}) {
  const { label, tone } = STATUS[message.status];
  const { recognised } = message;
  const title = message.status === "zugeordnet" ? (recognised ? "Zählerstand erkannt" : "Dokument zugeordnet") : message.status === "rueckfrage" ? "Bitte kurz bestätigen" : "Nachricht";
  return (
    <article className="panel inbox-card">
      <header>
        <div>
          <h3>{title}</h3>
          <small>{message.sender}, {message.receivedAt}</small>
        </div>
        <b className={`badge ${tone}`}>{label}</b>
      </header>
      {message.question && <p className="inbox-question">{message.question}</p>}
      {(contract || recognised) && (
        <div className="detail-grid">
          {contract && <Detail label="Objekt" value={contract.site} />}
          {recognised && <Detail label="Zählernummer" value={contract?.meter ?? recognised.meterNumbers[0] ?? "nicht lesbar"} />}
          {recognised && <Detail label="Zählerstand" value={`${formatReading(recognised.reading)} ${recognised.unit}`} />}
          <Detail label="Eingang" value={`${message.sender.split(", ").at(-1)} / ${recognised ? "Foto" : "Dokument"}`} />
        </div>
      )}
      {!contract && !recognised && message.text && <p>„{message.text}“</p>}
      <footer>
        {message.status === "zugeordnet" && contract && <button className="secondary-action" onClick={() => onOpen(contract)}>{recognised ? "Zählerstand öffnen" : "Vertrag öffnen"}</button>}
        {message.status === "rueckfrage" && <button className="primary" onClick={onAnswer}>Zuordnen</button>}
        {message.fileUrl && <a className="secondary-action" href={message.fileUrl} target="_blank" rel="noreferrer"><FileText size={16} /> Datei ansehen</a>}
        {(message.status === "rueckfrage" || message.status === "unbekannt") && <button className="link-contract" onClick={onDismiss}>Verwerfen</button>}
      </footer>
    </article>
  );
}

/** Page "WhatsApp": received photos, open questions, the number and its contacts. */
export function WhatsAppView({ whatsapp, contracts, isService, canManage, demoMode, actions }: {
  whatsapp: WhatsAppDTO;
  contracts: ContractDTO[];
  isService: boolean;
  /** May release people for the number. */
  canManage: boolean;
  demoMode: boolean;
  actions: {
    onOpenContract: (contract: ContractDTO) => void;
    onAnswer: (message: WhatsAppMessageDTO) => void;
    onDismiss: (message: WhatsAppMessageDTO) => void;
    onEditNumber: () => void;
    /** null = new contact. */
    onEditContact: (contact: WhatsAppContactDTO | null) => void;
    onSample: (contactId: number, isClear: boolean) => void;
  };
}) {
  const { number, ready, contacts, messages } = whatsapp;
  const isActive = Boolean(number) && ready;
  return (
    <>
      <PageHead title="WhatsApp-Eingang" text="Zähler fotografieren, an die eigene Nummer schicken, fertig. Unklare Daten fragt LORE hier nach, bevor etwas gebucht wird." />
      <div className="split-page">
        <section className="stack">
          {[...messages].sort((a, b) => Number(b.status === "rueckfrage") - Number(a.status === "rueckfrage")).map((message) => (
            <MessageCard
              key={message.id}
              message={message}
              contract={contracts.find((contract) => contract.id === message.contractId)}
              onOpen={actions.onOpenContract}
              onAnswer={() => actions.onAnswer(message)}
              onDismiss={() => actions.onDismiss(message)}
            />
          ))}
          {messages.length === 0 && (
            <div className="panel empty-card">
              <MessageCircle size={28} strokeWidth={1.6} />
              <h2>Noch keine Nachrichten</h2>
              <p>Ein Foto genügt: Zählernummer, Zählerstand und Objekt erkennt die KI selbst. Auch PDF-Rechnungen kommen hier an.</p>
            </div>
          )}
        </section>
        <aside className="stack">
          <section className="panel card">
            <span className="card-label">Eigene WhatsApp-Nummer</span>
            <strong className="big-number">{number || "Noch keine"}</strong>
            <p>{isActive ? "Diese Nummer gehört nur Ihrem Unternehmen." : number ? "Die Nummer ist eingetragen, WhatsApp aber noch nicht verbunden." : "LORE richtet die Nummer für Ihr Unternehmen ein."}</p>
            {isService && <button className="secondary-action" onClick={actions.onEditNumber}>Nummer zuordnen</button>}
          </section>
          {canManage && (
            <section className="panel card">
              <div className="card-head">
                <h2>Wer darf senden?</h2>
                <button className="link-contract" onClick={() => actions.onEditContact(null)}><Plus size={16} /> Hinzufügen</button>
              </div>
              <ul className="plain-list">
                {contacts.map((contact) => (
                  <li key={contact.id}>
                    <button onClick={() => actions.onEditContact(contact)}>
                      <span><strong>{contact.name}</strong><small>{contact.role}, {contact.phone}</small></span>
                      <small>{!contact.active ? "Gesperrt" : contact.locationIds ? `${contact.locationIds.length} Obj.` : "Alle Objekte"}</small>
                    </button>
                  </li>
                ))}
              </ul>
              {contacts.length === 0 && <p>Tragen Sie Hausmeister und Mitarbeiter mit ihrer Handynummer ein. Andere Nummern werden abgewiesen.</p>}
            </section>
          )}
          {demoMode && contacts.length > 0 && (
            <section className="panel card">
              <h2>Ausprobieren</h2>
              <p>So kommt ein Foto von {contacts[0].name} an.</p>
              <button className="secondary-action" onClick={() => actions.onSample(contacts[0].id, true)}>Zählerfoto senden</button>
              <button className="secondary-action" onClick={() => actions.onSample(contacts[0].id, false)}>Unklares Foto senden</button>
            </section>
          )}
        </aside>
      </div>
    </>
  );
}
