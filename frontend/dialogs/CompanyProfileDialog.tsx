/** Company name and logo editor. */
import { useState } from "react";
import Image from "next/image";
import { Building2, CheckCircle2, Trash2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { showMessage } from "../components/Messages";
import type { CompanyProfileDTO } from "@/shared/domain";

const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp"];
const MAX_LOGO_BYTES = 1024 * 1024;

/** Edits company name and logo with live preview. */
export function CompanyProfileDialog({
  open,
  profile,
  onClose,
  onSave,
}: {
  open: boolean;
  profile: CompanyProfileDTO;
  onClose: () => void;
  onSave: (profile: CompanyProfileDTO) => void;
}) {
  const [name, setName] = useState(profile.name);
  const [logo, setLogo] = useState(profile.logo);
  const [billEmail, setBillEmail] = useState(profile.billEmail);

  /** Validates the chosen image and converts it to a data URL for preview and upload. */
  const readLogo = (file?: File) => {
    if (!file) return;
    if (!LOGO_TYPES.includes(file.type)) {
      showMessage("Bitte ein PNG-, JPG- oder WebP-Logo auswählen.");
      return;
    }
    if (file.size > MAX_LOGO_BYTES) {
      showMessage("Das Logo darf maximal 1 MB groß sein.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setLogo(String(reader.result || ""));
    reader.readAsDataURL(file);
  };

  /** Same client-side check as before; the server validates again. */
  const save = () => {
    if (!name.trim()) {
      showMessage("Bitte einen Unternehmensnamen eintragen.");
      return;
    }
    onSave({ name: name.trim(), logo, billEmail: billEmail.trim() });
  };

  return (
    <Dialog open={open} onOpenChange={(value) => !value && onClose()}>
      <DialogContent className="company-dialog">
        <DialogHeader>
          <DialogTitle>Unternehmensprofil</DialogTitle>
          <DialogDescription>Firmenname und Logo werden in Ihrem gesamten Kundenportal angezeigt.</DialogDescription>
        </DialogHeader>
        <div className="company-profile-preview">
          <div className="company-logo-preview">
            {logo ? <Image src={logo} alt="Vorschau des Unternehmenslogos" width={62} height={62} unoptimized /> : <Building2 />}
          </div>
          <div><span>Vorschau</span><strong>{name || "Unternehmensname"}</strong><small>So erscheint Ihre Marke im Menü.</small></div>
        </div>
        <div className="edit-form company-form">
          <label className="form-wide">
            <span>Unternehmensname</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="z. B. Muster Immobilien GmbH" />
          </label>
          <label className="form-wide">
            <span>E-Mail der Buchhaltung</span>
            <input type="email" value={billEmail} onChange={(e) => setBillEmail(e.target.value)} placeholder="buchhaltung@unternehmen.de" />
            <small>An diese Adresse geht der Rechnungsversand mit einem Klick.</small>
          </label>
          <label className="form-wide logo-upload-field">
            <span>Eigenes Logo</span>
            <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => readLogo(e.target.files?.[0])} />
            <small>PNG, JPG oder WebP · maximal 1 MB</small>
          </label>
        </div>
        <div className="editor-footer">
          <button className="delete-action" disabled={!logo} onClick={() => setLogo("")}>
            <Trash2 size={16} /> Logo entfernen
          </button>
          <div><button className="cancel-action" onClick={onClose}>Abbrechen</button><button className="primary" onClick={save}><CheckCircle2 size={16} /> Profil speichern</button></div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
