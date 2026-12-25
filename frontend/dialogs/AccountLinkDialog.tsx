/**
 * Shows a one-time link (invitation or new password) while no e-mail service
 * is configured: the person who created it passes it on themselves.
 */
import { useState } from "react";
import { Copy } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/** Kicker and validity per kind of link (see VALID_HOURS in InvitationService). */
const TEXTS = {
  invitation: { kicker: "EINLADUNG ANGELEGT", validity: "7 Tage" },
  password_reset: { kicker: "PASSWORT-LINK ERSTELLT", validity: "24 Stunden" },
};

export function AccountLinkDialog({ purpose, name, link, onClose }: { purpose: keyof typeof TEXTS; name: string; link: string; onClose: () => void }) {
  const { kicker, validity } = TEXTS[purpose];
  const [copied, setCopied] = useState(false);
  /** Copies the link; without clipboard access the user can still select it. */
  const copy = () => navigator.clipboard.writeText(link).then(() => setCopied(true), () => setCopied(false));

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="employee-dialog">
        <DialogHeader>
          <div className="dialog-kicker">{kicker}</div>
          <DialogTitle>Link an {name} weitergeben</DialogTitle>
          <DialogDescription>Senden Sie diesen Link bitte selbst, bis der E-Mail-Versand eingerichtet ist. Er gilt {validity} und nur einmal.</DialogDescription>
        </DialogHeader>
        <input className="invitation-link" aria-label="Link" value={link} readOnly onFocus={(event) => event.target.select()} />
        <div className="editor-footer">
          <span>Zum Testen in einem privaten Fenster öffnen, sonst werden Sie hier abgemeldet.</span>
          <div><button className="cancel-action" onClick={onClose}>Schließen</button><button className="primary" onClick={copy}><Copy size={16} /> {copied ? "Kopiert" : "Link kopieren"}</button></div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
