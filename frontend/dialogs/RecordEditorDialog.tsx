/**
 * Generic editor for contracts, locations and documents. Which fields are
 * shown depends on the role; the backend applies the same whitelist.
 */
import { useState } from "react";
import { CheckCircle2, Trash2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CANCELLATION_STATES, CONTRACT_STATUSES, ENERGY_TYPES, INVOICE_STATES, SITE_USAGES } from "@/shared/domain";
import {
  CONTRACT_FIELDS,
  CUSTOMER_INVOICE_KEYS,
  CUSTOMER_LOCATION_KEYS,
  INVOICE_FIELDS,
  LOCATION_FIELDS,
  recordKindTitle,
  type RecordKind,
} from "@/shared/recordFields";

export type Draft = Record<string, string | number | boolean | null>;

/** What is being edited: an existing record (with id) or a new one (id null). */
export type EditorTarget = { kind: RecordKind; id: number | null; initial: Draft };

const FIELD_CONFIG = { contract: CONTRACT_FIELDS, location: LOCATION_FIELDS, invoice: INVOICE_FIELDS } as const;

/** Select options for the fields that are not free text. */
const SELECT_OPTIONS: Record<string, readonly string[]> = {
  status: CONTRACT_STATUSES,
  state: INVOICE_STATES,
  type: ENERGY_TYPES,
  cancellationState: CANCELLATION_STATES,
  usage: ["", ...SITE_USAGES],
};

/** Fields with a number; an empty field is saved as "not entered". */
const NUMBER_FIELDS: readonly string[] = ["areaM2"];

/** Returns the field keys the current role may see in the editor. */
function visibleKeys(target: EditorTarget, isService: boolean): readonly string[] | null {
  if (isService || target.kind === "contract") return null; // all fields
  if (target.kind === "location") return CUSTOMER_LOCATION_KEYS;
  if (target.kind === "invoice" && target.id === null) return CUSTOMER_INVOICE_KEYS;
  return [];
}

/** Generic create/edit form for contracts, locations and documents. */
export function RecordEditorDialog({
  target,
  isService,
  onClose,
  onSave,
  onDelete,
}: {
  target: EditorTarget;
  isService: boolean;
  onClose: () => void;
  onSave: (target: EditorTarget, draft: Draft) => void;
  onDelete: (target: EditorTarget) => void;
}) {
  const [draft, setDraft] = useState<Draft>(target.initial);
  const isNew = target.id === null;
  const allowed = visibleKeys(target, isService);
  const fields = FIELD_CONFIG[target.kind].filter(([key]) => allowed === null || allowed.includes(key));
  /** Updates one field of the draft. */
  const setField = (key: string, value: string | number | null) => setDraft((current) => ({ ...current, [key]: value }));

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="editor-dialog">
        <DialogHeader>
          <DialogTitle>
            {recordKindTitle(target.kind)} {isNew ? "hinzufügen" : "bearbeiten"}
          </DialogTitle>
          <DialogDescription>
            {isService
              ? "Service-Team-Vollzugriff: Änderungen werden vollständig protokolliert."
              : target.kind === "contract"
                ? "Ihre Änderungen gelten sofort und werden protokolliert."
              : target.kind === "location"
                ? "Sie bearbeiten ausschließlich freigegebene Objekt- und Kontaktdaten."
                : "Dokumente können hochgeladen werden; Prüfstatus und Beträge pflegt LORE."}
          </DialogDescription>
        </DialogHeader>
        <div className="edit-form">
          {fields.map(([key, label]) => (
            <label key={key}>
              <span>{label}</span>
              {SELECT_OPTIONS[key] ? (
                <select value={String(draft[key] ?? "")} onChange={(e) => setField(key, e.target.value)}>
                  {SELECT_OPTIONS[key].map((option) => (
                    <option key={option} value={option}>{option || "Nicht angegeben"}</option>
                  ))}
                </select>
              ) : NUMBER_FIELDS.includes(key) ? (
                <input type="number" min={0} value={Number(draft[key]) || ""} onChange={(e) => setField(key, e.target.value ? Number(e.target.value) : null)} />
              ) : (
                <input value={String(draft[key] ?? "")} onChange={(e) => setField(key, e.target.value)} />
              )}
            </label>
          ))}
        </div>
        <div className="editor-footer">
          {!isNew && isService ? (
            <button className="delete-action" onClick={() => onDelete(target)}>
              <Trash2 size={16} /> Löschen
            </button>
          ) : (
            <span />
          )}
          <div>
            <button className="cancel-action" onClick={onClose}>
              Abbrechen
            </button>
            <button className="primary" onClick={() => onSave(target, draft)}>
              <CheckCircle2 size={16} /> Änderungen speichern
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
