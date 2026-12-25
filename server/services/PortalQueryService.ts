/**
 * Read side: assembles the complete PortalSnapshot for the caller's tenant,
 * including the dashboard and location figures calculated from the contracts.
 * Every mutation endpoint returns this snapshot, so the UI always shows
 * exactly what is stored in the database.
 */
import { and, asc, count, desc, eq, inArray, isNotNull, isNull, notInArray, sql } from "drizzle-orm";
import { formatDate, formatEuroCents } from "@/server/core/format";
import { NotFoundError } from "@/server/core/errors";
import { toSessionDTO, type Principal } from "@/server/core/principal";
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
import { dashboardFigures, locationFigures, todayInGermany } from "@/server/portfolio/PortfolioFigures";
import { CONTRACT_DOCUMENT_KINDS } from "@/server/storage/storeFile";
import type { ContactDTO, CustomerSummaryDTO, PortalSnapshot } from "@/shared/domain";
import { DEFAULT_PLAN_ID, PLAN_CATALOG } from "@/shared/plans";
import {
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
import type { QuotaRequestService } from "./QuotaRequestService";

export class PortalQueryService {
  constructor(
    private readonly db: Database,
    private readonly quota: QuotaRequestService,
    private readonly contact: ContactDTO | null,
  ) {}

  /** Loads everything the portal shows, scoped to the principal's tenant. */
  async snapshot(principal: Principal): Promise<PortalSnapshot> {
    const tenantId = principal.tenantId;
    const [tenantRow] = await this.db
      .select({ tenant: tenants, plan: plans })
      .from(tenants)
      .innerJoin(plans, eq(plans.id, tenants.planId))
      .where(eq(tenants.id, tenantId));
    if (!tenantRow && principal.accessMode === "service") return this.emptyPlatform(principal);
    if (!tenantRow) throw new NotFoundError("Kunde nicht gefunden.");

    const [locationRows, contractRows, invoiceRows, requestRows, auditRows, entityRows, employeeRows, billRows, [accounts], readingRows, quotaRequests, contractFiles, billFiles] =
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
          .orderBy(desc(auditEntries.createdAt), desc(auditEntries.id)),
        this.db.select().from(legalEntities).where(eq(legalEntities.tenantId, tenantId)).orderBy(asc(legalEntities.id)),
        this.db
          .select()
          .from(users)
          .where(and(eq(users.tenantId, tenantId), eq(users.accountType, "employee")))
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
        this.quota.list(principal),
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
      ]);

    const contractList = contractRows.map(toContractDTO);
    const today = todayInGermany();

    return {
      session: toSessionDTO(principal),
      customers: principal.accessMode === "service" ? await this.customers() : [],
      company: { name: tenantRow.tenant.name, logo: tenantRow.tenant.logo },
      plan: toPlanDTO(tenantRow.plan),
      usersInUse: accounts.value,
      dashboard: dashboardFigures(contractList, today),
      locations: locationRows.map((row) => toLocationDTO(row, locationFigures(row.name, contractList, today))),
      contracts: contractList,
      contractFiles,
      contact: this.contact,
      invoices: invoiceRows.map((row) =>
        toInvoiceDTO(row, billFiles.filter((file) => file.invoiceId === row.id).map(({ id, fileName, originalBytes, storedBytes }) => ({ id, fileName, originalBytes, storedBytes }))),
      ),
      changeRequests: requestRows.map(toChangeRequestDTO),
      audit: auditRows.map(toAuditEntryDTO),
      entities: entityRows.map(toLegalEntityDTO),
      employees: employeeRows.map(toEmployeeDTO),
      platformInvoices: billRows.map(toPlatformInvoiceDTO),
      readings: readingRows.map(toMeterReadingDTO),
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
      company: { name: "Noch kein Kunde", logo: "" },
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
      platformInvoices: [],
      readings: [],
      meterQuota: { used: 0, included: plan.maxMeters, extra: 0, max: plan.maxMeters },
      quotaRequests: await this.quota.list(principal),
    };
  }

  /**
   * LORE customer overview: every tenant with its plan, usage, open change
   * requests and the state of its admin account. Only called for LORE staff.
   */
  async customers(): Promise<CustomerSummaryDTO[]> {
    const countBy = <T extends { tenantId: number }>(rows: (T & { value: number | string | null })[]) =>
      new Map(rows.map((row) => [row.tenantId, Number(row.value ?? 0)]));

    const [tenantRows, meterRows, userRows, locationRows, openRows, adminRows, pendingRows] = await Promise.all([
      this.db
        .select({ tenant: tenants, plan: plans })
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
        logo: tenant.logo,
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
