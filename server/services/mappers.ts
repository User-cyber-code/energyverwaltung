/**
 * Row → DTO conversion. Keeps database details (tenant ids, hashes, raw
 * timestamps) out of the HTTP responses.
 */
import { formatDate, formatDateTime, formatEuroCents } from "@/server/core/format";
import type {
  auditEntries,
  changeRequests,
  contracts,
  invoices,
  legalEntities,
  locations,
  meterReadings,
  platformInvoices,
  users,
} from "@/server/db/schema";
import { germanFromIso } from "@/server/portfolio/MeterReadings";
import { isEstimate } from "@/shared/domain";
import {
  completeRights,
  type AdminAccountDTO,
  type AuditEntryDTO,
  type ChangeRequestDTO,
  type ContractDTO,
  type EmployeeDTO,
  type InvoiceDTO,
  type LegalEntityDTO,
  type LocationDTO,
  type LocationFigures,
  type MeterReadingDTO,
  type PlanDTO,
  type PlatformInvoiceDTO,
  type RequestStatus,
  type RequestUrgency,
} from "@/shared/domain";
import type { PlanDefinition } from "@/shared/plans";

/** Drops `tenantId` from a row. */
function withoutTenant<T extends { tenantId: number }>(row: T): Omit<T, "tenantId"> {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { tenantId, ...rest } = row;
  return rest;
}

/** Database row → location DTO. */
/** Database row + the figures calculated from its contracts → location DTO. */
export const toLocationDTO = (row: typeof locations.$inferSelect, figures: LocationFigures): LocationDTO => ({
  ...withoutTenant(row),
  ...figures,
});

/** Database row → contract DTO. */
export const toContractDTO = (row: typeof contracts.$inferSelect): ContractDTO => withoutTenant(row);

/** Database row → document DTO. */
export const toInvoiceDTO = (row: typeof invoices.$inferSelect, files: InvoiceDTO["files"]): InvoiceDTO => ({ ...withoutTenant(row), files });

/** Database row → legal entity DTO. */
export const toLegalEntityDTO = (row: typeof legalEntities.$inferSelect): LegalEntityDTO => withoutTenant(row);

/** Formats the request timestamp and hides internal columns. */
export function toChangeRequestDTO(row: typeof changeRequests.$inferSelect): ChangeRequestDTO {
  return {
    id: row.id,
    number: row.number,
    contractNumber: row.contractNumber,
    site: row.site,
    field: row.field,
    oldValue: row.oldValue,
    newValue: row.newValue,
    reason: row.reason,
    urgency: row.urgency as RequestUrgency,
    evidence: row.evidence,
    evidenceFileId: row.evidenceFileId,
    question: row.question,
    fieldKey: row.fieldKey as ChangeRequestDTO["fieldKey"],
    supplyPoint: row.supplyPoint,
    assignee: row.assignee,
    status: row.status as RequestStatus,
    createdAt: formatDateTime(row.createdAt),
  };
}

/** Database row → audit entry DTO with formatted time. */
export function toAuditEntryDTO(row: typeof auditEntries.$inferSelect): AuditEntryDTO {
  return { id: row.id, title: row.title, detail: row.detail, actor: row.actor, time: formatDateTime(row.createdAt) };
}

/** Employee without password hash. */
export function toEmployeeDTO(row: typeof users.$inferSelect): EmployeeDTO {
  return {
    id: row.id,
    firstName: row.firstName,
    lastName: row.lastName,
    email: row.email,
    active: row.active,
    rights: completeRights(row.rights ?? {}),
  };
}

/** Database row → admin account DTO. */
export function toAdminAccountDTO(row: typeof users.$inferSelect, isOwner: boolean): AdminAccountDTO {
  return { id: row.id, firstName: row.firstName, lastName: row.lastName, email: row.email, active: row.active, isOwner };
}

/** Database row → LORE invoice DTO with formatted date and amount. */
export function toPlatformInvoiceDTO(row: typeof platformInvoices.$inferSelect): PlatformInvoiceDTO {
  return {
    id: row.number,
    date: formatDate(row.issuedOn),
    period: row.period,
    service: row.service,
    amount: formatEuroCents(row.amountCents),
    state: row.state,
  };
}

/** Plan (database row or catalogue entry) → plan DTO with formatted price. */
export function toPlanDTO(row: PlanDefinition): PlanDTO {
  return {
    id: row.id,
    name: row.name,
    monthlyPrice: formatEuroCents(row.monthlyPriceCents),
    maxMeters: row.maxMeters,
    maxUsers: row.maxUsers,
  };
}

/** Meter reading row → DTO with German date and the download link of its photo/bill. */
export function toMeterReadingDTO(row: typeof meterReadings.$inferSelect): MeterReadingDTO {
  return {
    id: row.id,
    contractId: row.contractId,
    readOn: germanFromIso(row.readOn),
    value: row.value,
    unit: row.unit,
    register: row.register,
    source: row.source,
    kind: row.kind,
    isEstimate: isEstimate(row.kind),
    usedForBilling: row.usedForBilling,
    checkedOn: row.checkedAt && formatDate(row.checkedAt),
    fileUrl: row.fileId ? `/api/files/${row.fileId}` : null,
  };
}
