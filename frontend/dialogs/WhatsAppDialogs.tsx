/** The three small forms of the WhatsApp inbox: number, contact and answer to a question. */
import { useState } from "react";
import { WHATSAPP_ROLES, type ContractDTO, type LocationDTO, type WhatsAppContactDTO, type WhatsAppDTO, type WhatsAppMessageDTO } from "@/shared/domain";
import { formatReading, parseGermanNumber } from "@/shared/numbers";
import type { WhatsAppContactPayload } from "../api/portalApi";
import { FormDialog, SelectField, TextField } from "../components/FormDialog";
import { MeterSelect } from "../components/MeterSelect";
import { SiteChoice } from "../components/SiteChoice";

/** LORE assigns the customer's own number. */
export function WhatsAppNumberDialog({ whatsapp, company, onClose, onSave }: {
  whatsapp: WhatsAppDTO;
  company: string;
  onClose: () => void;
  onSave: (number: string, phoneId: string) => void;
}) {
  const [number, setNumber] = useState(whatsapp.number);
  const [phoneId, setPhoneId] = useState(whatsapp.phoneId);
  return (
    <FormDialog title="WhatsApp-Nummer zuordnen" text={`Alles, was an diese Nummer geht, landet bei ${company}.`} submitLabel="Speichern" onSubmit={() => onSave(number, phoneId)} onClose={onClose}>
      <div className="edit-form one-column">
        <TextField label="Nummer" type="tel" value={number} onChange={setNumber} placeholder="+49 …" />
        <TextField label="Phone Number ID" inputMode="numeric" value={phoneId} onChange={setPhoneId} hint="Steht bei Meta for Developers unter WhatsApp, API-Einrichtung." />
      </div>
    </FormDialog>
  );
}

/** Releases a person for the number. */
export function WhatsAppContactDialog({ contact, locations, onClose, onSave, onRemove }: {
  /** null = new contact. */
  contact: WhatsAppContactDTO | null;
  locations: LocationDTO[];
  onClose: () => void;
  onSave: (contact: WhatsAppContactPayload) => void;
  onRemove: (contact: WhatsAppContactDTO) => void;
}) {
  const [draft, setDraft] = useState<WhatsAppContactPayload>({ id: contact?.id, name: contact?.name ?? "", role: contact?.role ?? "Hausmeister", phone: contact?.phone ?? "", locationIds: contact ? contact.locationIds : null, active: contact?.active ?? true });
  /** Changes single fields of the contact. */
  const update = (values: Partial<WhatsAppContactPayload>) => setDraft((current) => ({ ...current, ...values }));
  return (
    <FormDialog
      title={contact ? "Kontakt ändern" : "Kontakt hinzufügen"}
      text="Nur eingetragene Handynummern dürfen Fotos und Dokumente schicken."
      submitLabel="Speichern"
      canSubmit={Boolean(draft.name.trim() && draft.phone.trim()) && draft.locationIds?.length !== 0}
      onSubmit={() => onSave(draft)}
      onClose={onClose}
      extra={contact ? <button className="delete-action" onClick={() => onRemove(contact)}>Entfernen</button> : undefined}
    >
      <div className="edit-form">
        <TextField label="Name" value={draft.name} onChange={(name) => update({ name })} />
        <SelectField label="Rolle" value={draft.role} options={WHATSAPP_ROLES} onChange={(role) => update({ role })} />
        <TextField label="Handynummer" type="tel" value={draft.phone} onChange={(phone) => update({ phone })} placeholder="0151 …" />
      </div>
      <SiteChoice locations={locations} value={draft.locationIds} onChange={(locationIds) => update({ locationIds })} />
    </FormDialog>
  );
}

/** Confirms the data the AI was not sure about. */
export function WhatsAppAnswerDialog({ message, contracts, onClose, onAnswer }: {
  message: WhatsAppMessageDTO;
  contracts: ContractDTO[];
  onClose: () => void;
  /** `value` only for meter photos. */
  onAnswer: (contractId: number, value?: number) => void;
}) {
  const [contractId, setContractId] = useState(message.contractId);
  const [value, setValue] = useState(message.recognised ? formatReading(message.recognised.reading) : "");
  const reading = parseGermanNumber(value);
  const isPhoto = message.recognised !== null;
  return (
    <FormDialog
      title={isPhoto ? "Zählerstand bestätigen" : "Dokument zuordnen"}
      text={message.question}
      submitLabel="Bestätigen"
      canSubmit={contractId !== null && (!isPhoto || (reading !== null && reading >= 0))}
      onSubmit={() => onAnswer(contractId!, isPhoto ? reading! : undefined)}
      onClose={onClose}
    >
      {message.fileUrl && isPhoto && (
        // The photo comes from the portal's own protected address, which next/image cannot load.
        // eslint-disable-next-line @next/next/no-img-element
        <img className="answer-photo" src={message.fileUrl} alt="Foto aus WhatsApp" />
      )}
      <div className="edit-form one-column">
        <MeterSelect label="Zählpunkt" contracts={contracts} value={contractId} onChange={setContractId} />
        {isPhoto && <TextField label={`Zählerstand in ${message.recognised!.unit}`} inputMode="decimal" value={value} onChange={setValue} />}
      </div>
    </FormDialog>
  );
}
