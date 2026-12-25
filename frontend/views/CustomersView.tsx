/**
 * LORE start page: all paying customers at a glance. Opening a customer
 * switches the whole portal (dashboard, contracts, …) to that customer.
 */
import { Building2, ChevronRight, ClipboardList, KeyRound, Send, UserRound, Users, WalletCards, Zap } from "lucide-react";
import type { ReactNode } from "react";
import type { CustomerSummaryDTO } from "@/shared/domain";
import { SHOW_PLAN_PRICES } from "@/shared/plans";
import { PageHead } from "../components/PageHead";
import { Stat } from "../components/Stat";

/** Sums the monthly plan prices ("99,00 €") into the recurring revenue. */
function monthlyRevenue(customers: CustomerSummaryDTO[]): string {
  const cents = customers.reduce((total, c) => total + Math.round(Number(c.monthlyPrice.replace(/[^\d,]/g, "").replace(",", ".")) * 100), 0);
  return (cents / 100).toLocaleString("de-DE", { style: "currency", currency: "EUR" });
}

/** Customer overview with key figures, the customer table and the invite action. */
export function CustomersView({
  customers,
  activeCustomer,
  onOpenCustomer,
  onInviteCustomer,
  onCreatePasswordLink,
  quotaRequests,
}: {
  customers: CustomerSummaryDTO[];
  /** Name of the customer whose area is currently open. */
  activeCustomer: string;
  onOpenCustomer: (customer: CustomerSummaryDTO) => void;
  onInviteCustomer: () => void;
  /** Creates a password link for the admin of the open customer. */
  onCreatePasswordLink: () => void;
  /** Open requests for extra meters (rendered above the customer table). */
  quotaRequests: ReactNode;
}) {
  const meters = customers.reduce((total, c) => total + c.meters, 0);
  const openRequests = customers.reduce((total, c) => total + c.openChangeRequests, 0);
  const pendingInvites = customers.filter((c) => c.admin?.status === "Einladung offen").length;

  return (
    <>
      <PageHead
        eyebrow="LORE SERVICE · ALLE KUNDEN"
        title="Kundenübersicht"
        text="Alle Kunden Ihres Managed Service. Öffnen Sie einen Kunden, um seine Verträge, Zählpunkte und Rechnungen zu betreuen."
        action={
          <button className="primary" onClick={onInviteCustomer}>
            <Send size={17} /> Neuen Kunden einladen
          </button>
        }
      />
      <div className="stats">
        <Stat icon={Building2} label="Kunden" value={String(customers.length)} sub={pendingInvites ? `${pendingInvites} Einladung offen` : "alle aktiv"} tone="blue" />
        <Stat icon={Zap} label="Zählpunkte betreut" value={String(meters)} sub="über alle Kunden" tone="gold" />
        <Stat icon={ClipboardList} label="Offene Anträge" value={String(openRequests)} sub="warten auf LORE" tone="violet" />
        {SHOW_PLAN_PRICES ? (
          <Stat icon={WalletCards} label="Monatlicher Umsatz" value={monthlyRevenue(customers)} sub="aus Abonnements" tone="green" />
        ) : (
          <Stat icon={Users} label="Benutzerzugänge" value={String(customers.reduce((sum, c) => sum + c.users, 0))} sub="über alle Kunden" tone="green" />
        )}
      </div>
      {quotaRequests}
      <section className="panel locations-panel">
        <div className="panel-head">
          <div>
            <span>KUNDEN</span>
            <h2>Ihre Kunden</h2>
          </div>
          {customers.length > 0 && <button onClick={onCreatePasswordLink}><KeyRound size={15} /> Passwort-Link für {activeCustomer}</button>}
        </div>
        <div className="location-table">
          <div className="location-row head">
            <span>Kunde</span>
            <span>Zählpunkte</span>
            <span>Standorte</span>
            <span>Offene Anträge</span>
            <span>Kunden-Admin</span>
            <span />
          </div>
          {customers.map((customer) => (
            <button
              type="button"
              className={`location-row customer-row ${customer.name === activeCustomer ? "current" : ""}`}
              key={customer.id}
              onClick={() => onOpenCustomer(customer)}
            >
              <span>
                <i>
                  <Building2 size={18} />
                </i>
                <span>
                  <strong>{customer.name}</strong>
                  <small>
                    {customer.planName}{SHOW_PLAN_PRICES && ` · ${customer.monthlyPrice}`} · seit {customer.since}
                    {customer.name === activeCustomer ? " · geöffnet" : ""}
                  </small>
                </span>
              </span>
              {/* Usage against the plan limits (shared/plans.ts). */}
              <span>
                <strong>
                  {customer.meters} / {customer.maxMeters}
                </strong>
                <small>1 Benutzer</small>
              </span>
              <span>{customer.locations}</span>
              <span>
                <b className={customer.openChangeRequests ? "risk" : "safe"}>{customer.openChangeRequests}</b>
              </span>
              <span className="customer-admin">
                <UserRound size={14} />
                <span>
                  <strong>{customer.admin?.name ?? "—"}</strong>
                  <small className={customer.admin?.status === "Aktiv" ? "" : "pending"}>{customer.admin?.status ?? "kein Admin"}</small>
                </span>
              </span>
              <ChevronRight size={17} />
            </button>
          ))}
        </div>
      </section>
    </>
  );
}
