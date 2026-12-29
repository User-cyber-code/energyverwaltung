/**
 * Supply contracts and meters (Verträge & Zählpunkte).
 *
 * Customers and the LORE service team edit and delete contracts directly;
 * every change is written to the history. Customers also add new meters
 * themselves as long as their package has room; beyond the package a new
 * meter becomes a request LORE must approve.
 */
import { and, count, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import type { UploadedDocument } from "@/server/ai/DocumentAnalyzer";
import { PlanLimits } from "@/server/billing/PlanLimits";
import { ConflictError, ensureAllowed, NotFoundError } from "@/server/core/errors";
import { capabilities, type Principal } from "@/server/core/principal";
import { ensureSiteVisible } from "@/server/core/visibility";
import type { Database } from "@/server/db/client";
import { contracts, locations, storedFiles } from "@/server/db/schema";
import { CONTRACT_DOCUMENT_KINDS } from "@/server/storage/storeFile";
import { DENIED } from "@/shared/permissions";
import { AuditLog } from "./AuditLog";
import type { ChangeRequestService } from "./ChangeRequestService";
import type { ContractInput, SupplyPointInput } from "./inputs";

/** Outcome of "add meter": created directly, or filed as request (customer whose package is full). */
export type SupplyPointResult = "created" | "requested";

export class ContractService {
  constructor(
    private readonly db: Database,
    private readonly changeRequests: ChangeRequestService,
  ) {}

  /** Service team: creates a contract from the generic record editor. */
  async create(principal: Principal, input: ContractInput): Promise<void> {
    ensureAllowed(capabilities(principal).isService, DENIED.serviceOnly);
    await this.db.transaction(async (tx) => {
      const db = tx as unknown as Database;
      await PlanLimits.assertMeterCapacity(db, principal.tenantId);
      await ContractService.assertMeterFree(db, principal.tenantId, input.meter);
      await db.insert(contracts).values({ ...input, tenantId: principal.tenantId });
      await AuditLog.record(db, principal, "Vertrag hinzugefügt", input.number);
    });
  }

  /** Overwrites all fields of a contract. */
  async update(principal: Principal, id: number, input: ContractInput): Promise<void> {
    ensureAllowed(capabilities(principal).canDirectEdit, DENIED.readOnly);
    await this.db.transaction(async (tx) => {
      const db = tx as unknown as Database;
      await ContractService.requireOwned(db, principal, id);
      await ensureSiteVisible(db, principal, input.site, "Standort nicht gefunden.");
      await ContractService.assertMeterFree(db, principal.tenantId, input.meter, id);
      await db.update(contracts).set(input).where(eq(contracts.id, id));
      await AuditLog.record(db, principal, "Vertrag geändert", input.number);
    });
  }

  /** Deletes a contract with its readings, photos and attached documents. Bills stay under "Rechnungen". */
  async remove(principal: Principal, id: number): Promise<void> {
    ensureAllowed(capabilities(principal).canDirectEdit, DENIED.readOnly);
    await this.db.transaction(async (tx) => {
      const db = tx as unknown as Database;
      const contract = await ContractService.requireOwned(db, principal, id);
      await db.delete(storedFiles).where(and(eq(storedFiles.contractId, id), isNull(storedFiles.invoiceId)));
      await db.delete(contracts).where(eq(contracts.id, id));
      await AuditLog.record(db, principal, "Vertrag gelöscht", `${contract.number} · ${contract.meter} · ${contract.site}`);
    });
  }

  /** Deletes a document or supplier letter stored with a contract. */
  async removeDocument(principal: Principal, fileId: number): Promise<void> {
    ensureAllowed(capabilities(principal).canDirectEdit, DENIED.readOnly);
    await this.db.transaction(async (tx) => {
      const db = tx as unknown as Database;
      const [file] = await db
        .delete(storedFiles)
        .where(and(eq(storedFiles.id, fileId), eq(storedFiles.tenantId, principal.tenantId), inArray(storedFiles.kind, CONTRACT_DOCUMENT_KINDS)))
        .returning({ fileName: storedFiles.fileName, contractId: storedFiles.contractId });
      if (!file) throw new NotFoundError("Datei nicht gefunden.");
      if (file.contractId) await ContractService.requireOwned(db, principal, file.contractId); // undone when the site is not visible
      await AuditLog.record(db, principal, "Dokument gelöscht", file.fileName);
    });
  }

  /**
   * "Neuen Zählpunkt & Vertrag hinzufügen" at a known or a new supply address.
   * The contract is created immediately. Only when the customer's package is
   * full, a request is filed: the extra meter costs money, LORE approves it.
   */
  async addSupplyPoint(principal: Principal, input: SupplyPointInput, file: UploadedDocument | null = null): Promise<SupplyPointResult> {
    const caps = capabilities(principal);
    ensureAllowed(caps.canDirectEdit, DENIED.readOnly);
    const evidence = await this.changeRequests.prepareEvidence(file);

    return this.db.transaction(async (tx) => {
      const db = tx as unknown as Database;
      const at = await ContractService.supplyAddress(db, principal.tenantId, input);
      await ensureSiteVisible(db, principal, at.site, "Bitte eine Adresse Ihrer Objekte wählen.");
      await ContractService.assertMeterFree(db, principal.tenantId, input.meter);

      if (caps.isService || (await PlanLimits.hasMeterCapacity(db, principal.tenantId))) {
        const contract = await ContractService.createSupplyPoint(db, principal, at, input);
        await evidence.store(db, principal, contract.id);
        return "created";
      }

      const number = await this.changeRequests.file(db, principal, {
        ...ContractService.requestFields(at, input),
        fieldKey: null,
        field: "Neuer Zählpunkt / Vertrag",
        oldValue: "Noch nicht vorhanden",
        urgency: "Normal",
        ...(await evidence.store(db, principal)),
      });
      await AuditLog.record(db, principal, "Zählpunkt über das Paket hinaus angefragt", `${number} · ${input.meter} · ${at.address}`);
      return "requested";
    });
  }

  /** The part of a "new meter" request that comes from the form; also used when the customer corrects it. */
  static requestFields(at: { site: string; address: string }, input: SupplyPointInput) {
    return {
      contractNumber: input.contractNumber || "Neuanlage",
      site: at.site,
      supplyPoint: input,
      newValue: `${input.type} · ${input.meter} · ${input.provider} · ${at.address}`,
      reason: input.note,
    };
  }

  /** The building behind an address: from a contract, a location, or – for a new address – the entered name. */
  static async supplyAddress(db: Database, tenantId: number, { address, site }: Pick<SupplyPointInput, "address" | "site">) {
    const [contract] = await db
      .select({ site: contracts.site, address: contracts.address })
      .from(contracts)
      .where(and(eq(contracts.tenantId, tenantId), eq(contracts.address, address)))
      .limit(1);
    if (contract) return contract;
    const [location] = await db
      .select({ site: locations.name, address: locations.address })
      .from(locations)
      .where(and(eq(locations.tenantId, tenantId), eq(locations.address, address)))
      .limit(1);
    return location ?? { site: site || address, address };
  }

  /**
   * Creates a meter + contract inside the caller's transaction: checks the
   * meter number and the meter quota first and adds the location when the
   * building is new. Used by "Neuer Zählpunkt" (LORE), by an approved customer
   * request and by a confirmed new meter from a photo or bill.
   * Returns the new contract.
   */
  static async createSupplyPoint(
    db: Database,
    principal: Principal,
    at: { site: string; address: string },
    input: Pick<SupplyPointInput, "type" | "provider" | "meter"> & Partial<SupplyPointInput>,
  ) {
    await ContractService.assertMeterFree(db, principal.tenantId, input.meter);
    await PlanLimits.assertMeterCapacity(db, principal.tenantId);
    const number = input.contractNumber || (await ContractService.nextNumber(db, principal.tenantId, "LF"));
    const [created] = await db
      .insert(contracts)
      .values({
        tenantId: principal.tenantId,
        number,
        site: at.site,
        address: at.address,
        type: input.type,
        provider: input.provider,
        meter: input.meter,
        malo: input.malo || "Noch nicht hinterlegt",
        price: input.price || "Offen",
        base: input.base || "Offen",
        consumption: input.consumption || "Offen",
        cost: input.cost || "Offen",
        start: input.start || "Offen",
        end: input.end || "Offen",
        cancellation: input.cancellation || "Offen",
        status: "Aktiv",
      })
      .returning();
    const [location] = await db
      .select({ id: locations.id })
      .from(locations)
      .where(and(eq(locations.tenantId, principal.tenantId), eq(locations.name, at.site)))
      .limit(1);
    if (!location) await db.insert(locations).values({ tenantId: principal.tenantId, name: at.site, address: at.address });
    await AuditLog.record(db, principal, "Zählpunkt und Vertrag angelegt", `${number} · ${input.meter} · ${at.site}`);
    return created;
  }

  /** Throws when the meter number already exists in the tenant (optionally ignoring one contract). */
  static async assertMeterFree(db: Database, tenantId: number, meter: string, exceptId?: number): Promise<void> {
    const conditions = [eq(contracts.tenantId, tenantId), sql`lower(${contracts.meter}) = ${meter.trim().toLowerCase()}`];
    if (exceptId) conditions.push(ne(contracts.id, exceptId));
    const [duplicate] = await db.select({ id: contracts.id }).from(contracts).where(and(...conditions)).limit(1);
    if (duplicate) throw new ConflictError("Diese Zählernummer ist bereits vorhanden.");
  }

  /** Generates a contract number such as "LF-2026-1509" (prefix "KI" for AI-created ones). */
  static async nextNumber(db: Database, tenantId: number, prefix: "LF" | "KI"): Promise<string> {
    const [{ value }] = await db.select({ value: count() }).from(contracts).where(eq(contracts.tenantId, tenantId));
    return `${prefix}-${new Date().getFullYear()}-${1500 + value}`;
  }

  /** Loads a contract of the principal's tenant at a site the principal may see, or throws NotFoundError. */
  static async requireOwned(db: Database, principal: Principal, id: number) {
    const [contract] = await db
      .select()
      .from(contracts)
      .where(and(eq(contracts.id, id), eq(contracts.tenantId, principal.tenantId)));
    if (!contract) throw new NotFoundError("Vertrag nicht gefunden.");
    await ensureSiteVisible(db, principal, contract.site, "Vertrag nicht gefunden.");
    return contract;
  }
}
