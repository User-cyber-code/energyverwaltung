/** The owner of the company invites a further admin or changes one. */
import { useState } from "react";
import type { AdminAccountDTO } from "@/shared/domain";
import type { AdminAccountPayload } from "../api/portalApi";
import { FormDialog, TextField } from "../components/FormDialog";

/** Form for a further admin account of the company. */
export function AdminAccountDialog({ admin, onClose, onSave }: {
  /** null = new admin. */
  admin: AdminAccountDTO | null;
  onClose: () => void;
  onSave: (admin: AdminAccountPayload) => void;
}) {
  const [draft, setDraft] = useState<AdminAccountPayload>({ id: admin?.id, firstName: admin?.firstName ?? "", lastName: admin?.lastName ?? "", email: admin?.email ?? "", active: admin?.active ?? true });
  /** Changes single fields of the form. */
  const update = (values: Partial<AdminAccountPayload>) => setDraft((current) => ({ ...current, ...values }));
  return (
    <FormDialog
      title={admin ? "Administrator ändern" : "Administrator einladen"}
      text="Administratoren sehen alles, legen Mitarbeiter an und unterschreiben Vollmachten."
      submitLabel={admin ? "Speichern" : "Einladen"}
      canSubmit={Boolean(draft.firstName.trim() && draft.lastName.trim() && draft.email.includes("@"))}
      onSubmit={() => onSave(draft)}
      onClose={onClose}
      extra={admin ? <label className="switch-line"><input type="checkbox" className="switch" checked={draft.active} onChange={(event) => update({ active: event.target.checked })} /> Zugang aktiv</label> : undefined}
    >
      <div className="edit-form">
        <TextField label="Vorname" value={draft.firstName} onChange={(firstName) => update({ firstName })} />
        <TextField label="Nachname" value={draft.lastName} onChange={(lastName) => update({ lastName })} />
        <TextField label="E-Mail-Adresse" type="email" value={draft.email} onChange={(email) => update({ email })} />
      </div>
    </FormDialog>
  );
}
