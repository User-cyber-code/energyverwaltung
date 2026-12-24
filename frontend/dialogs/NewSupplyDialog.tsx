/** Add a meter + contract at an existing or a new supply address, or correct such a request. */
import { useMemo, useState } from "react";
import { CheckCircle2, ClipboardList, LockKeyhole, Plus } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ENERGY_TYPES, type ChangeRequestDTO, type ContractDTO, type LocationDTO, type MeterQuotaDTO, type SupplyPointFields } from "@/shared/domain";
import { quotaText } from "../components/MeterQuota";
import { showMessage } from "../components/Messages";

/** Fields that must be filled in, with the name shown in the message. */
const REQUIRED = [["address", "Lieferadresse"], ["meter", "Zählernummer"], ["provider", "Anbieter"]] as const;

/** Every known address once, from the contracts first, then from the locations. */
function supplyAddresses(contracts: ContractDTO[], locations: LocationDTO[]): { site: string; address: string }[] {
  const known = [...contracts, ...locations.map((l) => ({ site: l.name, address: l.address }))].filter((item) => item.address.trim());
  return [...new Map(known.map(({ site, address }) => [address, { site, address }])).values()];
}

/** Form for a new meter + contract at an existing or a new supply address. */
export function NewSupplyDialog({
  contracts,
  locations,
  presetAddress,
  isService,
  quota,
  request,
  onClose,
  onSubmit,
}: {
  contracts: ContractDTO[];
  locations: LocationDTO[];
  presetAddress: string;
  isService: boolean;
  /** A customer whose package is full sends a request; otherwise the contract is created at once. */
  quota: MeterQuotaDTO;
  /** Set when an existing request is corrected. */
  request?: ChangeRequestDTO;
  onClose: () => void;
  onSubmit: (data: SupplyPointFields, file: File | null) => void;
}) {
  const addresses = useMemo(() => supplyAddresses(contracts, locations), [contracts, locations]);
  /** True while a new address is typed; the only way for a customer without any address. */
  const [newAddress, setNewAddress] = useState(
    addresses.length === 0 || (!!request?.supplyPoint && !addresses.some((item) => item.address === request.supplyPoint?.address)),
  );
  const [file, setFile] = useState<File | null>(null);
  /** After the first attempt, empty required fields are marked. */
  const [checked, setChecked] = useState(false);
  const [draft, setDraft] = useState<SupplyPointFields>(request?.supplyPoint ?? {
    address: presetAddress || addresses[0]?.address || "",
    site: "",
    type: "Strom",
    meter: "",
    malo: "",
    provider: "",
    contractNumber: "",
    price: "",
    base: "",
    consumption: "",
    cost: "",
    start: "",
    end: "",
    cancellation: "",
    note: "",
  });
  const needsApproval = !isService && (!!request || quota.used >= quota.max);
  const isMissing = (key: keyof SupplyPointFields) => REQUIRED.some(([required]) => required === key) && !draft[key].trim();
  /** Names exactly the missing fields (the server enforces meter uniqueness again). */
  const submit = () => {
    setChecked(true);
    const missing = REQUIRED.filter(([key]) => isMissing(key)).map(([, label]) => label);
    if (missing.length > 0) {
      showMessage(`Bitte noch ausfüllen: ${missing.join(", ")}.`);
      return;
    }
    if (contracts.some((contract) => contract.meter.toLowerCase() === draft.meter.trim().toLowerCase())) {
      showMessage("Diese Zählernummer ist bereits vorhanden.");
      return;
    }
    onSubmit(draft, file);
  };
  /** Updates one form field. */
  const update = (key: keyof SupplyPointFields, value: string) => setDraft((current) => ({ ...current, [key]: value }));
  /** Renders one labelled text input bound to the draft. */
  const field = (key: keyof SupplyPointFields, label: string, placeholder = "") => (
    <label>
      <span>{label}</span>
      <input value={draft[key]} placeholder={placeholder} aria-invalid={checked && isMissing(key)} onChange={(event) => update(key, event.target.value)} />
    </label>
  );

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="new-supply-dialog">
        <DialogHeader>
          <div className="dialog-kicker">VERTRAG & ZÄHLPUNKT</div>
          <DialogTitle>{request ? "Antrag bearbeiten" : "Neuen Zählpunkt & Vertrag hinzufügen"}</DialogTitle>
          <DialogDescription>
            Pflicht sind nur Lieferadresse, Zählernummer und Anbieter. Den Rest können Sie später ergänzen.
          </DialogDescription>
        </DialogHeader>
        {!isService && (
          <div className="request-notice">
            {needsApproval ? <LockKeyhole /> : <CheckCircle2 />}
            {!needsApproval ? (
              <span><strong>Der Vertrag wird sofort angelegt</strong>{quotaText(quota)}.</span>
            ) : request ? (
              <span><strong>So geht es weiter</strong>LORE prüft Ihre Angaben. Danach steht der Vertrag unter „Verträge“.</span>
            ) : (
              <span><strong>Ihr Paket ist voll: {quotaText(quota)}</strong>Dieser Zählpunkt kostet extra. LORE muss ihn freigeben, danach steht der Vertrag unter „Verträge“.</span>
            )}
          </div>
        )}
        <div className="edit-form supply-form">
          {addresses.length > 0 && (
            <label className="form-wide">
              <span>Lieferadresse *</span>
              <select
                value={newAddress ? "" : draft.address}
                onChange={(event) => {
                  setNewAddress(!event.target.value);
                  update("address", event.target.value);
                }}
              >
                {addresses.map((item) => <option key={item.address} value={item.address}>{item.site === item.address ? item.address : `${item.site} · ${item.address}`}</option>)}
                <option value="">+ Neue Adresse eingeben</option>
              </select>
            </label>
          )}
          {newAddress && field("address", addresses.length > 0 ? "Neue Adresse *" : "Lieferadresse *", "Straße Hausnummer, PLZ Ort")}
          {newAddress && field("site", "Name des Objekts", "optional, z. B. Bürohaus Nord")}
          <label><span>Energieart</span><select value={draft.type} onChange={(event) => update("type", event.target.value)}>{ENERGY_TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>
          {field("meter", "Neue Zählernummer *", "z. B. DE000…")}
          {field("malo", "MaLo-/MeLo-ID", "optional")}
          {field("provider", "Anbieter *", "Versorger")}
          {field("contractNumber", "Vertragsnummer", "falls vorhanden")}
          {field("start", "Lieferbeginn", "TT.MM.JJJJ")}
          {field("end", "Vertragsende", "TT.MM.JJJJ")}
          {field("cancellation", "Kündigungsfrist", "TT.MM.JJJJ")}
          {field("price", "Arbeitspreis", "z. B. 24,18 ct")}
          {field("base", "Grundpreis", "z. B. 14,90 €")}
          {field("consumption", "Jahresverbrauch", "z. B. 25.000 kWh")}
          {field("cost", "Monatlicher Abschlag", "z. B. 620 €")}
          {needsApproval && <label className="form-wide"><span>Hinweis an das Service-Team</span><textarea value={draft.note} onChange={(event) => update("note", event.target.value)} placeholder="Zum Beispiel Einzugsdatum, Zählerwechsel oder Besonderheiten" /></label>}
          {!isService && <label className="form-wide"><span>Vertrag oder Rechnung anhängen (PDF oder Foto)</span>{request?.evidenceFileId && !file && <small>Bereits angehängt: {request.evidence}</small>}<input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={(event) => setFile(event.target.files?.[0] ?? null)} /></label>}
        </div>
        <div className="editor-footer"><span /><div><button className="cancel-action" onClick={onClose}>Abbrechen</button><button className="primary" onClick={submit}>{needsApproval ? <ClipboardList size={16} /> : <Plus size={16} />}{request ? "Änderungen speichern" : needsApproval ? "Zur Prüfung einreichen" : "Vertrag anlegen"}</button></div></div>
      </DialogContent>
    </Dialog>
  );
}
