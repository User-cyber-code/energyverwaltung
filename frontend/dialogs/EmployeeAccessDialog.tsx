/** Customer admin creates/edits the employee account and its rights. */
import { useState } from "react";
import { CheckCircle2, Users } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { showMessage } from "../components/Messages";
import { DEFAULT_EMPLOYEE_RIGHTS, type EmployeeDTO, type EmployeeRights } from "@/shared/domain";
import type { EmployeePayload } from "../api/portalApi";

/** "1 freier Benutzerplatz", "3 freie Benutzerplätze" or the hint to upgrade. */
function freeSeatsLabel(free: number): string {
  if (free <= 0) return "Alle Benutzerplätze belegt – bitte Tarif erweitern";
  return free === 1 ? "1 freier Benutzerplatz" : `${free} freie Benutzerplätze`;
}

const RIGHT_LABELS: { key: keyof EmployeeRights; label: string; text: string }[] = [
  { key: "dashboard", label: "Dashboard sehen", text: "Portfolio-Kennzahlen und Fristen" },
  { key: "contractsView", label: "Verträge sehen", text: "Verträge und Zählpunkte öffnen" },
  { key: "contractsEdit", label: "Verträge bearbeiten", text: "Verträge hinzufügen, ändern und löschen" },
  { key: "invoicesView", label: "Rechnungen sehen", text: "Jahresabrechnungen und LORE-Rechnungen" },
  { key: "invoicesUpload", label: "Dokumente hochladen", text: "Rechnungen und Schreiben einstellen" },
  { key: "aiUse", label: "KI-Center verwenden", text: "Automatische Erkennung starten" },
  { key: "settingsView", label: "Einstellungen sehen", text: "Konzernprofil lesen, nicht bearbeiten" },
];

/** Creates (employee = null) or edits one employee account and its rights. */
export function EmployeeAccessDialog({
  employee,
  userUsage,
  onClose,
  onSave,
}: {
  employee: EmployeeDTO | null;
  /** Accounts in use and the plan limit – shown so the admin knows how many seats are left. */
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
    rights: employee?.rights ?? DEFAULT_EMPLOYEE_RIGHTS,
  });
  const update = <K extends keyof EmployeePayload>(key: K, value: EmployeePayload[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));

  /**
   * Same rules as before. An empty password means: when editing, keep the
   * stored one; for a new employee, send an invitation e-mail instead.
   */
  const save = () => {
    const passwordOk = !draft.password || draft.password.length >= 8;
    if (!draft.firstName.trim() || !draft.lastName.trim() || !draft.email.includes("@") || !passwordOk) {
      showMessage("Bitte Vorname, Nachname, eine gültige E-Mail-Adresse und ein Passwort mit mindestens 8 Zeichen eintragen.");
      return;
    }
    onSave(draft);
  };

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="employee-dialog">
        <DialogHeader><div className="dialog-kicker">MITARBEITERZUGANG · {userUsage.used} VON {userUsage.max} BENUTZERN</div><DialogTitle>{employee ? "Mitarbeiter und Rechte verwalten" : "Mitarbeiterzugang anlegen"}</DialogTitle><DialogDescription>Login-Daten erfassen und genau festlegen, welche Bereiche sichtbar oder bearbeitbar sind.</DialogDescription></DialogHeader>
        <div className="employee-status"><Users /><span><strong>{employee ? "Zugang vorhanden" : freeSeatsLabel(userUsage.max - userUsage.used)}</strong><small>Der Kunden-Admin kann diesen Zugang jederzeit deaktivieren oder Rechte ändern.</small></span><label><input type="checkbox" checked={draft.active} onChange={(event) => update("active", event.target.checked)} /> Aktiv</label></div>
        <div className="edit-form employee-form">
          <label><span>Vorname *</span><input value={draft.firstName} onChange={(event) => update("firstName", event.target.value)} /></label>
          <label><span>Nachname *</span><input value={draft.lastName} onChange={(event) => update("lastName", event.target.value)} /></label>
          <label><span>E-Mail-Adresse *</span><input type="email" value={draft.email} onChange={(event) => update("email", event.target.value)} placeholder="mitarbeiter@unternehmen.de" /></label>
          <label><span>Passwort vergeben</span><input type="password" value={draft.password} onChange={(event) => update("password", event.target.value)} placeholder={employee ? "Leer lassen = unverändert" : "Leer lassen = Einladung per E-Mail"} /></label>
        </div>
        <div className="rights-editor"><div><span>ZUGRIFFSRECHTE</span><strong>Was darf der Mitarbeiter sehen und bearbeiten?</strong></div>{RIGHT_LABELS.map((right) => <label key={right.key}><input type="checkbox" checked={draft.rights[right.key]} onChange={(event) => update("rights", { ...draft.rights, [right.key]: event.target.checked })} /><span><strong>{right.label}</strong><small>{right.text}</small></span></label>)}</div>
        <div className="editor-footer"><span>Passwörter werden ausschließlich verschlüsselt (gehasht) gespeichert.</span><div><button className="cancel-action" onClick={onClose}>Abbrechen</button><button className="primary" onClick={save}><CheckCircle2 size={16} /> Zugang speichern</button></div></div>
      </DialogContent>
    </Dialog>
  );
}
