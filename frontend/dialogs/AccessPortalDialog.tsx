/** Chooser between customer portal, customer admin and LORE corporate access. */
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { AccessMode } from "@/shared/domain";

/** Shows the three access tiles and reports the chosen mode. */
export function AccessPortalDialog({ onClose, onSelect }: { onClose: () => void; onSelect: (mode: AccessMode) => void }) {
  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="access-portal-dialog">
        <DialogHeader>
          <DialogTitle>Welchen Zugang möchten Sie öffnen?</DialogTitle>
          <DialogDescription>Die Demo zeigt die unterschiedlichen Rechte und Arbeitsabläufe beider Portale.</DialogDescription>
        </DialogHeader>
        <div className="access-choice-grid">
          <button onClick={() => onSelect("customer")}>
            <strong>Kundenzugang</strong>
            <p>Eigene Gesellschaften, Verträge, Rechnungen und freigegebene Stammdaten verwalten.</p>
            <b>Als Kunde öffnen</b>
          </button>
          <button onClick={() => onSelect("admin")}>
            <strong>Kunden-Admin</strong>
            <p>Konzernprofil, Mitarbeiterkonto und detaillierte Sicht- und Bearbeitungsrechte verwalten.</p>
            <b>Admin-Login öffnen</b>
          </button>
          <button onClick={() => onSelect("service")}>
            <strong>LORE Konzernzugang</strong>
            <p>Mandantenübergreifender Vollzugriff, Datenkorrekturen, Prüfungen und Freigaben.</p>
            <b>Als Konzern öffnen</b>
          </button>
        </div>
        <div className="access-security">Jede Rolle sieht nur ihre Daten. Änderungen werden protokolliert.</div>
      </DialogContent>
    </Dialog>
  );
}
