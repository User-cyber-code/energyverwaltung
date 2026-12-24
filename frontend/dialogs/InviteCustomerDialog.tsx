/** LORE staff: onboard a new paying customer – company + admin, invited by e-mail. */
import { useState } from "react";
import { Building2, Send } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { showMessage } from "../components/Messages";
import { DEFAULT_PLAN_ID, PLAN_CATALOG, SHOW_PLAN_PRICES, type PlanId } from "@/shared/plans";

export type InviteCustomerPayload = { company: string; firstName: string; lastName: string; email: string; planId: PlanId };

/** "1 Benutzer · bis 20 Zählpunkte" (+ price when prices are shown) – one line per plan. */
const euro = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const PLAN_OPTIONS = PLAN_CATALOG.map((plan) => ({
  id: plan.id,
  label:
    `${plan.maxUsers} Benutzer · bis ${plan.maxMeters} Zählpunkte` +
    (SHOW_PLAN_PRICES ? ` · ${euro.format(plan.monthlyPriceCents / 100)}/Monat` : ""),
}));

/** Collects company and admin details; the admin then receives the invitation link. */
export function InviteCustomerDialog({
  onClose,
  onInvite,
}: {
  onClose: () => void;
  onInvite: (customer: InviteCustomerPayload) => void;
}) {
  const [draft, setDraft] = useState<InviteCustomerPayload>({
    company: "",
    firstName: "",
    lastName: "",
    email: "",
    planId: DEFAULT_PLAN_ID,
  });
  /** Updates one form field. */
  const update = <K extends keyof InviteCustomerPayload>(key: K, value: InviteCustomerPayload[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));

  /** Validates the required fields before sending the invitation. */
  const invite = () => {
    if (!draft.company.trim() || !draft.firstName.trim() || !draft.lastName.trim() || !draft.email.includes("@")) {
      showMessage("Bitte Firmenname, Vorname, Nachname und eine gültige E-Mail-Adresse eintragen.");
      return;
    }
    onInvite(draft);
  };

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="employee-dialog">
        <DialogHeader>
          <div className="dialog-kicker">LORE SERVICE · NEUER KUNDE</div>
          <DialogTitle>Kunden einladen</DialogTitle>
          <DialogDescription>Legt den Kunden im gewählten Tarif an und sendet dem Kunden-Admin einen Einladungslink. Pro Kunde gibt es genau einen Benutzer.</DialogDescription>
        </DialogHeader>
        <div className="employee-status"><Building2 /><span><strong>Eigener, getrennter Kundenbereich</strong><small>Der Kunde sieht nur seine eigenen Daten und wählt sein Passwort selbst – im Browser oder in der App.</small></span><span /></div>
        <div className="edit-form employee-form">
          <label style={{ gridColumn: "1 / -1" }}><span>Firmenname *</span><input value={draft.company} onChange={(event) => update("company", event.target.value)} placeholder="Musterhotel GmbH" /></label>
          <label><span>Vorname Admin *</span><input value={draft.firstName} onChange={(event) => update("firstName", event.target.value)} /></label>
          <label><span>Nachname Admin *</span><input value={draft.lastName} onChange={(event) => update("lastName", event.target.value)} /></label>
          <label style={{ gridColumn: "1 / -1" }}>
            <span>Tarif *</span>
            <select value={draft.planId} onChange={(event) => update("planId", event.target.value as PlanId)}>
              {PLAN_OPTIONS.map((plan) => (
                <option key={plan.id} value={plan.id}>{plan.label}</option>
              ))}
            </select>
          </label>
          <label style={{ gridColumn: "1 / -1" }}><span>E-Mail-Adresse Admin *</span><input type="email" value={draft.email} onChange={(event) => update("email", event.target.value)} placeholder="admin@kunde.de" /></label>
        </div>
        <div className="editor-footer"><span>Der Link ist 7 Tage gültig und nur einmal verwendbar.</span><div><button className="cancel-action" onClick={onClose}>Abbrechen</button><button className="primary" onClick={invite}><Send size={16} /> Einladung senden</button></div></div>
      </DialogContent>
    </Dialog>
  );
}
