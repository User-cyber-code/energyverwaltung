/** Settings: people and their rights, the company's own brand, and the switches of LORE and the demo. */
import Image from "next/image";
import { Building2, Plus } from "lucide-react";
import {
  CUSTOMER_ROLES,
  type AccessMode,
  type AdminAccountDTO,
  type CompanyProfileDTO,
  type CustomerRole,
  type EmployeeDTO,
  type EmployeeRights,
  type PlatformInvoiceDTO,
  type SessionDTO,
} from "@/shared/domain";
import type { Capabilities } from "@/shared/permissions";
import { MAX_EXTRA_ADMINS, SHOW_PLAN_PRICES } from "@/shared/plans";
import { AccessModeOptions } from "../components/AccessModeOptions";
import { PageHead } from "../components/PageHead";

/** The three columns of the table, in the words of the presentation. */
function rightsSummary(rights: EmployeeRights): { portfolio: string; accounting: string; editing: string } {
  return {
    portfolio: !rights.contractsView ? "Nein" : rights.locationIds ? "Nur zugewiesen" : rights.contractsEdit ? "Sichtbar" : "Ansicht",
    accounting: rights.invoicesView ? "Sichtbar" : "Nein",
    editing: rights.contractsEdit ? "Ja" : rights.requests ? "Beschränkt" : "Nein",
  };
}

/** Who changes what: directly, or through LORE. */
const RESPONSIBILITIES: [title: string, items: string[]][] = [
  ["Sie ändern direkt", ["Verträge und Zählpunkte innerhalb des Pakets", "Ansprechpartner und Kontaktdaten", "Kostenstelle, Fläche, Nutzung und Notizen", "Dokumente und Zählerstände"]],
  ["LORE gibt frei", ["Zählpunkte über das Paket hinaus (kostenpflichtig)", "Angefragte Änderungen", "Korrekturen aus Abrechnungen"]],
  ["LORE übernimmt", ["Rechnungs- und Vertragsprüfung", "Klärfälle und Versorgerkontakt", "An- und Abmeldungen, Leerstände", "Lückenlose Änderungshistorie"]],
];

/** One line of the people table. */
function PersonRow({ name, detail, active, portfolio, accounting, editing, onEdit }: ReturnType<typeof rightsSummary> & { name: string; detail: string; active: boolean; onEdit?: () => void }) {
  const cells = (
    <>
      <span><strong>{name}</strong><small>{detail}{!active && ", gesperrt"}</small></span>
      <span data-label="Portfolio">{portfolio}</span>
      <span data-label="Buchhaltung">{accounting}</span>
      <span data-label="Bearbeiten">{editing}</span>
    </>
  );
  return onEdit ? <button className="people-row" onClick={onEdit}>{cells}</button> : <div className="people-row">{cells}</div>;
}

const ALL_RIGHTS = { portfolio: "Sichtbar", accounting: "Sichtbar", editing: "Ja" };

