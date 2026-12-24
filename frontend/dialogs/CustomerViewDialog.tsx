/** LORE staff: chooses and confirms the customer whose portal is shown in the customer or admin view. */
import { useState } from "react";
import { Building2, CheckCircle2, Search, Send } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { CustomerSummaryDTO } from "@/shared/domain";

/** From this number of customers on, a search field helps. */
const SEARCH_FROM = 6;

export function CustomerViewDialog({
  mode,
  customers,
  onConfirm,
  onInvite,
  onClose,
}: {
  mode: "customer" | "admin";
  customers: CustomerSummaryDTO[];
  onConfirm: (customer: CustomerSummaryDTO) => void;
  onInvite: () => void;
  onClose: () => void;
}) {
  const [chosenId, setChosenId] = useState<number | null>(customers.length === 1 ? customers[0].id : null);
  const [query, setQuery] = useState("");
  const chosen = customers.find((c) => c.id === chosenId);
  const shown = customers.filter((c) => `${c.name} ${c.admin?.name ?? ""} ${c.admin?.email ?? ""}`.toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="customer-view-dialog">
        <DialogHeader>
          <div className="dialog-kicker">{mode === "admin" ? "ADMINZUGANG" : "KUNDENZUGANG"}</div>
          <DialogTitle>Welchen Kunden möchten Sie ansehen?</DialogTitle>
          <DialogDescription>Sie sehen danach genau die Daten dieses Kunden. Sein Passwort brauchen Sie dafür nicht.</DialogDescription>
        </DialogHeader>
        {customers.length >= SEARCH_FROM && (
          <label className="customer-search">
            <Search size={16} />
            <input aria-label="Kunden suchen" placeholder="Firma, Name oder E-Mail suchen" value={query} onChange={(event) => setQuery(event.target.value)} />
          </label>
        )}
        <div className="customer-choices" role="radiogroup" aria-label="Kunde">
          {shown.map((customer) => (
            <label key={customer.id} className={customer.id === chosenId ? "chosen" : ""}>
              <input type="radio" name="customer" checked={customer.id === chosenId} onChange={() => setChosenId(customer.id)} />
              <Building2 size={18} />
              <span>
                <strong>{customer.name}</strong>
                <small>{customer.admin ? `${customer.admin.name} · ${customer.admin.email}` : "Kein Zugang eingerichtet"}</small>
              </span>
              <small>{customer.meters} Zählpunkte</small>
            </label>
          ))}
          {!shown.length && <p className="empty-note">{customers.length ? "Kein Kunde gefunden." : "Noch keine Kunden. Laden Sie zuerst einen Kunden ein."}</p>}
        </div>
        <div className="editor-footer">
          <span>{chosen ? `Ausgewählt: ${chosen.name}` : ""}</span>
          <div>
            <button className="cancel-action" onClick={onClose}>Abbrechen</button>
            {customers.length ? (
              <button className="primary" disabled={!chosen} onClick={() => chosen && onConfirm(chosen)}><CheckCircle2 size={16} /> Bestätigen und ansehen</button>
            ) : (
              <button className="primary" onClick={onInvite}><Send size={16} /> Kunden einladen</button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
