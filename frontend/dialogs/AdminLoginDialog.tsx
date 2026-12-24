/** Separate admin login required to manage employee rights. */
import { useState } from "react";
import { LockKeyhole, ShieldCheck } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { showMessage } from "../components/Messages";

/** Collects admin e-mail and password for the separate admin login. */
export function AdminLoginDialog({
  onClose,
  onLogin,
}: {
  onClose: () => void;
  onLogin: (email: string, password: string) => void;
}) {
  const [email, setEmail] = useState("admin@muster-immobilien.de");
  const [password, setPassword] = useState("");

  /** Format check before the credentials go to the server. */
  const login = () => {
    if (!email.includes("@") || password.length < 6) {
      showMessage("Bitte eine gültige E-Mail-Adresse und mindestens 6 Zeichen als Passwort eingeben.");
      return;
    }
    onLogin(email, password);
  };
  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="admin-login-dialog">
        <DialogHeader><div className="dialog-kicker">GESCHÜTZTE RECHTEVERWALTUNG</div><DialogTitle>Separater Admin-Login</DialogTitle><DialogDescription>Nur der Kunden-Administrator und der LORE-Konzernzugang dürfen Mitarbeiterrechte verändern.</DialogDescription></DialogHeader>
        <div className="admin-login-icon"><ShieldCheck /></div>
        <div className="edit-form admin-login-form">
          <label><span>Admin-E-Mail-Adresse</span><input type="email" value={email} onChange={(event) => setEmail(event.target.value)} /></label>
          <label><span>Admin-Passwort</span><input type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Mindestens 6 Zeichen" /></label>
        </div>
        <div className="demo-login-hint"><LockKeyhole /><span><strong>Interaktive Demo</strong>Für die Vorschau genügt ein beliebiges Passwort mit mindestens 6 Zeichen. Im Echtbetrieb wird eine sichere Anmeldung mit Passwort-Hash und optionaler Zwei-Faktor-Authentifizierung verwendet.</span></div>
        <div className="editor-footer"><span>Adminzugriffe werden protokolliert.</span><div><button className="cancel-action" onClick={onClose}>Abbrechen</button><button className="primary" onClick={login}><ShieldCheck size={16} /> Admin anmelden</button></div></div>
      </DialogContent>
    </Dialog>
  );
}
