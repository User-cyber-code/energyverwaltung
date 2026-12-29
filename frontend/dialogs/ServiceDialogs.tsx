/** Short forms of the LORE service: grid operator of a meter, change request and power of attorney. */
import { useState } from "react";
import { CANCELLATION_STATES, REQUEST_URGENCIES, type ContractDTO, type LocationDTO, type RequestUrgency } from "@/shared/domain";
import { POWER_OF_ATTORNEY } from "@/shared/powerOfAttorney";
import { contractFieldLabel, REQUESTABLE_FIELDS, type RequestableField } from "@/shared/recordFields";
import type { ContractChangePayload } from "../api/portalApi";
import { FormDialog, SelectField, TextField } from "../components/FormDialog";
import { SignaturePad } from "../components/SignaturePad";

/** Who receives the readings of this meter. */
export function GridOperatorDialog({ contract, onClose, onSave }: { contract: ContractDTO; onClose: () => void; onSave: (gridOperator: string, gridEmail: string) => void }) {
  const [gridOperator, setGridOperator] = useState(contract.gridOperator);
  const [gridEmail, setGridEmail] = useState(contract.gridEmail);
  return (
    <FormDialog title="Netzbetreiber" text={`${contract.site}, Zähler ${contract.meter}. Der Name steht meist auf der Rechnung.`} submitLabel="Speichern" canSubmit={Boolean(gridOperator.trim()) && gridEmail.includes("@")} onSubmit={() => onSave(gridOperator, gridEmail)} onClose={onClose}>
      <div className="edit-form one-column">
        <TextField label="Netzbetreiber" value={gridOperator} onChange={setGridOperator} />
        <TextField label="E-Mail für Zählerstände" type="email" value={gridEmail} onChange={setGridEmail} />
      </div>
    </FormDialog>
  );
}

/** "Änderung bei LORE anfragen" for one value of a contract. */
export function ContractChangeDialog({ contract, onClose, onSend }: { contract: ContractDTO; onClose: () => void; onSend: (change: ContractChangePayload, file: File | null) => void }) {
  const [field, setField] = useState<RequestableField>("cost");
  const [newValue, setNewValue] = useState("");
  const [reason, setReason] = useState("");
  const [urgency, setUrgency] = useState<RequestUrgency>("Normal");
  const [file, setFile] = useState<File | null>(null);
  /** The cancellation has fixed values, everything else is free text. */
  const isState = field === "cancellationState";
  return (
    <FormDialog title="Änderung anfragen" text={`${contract.site}, ${contract.type}. LORE prüft und trägt die Änderung ein.`} submitLabel="Anfrage senden" canSubmit={Boolean(newValue.trim())} onSubmit={() => onSend({ contractId: contract.id, field, newValue, reason, urgency }, file)} onClose={onClose}>
      <div className="edit-form">
        <label>
          <span>Was soll geändert werden?</span>
          <select value={field} onChange={(event) => { setField(event.target.value as RequestableField); setNewValue(event.target.value === "cancellationState" ? CANCELLATION_STATES[1] : ""); }}>
            {REQUESTABLE_FIELDS.map((key) => <option key={key} value={key}>{contractFieldLabel(key)}</option>)}
          </select>
          <small>Heute: {contract[field] || "nicht eingetragen"}</small>
        </label>
        {isState ? <SelectField label="Neuer Stand" value={newValue} options={CANCELLATION_STATES} onChange={setNewValue} /> : <TextField label="Neuer Wert" value={newValue} onChange={setNewValue} />}
        <label className="form-wide"><span>Hinweis (freiwillig)</span><textarea value={reason} onChange={(event) => setReason(event.target.value)} /></label>
        <SelectField label="Dringlichkeit" value={urgency} options={REQUEST_URGENCIES} onChange={setUrgency} />
        <label><span>Dokument (freiwillig)</span><input type="file" accept="application/pdf,image/png,image/jpeg,image/webp" onChange={(event) => setFile(event.target.files?.[0] ?? null)} /></label>
      </div>
    </FormDialog>
  );
}

/** Shows the full text and takes the signature. */
export function PowerOfAttorneyDialog({ location, company, onClose, onSign }: {
  location: LocationDTO;
  company: string;
  onClose: () => void;
  onSign: (data: { signerName: string; signerRole: string; signature: string }) => void;
}) {
  const [signerName, setSignerName] = useState("");
  const [signerRole, setSignerRole] = useState("");
  const [signature, setSignature] = useState("");
  return (
    <FormDialog title="Vollmacht unterschreiben" text={`Für ${location.name}`} submitLabel="Vollmacht erteilen" canSubmit={Boolean(signerName.trim() && signerRole.trim() && signature)} onSubmit={() => onSign({ signerName, signerRole, signature })} onClose={onClose}>
      <div className="legal-text">
        <p><strong>{company}</strong> {POWER_OF_ATTORNEY.intro} <strong>{location.name}</strong></p>
        <p>{POWER_OF_ATTORNEY.scopeTitle}</p>
        <ul>{POWER_OF_ATTORNEY.scope.map((right) => <li key={right}>{right}</li>)}</ul>
        <p>{POWER_OF_ATTORNEY.limits}</p>
      </div>
      <div className="edit-form">
        <TextField label="Vor- und Nachname" value={signerName} onChange={setSignerName} />
        <TextField label="Funktion" value={signerRole} onChange={setSignerRole} placeholder="z. B. Geschäftsführung" />
      </div>
      <SignaturePad onChange={setSignature} />
    </FormDialog>
  );
}
