/**
 * Read side: assembles the complete PortalSnapshot for the caller's tenant,
 * including the dashboard and location figures calculated from the contracts.
 * Every mutation endpoint returns this snapshot, so the UI always shows
 * exactly what is stored in the database.
 */
import { and, asc, count, desc, eq, inArray, isNotNull, isNull, notInArray, sql } from "drizzle-orm";
import { formatDate, formatEuroCents } from "@/server/core/format";
import { NotFoundError } from "@/server/core/errors";
import { capabilities, toSessionDTO, type Principal } from "@/server/core/principal";
import { visibleSites } from "@/server/core/visibility";
import type { Database } from "@/server/db/client";
import {
  auditEntries,
  changeRequests,
  contracts,
  invitations,
  invoices,
  legalEntities,
  locations,
  meterReadings,
  plans,
  platformInvoices,
  storedFiles,
  tenants,
  users,
} from "@/server/db/schema";
import { analysePortfolio } from "@/server/portfolio/Intelligence";
import { dashboardFigures, locationFigures, todayInGermany } from "@/server/portfolio/PortfolioFigures";
import { MAX_LISTED } from "@/server/db/limits";
import { CONTRACT_DOCUMENT_KINDS } from "@/server/storage/storeFile";
import type { ContactDTO, CustomerSummaryDTO, PortalSnapshot } from "@/shared/domain";
import { DEFAULT_PLAN_ID, PLAN_CATALOG } from "@/shared/plans";
import type { DispatchService } from "./DispatchService";
import {
  toAdminAccountDTO,
  toAuditEntryDTO,
  toChangeRequestDTO,
  toContractDTO,
  toEmployeeDTO,
  toInvoiceDTO,
  toLegalEntityDTO,
  toLocationDTO,
  toMeterReadingDTO,
  toPlanDTO,
  toPlatformInvoiceDTO,
} from "./mappers";
import type { PowerOfAttorneyService } from "./PowerOfAttorneyService";
import type { QuotaRequestService } from "./QuotaRequestService";
import type { WhatsAppService } from "./WhatsAppService";

/** Collects rows under their key, so every site and bill finds its own rows without searching all of them. */
function groupBy<Row, Key>(rows: Row[], keyOf: (row: Row) => Key): Map<Key, Row[]> {
  const groups = new Map<Key, Row[]>();
  for (const row of rows) {
    const key = keyOf(row);
    const group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key, [row]);
  }
  return groups;
}

export class PortalQueryService {
  constructor(
    private readonly db: Database,
    /** Services that read their own part of the snapshot. */
    private readonly parts: { quota: QuotaRequestService; whatsapp: WhatsAppService; dispatches: DispatchService; powersOfAttorney: PowerOfAttorneyService },
    private readonly contact: ContactDTO | null,
  ) {}

