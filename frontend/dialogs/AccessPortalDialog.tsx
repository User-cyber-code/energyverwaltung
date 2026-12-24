/** Chooser between customer portal, customer admin and LORE corporate access. */
import { CheckCircle2, LockKeyhole, ShieldCheck, Users } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { AccessMode } from "@/shared/domain";

/** Shows the three access tiles and reports the chosen mode. */
export function AccessPortalDialog({ onClose, onSelect }: { onClose: () => void; onSelect: (mode: AccessMode) => void }) {
  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="access-portal-dialog">
        <DialogHeader>
          <div className="dialog-kicker">LORE ENERGY CONTROL</div>
          <DialogTitle>Welchen Zugang möchten Sie öffnen?</DialogTitle>
          <DialogDescription>Die Demo zeigt die unterschiedlichen Rechte und Arbeitsabläufe beider Portale.</DialogDescription>
        </DialogHeader>
        <div className="access-choice-grid">
          <button onClick={() => onSelect("customer")}>
            <div className="access-choice-icon"><Users /></div>
            <span>KUNDENPORTAL</span>
            <strong>Kundenzugang</strong>
            <p>Eigene Gesellschaften, Verträge, Rechnungen und freigegebene Stammdaten verwalten.</p>
            <b>Als Kunde öffnen</b>
          </button>
          <button className="admin-access" onClick={() => onSelect("admin")}>
            <div className="access-choice-icon"><ShieldCheck /></div>
            <span>SEPARATER LOGIN</span>
            <strong>Kunden-Admin</strong>
            <p>Konzernprofil, Mitarbeiterkonto und detaillierte Sicht- und Bearbeitungsrechte verwalten.</p>
            <b>Admin-Login öffnen</b>
          </button>
          <button className="corporate-access" onClick={() => onSelect("service")}>
            <div className="access-choice-icon"><LockKeyhole /></div>
            <span>KONZERNVERWALTUNG</span>
            <strong>LORE Konzernzugang</strong>
            <p>Mandantenübergreifender Vollzugriff, Datenkorrekturen, Prüfungen und Freigaben.</p>
            <b>Als Konzern öffnen</b>
          </button>
        </div>
        <div className="access-security"><CheckCircle2 /> Rollenbasiert · Änderungen protokolliert · Kritische Daten geschützt</div>
      </DialogContent>
    </Dialog>
  );
}