/** Page "Einstellungen": company, accounts, package and, for LORE, the customer's access. */
export function SettingsView({ session, capabilities, company, admins, employees, userUsage, platformInvoices, actions }: {
  session: SessionDTO;
  capabilities: Capabilities;
  company: CompanyProfileDTO;
  /** Owner first; empty for people who do not manage accounts. */
  admins: AdminAccountDTO[];
  employees: EmployeeDTO[];
  /** Accounts in use and the plan limit. */
  userUsage: { used: number; max: number };
  platformInvoices: PlatformInvoiceDTO[];
  actions: {
    onEditCompany: () => void;
    /** null = new. */
    onEditEmployee: (employee: EmployeeDTO | null) => void;
    onEditAdmin: (admin: AdminAccountDTO | null) => void;
    onSwitchAccess: (mode: AccessMode) => void;
    onChangeRole: (role: CustomerRole) => void;
    onOpenAccess: () => void;
    onInviteCustomer: () => void;
    onResetData: () => void;
  };
}) {
  const { demoMode, canSwitchView, accessMode, customerRole } = session;
  /** Only the owner and LORE decide about further admins. */
  const managesAdmins = capabilities.isService || admins.some((admin) => admin.isOwner && admin.id === session.userId);
  const extraAdmins = admins.filter((admin) => !admin.isOwner).length;

  return (
    <>
      <PageHead title="Einstellungen" text="Wer arbeitet mit, wer sieht was, und wie Ihr Portal aussieht." />
      {capabilities.canManageEmployees && (
        <section className="panel card">
          <div className="card-head">
            <div>
              <h2>Mitarbeiter und Zugriffsrechte</h2>
              <p>{userUsage.used} von {userUsage.max} Zugängen belegt</p>
            </div>
            <div className="head-actions">
              {managesAdmins && extraAdmins < MAX_EXTRA_ADMINS && <button className="secondary-action" onClick={() => actions.onEditAdmin(null)}>Administrator einladen</button>}
              <button className="primary" onClick={() => actions.onEditEmployee(null)}><Plus size={17} /> Mitarbeiter</button>
            </div>
          </div>
          <div className="people">
            <div className="people-row head"><span>Person</span><span>Portfolio</span><span>Buchhaltung</span><span>Bearbeiten</span></div>
            {admins.map((admin) => (
              <PersonRow
                key={`admin-${admin.id}`}
                name={`${admin.firstName} ${admin.lastName}`}
                detail={admin.isOwner ? "Hauptzugang" : "Administrator"}
                active={admin.active}
                {...ALL_RIGHTS}
                onEdit={managesAdmins && !admin.isOwner ? () => actions.onEditAdmin(admin) : undefined}
              />
            ))}
            {employees.map((employee) => (
              <PersonRow
                key={employee.id}
                name={`${employee.firstName} ${employee.lastName}`}
                detail={employee.rights.role === "Individuell" ? "Eigene Rechte" : employee.rights.role}
                active={employee.active}
                {...rightsSummary(employee.rights)}
                onEdit={() => actions.onEditEmployee(employee)}
              />
            ))}
          </div>
          <p className="fine-print">Neben dem Hauptzugang sind bis zu {MAX_EXTRA_ADMINS} weitere Administratoren möglich. Jeder Administrator kann Mitarbeiter anlegen.</p>
        </section>
      )}
      <div className="card-grid page-section">
        <section className="panel card">
          <h2>Eigene Marke</h2>
          <div className="brand-preview">
            {company.logo ? <Image src={company.logo} alt={`${company.name} Logo`} width={48} height={48} unoptimized /> : <Building2 size={22} />}
            <span><strong>{company.name}</strong><small>{company.billEmail ? `Rechnungen an ${company.billEmail}` : "Noch keine Adresse für die Buchhaltung"}</small></span>
          </div>
          {(capabilities.isAdmin || capabilities.isService) && <button className="secondary-action" onClick={actions.onEditCompany}>Name und Logo ändern</button>}
        </section>
        {canSwitchView && (
          <section className="panel card">
            <h2>{demoMode ? "Demo-Rolle" : "Ansicht"}</h2>
            <p>{demoMode ? "Das Portal aus der Sicht von LORE, Administrator oder Kunde ansehen." : "Das Portal so sehen wie Ihr Kunde."}</p>
            <div className="edit-form one-column">
              <label>
                <span>Ansicht</span>
                <select value={accessMode} onChange={(event) => (event.target.value === "admin" && demoMode ? actions.onOpenAccess() : actions.onSwitchAccess(event.target.value as AccessMode))}>
                  <AccessModeOptions />
                </select>
              </label>
              {accessMode === "customer" && (
                <label>
                  <span>Kundenrolle</span>
                  <select value={customerRole} onChange={(event) => actions.onChangeRole(event.target.value as CustomerRole)}>
                    {CUSTOMER_ROLES.map((role) => <option key={role}>{role}</option>)}
                  </select>
                </label>
              )}
            </div>
          </section>
        )}
        {capabilities.isService && (
          <section className="panel card">
            <h2>Neuer Kunde</h2>
            <p>Kundenbereich anlegen und den Hauptzugang per E-Mail einladen.</p>
            <button className="secondary-action" onClick={actions.onInviteCustomer}>Kunden einladen</button>
          </section>
        )}
        {demoMode && (
          <section className="panel card">
            <h2>Demodaten</h2>
            <p>Alle Änderungen verwerfen und von vorn beginnen.</p>
            <button className="delete-action" onClick={actions.onResetData}>Zurücksetzen</button>
          </section>
        )}
      </div>
      <details className="panel card page-section">
        <summary><h2>Wer darf was ändern?</h2></summary>
        <div className="rights-columns">
          {RESPONSIBILITIES.map(([title, items]) => (
            <div key={title}>
              <strong>{title}</strong>
              <ul>{items.map((item) => <li key={item}>{item}</li>)}</ul>
            </div>
          ))}
        </div>
      </details>
      {/* Shows subscription amounts, so it is hidden while plan prices are hidden (shared/plans.ts). */}
      {SHOW_PLAN_PRICES && platformInvoices.length > 0 && (
        <section className="panel card page-section">
          <h2>Rechnungen von LORE</h2>
          <ul className="status-list">
            {platformInvoices.map((invoice) => (
              <li key={invoice.id}>
                <span><strong>{invoice.id}</strong><small>{invoice.service}, {invoice.period}, {invoice.date}</small></span>
                <strong>{invoice.amount}</strong>
                <b className="badge good">{invoice.state}</b>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