  /**
   * Loads everything the portal shows, scoped to the principal's tenant and
   * to what an employee may see: hidden areas and other sites never leave
   * the server.
   */
  async snapshot(principal: Principal): Promise<PortalSnapshot> {
    const tenantId = principal.tenantId;
    const [tenantRow] = await this.db
      .select({ tenant: tenants, plan: plans })
      .from(tenants)
      .innerJoin(plans, eq(plans.id, tenants.planId))
      .where(eq(tenants.id, tenantId));
    if (!tenantRow && principal.accessMode === "service") return this.emptyPlatform(principal);
    if (!tenantRow) throw new NotFoundError("Kunde nicht gefunden.");
    const caps = capabilities(principal);
    const siteVisible = await visibleSites(this.db, principal);
    /** True when the caller may see contracts and this site. */
    const isVisible = (site: string) => caps.seesPortfolio && siteVisible(site);

    const [locationRows, contractRows, invoiceRows, requestRows, auditRows, entityRows, employeeRows, billRows, [accounts], readingRows, quotaRequests, contractFiles, billFiles, whatsapp, dispatches, powersOfAttorney] =
      await Promise.all([
        this.db.select().from(locations).where(eq(locations.tenantId, tenantId)).orderBy(asc(locations.id)),
        this.db.select().from(contracts).where(eq(contracts.tenantId, tenantId)).orderBy(asc(contracts.id)),
        this.db.select().from(invoices).where(eq(invoices.tenantId, tenantId)).orderBy(asc(invoices.id)),
        this.db
          .select()
          .from(changeRequests)
          .where(eq(changeRequests.tenantId, tenantId))
          .orderBy(desc(changeRequests.createdAt), desc(changeRequests.id)),
        this.db
          .select()
          .from(auditEntries)
          .where(eq(auditEntries.tenantId, tenantId))
          .orderBy(desc(auditEntries.createdAt), desc(auditEntries.id))
          .limit(MAX_LISTED),
        this.db.select().from(legalEntities).where(eq(legalEntities.tenantId, tenantId)).orderBy(asc(legalEntities.id)),
        this.db
          .select()
          .from(users)
          .where(and(eq(users.tenantId, tenantId), inArray(users.accountType, ["employee", "customer_admin"])))
          .orderBy(asc(users.id)),
        this.db
          .select()
          .from(platformInvoices)
          .where(eq(platformInvoices.tenantId, tenantId))
          .orderBy(desc(platformInvoices.issuedOn)),
        this.db.select({ value: count() }).from(users).where(eq(users.tenantId, tenantId)),
        this.db
          .select()
          .from(meterReadings)
          .where(eq(meterReadings.tenantId, tenantId))
          .orderBy(asc(meterReadings.readOn), asc(meterReadings.id)),
        this.parts.quota.list(principal),
        this.db
          .select({ id: storedFiles.id, contractId: sql<number>`${storedFiles.contractId}`, fileName: storedFiles.fileName, note: storedFiles.note })
          .from(storedFiles)
          .where(and(eq(storedFiles.tenantId, tenantId), inArray(storedFiles.kind, CONTRACT_DOCUMENT_KINDS), isNotNull(storedFiles.contractId)))
          .orderBy(asc(storedFiles.id)),
        this.db
          .select({
            invoiceId: storedFiles.invoiceId,
            id: storedFiles.id,
            fileName: storedFiles.fileName,
            originalBytes: storedFiles.originalBytes,
            storedBytes: storedFiles.storedBytes,
          })
          .from(storedFiles)
          .where(and(eq(storedFiles.tenantId, tenantId), isNotNull(storedFiles.invoiceId)))
          .orderBy(asc(storedFiles.id)),
        this.parts.whatsapp.overview(principal, tenantRow.tenant),
        this.parts.dispatches.list(principal),
        this.parts.powersOfAttorney.list(principal),
      ]);

    const contractList = contractRows.filter((row) => isVisible(row.site)).map(toContractDTO);
    const contractIds = new Set(contractList.map((contract) => contract.id));
    const today = todayInGermany();
    const contractsBySite = groupBy(contractList, (contract) => contract.site);
    const filesByInvoice = groupBy(billFiles, (file) => file.invoiceId);
    const locationList = locationRows
      .filter((row) => isVisible(row.name))
      .map((row) => toLocationDTO(row, locationFigures(contractsBySite.get(row.name) ?? [], today)));
    const visibleReadings = readingRows.filter((row) => contractIds.has(row.contractId));
    const admins = employeeRows.filter((row) => row.accountType === "customer_admin");

    return {
      session: toSessionDTO(principal),
      customers: principal.accessMode === "service" ? await this.customers() : [],
      company: { name: tenantRow.tenant.name, logo: tenantRow.tenant.logo, billEmail: tenantRow.tenant.billEmail },
      plan: toPlanDTO(tenantRow.plan),
      usersInUse: accounts.value,
      dashboard: dashboardFigures(contractList, today),
      locations: locationList,
      contracts: contractList,
      contractFiles: contractFiles.filter((file) => contractIds.has(file.contractId)),
      contact: this.contact,
      invoices: invoiceRows.filter((row) => caps.seesAccounting && siteVisible(row.site)).map((row) =>
        toInvoiceDTO(row, (filesByInvoice.get(row.id) ?? []).map(({ id, fileName, originalBytes, storedBytes }) => ({ id, fileName, originalBytes, storedBytes }))),
      ),
      changeRequests: requestRows.filter((row) => isVisible(row.site)).map(toChangeRequestDTO),
      // The log names every site and person: only for people who see the whole company.
      audit: caps.seesSettings && !caps.locationIds ? auditRows.map(toAuditEntryDTO) : [],
      entities: caps.seesPortfolio && !caps.locationIds ? entityRows.map(toLegalEntityDTO) : [],
      employees: caps.canManageEmployees ? employeeRows.filter((row) => row.accountType === "employee").map(toEmployeeDTO) : [],
      admins: caps.canManageEmployees ? admins.map((row) => toAdminAccountDTO(row, row.id === admins[0].id)) : [],
      whatsapp,
      dispatches,
      powersOfAttorney,
      intelligence: analysePortfolio(locationList, contractList, visibleReadings, today),
      platformInvoices: caps.seesAccounting && !caps.locationIds ? billRows.map(toPlatformInvoiceDTO) : [],
      readings: visibleReadings.map(toMeterReadingDTO),
      meterQuota: {
        used: contractRows.length,
        included: tenantRow.plan.maxMeters,
        extra: tenantRow.tenant.extraMeters,
        max: tenantRow.plan.maxMeters + tenantRow.tenant.extraMeters,
      },
      quotaRequests,
    };
  }

