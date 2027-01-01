/** Admin creates or edits an employee: person, role, sites and, if needed, every single right. */
import { useState } from "react";
import { EMPLOYEE_ROLES, MIN_PASSWORD_LENGTH, ROLE_RIGHTS, type EmployeeDTO, type EmployeeRights, type EmployeeRole, type LocationDTO } from "@/shared/domain";
import type { EmployeePayload } from "../api/portalApi";
import { FormDialog, TextField } from "../components/FormDialog";
import { showMessage } from "../components/Messages";
import { SiteChoice } from "../components/SiteChoice";

/** The rights that can be switched one by one. */
type RightKey = Exclude<keyof EmployeeRights, "role" | "locationIds">;

const RIGHT_LABELS: { key: RightKey; label: string; text: string }[] = [
  { key: "dashboard", label: "Übersicht sehen", text: "Kennzahlen und Fristen" },
  { key: "contractsView", label: "Portfolio sehen", text: "Verträge, Objekte und Zählpunkte" },
  { key: "contractsEdit", label: "Portfolio bearbeiten", text: "Verträge anlegen, ändern und löschen" },
  { key: "requests", label: "Änderungen anfragen", text: "Wünsche an LORE schicken, Zählerstände versenden" },
  { key: "meterPhotos", label: "Zähler fotografieren", text: "Zählerstände erfassen" },
  { key: "invoicesView", label: "Buchhaltung sehen", text: "Rechnungen und Kosten" },
  { key: "invoicesUpload", label: "Dokumente hochladen", text: "Rechnungen und Schreiben" },
  { key: "aiUse", label: "KI-Erkennung nutzen", text: "Rechnungen und Schreiben auslesen lassen" },
  { key: "settingsView", label: "Einstellungen sehen", text: "Firmendaten und Änderungshistorie" },
];

const ROLE_HINTS: Record<EmployeeRole, string> = {
  Geschäftsführung: "Sieht und bearbeitet alles.",
  Buchhaltung: "Sieht Portfolio und Buchhaltung, ändert keine Verträge.",
  Hausmeister: "Sieht nur zugewiesene Objekte und fotografiert Zähler.",
  Standortleitung: "Sieht das eigene Objekt und kann Änderungen anfragen.",
  Individuell: "Jedes Recht einzeln festgelegt.",
};

/** Roles that usually look after single sites. */
const SITE_ROLES: readonly EmployeeRole[] = ["Hausmeister", "Standortleitung"];

/** An employee starts as bookkeeper; the role is one click away. */
const NEW_RIGHTS: EmployeeRights = { ...ROLE_RIGHTS.Buchhaltung, role: "Buchhaltung", locationIds: null };

/** Form for an employee account: person, role, rights and sites. */
export function EmployeeAccessDialog({ employee, locations, userUsage, onClose, onSave }: {
  /** null = new account. */
  employee: EmployeeDTO | null;
  locations: LocationDTO[];
  /** Accounts in use and the limit of the plan. */
  userUsage: { used: number; max: number };
  onClose: () => void;
  onSave: (employee: EmployeePayload) => void;
}) {
  const [draft, setDraft] = useState<EmployeePayload>({
    id: employee?.id,
    firstName: employee?.firstName ?? "",
    lastName: employee?.lastName ?? "",
    email: employee?.email ?? "",
    password: "",
    active: employee?.active ?? true,
    rights: employee?.rights ?? NEW_RIGHTS,
  });
  const { rights } = draft;
  /** Changes single fields of the form. */
  const update = (values: Partial<EmployeePayload>) => setDraft((current) => ({ ...current, ...values }));
  /** Changes single rights and keeps the others. */
  const updateRights = (values: Partial<EmployeeRights>) => update({ rights: { ...rights, ...values } });

  /** Takes over the rights of a role; "Individuell" keeps the current ones. */
  const chooseRole = (role: EmployeeRole) => {
    if (role === "Individuell") return updateRights({ role });
    updateRights({ ...ROLE_RIGHTS[role], role, locationIds: SITE_ROLES.includes(role) ? rights.locationIds ?? [] : null });
  };

  /** An empty password keeps the stored one, or sends an invitation to a new employee. */
  const save = () => {
    const passwordOk = !draft.password || draft.password.length >= 8;
    if (!draft.firstName.trim() || !draft.lastName.trim() || !draft.email.includes("@") || !passwordOk) {
      return showMessage(`Bitte Vorname, Nachname, eine gültige E-Mail-Adresse und ein Passwort mit mindestens ${MIN_PASSWORD_LENGTH} Zeichen eintragen.`);
    }
    if (rights.locationIds?.length === 0) return showMessage("Bitte mindestens ein Objekt zuweisen oder „Alle Objekte“ wählen.");
    onSave(draft);
  };

  return (
    <FormDialog
      title={employee ? `${employee.firstName} ${employee.lastName}` : "Mitarbeiter hinzufügen"}
      text={employee ? "Zugang und Rechte ändern." : `${userUsage.used} von ${userUsage.max} Zugängen belegt. Ohne Passwort erhält die Person eine Einladung per E-Mail.`}
      submitLabel="Speichern"
      onSubmit={save}
      onClose={onClose}
      extra={<label className="switch-line"><input type="checkbox" className="switch" checked={draft.active} onChange={(event) => update({ active: event.target.checked })} /> Zugang aktiv</label>}
    >
      <div className="edit-form">
        <TextField label="Vorname" value={draft.firstName} onChange={(firstName) => update({ firstName })} />
        <TextField label="Nachname" value={draft.lastName} onChange={(lastName) => update({ lastName })} />
        <TextField label="E-Mail-Adresse" type="email" value={draft.email} onChange={(email) => update({ email })} />
        <TextField label="Passwort" type="password" autoComplete="new-password" value={draft.password} onChange={(password) => update({ password })} placeholder={employee ? "Leer = unverändert" : "Leer = Einladung per E-Mail"} />
      </div>
      <fieldset className="role-choice">
        <legend>Rolle</legend>
        {EMPLOYEE_ROLES.map((role) => (
          <label key={role} className={rights.role === role ? "chosen" : ""}>
            <input type="radio" name="role" checked={rights.role === role} onChange={() => chooseRole(role)} />
            <span><strong>{role}</strong><small>{ROLE_HINTS[role]}</small></span>
          </label>
        ))}
      </fieldset>
      <SiteChoice locations={locations} value={rights.locationIds} onChange={(locationIds) => updateRights({ locationIds })} />
      <details className="rights-details" open={rights.role === "Individuell"}>
        <summary>Rechte einzeln festlegen</summary>
        {RIGHT_LABELS.map(({ key, label, text }) => (
          <label key={key} className="switch-line">
            <span><strong>{label}</strong><small>{text}</small></span>
            <input type="checkbox" className="switch" checked={rights[key]} onChange={(event) => updateRights({ [key]: event.target.checked, role: "Individuell" })} />
          </label>
        ))}
      </details>
    </FormDialog>
  );
}
