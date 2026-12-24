/** Settings: active role, rights matrix, company profile, employees and LORE billing. */
import { Bell, Building2, CheckCircle2, ChevronRight, ClipboardList, Download, LockKeyhole, RotateCcw, Send, Sparkles, Users } from "lucide-react";
import {
  CUSTOMER_ROLES,
  type AccessMode,
  type CompanyProfileDTO,
  type CustomerRole,
  type EmployeeDTO,
  type PlatformInvoiceDTO,
} from "@/shared/domain";
import { SHOW_PLAN_PRICES } from "@/shared/plans";
import { AccessModeOptions } from "../components/AccessModeOptions";
import { showMessage } from "../components/Messages";
import { PageHead } from "../components/PageHead";

/** Headline of the active role banner. */
function roleTitle(accessMode: AccessMode, customerRole: CustomerRole): string {
  if (accessMode === "service") return "LORE Konzernzugang · Vollzugriff";
  if (accessMode === "admin") return "Kunden-Admin · Rechteverwaltung";
  return `Kundenzugang · ${customerRole}`;
}

/** Explanation of what the active role may do. */
function roleDescription(accessMode: AccessMode, canDirectEdit: boolean): string {
  if (accessMode === "service") return "Alle Vertrags-, Zählpunkt-, Rechnungs- und Stammdaten sind bearbeitbar.";
  if (accessMode === "admin") return "Konzernprofil, Mitarbeiterzugang und Zugriffsrechte können verwaltet werden.";
  return canDirectEdit
    ? "Verträge, Zählpunkte und Stammdaten sind innerhalb des Pakets direkt änderbar."
    : "Diese Rolle besitzt ausschließlich freigegebene Lese- und Downloadrechte.";
}