  /**
   * What LORE sees before the first customer exists: the (empty) customer
   * overview, from where the first customer is invited.
   */
  private async emptyPlatform(principal: Principal): Promise<PortalSnapshot> {
    const plan = PLAN_CATALOG.find((p) => p.id === DEFAULT_PLAN_ID)!;
    return {
      session: toSessionDTO(principal),
      customers: await this.customers(),
      company: { name: "Noch kein Kunde", logo: "", billEmail: "" },
      plan: toPlanDTO(plan),
      usersInUse: 0,
      dashboard: dashboardFigures([], todayInGermany()),
      locations: [],
      contracts: [],
      contractFiles: [],
      contact: this.contact,
      invoices: [],
      changeRequests: [],
      audit: [],
      entities: [],
      employees: [],
      admins: [],
      whatsapp: { number: "", phoneId: "", ready: false, contacts: [], messages: [] },
      dispatches: [],
      powersOfAttorney: [],
      intelligence: { benchmark: [], incompleteLocationIds: [], hints: [], purchase: [] },
      platformInvoices: [],
      readings: [],
      meterQuota: { used: 0, included: plan.maxMeters, extra: 0, max: plan.maxMeters },
      quotaRequests: await this.parts.quota.list(principal),
    };
  }

  /**
   * LORE customer overview: every tenant with its plan, usage, open change
   * requests and the state of its admin account. Only called for LORE staff.
   */
  async customers(): Promise<CustomerSummaryDTO[]> {
    /** Turns counted rows into "customer → number". */
    const countBy = <T extends { tenantId: number }>(rows: (T & { value: number | string | null })[]) =>
      new Map(rows.map((row) => [row.tenantId, Number(row.value ?? 0)]));

    const [tenantRows, meterRows, userRows, locationRows, openRows, adminRows, pendingRows] = await Promise.all([
      this.db
        // Without the logos: with many customers they would be most of the answer.
        .select({ tenant: { id: tenants.id, name: tenants.name, extraMeters: tenants.extraMeters, createdAt: tenants.createdAt }, plan: plans })
        .from(tenants)
        .innerJoin(plans, eq(plans.id, tenants.planId))
        .orderBy(asc(tenants.name)),
      this.db.select({ tenantId: contracts.tenantId, value: count() }).from(contracts).groupBy(contracts.tenantId),
      this.db
        .select({ tenantId: users.tenantId, value: count() })
        .from(users)
        .where(isNotNull(users.tenantId))
        .groupBy(users.tenantId),
      this.db.select({ tenantId: locations.tenantId, value: count() }).from(locations).groupBy(locations.tenantId),
      this.db
        .select({ tenantId: changeRequests.tenantId, value: count() })
        .from(changeRequests)
        .where(notInArray(changeRequests.status, ["Übernommen"]))
        .groupBy(changeRequests.tenantId),
      this.db
        .select()
        .from(users)
        .where(eq(users.accountType, "customer_admin"))
        .orderBy(asc(users.id)),
      this.db.select({ userId: invitations.userId }).from(invitations).where(isNull(invitations.acceptedAt)),
    ]);
    const invitedOnly = new Set(pendingRows.map((row) => row.userId));
    const meters = countBy(meterRows);
    const accounts = countBy(userRows as { tenantId: number; value: number }[]); // LORE staff (tenant NULL) excluded above
    const sites = countBy(locationRows);
    const open = countBy(openRows);
    const admins = new Map<number, (typeof adminRows)[number]>();
    for (const admin of adminRows) if (admin.tenantId && !admins.has(admin.tenantId)) admins.set(admin.tenantId, admin);

    return tenantRows.map(({ tenant, plan }) => {
      const admin = admins.get(tenant.id);
      return {
        id: tenant.id,
        name: tenant.name,
        planName: plan.name,
        monthlyPrice: formatEuroCents(plan.monthlyPriceCents),
        meters: meters.get(tenant.id) ?? 0,
        maxMeters: plan.maxMeters + tenant.extraMeters,
        users: accounts.get(tenant.id) ?? 0,
        maxUsers: plan.maxUsers,
        locations: sites.get(tenant.id) ?? 0,
        openChangeRequests: open.get(tenant.id) ?? 0,
        admin: admin
          ? {
              name: `${admin.firstName} ${admin.lastName}`,
              email: admin.email,
              status: !admin.active
                ? "Deaktiviert"
                : !admin.passwordHash && invitedOnly.has(admin.id)
                  ? "Einladung offen"
                  : "Aktiv",
            }
          : null,
        since: formatDate(tenant.createdAt),
      };
    });
  }
}
