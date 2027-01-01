/** Left menu: brand, areas, help and, at the foot, the customer's own company ("White Label") with the signed-in person. */
import Image from "next/image";
import { Building2, ChevronsUpDown, CircleHelp, LogOut, Smartphone } from "lucide-react";
import type { CompanyProfileDTO, ContactDTO, SessionDTO } from "@/shared/domain";
import { Brand } from "../components/Brand";
import { showMessage } from "../components/Messages";
import type { Area, View } from "../navigation";
import { canPromptInstall, promptInstall } from "../pwa/installPrompt";
import { LegalLinks } from "../standalone/LegalLinks";

/** Role of the signed-in person in one or two words. */
function roleOf(session: SessionDTO): string {
  if (session.accessMode === "service") return "LORE";
  if (session.accessMode === "admin") return "Administrator";
  return session.employeeRights && session.employeeRights.role !== "Individuell" ? session.employeeRights.role : session.customerRole;
}

/** Who helps: the personal contact at LORE, if one is configured. */
function showHelp(contact: ContactDTO | null): void {
  const text = contact
    ? ["Ihr persönlicher Ansprechpartner: " + contact.name, contact.phone, contact.email].filter(Boolean).join("\n")
    : "Bitte wenden Sie sich an Ihr LORE Service-Team.";
  showMessage(text, { title: "Hilfe & Support", tone: "info" });
}

/** Main menu on the left; shows only the areas the user may open. */
export function Sidebar({ open, areas, view, session, company, contact, counts, onNavigate, onOpenCompany, onLogout }: {
  /** Mobile drawer state. */
  open: boolean;
  areas: Area[];
  view: View;
  session: SessionDTO;
  company: CompanyProfileDTO;
  contact: ContactDTO | null;
  /** Things waiting in an area, by its label; 0 is not shown. */
  counts: Record<string, number>;
  onNavigate: (view: View) => void;
  /** Customers: their company profile. LORE: the choice of another customer. */
  onOpenCompany: () => void;
  /** Missing in the demo, which has no sign-in. */
  onLogout?: () => void;
}) {
  const isService = session.accessMode === "service";
  return (
    <aside className={`sidebar ${open ? "open" : ""}`}>
      <Brand />
      <nav aria-label="Hauptnavigation">
        {areas.map(({ label, icon: Icon, pages }) => (
          <button key={label} className={pages.some((page) => page.view === view) ? "active" : ""} onClick={() => onNavigate(pages[0].view)}>
            <Icon size={19} strokeWidth={1.8} />
            <span>{label}</span>
            {counts[label] > 0 && <em>{counts[label]}</em>}
          </button>
        ))}
      </nav>
      <button className="support install-app" onClick={() => (canPromptInstall() ? promptInstall() : window.location.assign("/app"))}>
        <Smartphone size={17} /> App installieren
      </button>
      <button className="support" onClick={() => showHelp(contact)}>
        <CircleHelp size={17} /> Hilfe & Support
      </button>
      {onLogout && (
        <button className="support logout" onClick={onLogout}>
          <LogOut size={17} /> Abmelden
        </button>
      )}
      <button className="company-foot" onClick={onOpenCompany} title={isService ? "Kunde wechseln" : "Unternehmensprofil"}>
        {company.logo ? <Image src={company.logo} alt={`${company.name} Logo`} width={36} height={36} unoptimized /> : <Building2 size={18} />}
        <span>
          <strong>{company.name}</strong>
          <small>{session.displayName}, {roleOf(session)}</small>
        </span>
        {isService && <ChevronsUpDown size={15} />}
      </button>
      <LegalLinks />
    </aside>
  );
}
