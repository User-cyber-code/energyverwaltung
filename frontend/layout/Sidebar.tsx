/** Left navigation: brand, company pill, menu, managed-service card and profile. */
import Image from "next/image";
import { Building2, ChevronRight, ChevronsUpDown, CircleHelp, LogOut, Smartphone, Sparkles, Zap } from "lucide-react";
import { canPromptInstall, promptInstall } from "../pwa/installPrompt";
import type { CompanyProfileDTO, ContactDTO, SessionDTO } from "@/shared/domain";
import { showMessage } from "../components/Messages";
import { LegalLinks } from "../standalone/LegalLinks";
import { LORE_NAVIGATION, NAVIGATION, type View } from "../navigation";

/** "Jana Berg" → "JB". */
function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("");
}

/** Profile box: the signed-in person's name, with their role as subtitle. */
function profileOf(session: SessionDTO): { initials: string; name: string; subtitle: string } {
  const subtitle =
    session.accessMode === "service" ? "LORE · Vollzugriff" : session.accessMode === "admin" ? "Kunden-Admin" : session.customerRole;
  return { initials: initialsOf(session.displayName), name: session.displayName, subtitle };
}

/** Renders the sidebar; counters come from the current snapshot. */
export function Sidebar({
  open,
  view,
  session,
  company,
  contact,
  contractCount,
  openRequestCount,
  onNavigate,
  onEditCompany,
  customerCount,
  onLogout,
}: {
  /** Mobile drawer state. */
  open: boolean;
  view: View;
  session: SessionDTO;
  company: CompanyProfileDTO;
  contact: ContactDTO | null;
  contractCount: number;
  openRequestCount: number;
  onNavigate: (view: View) => void;
  onEditCompany: () => void;
  /** LORE only: number of customers (shown on the "Kunden" entry). */
  customerCount: number;
  /** Missing in the demo, which has no sign-in. */
  onLogout?: () => void;
}) {
  const profile = profileOf(session);
  const isService = session.accessMode === "service";
  const navigation = isService ? [LORE_NAVIGATION, ...NAVIGATION] : NAVIGATION;
  return (
    <aside className={`sidebar ${open ? "open" : ""}`}>
      <div className="brand">
        <div className="brand-mark">
          <Zap size={20} />
        </div>
        <div>
          <strong>LORE</strong>
          <span>ENERGY CONTROL</span>
        </div>
      </div>
      <button
        className={`portfolio-pill ${isService ? "customer-switch" : ""}`}
        onClick={isService ? () => onNavigate("Kunden") : onEditCompany}
        title={isService ? "Kunde wechseln" : undefined}
      >
        {company.logo ? (
          <Image src={company.logo} alt={`${company.name} Logo`} width={30} height={30} unoptimized />
        ) : (
          <Building2 size={16} />
        )}
        <div>
          <span>{isService ? "Geöffneter Kunde" : "Portfolio"}</span>
          <strong>{company.name}</strong>
        </div>
        {isService && <ChevronsUpDown size={15} className="switch-icon" />}
      </button>
      <nav aria-label="Hauptnavigation">
        {navigation.map(({ label, icon: Icon }) => (
          <button key={label} className={view === label ? "active" : ""} onClick={() => onNavigate(label)}>
            <Icon size={18} />
            <span>{label}</span>
            {label === "Kunden" && <em>{customerCount}</em>}
            {label === "Verträge" && <em>{contractCount}</em>}
            {label === "Anträge" && <em>{openRequestCount}</em>}
          </button>
        ))}
      </nav>
      <button
        className="service-card"
        onClick={() => showMessage("Vertragsüberwachung, Rechnungsprüfung und Energieoptimierung durch LORE.", { title: "Managed Service", tone: "info" })}
      >
        <div>
          <Sparkles size={17} /> Managed Service
        </div>
        <p>Ihre Energieverträge werden aktiv überwacht.</p>
        <span>
          <i /> Betreuung aktiv
        </span>
      </button>
      <button
        className="support install-app"
        onClick={() => (canPromptInstall() ? promptInstall() : window.location.assign("/app"))}
      >
        <Smartphone size={18} /> App installieren
      </button>
      <button className="support" onClick={() =>
          showMessage(contact ? ["Ihr persönlicher Ansprechpartner: " + contact.name, contact.phone, contact.email].filter(Boolean).join(" · ") : "Bitte wenden Sie sich an Ihr LORE Service-Team.", { title: "Hilfe & Support", tone: "info" })
        }>
        <CircleHelp size={18} /> Hilfe & Support
      </button>
      <button className="profile" onClick={() => onNavigate("Einstellungen")}>
        <div>{profile.initials}</div>
        <span>
          <strong>{profile.name}</strong>
          <small>{profile.subtitle}</small>
        </span>
        <ChevronRight size={16} />
      </button>
      {onLogout && (
        <button className="support logout" onClick={onLogout}>
          <LogOut size={18} /> Abmelden
        </button>
      )}
      <LegalLinks />
    </aside>
  );
}