/** Settings page: role banner, rights matrix, setting cards, LORE billing. */
export function SettingsView({
  demoMode,
  canSwitchView,
  onResetData,
  accessMode,
  onSwitchAccess,
  customerRole,
  onChangeRole,
  canDirectEdit,
  companyProfile,
  onEditCompany,
  onOpenAccess,
  employees,
  userUsage,
  isAdmin,
  onManageEmployee,
  platformInvoices,
  onInviteCustomer,
}: {
  demoMode: boolean;
  canSwitchView: boolean;
  onResetData: () => void;
  accessMode: AccessMode;
  onSwitchAccess: (mode: AccessMode) => void;
  customerRole: CustomerRole;
  onChangeRole: (role: CustomerRole) => void;
  canDirectEdit: boolean;
  companyProfile: CompanyProfileDTO;
  onEditCompany: () => void;
  onOpenAccess: () => void;
  employees: EmployeeDTO[];
  /** Accounts in use and the plan limit, e.g. { used: 3, max: 5 }. */
  userUsage: { used: number; max: number };
  isAdmin: boolean;
  /** Opens the editor for an employee, or for a new one with null. */
  onManageEmployee: (employee: EmployeeDTO | null) => void;
  platformInvoices: PlatformInvoiceDTO[];
  onInviteCustomer: () => void;
}) {
  const canManage = isAdmin || accessMode === "service";
  /** Plans have one user per customer, so further accounts exist only where they were created before. */
  const showEmployees = userUsage.max > 1 || employees.length > 0;
  return (
    <>
      <PageHead eyebrow="KONTO & VERWALTUNG" title="Einstellungen" text="Unternehmen, Benutzer und Benachrichtigungen verwalten." />
      <section className="panel permission-banner">
        <div className="permission-icon"><LockKeyhole /></div>
        <div>
          <span>{demoMode ? "AKTIVE DEMO-ROLLE" : canSwitchView ? "AKTIVE ANSICHT" : "IHRE ROLLE"}</span>
          <strong>{roleTitle(accessMode, customerRole)}</strong>
          <p>{roleDescription(accessMode, canDirectEdit)}</p>
        </div>
        {/* Customers have one fixed role; only LORE staff and the demo can switch. */}
        {canSwitchView && (
          <div className="permission-selects">
            <label>
              <span>Ansicht</span>
              <select
                value={accessMode}
                onChange={(e) => {
                  const next = e.target.value as AccessMode;
                  if (next === "admin" && demoMode) onOpenAccess();
                  else onSwitchAccess(next);
                }}
              >
                <AccessModeOptions />
              </select>
            </label>
            {accessMode === "customer" && (
              <label>
                <span>Kundenrolle</span>
                <select value={customerRole} onChange={(e) => onChangeRole(e.target.value as CustomerRole)}>
                  {CUSTOMER_ROLES.map((role) => (
                    <option key={role}>{role}</option>
                  ))}
                </select>
              </label>
            )}
          </div>
        )}
      </section>
      <section className="panel rights-matrix">
        <div className="rights-head">
          <div>
            <span>RECHTE IM MANAGED SERVICE</span>
            <h3>Klare Verantwortung ohne Datenrisiko</h3>
          </div>
          <b>Jede Änderung wird protokolliert</b>
        </div>
        <div className="rights-columns">
          <div>
            <strong><CheckCircle2 /> Kunde ändert direkt</strong>
            <ul>
              <li>Verträge und Zählpunkte innerhalb des Pakets</li>
              <li>Ansprechpartner und Kontaktdaten</li>
              <li>Kostenstelle und Notizen</li>
              <li>Dokumente hochladen</li>
              <li>Zählerstand melden</li>
            </ul>
          </div>
          <div>
            <strong><ClipboardList /> LORE gibt frei</strong>
            <ul>
              <li>Zählpunkte über das Paket hinaus (kostenpflichtig)</li>
              <li>Korrekturen aus Abrechnungen</li>
            </ul>
          </div>
          <div>
            <strong><Sparkles /> LORE übernimmt</strong>
            <ul>
              <li>Rechnungs- und Vertragsprüfung</li>
              <li>Klärfälle und Versorgerkontakt</li>
              <li>An-/Abmeldungen und Leerstände</li>
              <li>Lückenlose Änderungshistorie</li>
            </ul>
          </div>
        </div>
      </section>
      <div className="settings-grid">
        {demoMode && (
          <section className="panel setting-card access-card">
            <div className="setting-icon"><LockKeyhole /></div>
            <h3>Zugangsportal</h3>
            <p>Kundenbereich oder Konzernverwaltung mit Vollzugriff öffnen.</p>
            <button onClick={onOpenAccess}>
              Zugang wechseln <ChevronRight size={16} />
            </button>
          </section>
        )}
        <section className="panel setting-card">
          <div className="setting-icon"><Building2 /></div>
          <h3>Konzernprofil</h3>
          <p>{companyProfile.name} · Konzernname und eigenes Logo für das Kundenportal.</p>
          <button onClick={onEditCompany}>
            Name & Logo ändern <ChevronRight size={16} />
          </button>
        </section>
        {showEmployees && (
          <section className="panel setting-card">
            <div className="setting-icon"><Users /></div>
            <h3>Mitarbeiter & Rechte</h3>
            <p>
              {userUsage.used} von {userUsage.max} Benutzern Ihres Tarifs belegt
              {employees.length === 0 ? " · noch keine Mitarbeiter" : ""}
            </p>
            {/* One line per employee; a click opens the rights editor for that person. */}
            {employees.length > 0 && (
              <ul className="employee-list">
                {employees.map((employee) => (
                  <li key={employee.id}>
                    <button onClick={() => onManageEmployee(employee)}>
                      <span>{employee.firstName} {employee.lastName}</span>
                      <small className={employee.active ? "" : "pending"}>{employee.active ? "Aktiv" : "Deaktiviert"}</small>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <button onClick={() => onManageEmployee(null)}>
              {canManage ? "Mitarbeiter hinzufügen" : "Mit Admin-Login öffnen"} <ChevronRight size={16} />
            </button>
          </section>
        )}
        {accessMode === "service" && (
          <section className="panel setting-card">
            <div className="setting-icon"><Send /></div>
            <h3>Neuen Kunden einladen</h3>
            <p>Kundenbereich anlegen und den Kunden-Admin per E-Mail-Link einladen.</p>
            <button onClick={onInviteCustomer}>
              Einladung senden <ChevronRight size={16} />
            </button>
          </section>
        )}
        {demoMode && (
          <section className="panel setting-card">
            <div className="setting-icon"><Bell /></div>
            <h3>Benachrichtigungen</h3>
            <p>Fristen, Rechnungen und Statusänderungen.</p>
            <button onClick={() => showMessage("Benachrichtigungen für Fristen, Rechnungen und Klärfälle sind aktiviert.", { title: "Demo", tone: "info" })}>
              Konfigurieren <ChevronRight size={16} />
            </button>
          </section>
        )}
        {demoMode && (
          <section className="panel setting-card danger-card">
            <div className="setting-icon"><RotateCcw /></div>
            <h3>Demodaten zurücksetzen</h3>
            <p>Alle manuellen Änderungen auf den Ausgangszustand zurücksetzen.</p>
            <button onClick={onResetData}>
              Jetzt zurücksetzen <ChevronRight size={16} />
            </button>
          </section>
        )}
      </div>
      {/* Shows subscription amounts, so it is hidden while plan prices are hidden (shared/plans.ts). */}
      {SHOW_PLAN_PRICES && (
      <section className="panel lore-billing-panel">
        <div className="lore-billing-head">
          <div><span>LORE-ABRECHNUNG</span><h3>Unsere Rechnungen an Ihr Unternehmen</h3><p>Software- und Managed-Service-Rechnungen zentral einsehen und herunterladen.</p></div>
          <b>{platformInvoices.length} Rechnungen</b>
        </div>
        <div className="lore-billing-table">
          <div className="lore-billing-row head"><span>Rechnungsnummer</span><span>Leistung</span><span>Zeitraum</span><span>Betrag</span><span>Status</span><span /></div>
          {platformInvoices.map((invoice) => (
            <div className="lore-billing-row" key={invoice.id}>
              <span><strong>{invoice.id}</strong><small>{invoice.date}</small></span>
              <span>{invoice.service}</span><span>{invoice.period}</span><span><strong>{invoice.amount}</strong></span><span><b>{invoice.state}</b></span>
              <button onClick={() => showMessage(`${invoice.id}.pdf`, { title: "Demo-Download", tone: "info" })}><Download size={15} /> PDF</button>
            </div>
          ))}
        </div>
      </section>
      )}
    </>
  );
}
