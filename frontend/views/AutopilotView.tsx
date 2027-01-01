/** Prepared mails: readings for the grid operators and bills for the bookkeeping, each sent with one click. */
import type { ContractDTO, DispatchDTO, InvoiceDTO, LegalEntityDTO, MeterReadingDTO } from "@/shared/domain";
import { billMail, billRecipient, readingMail, type MailText } from "@/shared/dispatchText";
import { formatReading } from "@/shared/numbers";
import { Detail } from "../components/Detail";
import { PageHead } from "../components/PageHead";

/** The prepared text, to read before sending. */
function MailPreview({ mail }: { mail: MailText }) {
  return (
    <details className="mail-preview">
      <summary>E-Mail-Text ansehen</summary>
      <strong>{mail.subject}</strong>
      <p>{mail.text}</p>
    </details>
  );
}

/** One prepared mail. */
function PreparedCard({ title, isReady, details, mail, children }: {
  title: string;
  /** False while the recipient is missing. */
  isReady: boolean;
  details: [label: string, value: string][];
  mail: MailText;
  children: React.ReactNode;
}) {
  return (
    <article className="panel prepared-card">
      <header>
        <h3>{title}</h3>
        <b className={`badge ${isReady ? "good" : "warn"}`}>{isReady ? "Versandbereit" : "Empfänger fehlt"}</b>
      </header>
      <div className="detail-grid">{details.map(([label, value]) => <Detail key={label} label={label} value={value} />)}</div>
      <MailPreview mail={mail} />
      <footer>{children}</footer>
    </article>
  );
}

/** Page "Autopilot": last reading per meter and bills, each with its send button and status. */
export function AutopilotView({ company, contracts, readings, invoices, entities, dispatches, canSendReadings, canSendBills, actions }: {
  company: { name: string; billEmail: string };
  contracts: ContractDTO[];
  /** Oldest first. */
  readings: MeterReadingDTO[];
  invoices: InvoiceDTO[];
  entities: LegalEntityDTO[];
  dispatches: DispatchDTO[];
  canSendReadings: boolean;
  canSendBills: boolean;
  actions: {
    onSendReading: (contract: ContractDTO) => void;
    onSendBill: (invoice: InvoiceDTO) => void;
    onEditGridOperator: (contract: ContractDTO) => void;
    /** Opens the company profile with the address of the bookkeeping. */
    onEditBillEmail: () => void;
    onRemind: (dispatch: DispatchDTO) => void;
    onConfirm: (dispatch: DispatchDTO) => void;
  };
}) {
  /** Latest real reading of each meter that has not been sent yet. */
  const openReadings = canSendReadings
    ? contracts.flatMap((contract) => {
        const reading = readings.filter((r) => r.contractId === contract.id && !r.isEstimate).at(-1);
        return reading && !dispatches.some((d) => d.readingId === reading.id) ? [{ contract, reading }] : [];
      })
    : [];
  /** Bills with a file that have not been sent yet. */
  const openBills = canSendBills ? invoices.filter((invoice) => invoice.files.length > 0 && !dispatches.some((d) => d.invoiceId === invoice.id)) : [];

  return (
    <>
      <PageHead title="Autopilot" text="Alles ist vorbereitet: Empfänger, Text und Anhang. Ein Klick genügt." />
      {openReadings.length + openBills.length === 0 && (
        <div className="panel empty-card">
          <h2>Alles versendet</h2>
          <p>Sobald ein neuer Zählerstand oder eine Rechnung mit Datei im Portal liegt, steht hier der fertige Versand.</p>
        </div>
      )}
      <div className="card-grid">
        {openReadings.map(({ contract, reading }) => {
          const isReady = Boolean(contract.gridEmail);
          return (
            <PreparedCard
              key={`reading-${reading.id}`}
              title="Zählerstand"
              isReady={isReady}
              details={[
                ["An", contract.gridOperator || "Netzbetreiber"],
                ["Zähler", contract.meter],
                ["Zählerstand", `${formatReading(reading.value)} ${reading.unit}`],
                ["Objekt", contract.site],
              ]}
              mail={readingMail(company.name, contract, reading)}
            >
              {isReady && <button className="primary" onClick={() => actions.onSendReading(contract)}>Zählerstand senden</button>}
              <button className={isReady ? "link-contract" : "secondary-action"} onClick={() => actions.onEditGridOperator(contract)}>{isReady ? "Netzbetreiber ändern" : "Netzbetreiber eintragen"}</button>
            </PreparedCard>
          );
        })}
        {openBills.map((invoice) => {
          const recipient = billRecipient(entities, company.billEmail, invoice.site);
          return (
            <PreparedCard
              key={`bill-${invoice.id}`}
              title="Jahresabrechnung"
              isReady={Boolean(recipient)}
              details={[
                ["Empfänger", recipient || "Buchhaltung"],
                ["Anhang", invoice.file],
                ["Betrag", invoice.amount],
                ["Objekt", invoice.site],
              ]}
              mail={billMail(company.name, invoice)}
            >
              {recipient ? <button className="primary" onClick={() => actions.onSendBill(invoice)}>E-Mail senden</button> : <button className="secondary-action" onClick={actions.onEditBillEmail}>Empfänger eintragen</button>}
            </PreparedCard>
          );
        })}
      </div>
      {dispatches.length > 0 && (
        <section className="panel card page-section">
          <h2>Versandstatus</h2>
          <ul className="status-list">
            {dispatches.map((dispatch) => (
              <li key={dispatch.id}>
                <span><strong>{dispatch.subject}</strong><small>An {dispatch.recipient}, {dispatch.sentOn}{dispatch.remindedOn && `, erinnert am ${dispatch.remindedOn}`}</small></span>
                <b className={`badge ${dispatch.status === "bestaetigt" ? "good" : dispatch.overdue ? "warn" : ""}`}>{dispatch.status === "bestaetigt" ? "Bestätigt" : dispatch.overdue ? "Antwort steht aus" : "Gesendet"}</b>
                {dispatch.status === "gesendet" && (
                  <div>
                    {dispatch.overdue && <button className="secondary-action" onClick={() => actions.onRemind(dispatch)}>Erinnern</button>}
                    <button className="link-contract" onClick={() => actions.onConfirm(dispatch)}>Als bestätigt markieren</button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
