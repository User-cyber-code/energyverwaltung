/**
 * Shown after an invitation while no e-mail service is configured: the
 * inviting person passes the one-time link on themselves.
 */
import { useState } from "react";
import { Copy } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export function InvitationSentDialog({ name, link, onClose }: { name: string; link: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  /** Copies the link; without clipboard access the user can still select it. */
  const copy = () => navigator.clipboard.writeText(link).then(() => setCopied(true), () => setCopied(false));

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="employee-dialog">
        <DialogHeader>
          <div className="dialog-kicker">EINLADUNG ANGELEGT</div>
          <DialogTitle>Link an {name} weitergeben</DialogTitle>
          <DialogDescription>Senden Sie diesen Link bitte selbst, bis der E-Mail-Versand eingerichtet ist. Er gilt 7 Tage und nur einmal.</DialogDescription>
        </DialogHeader>
        <input className="invitation-link" aria-label="Einladungslink" value={link} readOnly onFocus={(event) => event.target.select()} />
        <div className="editor-footer">
          <span>Zum Testen in einem privaten Fenster öffnen, sonst werden Sie hier abgemeldet.</span>
          <div><button className="cancel-action" onClick={onClose}>Schließen</button><button className="primary" onClick={copy}><Copy size={16} /> {copied ? "Kopiert" : "Link kopieren"}</button></div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
